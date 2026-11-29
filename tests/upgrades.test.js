const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("upgrades");
process.env.SESSION_SECRET = "x".repeat(40);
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

  await t("diagnostics give Sam recent errors and health without secrets", async () => {
    await db.run("INSERT INTO error_log(route, message) VALUES('/api/x', 'boom happened')");
    const d = await up.diagnostics();
    assert.match(d, /boom happened/);
    assert.doesNotMatch(d, /SESSION_SECRET|xxxxxxxx/);
  });

  done("upgrades");
  await db.close();
})();
