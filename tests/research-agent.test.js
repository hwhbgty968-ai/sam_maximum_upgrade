// Unit tests for the Research Agent (lib/research-agent.js). Runs on both SQLite and Postgres.
const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("agent");

(async () => {
  const { db, init } = require(repo + "/lib/db.js");
  const chats = require(repo + "/lib/chats.js");
  const credits = require(repo + "/lib/credits.js");
  const agent = require(repo + "/lib/research-agent.js");
  await init();

  const u1 = await db.insert("INSERT INTO users(username,password_hash,plan,role) VALUES(?,?,?,?)", "agent_u1", "x", "premium", "user");
  const u2 = await db.insert("INSERT INTO users(username,password_hash,plan,role) VALUES(?,?,?,?)", "agent_u2", "x", "premium", "user");

  await t("plans up to 5 steps (clamped), runs searches, streams progress, saves conversation + verify.js badge", async () => {
    agent._clearForTests();
    const events = [];
    const searchedQueries = [];

    const out = await agent.run({
      userId: u1,
      topic: "UK renewable energy growth 2026",
      maxSteps: 99, // must clamp to MAX_STEPS (5)
      quoteCredits: 6,
      aiComplete: async () => ({
        text: JSON.stringify([
          "UK wind power capacity 2026",
          "UK solar generation statistics 2026",
          "UK offshore wind auction 2026",
          "UK grid storage projects 2026",
          "UK clean energy targets 2026",
          "extra sixth query that must be dropped",
          "extra seventh query that must be dropped"
        ])
      }),
      searchFn: async (q) => {
        searchedQueries.push(q);
        const slug = encodeURIComponent(q.slice(0, 12));
        return {
          results: [{ title: `Report on ${q}`, link: `https://example.org/${slug}`, snippet: "2026 data" }],
          text: `LIVE SEARCH RESULTS:\n1. Report on ${q}\nLink: https://example.org/${slug}\nArticle text: Facts for ${q}.`
        };
      },
      aiStream: async ({ onStart, onDelta }) => {
        onStart({ provider: "test", model: "test-deep" });
        const link = `https://example.org/${encodeURIComponent(searchedQueries[0].slice(0, 12))}`;
        const report = `# Summary\nUK renewables grew strongly ([Source](${link})).`;
        onDelta(report);
        return { text: report, model: "test-deep", provider: "test", tier: "balanced" };
      },
      saveReport: async ({ topic, report, model, meta }) => {
        const cid = await chats.createConversation(u1, "research");
        await chats.saveExchange(u1, cid, "research", topic, report, model, meta);
        return { conversationId: cid };
      },
      settleCharge: async () => ({ charged: 6 }),
      onEvent: ev => events.push(ev)
    });

    assert.equal(out.ok, true);
    assert.equal(searchedQueries.length, 5, "step cap of 5 must be enforced");
    assert.equal(out.run.steps.length, 5);
    assert.equal(out.run.sourceCount, 5);
    assert.equal(out.verification?.status, "sourced");
    assert.ok(out.conversationId > 0);
    assert.ok(events.some(e => e.type === "plan"));
    assert.ok(events.some(e => e.type === "step_start"));
    assert.ok(events.some(e => e.type === "step_done"));
    assert.ok(events.some(e => e.type === "writing"));
    assert.ok(events.some(e => e.type === "done"));

    // Stored message has verification metadata attached so Chat UI displays the badge.
    const saved = await chats.getConversation(u1, out.conversationId);
    assert.equal(saved.messages[1].meta.verification.status, "sourced");

    // User isolation on Command Centre run list
    assert.equal(agent.listForUser(u1).length, 1);
    assert.equal(agent.listForUser(u2).length, 0);
    assert.equal(agent.getRun(u2, out.run.id), null);
  });

  await t("verify.js badge flags unmatched links if the report invents a URL", async () => {
    const out = await agent.run({
      userId: u1,
      topic: "Check invented links",
      maxSteps: 2,
      quoteCredits: 2,
      aiComplete: async () => ({ text: JSON.stringify(["query alpha", "query beta"]) }),
      searchFn: async (q) => ({
        results: [{ title: q, link: "https://trusted.example/page", snippet: "ok" }],
        text: "Link: https://trusted.example/page"
      }),
      aiStream: async ({ onStart, onDelta }) => {
        onStart({ provider: "test", model: "test-fast" });
        const text = "See https://invented.example/fake for details.";
        onDelta(text);
        return { text, model: "test-fast", provider: "test", tier: "fast" };
      }
    });
    assert.equal(out.ok, true);
    assert.equal(out.verification?.status, "unmatched_links");
  });

  await t("hard credit cap rejects runs above MAX_CREDITS and cancels any reservation", async () => {
    const startBal = (await credits.summary(u1)).balance;
    const charge = await credits.begin(u1, { feature: "research", quoteCredits: 30, description: "Too big" });
    assert.ok(charge.ok);
    await assert.rejects(() => agent.run({
      userId: u1,
      topic: "Expensive run",
      quoteCredits: 30,
      cancelCharge: () => charge.cancel()
    }), e => e.status === 400 && e.code === "CREDIT_CAP");
    assert.equal((await credits.summary(u1)).balance, startBal, "cancelled reservation returns full balance");
  });

  await t("hard time cap stops slow runs cleanly and charges zero credits if nothing was written", async () => {
    let cancelled = false;
    const out = await agent.run({
      userId: u1,
      topic: "Slow research",
      maxSteps: 3,
      maxTimeMs: 120,
      quoteCredits: 4,
      aiComplete: async () => ({ text: JSON.stringify(["slow 1", "slow 2", "slow 3"]) }),
      searchFn: async (q, { signal }) => {
        await new Promise((res, rej) => {
          const id = setTimeout(res, 500);
          signal?.addEventListener("abort", () => { clearTimeout(id); rej(Object.assign(new Error("aborted"), { name: "AbortError" })); }, { once: true });
        });
        return { results: [], text: "" };
      },
      aiStream: async () => ({ text: "never reached" }),
      cancelCharge: async () => { cancelled = true; }
    });
    assert.equal(out.ok, false);
    assert.equal(out.stopped, true);
    assert.equal(out.reason, "time_limit");
    assert.equal(cancelled, true);
  });

  await t("Stop button (stopRun) aborts an in-flight research agent and blocks duplicate concurrent runs", async () => {
    let cancelled = false;
    let runId = null;
    const p = agent.run({
      userId: u1,
      topic: "Interruptible research",
      maxSteps: 3,
      quoteCredits: 4,
      aiComplete: async () => ({ text: JSON.stringify(["step 1", "step 2"]) }),
      searchFn: async (q, { signal }) => {
        await new Promise((res, rej) => {
          const id = setTimeout(res, 2000);
          signal?.addEventListener("abort", () => { clearTimeout(id); rej(Object.assign(new Error("aborted"), { name: "AbortError" })); }, { once: true });
        });
        return { results: [], text: "" };
      },
      aiStream: async () => ({ text: "never reached" }),
      cancelCharge: async () => { cancelled = true; },
      onEvent: ev => { if (ev.runId) runId = ev.runId; }
    });

    await new Promise(r => setTimeout(r, 40));
    assert.ok(runId);
    // Second concurrent run for same user must be refused with 409.
    await assert.rejects(() => agent.run({ userId: u1, topic: "Concurrent run" }), e => e.status === 409);
    // Another user cannot stop u1's run.
    assert.throws(() => agent.stopRun(u2, runId), e => e.status === 404);

    const stopRes = agent.stopRun(u1, runId);
    assert.equal(stopRes.ok, true);
    const out = await p;
    assert.equal(out.stopped, true);
    assert.equal(out.reason, "user_stop");
    assert.equal(cancelled, true);
  });

  await db.close();
  done("research-agent");
})();
