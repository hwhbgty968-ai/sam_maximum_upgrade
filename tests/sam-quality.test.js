// Quality, accuracy, routing, context, search, and continuation tests for Sam. Runs on SQLite & Postgres.
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const repo = process.argv[2] || path.join(__dirname, "..");
const { t, done } = require("./_env")("samq");

(async () => {
  const { db, init } = require(repo + "/lib/db.js");
  const ai = require(repo + "/lib/ai.js");
  const chats = require(repo + "/lib/chats.js");
  const context = require(repo + "/lib/context.js");
  const library = require(repo + "/lib/library.js");
  const credits = require(repo + "/lib/credits.js");
  const limits = require(repo + "/lib/limits.js");
  const kit = require(repo + "/lib/eval-kit.js");
  await init();

  await t("eval kit has 55 questions across all 6 categories and valid seating checker", () => {
    assert.ok(kit.FULL_SUITE.length >= 50, `expected >=50 prompts, got ${kit.FULL_SUITE.length}`);
    const cats = new Set(kit.FULL_SUITE.map(q => q.category));
    for (const c of ["maths", "coding", "homework", "facts", "reasoning", "long"]) assert.ok(cats.has(c), `missing category ${c}`);
    assert.equal(kit.validSeatingOrder("A valid order is E, B, C, A, D."), true);
    assert.equal(kit.validSeatingOrder("Try C, A, D, B, E."), true);
    assert.equal(kit.validSeatingOrder("Invalid: A, B, C, D, E"), false);
  });

  await t("routing sends easy questions to fast, standard ones to balanced, and hard ones to deep", () => {
    const res = kit.evaluatePipeline({ ai, library, context, credits });
    assert.equal(res.tierHits.matched, res.tierHits.total, `routing misses: ${JSON.stringify(res.misses)}`);
    assert.equal(res.tierDist.fast, 10);
    assert.equal(res.tierDist.balanced, 26);
    assert.equal(res.tierDist.deep, 19);
    assert.equal(res.searchStats.tp, 4);
    assert.equal(res.searchStats.fn, 0);
    assert.equal(res.searchStats.fp, 0, "coding 'binary search' must not false-trigger web search");
  });

  await t("routing prefers verified models on the user's real keys over unverified ones", async () => {
    const fakeClient = opts => ({
      models: {
        list: async () => (async function* () {
          // OpenAI key lists only balanced/fast, NOT deep; Gemini lists all 3
          const ids = opts.baseURL ? ["gemini-3.1-flash-lite", "gemini-3.5-flash", "gemini-3.1-pro-preview"] : ["gpt-6-luna"];
          for (const id of ids) yield { id };
        })()
      },
      chat: { completions: { create: async () => ({ choices: [{ message: { content: "ok" }, finish_reason: "stop" }] }) } }
    });
    ai.init({ OPENAI_API_KEY: "sk-1111111111111111", GEMINI_API_KEY: "aaaaaaaaaaaaaaaa" }, fakeClient);
    await ai.verifyModels({ info() {}, warn() {} });
    const cands = ai.routeCandidates({ speed: "deep", task: "reasoning", message: "Prove √2 is irrational" });
    assert.equal(cands[0].provider, "gemini", "verified deep model on Gemini must beat unverified deep model on OpenAI");
  });

  await t("context: short domain terms match without false substrings, and long chats preserve topic-relevant middle turns", () => {
    const tks = context.terms("Help me optimise my SQL and C++ API in the UK");
    for (const want of ["sql", "c++", "api", "uk"]) assert.ok(tks.includes(want), `missing term ${want} in ${JSON.stringify(tks)}`);

    // Short term "ai" must NOT falsely match "said"
    const mems = [
      ...Array.from({ length: 25 }, (_, i) => ({ content: `Yesterday he said hello ${i}` })),
      { content: "Building an AI chatbot in Node" }
    ];
    const ranked = context.rankMemories(mems, "Best AI library?", 5).map(r => r.content);
    assert.ok(ranked.includes("Building an AI chatbot in Node"), "exact word 'AI' must beat 'said'");

    // Topic-relevant turn buried in the middle of a 70-turn chat (well past 6,000-char earlier cap) survives condense()
    const filler = Array.from({ length: 35 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: `Early chatter ${i}: ` + "padding ".repeat(35) }));
    const needle = { role: "user", content: "Important: our database port is 5439 and codename is Falcon." };
    const later = Array.from({ length: 34 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: `Later chatter ${i}: ` + "details ".repeat(35) }));
    const c = context.condense([...filler, needle, ...later], 24, 240, { message: "What port does Falcon use?" });
    assert.match(c.earlier, /5439/, "relevant older turn past 6,000-char cap must be preserved");
    assert.match(c.earlier, /Falcon/);

    // Oversized earlier message inside recent window gets safely trimmed without losing the newest 2 turns
    const huge = [
      { role: "user", content: "A".repeat(20000) },
      { role: "assistant", content: "Noted" },
      { role: "user", content: "B".repeat(15000) },
      { role: "assistant", content: "Latest reply" }
    ];
    const c2 = context.condense(huge, 24, 240);
    assert.ok(c2.recent[0].content.length < 13000 && c2.recent[0].content.includes("trimmed"));
    assert.equal(c2.recent[2].content.length, 15000, "newest 2 turns are never trimmed");
  });

  await t("ai.complete and ai.stream detect finish_reason === 'length' (truncated answers)", async () => {
    const truncClient = () => ({
      chat: {
        completions: {
          create: async (body) => {
            if (!body.stream) {
              return { choices: [{ message: { content: "Half finished..." }, finish_reason: "length" }], usage: { prompt_tokens: 10, completion_tokens: 900 } };
            }
            return (async function* () {
              yield { choices: [{ delta: { content: "Part 1 " }, finish_reason: null }] };
              yield { choices: [{ delta: { content: "cut off" }, finish_reason: "length" }] };
            })();
          }
        }
      }
    });
    ai.init({ GEMINI_API_KEY: "aaaaaaaaaaaaaaaa" }, truncClient);
    const cands = [{ provider: "gemini", model: "gemini-3.5-flash", tier: "balanced" }];
    const r1 = await ai.complete({ candidates: cands, messages: [{ role: "user", content: "Write a long guide" }] });
    assert.equal(r1.finishReason, "length");
    assert.equal(r1.truncated, true);

    let streamed = "";
    const r2 = await ai.stream({ candidates: cands, messages: [{ role: "user", content: "Write a long guide" }], onDelta: d => { streamed += d; } });
    assert.equal(streamed, "Part 1 cut off");
    assert.equal(r2.finishReason, "length");
    assert.equal(r2.truncated, true);
  });

  await t("chats.prepareContinue and appendAssistant continue replies atomically with strict user isolation", async () => {
    const u1 = await db.insert("INSERT INTO users(username,password_hash) VALUES(?,?)", "cont_u1", "x");
    const u2 = await db.insert("INSERT INTO users(username,password_hash) VALUES(?,?)", "cont_u2", "x");
    const cid = await chats.createConversation(u1, "chat");
    const saved = await chats.saveExchange(u1, cid, "chat", "Write a long guide", "Part 1 of the guide.", "gemini-3.5-flash", { truncated: true });

    // Other user cannot continue u1's message; user role message cannot be continued
    await assert.rejects(() => chats.prepareContinue(u2, cid, saved.assistantMessageId), e => e.status === 404);
    await assert.rejects(() => chats.prepareContinue(u1, cid, saved.userMessageId), e => e.status === 400);

    const prep = await chats.prepareContinue(u1, cid, saved.assistantMessageId);
    assert.equal(prep.existingMeta.truncated, true);

    const app = await chats.appendAssistant(u1, cid, saved.assistantMessageId, "\nPart 2 finishes cleanly.", "gemini-3.5-flash", { truncated: false });
    assert.equal(app.meta.truncated, false);
    const conv = await chats.getConversation(u1, cid);
    assert.equal(conv.messages.length, 2, "continuation appends in-place instead of creating a duplicate bubble");
    assert.equal(conv.messages[1].content, "Part 1 of the guide.\nPart 2 finishes cleanly.");
    assert.equal(conv.messages[1].meta.truncated, false);
  });

  await t("system prompt includes core accuracy/completeness rules and daily limits remain untouched", () => {
    const src = fs.readFileSync(path.join(repo, "server.js"), "utf8");
    assert.match(src, /cover every part in order/i);
    assert.match(src, /check your working/i);
    assert.match(src, /Never invent facts, numbers, quotes, papers, URLs or sources/i);
    assert.match(src, /ask one short clarifying question instead of guessing/i);
    assert.match(src, /LIMIT 500/);

    // Verify daily limits and monthly allowances were NOT modified without approval
    assert.deepEqual(limits.DEFAULT_LIMITS.free, { appbuilder: 2, images: 0, research: 2, studio: 5, council: 2, lessons: 2 });
    assert.equal(credits.DEFAULTS.plans.free.monthlyCredits, 1000);
    assert.equal(credits.DEFAULTS.plans.premium.monthlyCredits, 5000);
    assert.equal(credits.DEFAULTS.plans.max.topModelDailyMessages, 30);
  });

  await db.close();
  done("sam-quality");
})();
