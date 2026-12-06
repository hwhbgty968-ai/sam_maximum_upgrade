// Background jobs let the database sleep when no one is using Ezer, without missing anything that's due.
const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("idle");
const idle = require(repo + "/lib/idle.js");
const { db, init } = require(repo + "/lib/db.js");
const S = require(repo + "/lib/schedules.js"), U = require(repo + "/lib/self-upgrade.js");
const MIN = 60000;
(async () => {
  await init();
  const start = Date.now();
  await t("tidying runs while people are here and stops after 10 quiet minutes", async () => {
    let runs = 0; const job = idle.whenBusy(async () => { runs++; });
    idle.touch(start); assert.equal(await job(start + MIN), true); assert.equal(await job(start + 11 * MIN), false);
    idle.touch(start + 12 * MIN); assert.equal(await job(start + 13 * MIN), true); assert.equal(runs, 2);
  });
  await t("a job that is waiting for a time still runs then, even when quiet", async () => {
    let runs = 0; const due = start + 60 * MIN, job = idle.whenNeeded(async () => { runs++; }, async () => now => runs < 3 && now >= due);
    idle.touch(start); await job(start + MIN);
    assert.equal(await job(start + 20 * MIN), false); assert.equal(await job(due), true); assert.equal(runs, 2);
  });
  await t("it looks again after the last visit before it trusts what it saw", async () => {
    let runs = 0; const job = idle.whenNeeded(async () => { runs++; }, async () => () => false);
    await job(start); idle.touch(start + MIN);
    assert.equal(await job(start + 30 * MIN), true); assert.equal(await job(start + 31 * MIN), false);
  });
  await t("scheduled tasks and Autopilot report whether anything is waiting", async () => {
    assert.equal(await S.nextDue(), null); assert.equal(await U.hasBackgroundWork(), false);
    await U.setAutopilot({ enabled: true }); assert.equal(await U.hasBackgroundWork(), true);
  });
  await t("the list of upgrades downloads a proposal again only when it has changed", async () => {
    const uid = await db.insert("INSERT INTO users(username,password_hash) VALUES(?,?)", "maker", "h");
    const id = await db.insert("INSERT INTO self_upgrades(user_id, request, status, payload) VALUES(?,?,?,?)", uid, "tidy", "ready", JSON.stringify({ title: "one" }));
    const first = (await U.list(uid))[0]; first.payload.title = "scribbled on";
    assert.equal((await U.list(uid))[0].payload.title, "one");
    await db.run("UPDATE self_upgrades SET payload=?, status=? WHERE id=?", JSON.stringify({ title: "two" }), "merged", id);
    const after = (await U.list(uid))[0]; assert.equal(after.payload.title, "two"); assert.equal(after.status, "merged");
    await db.run("DELETE FROM self_upgrades WHERE id=?", id); assert.deepEqual(await U.list(uid), []);
  });
  done("idle");
  process.exit(process.exitCode || 0);
})();
