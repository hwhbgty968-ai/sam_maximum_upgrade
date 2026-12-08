const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("upgrades");
process.env.SESSION_SECRET = "x".repeat(40);
process.env.UPGRADE_AGENT = "off"; // these tests script one-shot model replies
const { db, init } = require(repo + "/lib/db.js");
const up = require(repo + "/lib/self-upgrade.js");

(async () => {
  await init();
  await t("Sam can read source files but never secrets, databases, node_modules or paths outside the repo", () => {
    const files = up.listFiles().map(f => f.path);
    assert.ok(files.includes("server.js") && files.includes("lib/ai.js") && files.includes("public/index.html"));
    assert.ok(!files.some(f => /\.env|node_modules|\.sqlite|package-lock|^\.git\//.test(f)), files.filter(f => /\.env|sqlite/.test(f)).join());
    for (const bad of ["../etc/passwd", ".env", "sam.sqlite", "node_modules/express/index.js", "/etc/hosts", "lib/../../x.js", ".git/config"]) assert.equal(up.readFile(bad), null, bad);
    assert.match(up.readFile("server.js"), /express/);
  });

  await t("edits must match exactly once; new files allowed; blocked paths refused", () => {
    const src = { "a.js": "const x = 1;\nconst y = 2;\n", "b.js": "dup\ndup\n" };
    const get = p => src[p] ?? null;
    const out = up.applyEdits(get, [{ path: "a.js", search: "const y = 2;", replace: "const y = 3;" }, { path: "lib/new.js", create: true, content: "module.exports = 1;\n" }]);
    assert.equal(out["a.js"].after, "const x = 1;\nconst y = 3;\n");
    assert.equal(out["lib/new.js"].after, "module.exports = 1;\n");
    assert.throws(() => up.applyEdits(get, [{ path: "a.js", search: "nope", replace: "" }]), /wasn't found/);
    assert.throws(() => up.applyEdits(get, [{ path: "b.js", search: "dup", replace: "x" }]), /more than once/);
    assert.throws(() => up.applyEdits(get, [{ path: ".env", search: "a", replace: "b" }]), /isn't a file Sam may change/);
    assert.throws(() => up.applyEdits(get, [{ path: "../x.js", create: true, content: "" }]), /isn't a file/);
  });

  await t("syntax check catches broken JavaScript and JSON", () => {
    assert.deepEqual(up.checkSyntax({ "ok.js": { after: "const a = 1;" }, "ok.json": { after: "{\"a\":1}" } }), []);
    const bad = up.checkSyntax({ "bad.js": { after: "const = ;" }, "bad.json": { after: "{a:" } });
    assert.equal(bad.length, 2);
    assert.match(bad[0], /bad\.js/);
  });

  await t("Autopilot is off by default; security files always wait for the Creator", async () => {
    assert.equal((await up.autopilot()).enabled, false);
    const a = await up.setAutopilot({ enabled: true, dailyLimit: 99 });
    assert.deepEqual([a.enabled, a.dailyLimit], [true, 50]);
    await up.setAutopilot({ enabled: false });
    assert.equal(up.touchesProtected({ payload: { edits: [{ path: "lib/roles.js", search: "a", replace: "b" }] } }), true);
    assert.equal(up.touchesProtected({ payload: { edits: [{ path: "server.js", search: "requireOwner", replace: "x" }] } }), true);
    assert.equal(up.touchesProtected({ payload: { edits: [{ path: "public/index.html", search: "a", replace: "b" }] } }), false);
  });

  await t("big or vague upgrades are held for the Creator; small specific ones may auto-proceed", () => {
    const ed = n => Array.from({ length: n }, (_, i) => ({ path: "lib/f" + i + ".js", search: "a", replace: "b" }));
    assert.equal(up.autoRisk({ request: "fix the typo on the pricing page", payload: { edits: ed(1) } }), null);
    assert.match(up.autoRisk({ request: "x", payload: { edits: ed(11) } }), /11 files/);
    assert.match(up.autoRisk({ request: "x", payload: { edits: [{ path: "server.js", search: "a\n".repeat(300), replace: "b" }] } }), /deletes about/);
    assert.match(up.autoRisk({ request: "x", payload: { edits: [{ path: "a.js", create: true, content: "x\n".repeat(700) }] } }), /lines/);
    for (const r of ["upgrade Ezer v1 as best as possible", "refactor server.js into routes", "rewrite the app", "modularize the core"]) assert.match(up.autoRisk({ request: r, payload: { edits: ed(1) } }) || "", /broad/, r);
  });

  await t("Sam never reads, edits, applies or merges the games Arcade, whatever auto mode is on", async () => {
    assert.equal(up.safePath("public/games/kerb.html"), null);
    assert.equal(up.safePath("/public/games/LOCK.json"), null);
    assert.equal(up.safePath("ARCADE_RULES.md"), null);
    assert.ok(!up.listFiles().some(f => /^public\/games\//.test(f.path) || f.path === "ARCADE_RULES.md"));
    assert.throws(() => up.applyEdits(() => "x", [{ path: "public/games/kerb.html", search: "x", replace: "y" }]), /isn't a file Sam may change/);
    assert.equal(up.touchesArcade({ payload: { edits: [{ path: "public/games/arcade.json" }] } }), true);
    assert.equal(up.touchesArcade({ payload: { edits: [{ path: "public/index.html" }] } }), false);
    assert.ok(up.safePath("public/index.html"));
  });

  await t("the whole Arcade is protected: its backend, admin page, and any shared-file edit that mentions it", async () => {
    assert.equal(up.safePath("lib/arcade-scores.js"), null);
    assert.equal(up.safePath("public/arcade-admin.html"), null);
    assert.ok(up.safePath("lib/accounts.js"));
    const src = { "server.js": 'app.get("/api/arcade/scores", a);\napp.get("/api/ok", b);', "public/index.html": '<button data-tab="arcade">Arcade</button>\n<p>hi</p>' };
    assert.throws(() => up.applyEdits(r => src[r], [{ path: "server.js", search: 'app.get("/api/arcade/scores", a);', replace: "x" }]), /games Arcade/);
    assert.throws(() => up.applyEdits(r => src[r], [{ path: "public/index.html", search: "<p>hi</p>", replace: "<p>Arcade</p>" }]), /games Arcade/);
    assert.ok(up.applyEdits(r => src[r], [{ path: "server.js", search: 'app.get("/api/ok", b);', replace: 'app.get("/api/ok", c);' }])["server.js"]);
    assert.equal(up.touchesArcade({ payload: { edits: [{ path: "lib/arcade-shop.js" }] } }), true);
    assert.equal(up.touchesArcade({ payload: { edits: [{ path: "server.js", search: "/api/arcade/x", replace: "y" }] } }), true);
  });

  await t("Sam can see the live service state and its error logs, with keys hidden", async () => {
    const env = { k: process.env.RENDER_API_KEY, s: process.env.RENDER_SERVICE_ID };
    process.env.RENDER_API_KEY = "rnd_test"; process.env.RENDER_SERVICE_ID = "srv-1";
    const seen = [];
    up._setFetch(async url => { seen.push(String(url)); const ok = o => ({ ok: true, status: 200, json: async () => o });
      if (/\/logs\?/.test(url)) return ok({ logs: [{ timestamp: "2026-12-08T09:56:52.385Z", message: "anthropic: API key rejected sk-ant-abcdefgh12345678 Authorization: Bearer abcdef123456" }] });
      if (/\/deploys/.test(url)) return ok([]);
      return ok({ suspended: "suspended", suspenders: ["billing"], ownerId: "tea-1" }); });
    try {
      const v = await up.renderLive();
      assert.equal(v.suspended, "suspended"); assert.deepEqual(v.suspenders, ["billing"]);
      assert.equal(v.logs.length, 1); assert.ok(!/sk-ant|abcdef123456/.test(v.logs[0])); assert.match(v.logs[0], /API key rejected/);
      const q = seen.find(u => /\/logs\?/.test(u)); assert.ok(/ownerId=tea-1/.test(q) && /level=error/.test(q) && !/key=rnd/.test(q));
      assert.match(await up.diagnostics(), /SUSPENDED \(billing\)/);
    } finally { up._setFetch((...a) => fetch(...a)); for (const [k, v] of [["RENDER_API_KEY", env.k], ["RENDER_SERVICE_ID", env.s]]) v === undefined ? delete process.env[k] : (process.env[k] = v); }
  });

  await t("diagnostics give Sam recent errors and health without secrets", async () => {
    await db.run("INSERT INTO error_log(route, message) VALUES('/api/x', 'boom happened')");
    const d = await up.diagnostics();
    assert.match(d, /boom happened/);
    assert.doesNotMatch(d, /SESSION_SECRET|xxxxxxxx/);
  });

  await t("HTML pages: a broken inline script is caught; JSON data scripts are skipped", () => {
    const good = { "public/x.html": { after: '<script>const a=1;</script><script type="application/json">{not js</script><script src="/a.js"></script>' } };
    assert.deepEqual(up.checkHtmlScripts(good), []);
    const bad = up.checkHtmlScripts({ "public/x.html": { after: "<p>\n</p>\n<script>function(){</script>" } });
    assert.equal(bad.length, 1); assert.match(bad[0], /script 1 \(starts line 3\)/);
  });
  await t("Sam's own test run: a change that breaks a module's tests fails; a good one passes", () => {
    assert.ok(up.testsFor("lib/appdata.js").includes("appdata"));
    const orig = require("fs").readFileSync(repo + "/lib/appdata.js", "utf8");
    const broken = up.selfTest({ "lib/appdata.js": { after: orig.replace("const MAX_ROWS = Number(process.env.APP_DATA_MAX_ROWS) || 5000", "const MAX_ROWS = 0") } });
    assert.ok(broken.problems.length, "should fail"); assert.match(broken.problems.join(" "), /appdata tests failed/);
    const fine = up.selfTest({ "lib/appdata.js": { after: orig + "\n// harmless comment\n" } });
    assert.deepEqual(fine.problems, []); assert.ok(fine.ran.includes("appdata tests"));
    const throws = up.selfTest({ "lib/appdata.js": { after: orig.replace('require("./db")', 'require("./no-such-module")') } });
    assert.match(throws.problems[0], /loading lib\/appdata.js failed/);
  });
  await t("Sam reads his failed checks and fixes his own draft before anyone sees it", async () => {
    const uid = await db.insert("INSERT INTO users(username,password_hash,plan,role) VALUES('upfix','h','free','owner')");
    const prompts = [];
    up.setAI({ routeCandidates: () => [{ model: "fake" }], complete: async ({ messages }) => {
      const u = messages.map(m => m.content).join("\n"); prompts.push(u);
      if (/Pick the files/.test(messages[0].content)) return { text: '{"files":["lib/appdata.js"]}', model: "fake" };
      const fixing = /FAILED these checks/.test(u);
      return { model: "fake", text: JSON.stringify({ title: "Tweak", summary: "s", edits: [{ path: "lib/appdata.js", search: "MAX_BYTES = 10000,", replace: fixing ? "MAX_BYTES = 10000 /* tidy */," : "MAX_BYTES = 10000 +," }] }) };
    } });
    const p = await up.start(uid, { request: "tidy a constant" });
    let r; for (let i = 0; i < 300; i++) { r = await up.get(uid, p.id); if (r.status !== "working") break; await new Promise(z => setTimeout(z, 100)); }
    assert.equal(r.status, "ready", JSON.stringify(r.payload.error || r.payload.log?.slice(-3)));
    assert.ok(prompts.some(x => /FAILED these checks/.test(x) && /appdata\.js/.test(x)));
    assert.ok(r.payload.log.some(l => /Round 1:/.test(l.text)) && r.payload.log.some(l => /test run passed/.test(l.text)));
  });
  await t("big files: Sam gets an outline plus exact excerpts around what the request mentions", () => {
    const big = Array.from({ length: 6000 }, (_, i) => i === 4200 ? '<button id="guideBtn">Guide</button>' : i === 100 ? "function showSection(name){" : `<div class="filler">line ${i} lorem</div>`).join("\n");
    const ex = up.excerpt(big, "Add a Guide button to the top bar (guideBtn)", 30000);
    assert.ok(ex.text.length <= 30000); assert.match(ex.text, /OUTLINE/); assert.match(ex.text, /101: function showSection/);
    assert.ok(ex.text.includes('<button id="guideBtn">Guide</button>')); assert.ok(ex.shown.some(r => { const [a, b] = r.split("-").map(Number); return a <= 4201 && b >= 4201; }));
    const idx = require("fs").readFileSync(repo + "/public/index.html", "utf8"); assert.ok(idx.length > 160000);
    const e2 = up.excerpt(idx, "make the Guide button in the top bar bigger", 120000); assert.ok(e2.text.includes('id="guideBtn"') && e2.text.length <= 120000);
  });
  await t("Plan first: Sam shows a plan without editing, the Creator builds or rejects it, and a rejection is remembered", async () => {
    const uid = await db.insert("INSERT INTO users(username,password_hash,plan,role) VALUES('upplan','h','free','owner')");
    let step = 0, edited = false;
    up.setAI({ routeCandidates: () => [{ model: "fake" }], complete: async ({ messages }) => {
      if (/planning a change/.test(messages[0].content)) {
        const acts = [{ action: "search", query: "MAX_BYTES" }, { action: "finish", title: "Raise limit", summary: "Change MAX_BYTES", steps: ["Edit lib/appdata.js"], files: ["lib/appdata.js"], risks: ["none"], tests: ["appdata tests"], questions: ["Is 20000 ok?"] }];
        return { text: JSON.stringify(acts[Math.min(step++, 1)]), model: "fake" };
      }
      edited = true; return { text: '{"files":["lib/appdata.js"]}', model: "fake" };
    } });
    const wait = async id => { let r; for (let i = 0; i < 200; i++) { r = await up.get(uid, id); if (r.status !== "working") break; await new Promise(z => setTimeout(z, 50)); } return r; };
    const pl = await wait((await up.start(uid, { request: "raise the byte limit", kind: "plan" })).id);
    assert.equal(pl.status, "planned"); assert.deepEqual(pl.payload.files, ["lib/appdata.js"]); assert.deepEqual(pl.payload.questions, ["Is 20000 ok?"]);
    assert.deepEqual(pl.payload.edits, []); assert.equal(edited, false, "planning never drafts code");
    const built = await up.build(uid, pl.id);
    assert.equal(built.status, "working"); assert.match(built.instructions, /Build exactly this approved plan/);
    assert.equal((await up.get(uid, pl.id)).status, "closed");
    await assert.rejects(() => up.build(uid, pl.id), /Only a plan can be built/);
    const pl2 = await wait((await up.start(uid, { request: "do something else", kind: "plan" })).id);
    await up.reject(uid, pl2.id);
    assert.ok((await up.lessons()).some(l => /rejected the plan/.test(l.text)), "the rejection became a lesson");
  });
  done("upgrades");
  await db.close();
})();
