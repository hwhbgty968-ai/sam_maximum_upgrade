const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("arcade-streak");
const { db, init } = require(repo + "/lib/db.js");
const St = require(repo + "/lib/arcade-streak.js"), G = require(repo + "/lib/arcade-gifts.js");
(async () => {
  await init();
  const mk = async n => ({ id: await db.insert("INSERT INTO users(username,password_hash,role) VALUES(?,?,?)", n, "h", "user"), username: n });
  const a = await mk("alex"), b = await mk("bo"), c = await mk("cy");
  const D = d => new Date(d + "T12:00:00Z");
  await t("first play starts a streak and pays 50", async () => {
    const r = await St.touch(a, D("2026-12-01")); assert.equal(r.streak, 1); assert.equal(r.newDay, true); assert.equal(r.reward, 50);
  });
  await t("playing again the same day pays nothing more", async () => {
    const r = await St.touch(a, D("2026-12-01")); assert.equal(r.newDay, false); assert.equal(r.reward, 0);
    assert.equal((await G.claim(a)).amount, 50);
  });
  await t("the next day extends it and pays more", async () => {
    const r = await St.touch(a, D("2026-12-02")); assert.equal(r.streak, 2); assert.equal(r.reward, 75);
    const r3 = await St.touch(a, D("2026-12-03")); assert.equal(r3.streak, 3); assert.equal(r3.reward, 100);
  });
  await t("missing a day resets to 1 but keeps the best", async () => {
    const r = await St.touch(a, D("2026-12-06")); assert.equal(r.streak, 1); assert.equal(r.best, 3); assert.equal(r.reward, 50);
  });
  await t("day 7 pays the milestone bonus, and the daily pay caps at day 10", async () => {
    let r; for (let i = 0; i < 7; i++) r = await St.touch(b, D("2026-12-0" + (1 + i)));
    assert.equal(r.streak, 7); assert.equal(r.reward, 25 + 25 * 7 + 250);
    assert.equal(St.rewardFor(10), 275); assert.equal(St.rewardFor(11), 275); assert.equal(St.rewardFor(30), 275 + 1500);
  });
  await t("two requests at once on a new day pay only once", async () => {
    const rs = await Promise.all([St.touch(c, D("2026-12-01")), St.touch(c, D("2026-12-01")), St.touch(c, D("2026-12-01"))]);
    assert.equal(rs.filter(r => r.newDay).length, 1); assert.equal((await G.claim(c)).amount, 50);
  });
  await t("state shows a live streak, a lapsed one, and what is next", async () => {
    const s1 = await St.state(b, D("2026-12-07")); assert.equal(s1.streak, 7); assert.equal(s1.today, true);
    const s2 = await St.state(b, D("2026-12-08")); assert.equal(s2.streak, 7); assert.equal(s2.today, false); assert.equal(s2.next, rewardFor(8));
    const s3 = await St.state(b, D("2026-12-20")); assert.equal(s3.streak, 0); assert.equal(s3.best, 7);
    function rewardFor(n) { return St.rewardFor(n); }
  });
  await t("a guest gets no streak", async () => { assert.equal(await St.touch(null), null); assert.equal((await St.state(null)).streak, 0); });
  done("arcade-streak");
})();
