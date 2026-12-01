const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("insights");
const { db, init } = require(repo + "/lib/db.js");
const admin = require(repo + "/lib/admin.js");
(async () => {
  await init();
  const a = await db.insert("INSERT INTO users(username,password_hash,role,plan) VALUES(?,?,?,?)", "ann", "h", "user", "free");
  const b = await db.insert("INSERT INTO users(username,password_hash,role,plan) VALUES(?,?,?,?)", "bob", "h", "user", "premium");
  await t("a heartbeat adds seconds for today", async () => {
    assert.equal(await admin.heartbeat(a, 30), true);
    const r = await db.get("SELECT n FROM daily_usage WHERE user_id=? AND tool='time_s'", a); assert.equal(Number(r.n), 30);
  });
  await t("a second heartbeat straight after is refused, so time can't be inflated", async () => {
    assert.equal(await admin.heartbeat(a, 60), false);
    const r = await db.get("SELECT n FROM daily_usage WHERE user_id=? AND tool='time_s'", a); assert.equal(Number(r.n), 30);
  });
  await t("one heartbeat is capped at 60 seconds and floored at 1", async () => {
    await admin.heartbeat(b, 100000);
    assert.equal(Number((await db.get("SELECT n FROM daily_usage WHERE user_id=? AND tool='time_s'", b)).n), 60);
  });
  await t("insights counts members, active members, time and paying members", async () => {
    const i = await admin.insights();
    assert.equal(i.users.total, 2); assert.equal(i.users.paying, 1); assert.equal(i.active.dau, 2);
    assert.equal(i.series.length, 30); assert.ok(i.time.hoursToday > 0); assert.equal(i.top[0].username, "bob");
  });
  await t("insights never fails on an empty site", async () => {
    await db.run("DELETE FROM daily_usage"); const i = await admin.insights();
    assert.equal(i.active.mau, 0); assert.equal(i.retention30d.percent, null); assert.equal(i.aiCostPerActiveUserUsd, null);
  });
  done("insights");
})();
