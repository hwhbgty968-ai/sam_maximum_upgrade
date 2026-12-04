// The Effort picker's price preview, on the real server with a fake AI: prices follow the level, match what is
// then charged, and asking for a price costs nothing.
const assert = require("node:assert/strict");
const { spawn } = require("child_process"), path = require("path");
const repo = process.argv[2] || path.join(__dirname, "..");
const { t, done, dir } = require("./_env")("effort");
const PORT = 4100 + Math.floor(Math.random() * 400), B = `http://127.0.0.1:${PORT}`;
const env = { ...process.env, PORT: String(PORT), DATA_DIR: dir, PROVIDER_STARTUP_TEST: "0", PLUGIN_STARTUP_TEST: "0", NODE_ENV: "test", GEMINI_API_KEY: "test-key-not-real-0000" };
for (const k of ["SESSION_SECRET", "ANTHROPIC_API_KEY", "OPENAI_API_KEY", "DEEPSEEK_API_KEY", "XAI_API_KEY", "MISTRAL_API_KEY", "CREATOR_GEMINI_API_KEY", "SMTP_USER", "SMTP_PASS"]) delete env[k];
const srv = spawn(process.execPath, ["-r", path.join(__dirname, "_fake-openai-preload.js"), "server.js"], { cwd: repo, env });
let log = ""; srv.stdout.on("data", d => log += d); srv.stderr.on("data", d => log += d);
let cookie = "";
const call = async (m, u, b) => { const r = await fetch(B + u, { method: m, headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) }, body: b ? JSON.stringify(b) : undefined }); const set = r.headers.get("set-cookie"); if (set) cookie = set.split(";")[0]; const text = await r.text(); let data = text; try { data = JSON.parse(text); } catch {} return { status: r.status, data, text }; };
(async () => {
  try {
    for (let i = 0; i < 300 && !/Sam is ready/.test(log); i++) await new Promise(r => setTimeout(r, 100));
    await t("signed-out visitors can't ask for prices", async () => assert.equal((await call("POST", "/api/chat/estimate", {})).status, 401));
    await call("POST", "/api/register", { username: "effort" + Date.now().toString(36), password: "effort-password-123", age: 20 });
    let est;
    await t("each effort level has a price, and higher effort uses a stronger model", async () => {
      const before = (await call("GET", "/api/credits")).data.balance;
      const r = await call("POST", "/api/chat/estimate", { message: "hello there", mode: "chat" }); assert.equal(r.status, 200, r.text + log.slice(-600)); est = r.data;
      const e = est.efforts; assert.equal(e.fast.credits, 1); assert.equal(e.balanced.credits, 5);
      assert.equal(e.deep.locked, true, "High is locked on Free"); assert.equal(e.deep.tier, "balanced"); assert.equal(e.deep.credits, e.balanced.credits);
      assert.equal((await call("GET", "/api/credits")).data.balance, before, "previewing is free");
    });
    await t("the charge matches the previewed price", async () => {
      for (const speed of ["fast", "balanced", "deep"]) {
        const r = await call("POST", "/api/chat", { message: "hello there", mode: "chat", model: "auto", speed });
        const last = r.text.split("\n").filter(l => l.startsWith("data: ")).map(l => JSON.parse(l.slice(6))).find(x => x.done);
        assert.ok(last, r.text.slice(0, 400)); assert.equal(last.credits.charged, est.efforts[speed].credits, speed);
      }
    });
    await t("a picked model keeps one price at every effort; pictures add the picture charge", async () => {
      const fixed = (await call("POST", "/api/chat/estimate", { message: "hi", model: "gemini:gemini-3.5-flash" })).data.efforts;
      assert.deepEqual([...new Set(Object.values(fixed).map(x => x.credits))], [5]);
      const pic = (await call("POST", "/api/chat/estimate", { message: "what is this", image: true })).data.efforts;
      assert.equal(pic.auto.credits, 7); assert.equal(pic.fast.credits, 3);
    });
    await t("asking for High on Free says so; on Premium it is open and uses a stronger model", async () => {
      const free = await call("POST", "/api/chat", { message: "hello there", mode: "chat", model: "auto", speed: "deep" });
      assert.match(free.text, /High effort is on Premium and Max, so Sam used Medium/);
      const { db, init } = require(repo + "/lib/db.js"); await init();
      await db.run("UPDATE users SET plan='premium'");
      const e = (await call("POST", "/api/chat/estimate", { message: "hello there", mode: "chat" })).data.efforts;
      assert.ok(!e.deep.locked); assert.equal(e.deep.tier, "deep"); assert.ok(e.deep.credits > e.balanced.credits);
    });
  } finally { srv.kill(); }
  done("effort.js");
  process.exit(process.exitCode || 0);
})().catch(e => { console.error(e, log.slice(-800)); srv.kill(); process.exit(1); });
