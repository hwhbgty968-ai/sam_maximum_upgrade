// Zorple's Ezer answer on the real server with a fake AI and a fake Brave: members only, free, streamed and capped, with the member's look.
const assert = require("node:assert/strict");
const { spawn } = require("child_process"), path = require("path");
const repo = process.argv[2] || path.join(__dirname, "..");
const { t, done, dir } = require("./_env")("zorple-server");
const PORT = 4600 + Math.floor(Math.random() * 300), B = `http://127.0.0.1:${PORT}`;
const env = { ...process.env, PORT: String(PORT), DATA_DIR: dir, PROVIDER_STARTUP_TEST: "0", PLUGIN_STARTUP_TEST: "0", NODE_ENV: "test", GEMINI_API_KEY: "test-key-not-real-0000", BRAVE_SEARCH_API_KEY: "test-key-not-real", ZORPLE_ANSWERS_PER_DAY: "3" };
for (const k of ["SESSION_SECRET", "ANTHROPIC_API_KEY", "OPENAI_API_KEY", "DEEPSEEK_API_KEY", "XAI_API_KEY", "MISTRAL_API_KEY", "CREATOR_GEMINI_API_KEY", "SMTP_USER", "SMTP_PASS"]) delete env[k];
const srv = spawn(process.execPath, ["-r", path.join(__dirname, "_fake-openai-preload.js"), "-r", path.join(__dirname, "_fake-brave-preload.js"), "server.js"], { cwd: repo, env });
let log = ""; srv.stdout.on("data", d => log += d); srv.stderr.on("data", d => log += d);
let cookie = "";
const call = async (m, u, b) => { const r = await fetch(B + u, { method: m, headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) }, body: b ? JSON.stringify(b) : undefined }); const set = r.headers.get("set-cookie"); if (set) cookie = set.split(";")[0]; const text = await r.text(); let data = null; try { data = JSON.parse(text); } catch {} return { status: r.status, text, data }; };
const find = async q => (await call("GET", "/api/zorple/search?q=" + q)).data.id;
(async () => {
  try {
    for (let i = 0; i < 300 && !/Sam is ready/.test(log); i++) await new Promise(r => setTimeout(r, 100));
    await t("visitors without a login can't use Zorple", async () => {
      for (const [m, u] of [["GET", "/api/zorple/search?q=chain"], ["GET", "/api/zorple/me"], ["GET", "/api/zorple/page?u=https://example.com/&k=x"], ["POST", "/api/zorple/answer"], ["GET", "/api/zorple/library"], ["PUT", "/api/zorple/links"], ["POST", "/api/zorple/saved"], ["DELETE", "/api/zorple/saved"], ["PUT", "/api/zorple/prefs"], ["GET", "/api/zorple/weather?place=Elgin"], ["POST", "/api/zorple/summary"]]) assert.equal((await call(m, u)).status, 401, u);
    });
    await call("POST", "/api/register", { username: "zorp" + Date.now().toString(36), password: "zorple-password-123", age: 20 });
    const first = await find("chain");
    await t("a member's name and Ezer look come through", async () => {
      assert.equal((await call("PUT", "/api/settings", { theme: "light", customColors: { accent: "#ff8800" } })).status, 200);
      const me = (await call("GET", "/api/zorple/me")).data; assert.ok(me.name); assert.equal(me.avatar, "");
      assert.equal(me.look.theme, "light"); assert.equal(me.look.colors.accent, "#ff8800"); assert.equal(me.look.skin, "midnight");
    });
    await t("a member gets a streamed answer without spending credits", async () => {
      const before = (await call("GET", "/api/credits")).data.balance;
      const r = await call("POST", "/api/zorple/answer", { id: first }); assert.equal(r.status, 200, r.text + log.slice(-600));
      assert.match(r.text, /"delta":"ok from /); assert.match(r.text, /"done":true/);
      assert.equal((await call("GET", "/api/credits")).data.balance, before);
    });
    await t("saved pages and quick links stay with the account and go into its export", async () => {
      assert.equal((await call("POST", "/api/zorple/saved", { url: "https://example.com/chain", title: "Chain" })).status, 200);
      assert.equal((await call("PUT", "/api/zorple/links", { links: [{ url: "https://sky.com", title: "Sky" }] })).status, 200);
      const lib = (await call("GET", "/api/zorple/library")).data; assert.equal(lib.saved[0].title, "Chain"); assert.equal(lib.links[0].title, "Sky");
      assert.equal((await call("GET", "/api/account/export")).data.zorple.saved.length, 1);
      assert.equal((await call("DELETE", "/api/zorple/saved", { url: "https://example.com/chain" })).data.saved.length, 0);
    });
    await t("a sum is answered without a web search, and settings are kept", async () => {
      const sum = (await call("GET", "/api/zorple/search?q=6*7")).data; assert.equal(sum.instant.text, "6*7 = 42"); assert.equal(sum.id, null);
      assert.ok((await call("GET", "/api/zorple/search?q=6*7&web=1")).data.id);
      assert.equal((await call("PUT", "/api/zorple/prefs", { hidden: ["example.com"] })).status, 200);
      assert.equal((await call("GET", "/api/zorple/search?q=hidden")).data.results.length, 0);
      assert.equal((await call("PUT", "/api/zorple/prefs", { hidden: [] })).status, 200);
      assert.equal((await call("POST", "/api/zorple/summary", { u: "https://example.com/x", k: "made-up" })).status, 403);
    });
    await t("asking again reuses the answer; new ones stop at the daily cap", async () => {
      assert.match((await call("POST", "/api/zorple/answer", { id: first })).text, /"done":true/);
      assert.equal((await call("POST", "/api/zorple/answer", { id: await find("two") })).status, 200);
      assert.match((await call("POST", "/api/zorple/answer", { id: first, follow: "How long does it take?", history: [{ q: "chain", a: "Oil it." }] })).text, /"done":true/);
      const r = await call("POST", "/api/zorple/answer", { id: await find("three") }); assert.equal(r.status, 429); assert.match(r.data.error, /tomorrow/);
    });
    await t("the admin dashboard shows Zorple's totals and its settings take effect", async () => {
      assert.equal((await call("GET", "/api/admin/zorple")).status, 403);
      const member = cookie; cookie = "";
      await call("POST", "/api/register", { username: "zadm" + Date.now().toString(36), password: "zorple-password-123", age: 30 });
      const Sqlite = require(require.resolve("better-sqlite3", { paths: [repo] })), file = new Sqlite(path.join(dir, "sam.sqlite"));
      file.prepare("UPDATE users SET role='owner' WHERE id=(SELECT MAX(id) FROM users)").run(); file.close();
      let d = (await call("GET", "/api/admin/zorple")).data;
      assert.ok(d.today.web >= 3, JSON.stringify(d.today)); assert.ok(d.today.answers >= 1); assert.ok(d.month.used >= 3); assert.equal(d.library.members, 1);
      assert.ok(!JSON.stringify(d).includes("chain"), "totals only, never what was searched");
      assert.equal((await call("PUT", "/api/admin/zorple/limits", { limits: { monthlySearches: -1 } })).status, 400);
      d = (await call("PUT", "/api/admin/zorple/limits", { limits: { answersPerDay: "7" } })).data;
      assert.equal(d.config.limits.find(l => l.name === "answersPerDay").value, 7);
      assert.equal((await call("PUT", "/api/admin/zorple/sites", { blocked: "not a site!" })).status, 400);
      d = (await call("PUT", "/api/admin/zorple/sites", { blocked: "https://www.Example.com/page", trusted: "" })).data;
      assert.deepEqual(d.config.blocked, ["example.com"]);
      assert.equal((await call("GET", "/api/zorple/search?q=again")).data.results.length, 0, "a blocked site disappears from results");
      assert.ok((await call("GET", "/api/admin/overview")).data.zorple.today.web >= 4);
      cookie = member;
      assert.equal((await call("PUT", "/api/admin/zorple/limits", { limits: {} })).status, 403);
    });
  } finally { srv.kill(); }
  done("zorple-server");
  process.exit(process.exitCode || 0);
})();
