// Community Creations: views, likes and the ranking that decides what shows first.
// Modelled on short-video feeds: what people are engaging with RIGHT NOW rises, how many viewers actually like or
// remix it matters more than raw views, brand-new posts get a fair test audience, and no one creator fills the feed.
// Anti-gaming: likes need an account (one per account), views are counted once per visitor per day, bots and the
// owner's own visits don't count.
const HALF_LIFE_DAYS = 1.5;      // recent engagement fades by half every 36 hours
const W = { view: 1, like: 6, remix: 10 };
const TEST_VIEWS = 50;           // a new post is "in testing" until it has had about this many views
const TEST_DAYS = 3;

const day = ms => new Date(ms).toISOString().slice(0, 10);
const ageDays = (d, now) => Math.max(0, (now - Date.parse(d + "T12:00:00Z")) / 864e5);
const decay = a => Math.pow(0.5, a / HALF_LIFE_DAYS);

// s: { views, likes, remixes, daily:[{day,views,likes,remixes}], postedAt (ms) }  → { score, trend, quality }
function score(s, now = Date.now()) {
  const views = s.views || 0, likes = s.likes || 0, remixes = s.remixes || 0;
  let trend = 0;
  for (const d of s.daily || []) {
    const k = decay(ageDays(d.day, now));
    trend += k * ((d.views || 0) * W.view + (d.likes || 0) * W.like + (d.remixes || 0) * W.remix);
  }
  // quality: smoothed share of viewers who like or remix (a prior of 10 views stops 1-view-1-like flukes)
  const rate = (likes + remixes * 2 + 1) / (views + 10);
  const quality = 0.6 + 1.4 * Math.min(1, rate / 0.25);
  const age = Math.max(0, (now - (s.postedAt || now)) / 864e5);
  // new posts get a test audience until they have had enough views to judge
  const test = age < TEST_DAYS ? 2.2 * Math.max(0, 1 - views / TEST_VIEWS) * (1 - age / TEST_DAYS) : 0;
  const evergreen = 1 / Math.sqrt(1 + age / 7);
  const sc = (Math.log1p(trend) * quality + test) * (0.6 + 0.4 * evergreen);
  return { score: sc, trend, quality };
}

// Sorted best-first; never more than 2 in a row from one creator. `me` = { liked:Set(appId), creators:Set(userId) }.
function order(apps, sort = "for-you", now = Date.now(), me = null) {
  const val = a => {
    if (sort === "new") return a.postedAt;
    if (sort === "top") return a.likes * 1000 + a.views;
    let v = sort === "trending" ? a.trend : a.score;
    if (sort === "for-you" && me) {
      if (me.liked && me.liked.has(a.id)) v *= 0.4;                   // you've already seen and liked it
      else if (me.creators && me.creators.has(a.userId)) v *= 1.25;   // you like this creator's work
    }
    return v;
  };
  const pool = apps.slice().sort((x, y) => val(y) - val(x) || y.id - x.id);
  if (sort === "new" || sort === "top") return pool;
  const out = [];
  while (pool.length) {
    let i = 0;
    const n = out.length;
    if (n >= 2 && out[n - 1].userId === out[n - 2].userId) {
      const j = pool.findIndex(a => a.userId !== out[n - 1].userId);
      if (j > 0) i = j;
    }
    out.push(pool.splice(i, 1)[0]);
  }
  return out;
}

function createAppRank({ db, visitorHash, now = Date.now }) {
  let memo = null;
  const bust = () => { memo = null; };

  async function recordView(app, req, userId) {
    if (!app || (userId && userId === app.user_id)) return false;
    const d = day(now()), v = visitorHash(req.ip, d, req.headers?.["user-agent"] || "");
    const seen = await db.run("INSERT INTO app_view_seen(app_id, visitor, day) VALUES(?,?,?) ON CONFLICT(app_id, visitor, day) DO NOTHING", app.id, v, d);
    if (!seen) return false;
    await db.run("INSERT INTO app_stats_daily(app_id, day, views, remixes) VALUES(?,?,1,0) ON CONFLICT(app_id, day) DO UPDATE SET views=app_stats_daily.views+1", app.id, d);
    bust(); return true;
  }
  async function recordRemix(app, userId) {
    if (!app || userId === app.user_id) return;
    const d = day(now());
    await db.run("INSERT INTO app_stats_daily(app_id, day, views, remixes) VALUES(?,?,0,1) ON CONFLICT(app_id, day) DO UPDATE SET remixes=app_stats_daily.remixes+1", app.id, d);
    bust();
  }
  async function toggleLike(app, userId) {
    if (!app) return null;
    if (userId === app.user_id) { const e = new Error("You can't like your own creation."); e.status = 400; throw e; }
    const had = await db.get("SELECT 1 AS x FROM app_likes WHERE app_id=? AND user_id=?", app.id, userId);
    if (had) await db.run("DELETE FROM app_likes WHERE app_id=? AND user_id=?", app.id, userId);
    else await db.run("INSERT INTO app_likes(app_id, user_id) VALUES(?,?) ON CONFLICT(app_id, user_id) DO NOTHING", app.id, userId);
    const n = await db.get("SELECT COUNT(*) AS n FROM app_likes WHERE app_id=?", app.id);
    bust(); return { liked: !had, likes: Number(n.n) };
  }

  async function board() {
    if (memo && now() - memo.at < 60000) return memo.apps;
    const t = now(), since = day(t - 14 * 864e5);
    const rows = await db.all("SELECT a.id, a.user_id, a.title, a.slug, a.description AS prompt, a.updated_at, a.published_at, u.username FROM workspace_apps a LEFT JOIN users u ON u.id=a.user_id WHERE a.published=1 AND COALESCE(u.disabled,0)=0 ORDER BY a.id DESC LIMIT 600");
    const tot = new Map((await db.all("SELECT app_id, SUM(views) AS v, SUM(remixes) AS r FROM app_stats_daily GROUP BY app_id")).map(r => [r.app_id, r]));
    const lk = new Map((await db.all("SELECT app_id, COUNT(*) AS n FROM app_likes GROUP BY app_id")).map(r => [r.app_id, Number(r.n)]));
    const daily = new Map();
    const put = (id, d, k, n) => { const m = daily.get(id) || new Map(); const r = m.get(d) || { day: d }; r[k] = (r[k] || 0) + Number(n); m.set(d, r); daily.set(id, m); };
    for (const r of await db.all("SELECT app_id, day, views, remixes FROM app_stats_daily WHERE day>=?", since)) { put(r.app_id, r.day, "views", r.views); put(r.app_id, r.day, "remixes", r.remixes); }
    for (const r of await db.all("SELECT app_id, substr(created_at,1,10) AS d, COUNT(*) AS n FROM app_likes WHERE substr(created_at,1,10)>=? GROUP BY app_id, substr(created_at,1,10)", since)) put(r.app_id, r.d, "likes", r.n);
    const apps = rows.map(r => {
      const g = tot.get(r.id) || {}, posted = Date.parse(String(r.published_at || r.updated_at || "").replace(" ", "T") + (String(r.published_at || r.updated_at || "").includes("Z") ? "" : "Z")) || t;
      const s = { views: Number(g.v || 0), likes: lk.get(r.id) || 0, remixes: Number(g.r || 0), daily: [...(daily.get(r.id)?.values() || [])], postedAt: posted };
      return { id: r.id, userId: r.user_id, title: r.title, slug: r.slug, prompt: r.prompt, username: r.username || null, updatedAt: r.updated_at, ...s, ...score(s, t) };
    });
    memo = { at: t, apps }; return apps;
  }

  // The list people see. q filters by words; sort is for-you | trending | new | top.
  async function list({ q = "", sort = "for-you", userId = null, limit = 48 } = {}) {
    sort = ["for-you", "trending", "new", "top"].includes(sort) ? sort : "for-you";
    let apps = await board(); const w = String(q || "").trim().toLowerCase();
    if (w) apps = apps.filter(a => [a.title, a.prompt, a.username].some(x => String(x || "").toLowerCase().includes(w)));
    let me = null;
    if (userId) {
      const liked = (await db.all("SELECT app_id FROM app_likes WHERE user_id=?", userId)).map(r => r.app_id), set = new Set(liked), byId = new Map(apps.map(a => [a.id, a]));
      me = { liked: set, creators: new Set(liked.map(i => byId.get(i)?.userId).filter(Boolean)) };
    }
    return order(apps, sort, now(), me).slice(0, Math.min(100, Math.max(1, Number(limit) || 48))).map(a => ({ ...a, liked: !!me?.liked.has(a.id) }));
  }
  return { recordView, recordRemix, toggleLike, list, board, bust };
}

module.exports = { score, order, createAppRank, W, HALF_LIFE_DAYS };
