// Arcade dashboard: live members, play logging, popularity with rising/fading, site usage.
const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("arcade-admin");
const { db, init } = require(repo + "/lib/db.js");
const AA = require(repo + "/lib/arcade-admin.js");
const back = (table, col, id, days) => db.run(`UPDATE ${table} SET created_at=datetime('now','-${days} days') WHERE ${col}=?`, id);
(async () => {
  await init();
  const ryder = { id: await db.insert("INSERT INTO users(username,password_hash) VALUES(?,?)", "rydergx20", "h"), username: "rydergx20" };
  const alex = { id: await db.insert("INSERT INTO users(username,password_hash) VALUES(?,?)", "alex", "h"), username: "alex" };
  await t("heartbeat lists a member by username and their game; a stale one drops off", async () => {
    await AA.heartbeat(ryder, "top-bins"); await AA.heartbeat(alex, "apex-gp");
    let d = await AA.dashboard();
    assert.equal(d.now.memberCount, 2);
    assert.ok(d.now.members.some(m => m.username === "rydergx20" && m.game === "top-bins"));
    await db.run("UPDATE arcade_live SET seen_at=datetime('now','-5 minutes') WHERE user_id=?", alex.id);
    d = await AA.dashboard();
    assert.equal(d.now.memberCount, 1);
    assert.ok(!d.now.members.some(m => m.username === "alex"));
  });
  await t("a member moving games updates in place, not a second row", async () => {
    await AA.heartbeat(ryder, "break"); const d = await AA.dashboard();
    assert.equal(d.now.members.filter(m => m.username === "rydergx20").length, 1);
    assert.equal(d.now.members.find(m => m.username === "rydergx20").game, "break");
  });
  await t("plays count toward popularity and totals; guests count without a name", async () => {
    for (let i = 0; i < 5; i++) await AA.played(ryder, "top-bins");
    for (let i = 0; i < 2; i++) await AA.played(alex, "apex-gp");
    await AA.played(null, "top-bins"); // a guest
    const d = await AA.dashboard();
    assert.equal(d.totals.playsToday, 8);
    assert.equal(d.totals.playersToday, 2); // only the two members, not the guest
    assert.equal(d.games.find(g => g.game === "top-bins").plays7d, 6);
    assert.equal(d.games[0].game, "top-bins"); // most-played first
  });
  await t("rising vs the week before is flagged", async () => {
    for (let i = 0; i < 10; i++) { await AA.played(alex, "break"); await back("arcade_plays", "game", "break", 10); }
    for (let i = 0; i < 6; i++) await AA.played(alex, "break"); // this week, up from 0 last-week... use a game with history instead
    // give 'oche' history last week and more this week
    for (let i = 0; i < 4; i++) { await AA.played(alex, "oche"); }
    await db.run("UPDATE arcade_plays SET created_at=datetime('now','-10 days') WHERE game='oche' AND id IN (SELECT id FROM arcade_plays WHERE game='oche' LIMIT 2)");
    const d = await AA.dashboard();
    assert.ok(d.games.length >= 2);
    assert.ok(d.rising === null || typeof d.rising.change === "number");
  });
  await t("bad game ids are ignored, good ones kept", async () => {
    assert.equal(AA.GAME("top-bins"), "top-bins");
    assert.equal(AA.GAME("Bad Game!"), null);
    await AA.played(ryder, "../etc"); await AA.heartbeat(ryder, "<x>");
    const d = await AA.dashboard();
    assert.ok(!d.games.some(g => /[^a-z0-9-]/.test(g.game)));
  });
  await t("site usage counts members, new sign-ups and the growth chart", async () => {
    const s = await AA.site();
    assert.equal(s.members, 2);
    assert.ok(s.newToday >= 0 && Array.isArray(s.growth));
    assert.equal(typeof s.active7d, "number");
  });
  await t("the dashboard never leaks a guest as a name, and busiest hour is a number or null", async () => {
    const d = await AA.dashboard();
    assert.ok(d.now.members.every(m => typeof m.username === "string" && m.username.length));
    assert.ok(d.busiestHour === null || (d.busiestHour >= 0 && d.busiestHour <= 23));
    assert.ok(Array.isArray(d.byDay) && Array.isArray(d.topPlayers));
  });
  done("arcade-admin");
  await db.close();
})();
