// Arcade dashboard data (admins only). Read-only: counts, charts and the usernames of signed-in members playing now.
// Never anyone's private content or screen. Members in the Arcade send a heartbeat every ~20s; games post a "played"
// event when a run ends. Guests (no login) are only ever a count, never named.
const { db, engine } = require("./db");

let ready = null;
function ensure() {
  if (!ready) ready = (async () => {
    // who's playing now (one row per member, refreshed by their heartbeat) and a log of finished plays
    await db.run(engine === "postgres"
      ? "CREATE TABLE IF NOT EXISTS arcade_live (user_id INTEGER PRIMARY KEY, username TEXT NOT NULL, game TEXT NOT NULL, seen_at TEXT NOT NULL)"
      : "CREATE TABLE IF NOT EXISTS arcade_live (user_id INTEGER PRIMARY KEY, username TEXT NOT NULL, game TEXT NOT NULL, seen_at TEXT NOT NULL)");
    await db.run(engine === "postgres"
      ? "CREATE TABLE IF NOT EXISTS arcade_plays (id SERIAL PRIMARY KEY, game TEXT NOT NULL, user_id INTEGER, created_at TEXT NOT NULL)"
      : "CREATE TABLE IF NOT EXISTS arcade_plays (id INTEGER PRIMARY KEY AUTOINCREMENT, game TEXT NOT NULL, user_id INTEGER, created_at TEXT NOT NULL)");
    await db.run("CREATE INDEX IF NOT EXISTS arcade_plays_t ON arcade_plays (created_at)");
    await db.run("CREATE INDEX IF NOT EXISTS arcade_plays_g ON arcade_plays (game, created_at)");
  })().catch(e => { ready = null; throw e; });
  return ready;
}

const GAME = g => /^[a-z0-9-]{1,32}$/.test(String(g || "")) ? String(g) : null;

// a logged-in member says "I'm playing X" (called every ~20s by the game). Guests send nothing.
async function heartbeat(user, game) {
  await ensure(); const g = GAME(game); if (!user || !g) return;
  const now = new Date().toISOString();
  const n = await db.run("UPDATE arcade_live SET game=?, seen_at=?, username=? WHERE user_id=?", g, now, user.username, user.id);
  if (!n) try { await db.run("INSERT INTO arcade_live(user_id,username,game,seen_at) VALUES(?,?,?,?)", user.id, user.username, g, now); } catch { await db.run("UPDATE arcade_live SET game=?, seen_at=?, username=? WHERE user_id=?", g, now, user.username, user.id); }
}
// a play finished: counts toward popularity. user may be null (a guest) — we count it without a name.
async function played(user, game) {
  await ensure(); const g = GAME(game); if (!g) return;
  await db.run("INSERT INTO arcade_plays(game,user_id,created_at) VALUES(?,?,?)", g, user ? user.id : null, new Date().toISOString());
}

const cnt = async (sql, ...p) => Number((await db.get(sql, ...p) || {}).c || 0);
const scoreCnt = async (sql, ...p) => { try { return await cnt(sql, ...p); } catch { return 0; } };

// everything the dashboard shows, in one call
async function dashboard() {
  await ensure();
  await db.run("DELETE FROM arcade_live WHERE seen_at < ?", new Date(Date.now() - 60000).toISOString()); // drop anyone not seen in a minute
  const liveMembers = await db.all("SELECT username, game, seen_at FROM arcade_live ORDER BY seen_at DESC LIMIT 100");
  const since = s => "created_at >= datetime('now','" + s + "')";
  // popularity: plays per game, 7 days vs the week before, so we can flag what's rising
  const per = await db.all(`SELECT game, COUNT(*) AS c FROM arcade_plays WHERE ${since("-7 days")} GROUP BY game ORDER BY c DESC`);
  const prev = Object.fromEntries((await db.all(`SELECT game, COUNT(*) AS c FROM arcade_plays WHERE created_at >= datetime('now','-14 days') AND created_at < datetime('now','-7 days') GROUP BY game`)).map(r => [r.game, Number(r.c)]));
  const games = per.map(r => { const now = Number(r.c), was = prev[r.game] || 0; return { game: r.game, plays7d: now, prev7d: was, change: was ? Math.round((now - was) / was * 100) : (now ? 100 : 0) }; });
  const rising = [...games].filter(g => g.plays7d >= 5).sort((a, b) => b.change - a.change)[0] || null;
  const fading = [...games].filter(g => g.prev7d >= 5).sort((a, b) => a.change - b.change)[0] || null;
  // activity over the last 14 days (plays per day) and the busiest hour of the week
  const dayExpr = engine === "postgres" ? "substr(created_at,1,10)" : "substr(created_at,1,10)";
  const byDay = await db.all(`SELECT ${dayExpr} AS day, COUNT(*) AS c FROM arcade_plays WHERE ${since("-14 days")} GROUP BY day ORDER BY day`);
  const byHour = await db.all(`SELECT substr(created_at,12,2) AS hour, COUNT(*) AS c FROM arcade_plays WHERE ${since("-30 days")} GROUP BY hour ORDER BY c DESC`);
  // scores live in lib/arcade-scores.js and its table may not exist until the first score is posted
  let topScores = []; try { topScores = await db.all("SELECT game, name, MAX(score) AS score FROM arcade_scores GROUP BY game, name"); } catch { topScores = []; }
  const bestPerGame = {}; for (const r of topScores) if (!bestPerGame[r.game] || r.score > bestPerGame[r.game].score) bestPerGame[r.game] = { name: r.name, score: Number(r.score) };
  const topPlayers = await db.all(`SELECT u.username, COUNT(*) AS c FROM arcade_plays p JOIN users u ON u.id=p.user_id WHERE p.created_at >= datetime('now','-7 days') GROUP BY u.username ORDER BY c DESC LIMIT 8`);
  return {
    now: { members: liveMembers.map(r => ({ username: r.username, game: r.game })), memberCount: liveMembers.length },
    totals: {
      playsToday: await cnt(`SELECT COUNT(*) AS c FROM arcade_plays WHERE ${since("-1 day")}`),
      plays7d: await cnt(`SELECT COUNT(*) AS c FROM arcade_plays WHERE ${since("-7 days")}`),
      playsAll: await cnt("SELECT COUNT(*) AS c FROM arcade_plays"),
      playersToday: await cnt(`SELECT COUNT(DISTINCT user_id) AS c FROM arcade_plays WHERE user_id IS NOT NULL AND ${since("-1 day")}`),
      scoresToday: await scoreCnt(`SELECT COUNT(*) AS c FROM arcade_scores WHERE ${since("-1 day")}`),
      scoresAll: await scoreCnt("SELECT COUNT(*) AS c FROM arcade_scores")
    },
    games, rising, fading,
    byDay: byDay.map(r => ({ day: r.day, c: Number(r.c) })),
    busiestHour: byHour.length ? Number(byHour[0].hour) : null,
    bestPerGame, topPlayers: topPlayers.map(r => ({ username: r.username, plays: Number(r.c) }))
  };
}

// site-wide usage (members, logins, messages, guests), using Ezer's own tables
async function site() {
  const since = s => "created_at >= datetime('now','" + s + "')";
  return {
    members: await cnt("SELECT COUNT(*) AS c FROM users"),
    newToday: await cnt(`SELECT COUNT(*) AS c FROM users WHERE ${since("-1 day")}`),
    new7d: await cnt(`SELECT COUNT(*) AS c FROM users WHERE ${since("-7 days")}`),
    new30d: await cnt(`SELECT COUNT(*) AS c FROM users WHERE ${since("-30 days")}`),
    active7d: await cnt("SELECT COUNT(*) AS c FROM users WHERE last_login_at >= datetime('now','-7 days')"),
    active30d: await cnt("SELECT COUNT(*) AS c FROM users WHERE last_login_at >= datetime('now','-30 days')"),
    messages7d: await cnt(`SELECT COUNT(*) AS c FROM messages WHERE ${since("-7 days")}`),
    chats7d: await cnt(`SELECT COUNT(*) AS c FROM conversations WHERE ${since("-7 days")}`),
    errors24h: await cnt(`SELECT COUNT(*) AS c FROM error_log WHERE ${since("-1 day")}`),
    growth: (await db.all(`SELECT substr(created_at,1,10) AS day, COUNT(*) AS c FROM users GROUP BY day ORDER BY day DESC LIMIT 30`)).reverse().map(r => ({ day: r.day, c: Number(r.c) }))
  };
}

module.exports = { heartbeat, played, dashboard, site, _ensure: ensure, GAME };
