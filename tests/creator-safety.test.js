// Creator safety controls, search history and memory privacy.
const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("creator-safety");
process.env.SESSION_SECRET = "x".repeat(40);
const { db, init } = require(repo + "/lib/db.js");
const up = require(repo + "/lib/self-upgrade.js");
const confirm = require(repo + "/lib/creator-confirm.js");
const history = require(repo + "/lib/search-history.js");
const library = require(repo + "/lib/library.js");

(async () => {
  await init();
  const mkUser = name => db.insert("INSERT INTO users(username, password_hash) VALUES(?, 'x')", name);
  const alice = await mkUser("hist_alice"), bob = await mkUser("hist_bob");

  await t("a password check goes stale, and only switching things on asks for it", () => {
    assert.equal(confirm.fresh({}), false);
    assert.equal(confirm.fresh({ confirmedAt: Date.now() }), true);
    assert.equal(confirm.fresh({ confirmedAt: Date.now() - 13 * 3600000 }), false);
    let passed = 0, refused = 0;
    const res = { status: () => ({ json: () => refused++ }) };
    const guard = confirm.requireFreshIf(b => b.enabled === true);
    guard({ body: { enabled: false }, session: {} }, res, () => passed++);
    guard({ body: { enabled: true }, session: {} }, res, () => passed++);
    assert.deepEqual([passed, refused], [1, 1]);
  });

  await t("emergency stop switches automation off and blocks new, applied and merged upgrades until resumed", async () => {
    await up.setKeepWorking({ enabled: true });
    await up.setAutopilot({ enabled: true });
    await up.emergencyStop("creator");
    assert.equal((await up.keepWorking()).enabled, false);
    assert.equal((await up.autopilot()).enabled, false);
    await assert.rejects(up.start(alice, { request: "change the heading" }), /Emergency stop/);
    await assert.rejects(up.apply(alice, 1), /Emergency stop/);
    await assert.rejects(up.merge(alice, 1), /Emergency stop/);
    assert.equal((await up.promoteIfReady(alice)).status, "stopped");
    await up.resume();
    assert.equal(await up.stopped(), null);
    assert.equal((await up.autopilot()).enabled, false); // resuming restarts nothing by itself
  });

  await t("rollback prepares the reverse edit as a new proposal, only for merged upgrades", async () => {
    const line = up.readFile("lib/creator-confirm.js").split("\n")[0];
    const make = (status, edits) => db.insert("INSERT INTO self_upgrades(user_id, kind, request, instructions, status, title, payload) VALUES(?,'upgrade','x','',?,'x',?)", alice, status, JSON.stringify({ edits }));
    const merged = await make("merged", [{ path: "lib/creator-confirm.js", search: "// earlier text", replace: line }]);
    const back = await up.rollback(alice, merged);
    assert.equal(back.status, "ready");
    assert.deepEqual(back.payload.edits, [{ path: "lib/creator-confirm.js", search: line, replace: "// earlier text" }]);
    await assert.rejects(up.rollback(alice, await make("ready", [])), /merged/);
    await assert.rejects(up.rollback(alice, await make("merged", [{ path: "lib/new.js", create: true, content: "1" }])), /Revert/);
    assert.equal(await up.rollback(bob, merged), null);
  });

  await t("search history is per account, capped, clearable and can be switched off", async () => {
    for (let i = 0; i < history.MAX + 3; i++) await history.add(alice, "query " + i, "News");
    await history.add(bob, "bob only", "News");
    assert.equal((await history.list(alice)).length, history.MAX);
    assert.ok(!(await history.list(alice)).some(x => x.q === "bob only"));
    await history.clear(alice);
    assert.deepEqual(await history.list(alice), []);
    assert.equal((await history.list(bob)).length, 1);
    assert.equal((await library.saveSettings(bob, { saveSearchHistory: false })).saveSearchHistory, false);
  });

  await t("every memory read and delete in the server is limited to the signed-in account", () => {
    const lines = require("fs").readFileSync(repo + "/server.js", "utf8").split("\n")
      .filter(l => /(SELECT .*FROM|DELETE FROM) .*(memories|T\.mem)/.test(l));
    assert.ok(lines.length >= 3, "memory queries found");
    for (const l of lines) assert.match(l, /user_id=\?/, l.trim());
  });

  done("creator-safety");
  await db.close();
})().catch(e => { console.error(e); process.exit(1); });
