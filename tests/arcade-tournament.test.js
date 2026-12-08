const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("arcade-tournament");
const { db, init } = require(repo + "/lib/db.js");
const Sc = require(repo + "/lib/arcade-scores.js"), T = require(repo + "/lib/arcade-tournament.js"), G = require(repo + "/lib/arcade-gifts.js");
(async () => {
  await init();
  Sc._setGames(T.EVENTS.map(e => e.game).concat(["tidewater"]));
  const mk = async n => ({ id: await db.insert("INSERT INTO users(username,password_hash,role) VALUES(?,?,?)", n, "h", "user"), username: n });
  const [a, b, c, d] = [await mk("ann"), await mk("ben"), await mk("cat"), await mk("dan")];
  const MON = Date.UTC(2026, 10, 30, 12), WEEK = 7 * 86400000;           // Monday 30 Nov 2026
  await t("the week runs Monday to Sunday and rotates through the list", () => {
    const w = T.weekOf(MON + 3 * 86400000); assert.equal(w.start, "2026-11-30"); assert.equal(w.end, "2026-12-06"); assert.equal(w.event.game, T.EVENTS[0].game);
    assert.equal(T.weekOf(MON + WEEK).event.game, T.EVENTS[1].game); assert.equal(T.weekOf(MON + 9 * WEEK).event.game, T.EVENTS[0].game);
    const S0 = Date.UTC(2026, 10, 30); assert.equal(T.weekOf(S0 + 7 * 86400000 - 1000).start, "2026-11-30"); assert.equal(T.weekOf(S0 + 7 * 86400000).start, "2026-12-07"); assert.equal(T.weekOf(Date.UTC(2026, 10, 25)).start, "2026-11-23");
  });
  const wk = T.weekOf(MON), ev = wk.event;
  // put scores into that week directly (the real submit stamps today's date)
  const put = (name, score, uid, day) => db.run("INSERT INTO arcade_scores(game,mode,name,score,day,who,created_at,user_id) VALUES(?,?,?,?,?,?,?,?)", ev.game, ev.mode, name, score, day || "2026-12-02", "x", new Date().toISOString(), uid || null);
  await Sc._ensure();
  await put("Ann", 500, a.id); await put("Ann", 900, a.id, "2026-12-04"); await put("benny", 700, b.id); await put("CatCat", 650, c.id); await put("Dan", 300, d.id);
  await put("guestpro", 5000, null); await put("guestpro", 4000, null, "2026-12-01");
  await db.run("INSERT INTO arcade_scores(game,mode,name,score,day,who,created_at) VALUES(?,?,?,?,?,?,?)", "tidewater", "x", "other", 99999, "2026-12-02", "x", "now");
  await t("standings use each player's best score and show guests, who are not members", async () => {
    const s = await T.standings(wk); assert.deepEqual(s.map(r => r.name), ["guestpro", "Ann", "benny", "CatCat", "Dan"]);
    assert.equal(s[1].score, 900); assert.equal(s[0].member, false); assert.equal(s[1].member, true);
  });
  await t("a different game, or a score outside the week, does not count", async () => {
    await put("Early", 99999, d.id, "2026-11-29"); await put("Late", 99999, d.id, "2026-12-07");
    assert.equal((await T.standings(wk)).find(r => r.score === 99999), undefined);
  });
  await t("a guest who types their name in different capitals is one entry with their best score", async () => {
    await put("GuestPro", 4500, null, "2026-12-03");
    const mine = (await T.standings(wk)).filter(r => r.name.toLowerCase() === "guestpro");
    assert.equal(mine.length, 1); assert.equal(mine[0].score, 5000);
  });
  await t("an unfinished week pays nothing", async () => {
    const realNow = Date.now; Date.now = () => MON;   // pin the clock: the real date has long passed this fixed test week
    try { assert.equal(await T.settle(wk), null); } finally { Date.now = realNow; }
    assert.equal((await G.claim(a)).amount, 0);
  });
  const end = wk.endsAt + 1000;
  await t("a finished week pays the top three signed-in players, skipping the guest", async () => {
    const realNow = Date.now; Date.now = () => end;
    try { const w = await T.settle(wk); assert.deepEqual(w.map(x => x.name), ["Ann", "benny", "CatCat"]); } finally { Date.now = realNow; }
    assert.equal((await G.claim(a)).amount, 600); assert.equal((await G.claim(b)).amount, 350); assert.equal((await G.claim(c)).amount, 150); assert.equal((await G.claim(d)).amount, 0);
  });
  await t("settling again never pays twice", async () => {
    const realNow = Date.now; Date.now = () => end;
    try { assert.equal(await T.settle(wk), null); await T.settleDue(end); } finally { Date.now = realNow; }
    assert.equal((await G.claim(a)).amount, 0);
  });
  await t("overview shows the week, the top five, and where you stand", async () => {
    const o = await T.overview(b, MON + 2 * 86400000); assert.equal(o.game.game, ev.game); assert.equal(o.top.length, 5); assert.equal(o.me.rank, 3); assert.equal(o.me.score, 700);
    assert.equal((await T.overview(null, MON + 2 * 86400000)).me, null); assert.ok(o.week.endsInSeconds > 0 && o.prizes.length === 3);
  });
  await t("last week's winners are shown after it is paid", async () => {
    const o = await T.overview(null, wk.endsAt + 86400000); assert.equal(o.last.title, ev.title); assert.deepEqual(o.last.winners.map(x => x.name), ["Ann", "benny", "CatCat"]);
  });
  await t("a score posted while signed in is tied to the account", async () => {
    const r = await Sc.submit({ game: ev.game, mode: ev.mode, name: "Posty", score: 1234 }, "1.2.3.4", d.id);
    const row = await db.get("SELECT user_id FROM arcade_scores WHERE name=? AND score=1234", "Posty"); assert.equal(row.user_id, d.id); assert.equal(r.ok, true);
    await Sc.submit({ game: ev.game, mode: ev.mode, name: "Anon", score: 1235 }, "1.2.3.5"); assert.equal((await db.get("SELECT user_id FROM arcade_scores WHERE name=?", "Anon")).user_id, null);
  });
  done("arcade-tournament");
})();
