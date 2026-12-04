// Sam Upgrades, maxed: code search, lessons from failures, the second-opinion review, and the admin testing gate
// (staging branch → Approve for live), against a fake GitHub API.
const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("sammax");
process.env.SESSION_SECRET = "x".repeat(40); process.env.UPGRADE_MAX_ATTEMPTS = "1"; process.env.KEEP_WORKING_GAP_MS = "600000";
const { db, init } = require(repo + "/lib/db.js");
const up = require(repo + "/lib/self-upgrade.js");
(async () => {
  await init();
  const uid = await db.insert("INSERT INTO users(username,password_hash,plan,role) VALUES('maxer','h','free','owner')");
  const waitDone = async id => { let r; for (let i = 0; i < 400; i++) { r = await up.get(uid, id); if (r.status !== "working") break; await new Promise(z => setTimeout(z, 100)); } return r; };
  await t("code search finds the files that contain what the request talks about", () => {
    const all = [{ path: "lib/appdata.js", size: 1 }, { path: "lib/stocks.js", size: 1 }, { path: "README.md", size: 1 }];
    const hits = up.searchRepo("change publicWrite for visitor collections in appdata", all);
    assert.equal(hits[0].path, "lib/appdata.js"); assert.ok(hits[0].seen.length > 0);
  });
  await t("second review: a blocking problem goes back into Sam's fix loop before anyone sees it", async () => {
    let reviews = 0;
    up.setAI({ routeCandidates: () => [{ model: "fake" }], complete: async ({ messages }) => {
      const sys = String(messages[0].content), u = messages.map(m => m.content).join("\n");
      if (/Pick the files/.test(sys)) return { model: "fake", text: '{"files":["lib/appdata.js"]}' };
      if (/strict senior engineer/.test(sys)) { reviews++; return { model: "fake", text: reviews === 1 ? '{"blocking":true,"problems":["MAX_BYTES comment is missing a unit"]}' : '{"blocking":false,"problems":[]}' }; }
      const fixed = /Review: MAX_BYTES/.test(u);
      return { model: "fake", text: JSON.stringify({ title: "Tidy", summary: "s", edits: [{ path: "lib/appdata.js", search: "MAX_BYTES = 10000,", replace: fixed ? "MAX_BYTES = 10000 /* bytes */," : "MAX_BYTES = 10000 /* x */," }] }) };
    } });
    const r = await waitDone((await up.start(uid, { request: "document MAX_BYTES" })).id);
    assert.equal(r.status, "ready", JSON.stringify(r.payload.error)); assert.equal(reviews, 2);
    assert.ok(r.payload.log.some(l => /second review found problems/.test(l.text))); assert.ok(r.payload.edits[0].replace.includes("bytes"));
    assert.ok(r.payload.log.some(l => /Searched the code/.test(l.text)));
  });
  await t("failures become lessons Sam sees next time", async () => {
    const seen = [];
    up.setAI({ routeCandidates: () => [{ model: "fake" }], complete: async ({ messages }) => {
      const sys = String(messages[0].content), u = messages.map(m => m.content).join("\n"); seen.push(u);
      if (/Pick the files/.test(sys)) return { model: "fake", text: '{"files":["lib/appdata.js"]}' };
      return { model: "fake", text: JSON.stringify({ title: "Broken", summary: "s", edits: [{ path: "lib/appdata.js", search: "MAX_BYTES = 10000,", replace: "MAX_BYTES = 10000 +," }] }) };
    } });
    const r = await waitDone((await up.start(uid, { request: "break the byte limit" })).id);
    assert.ok(["failed", "retried"].includes(r.status));
    const l = await up.lessons(); assert.ok(l.some(x => /break the byte limit/.test(x.text)), JSON.stringify(l));
    seen.length = 0; await waitDone((await up.start(uid, { request: "another change" })).id);
    assert.ok(seen.some(u => /Lessons from your own past failed upgrades/.test(u) && /break the byte limit/.test(u)));
  });
  await t("admin testing: staging branch, Sam's PRs go to staging, Approve for live merges once tests pass, Throw away resets", async () => {
    process.env.GITHUB_TOKEN = "ghp_fake"; const calls = []; let checks = "pending", stagingSha = null, prOpen = false, merged = false;
    let stagingUp = false;
    up._setFetch(async (url, o = {}) => {
      // the test site itself (the live smoke check before go-live)
      if (/^https:\/\/ezer-staging\.onrender\.com/.test(url)) return { ok: stagingUp, status: stagingUp ? 200 : 502, text: async () => "<html><script>1</script></html>" };
      const m = (o.method || "GET"), path = url.replace(/^https:\/\/api\.github\.com\/repos\/[^/]+\/[^/]+/, ""), body = o.body ? JSON.parse(o.body) : null; calls.push(`${m} ${path}`);
      const j = (d, s = 200) => ({ ok: s < 400, status: s, json: async () => d });
      if (m === "GET" && path === "/git/ref/heads/main") return j({ object: { sha: "main1" } });
      if (m === "GET" && path === "/git/ref/heads/staging") return stagingSha ? j({ object: { sha: stagingSha } }) : j({ message: "Not Found" }, 404);
      if (m === "POST" && path === "/git/refs" && body.ref === "refs/heads/staging") { stagingSha = body.sha; return j({}, 201); }
      if (m === "POST" && path === "/merges") return j({}, 204);
      if (m === "GET" && path.startsWith("/compare/main...staging")) return j({ ahead_by: 2, commits: [{ sha: "aaaaaaa1", commit: { message: "Sam upgrade: A", author: {} } }, { sha: "bbbbbbb2", commit: { message: "Sam upgrade: B", author: {} } }], files: [{ filename: "public/index.html", status: "modified", additions: 3, deletions: 1 }] });
      if (m === "GET" && path.startsWith("/pulls?")) return j(prOpen ? [{ number: 99, html_url: "https://gh/pr/99", head: { sha: "st1" } }] : []);
      if (m === "POST" && path === "/pulls") { prOpen = true; assert.equal(body.head, "staging"); assert.equal(body.base, "main"); return j({ number: 99, html_url: "https://gh/pr/99", state: "open", head: { sha: "st1" } }, 201); }
      if (m === "GET" && path === "/pulls/99") return j({ number: 99, state: merged ? "closed" : "open", merged, html_url: "https://gh/pr/99", head: { sha: "st1" } });
      if (m === "GET" && path === "/commits/st1/check-runs") return j({ check_runs: [{ status: checks === "pending" ? "in_progress" : "completed", conclusion: checks === "pass" ? "success" : null }] });
      if (m === "PUT" && path === "/pulls/99/merge") { merged = true; prOpen = false; return j({ merged: true }); }
      if (m === "PATCH" && path === "/git/refs/heads/staging") { assert.equal(body.force, true); stagingSha = body.sha; return j({}); }
      return j({ message: "unexpected " + m + " " + path }, 500);
    });
    assert.equal(await up.targetBase(), "main");
    const cfg = await up.setTesting({ enabled: true, stagingUrl: "https://ezer-staging.onrender.com/" });
    assert.equal(cfg.stagingUrl, "https://ezer-staging.onrender.com"); assert.equal(stagingSha, "main1", "staging made from main");
    assert.equal(await up.targetBase(), "staging");
    await assert.rejects(up.setTesting({ stagingUrl: "javascript:alert(1)" }), /https/);
    const st = await up.testingStatus(); assert.equal(st.ahead, 2); assert.equal(st.changes[0].title, "Sam upgrade: B"); assert.equal(st.files[0].path, "public/index.html");
    const r1 = await up.approveTesting(uid, "Ryder"); assert.equal(r1.status, "waiting"); assert.ok(!merged, "doesn't go live before tests pass");
    checks = "pass"; const bad = await up.promoteIfReady(uid); assert.equal(bad.status, "failed"); assert.match(bad.message, /test site failed/); assert.ok(!merged, "a broken test site blocks go-live");
    stagingUp = true; const r2 = await up.promoteIfReady(uid); assert.equal(r2.status, "live"); assert.ok(merged);
    await up.discardTesting(); assert.equal(stagingSha, "main1");
    await up.setTesting({ enabled: false }); assert.equal(await up.targetBase(), "main");
  });
  done("sammax");
  await new Promise(r => setTimeout(r, 500)); await db.close(); process.exit(process.exitCode || 0);
})();
