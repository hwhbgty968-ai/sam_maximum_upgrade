// "Last active" for the admin dashboard: the latest sign of a member in Ezer, on Zorple or in a game.
// Games are only READ here, from the play records that already exist. Nothing about them is changed.
const { db } = require("./db");

const recent = new Map(); // one write a minute per member and place is plenty
const COLUMNS = { ezer: "last_ezer_at", zorple: "last_zorple_at" };
async function touch(userId, place, now = Date.now()) {
  const column = COLUMNS[place], key = place + ":" + userId;
  if (!column || !userId || now - (recent.get(key) || 0) < 60000) return false;
  if (recent.size > 5000) recent.clear();
  recent.set(key, now);
  await db.run(`UPDATE users SET ${column}=datetime('now') WHERE id=?`, userId);
  return true;
}

// Stored times are UTC, either "YYYY-MM-DD HH:MM:SS" or ISO.
const parse = s => { const t = Date.parse(String(s).replace(" ", "T") + (/[zZ]|[+-]\d\d:\d\d$/.test(String(s)) ? "" : "Z")); return Number.isFinite(t) ? t : null; };
const dayOf = t => new Date(t).toISOString().slice(0, 10);

// Picks the latest day with any sign of the member. The time shown is the latest exact one on that day; some
// records only keep the day, and then no time is claimed.
function latest(signs) {
  const seen = signs.map(s => {
    if (!s.at) return null;
    if (s.dayOnly) return /^\d{4}-\d\d-\d\d$/.test(s.at) ? { day: s.at, time: null, place: s.place } : null;
    const time = parse(s.at);
    return time === null ? null : { day: dayOf(time), time, place: s.place };
  }).filter(Boolean);
  if (!seen.length) return null;
  const day = seen.map(s => s.day).sort().pop(), that = seen.filter(s => s.day === day);
  const times = that.map(s => s.time).filter(t => t !== null);
  return { at: times.length ? new Date(Math.max(...times)).toISOString() : day, dayOnly: !times.length, places: [...new Set(that.map(s => s.place).filter(Boolean))] };
}

// Adds last_active to each row (rows need id and last_login_at).
async function decorate(rows) {
  if (!rows.length) return rows;
  const ids = rows.map(r => Number(r.id)), marks = ids.map(() => "?").join(",");
  const signs = new Map(ids.map(id => [id, []]));
  // The game tables only exist once somebody has played, so a missing one just means no games yet.
  const read = async (sql, place, dayOnly = false) => {
    let found = [];
    try { found = await db.all(sql, ...ids); } catch { return; }
    for (const r of found) signs.get(Number(r.id))?.push({ at: r.at, place: r.place || place, dayOnly });
  };
  await read(`SELECT id, last_ezer_at AS at FROM users WHERE id IN (${marks})`, "Ezer");
  await read(`SELECT id, last_zorple_at AS at FROM users WHERE id IN (${marks})`, "Zorple");
  await read(`SELECT user_id AS id, MAX(day) AS at FROM daily_usage WHERE tool='time_s' AND user_id IN (${marks}) GROUP BY user_id`, "Ezer", true);
  await read(`SELECT user_id AS id, MAX(day) AS at FROM daily_usage WHERE tool LIKE 'arc:%' AND user_id IN (${marks}) GROUP BY user_id`, "Games", true);
  await read(`SELECT user_id AS id, MAX(created_at) AS at FROM arcade_plays WHERE user_id IN (${marks}) GROUP BY user_id`, "Games");
  await read(`SELECT user_id AS id, seen_at AS at FROM arcade_live WHERE user_id IN (${marks})`, "Games");
  for (const row of rows) row.last_active = latest([{ at: row.last_login_at, place: "" }, ...signs.get(Number(row.id))]);
  return rows;
}

// Members seen anywhere in the last `days` days.
async function activeSince(days = 7, now = Date.now()) {
  const back = `-${Number(days)} days`;
  const row = await db.get(
    `SELECT COUNT(*) AS c FROM users u WHERE u.last_login_at >= datetime('now', ?) OR u.last_ezer_at >= datetime('now', ?) OR u.last_zorple_at >= datetime('now', ?)
       OR EXISTS (SELECT 1 FROM daily_usage d WHERE d.user_id=u.id AND (d.tool='time_s' OR d.tool LIKE 'arc:%') AND d.day >= ?)`,
    back, back, back, dayOf(now - (days - 1) * 86400000));
  return Number(row?.c || 0);
}

module.exports = { touch, latest, decorate, activeSince };
