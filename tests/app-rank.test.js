// Community Creations ranking: recent engagement beats old fame, quality beats raw views, new posts get a test audience,
// one creator can't fill the feed, and likes/views can't be farmed.
const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("app-rank");
const { db, init } = require(repo + "/lib/db.js");
const R = require(repo + "/lib/app-rank.js");
(async () => {
  await init();
  const NOW = Date.parse("2026-12-06T12:00:00Z"), D = 864e5, dd = n => new Date(NOW - n * D).toISOString().slice(0, 10);
  const mk = (o, days) => ({ views: 0, likes: 0, remixes: 0, daily: [], postedAt: NOW - days * D, ...o });

  await t("what is hot now beats old fame", () => {
    const old = mk({ views: 5000, likes: 500, daily: [{ day: dd(20), views: 5000, likes: 500 }] }, 30);
    const hot = mk({ views: 300, likes: 60, daily: [{ day: dd(0), views: 300, likes: 60 }] }, 2);
    assert.ok(R.score(hot, NOW).score > R.score(old, NOW).score);
  });
  await t("a higher like rate beats the same views with no likes", () => {
    const a = mk({ views: 400, likes: 80, daily: [{ day: dd(0), views: 400, likes: 80 }] }, 5);
    const b = mk({ views: 400, likes: 2, daily: [{ day: dd(0), views: 400, likes: 2 }] }, 5);
    assert.ok(R.score(a, NOW).score > R.score(b, NOW).score);
  });
  await t("a brand new post is tested, then judged on its numbers", () => {
    const fresh = mk({}, 0.1), untested = R.score(fresh, NOW).score;
    assert.ok(untested > 1, "a fresh post gets a test audience");
    const flop = mk({ views: 60, daily: [{ day: dd(0), views: 60 }] }, 0.5);
    assert.ok(R.score(flop, NOW).score < untested + 5);
    assert.ok(R.score(mk({}, 0.1), NOW).score > R.score(mk({}, 6), NOW).score);
  });
  await t("order(): no creator more than twice in a row; new and top sorts are plain", () => {
    const apps = [1, 2, 3, 4, 5, 6].map(i => ({ id: i, userId: i <= 4 ? 1 : 2, score: 10 - i, trend: 10 - i, postedAt: i, likes: i, views: 0 }));
    const o = R.order(apps, "for-you", NOW);
    for (let i = 2; i < o.length; i++) assert.ok(!(o[i].userId === o[i - 1].userId && o[i].userId === o[i - 2].userId), "three in a row");
    assert.deepEqual(R.order(apps, "new", NOW).map(a => a.id), [6, 5, 4, 3, 2, 1]);
    assert.equal(R.order(apps, "top", NOW)[0].id, 6);
  });
  await t("for you: already-liked posts drop, liked creators rise", () => {
    const apps = [{ id: 1, userId: 1, score: 10, trend: 10, postedAt: 1, likes: 0, views: 0 }, { id: 2, userId: 2, score: 9, trend: 9, postedAt: 1, likes: 0, views: 0 }, { id: 3, userId: 3, score: 9.5, trend: 9, postedAt: 1, likes: 0, views: 0 }];
    assert.equal(R.order(apps, "for-you", NOW, { liked: new Set([1]), creators: new Set([2]) })[0].id, 2);
  });

  const rank = R.createAppRank({ db, visitorHash: (ip, d, ua) => ip + d + ua, now: () => NOW });
  const user = async n => (await db.insert("INSERT INTO users(username, password_hash) VALUES(?,?)", n, "x"));
  const owner = await user("owner"), fan = await user("fan"), fan2 = await user("fan2");
  const mkApp = async (uid, title, slug) => db.insert("INSERT INTO workspace_apps(user_id,title,description,html,slug,published,published_at) VALUES(?,?,?,?,?,1,datetime('now'))", uid, title, "d", "<p>x</p>", slug);
  const a1 = await mkApp(owner, "One", "one-1"), a2 = await mkApp(owner, "Two", "two-2");
  const app1 = { id: a1, user_id: owner }, req = (ip, ua = "Mozilla") => ({ ip, headers: { "user-agent": ua } });

  await t("a visitor counts once a day; the owner's own visits don't count", async () => {
    assert.equal(await rank.recordView(app1, req("1.1.1.1"), null), true);
    assert.equal(await rank.recordView(app1, req("1.1.1.1"), null), false);
    assert.equal(await rank.recordView(app1, req("2.2.2.2"), null), true);
    assert.equal(await rank.recordView(app1, req("3.3.3.3"), owner), false);
    const b = (await rank.board()).find(a => a.id === a1); assert.equal(b.views, 2);
  });
  await t("one like per account, toggles off, can't like your own", async () => {
    assert.deepEqual(await rank.toggleLike(app1, fan), { liked: true, likes: 1 });
    assert.deepEqual(await rank.toggleLike(app1, fan2), { liked: true, likes: 2 });
    assert.deepEqual(await rank.toggleLike(app1, fan), { liked: false, likes: 1 });
    await assert.rejects(() => rank.toggleLike(app1, owner), /own creation/);
  });
  await t("list: most-liked first, liked flag for the viewer, search and sorts work", async () => {
    const l = await rank.list({ userId: fan2 });
    assert.equal(l[0].slug, "one-1"); assert.equal(l[0].liked, true); assert.equal(l[0].likes, 1);
    assert.equal((await rank.list({ q: "two" })).length, 1);
    assert.equal((await rank.list({ sort: "top" }))[0].slug, "one-1");
    assert.equal((await rank.list({ sort: "bogus" })).length, 2);
  });
  done();
})();
