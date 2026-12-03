// Weekly tournament. Each week (Monday to Monday, UTC) one score-attack game is featured, chosen from a fixed rotation so
// nothing needs storing. The best score from each player that week ranks them. The top three SIGNED-IN players win coins,
// paid once when the week is over through the gift system. Guests and unsigned scores show on the board but cannot win,
// because a typed name is not an account. Scores are posted by the browser, so a determined cheater can fake one; the
// prizes are coins for cosmetics only.
const { db } = require("./db");
const gifts = require("./arcade-gifts");

const EVENTS = [
  { game: "top-bins", mode: "career", title: "Top Bins" },
  { game: "night-heist", mode: "heist", title: "Night Heist" },
  { game: "pier-jumper", mode: "comp", title: "Pier Jumper" },
  { game: "paper-round", mode: "round", title: "Paper Round" },
  { game: "lock-picker", mode: "heist", title: "Lock Picker" },
  { game: "food-truck", mode: "shift", title: "Food Truck" },
  { game: "hoop-streak", mode: "streak", title: "Hoop Streak" },
  { game: "rooftop-snipe", mode: "range", title: "Rooftop Snipe" },
  { game: "buzzer-beater", mode: "three", title: "Buzzer Beater" }
];
const PRIZES = [600, 350, 150];
const DAY = 86400000, EPOCH = Date.UTC(2026, 10, 30); // a Monday

const dayStr = ms => new Date(ms).toISOString().slice(0, 10);
function weekOf(now) {
  const d = new Date(now || Date.now()), t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()), start = t - ((new Date(t).getUTCDay() + 6) % 7) * DAY;
  const index = Math.floor((start - EPOCH) / (7 * DAY)), n = EVENTS.length;
  return { id: dayStr(start), start: dayStr(start), end: dayStr(start + 6 * DAY), endsAt: start + 7 * DAY, index, event: EVENTS[((index % n) + n) % n] };
}

let ready = null;
function ensure() {
  if (!ready) ready = (async () => {
    await db.run("CREATE TABLE IF NOT EXISTS arcade_tournament_paid (week_id TEXT PRIMARY KEY, paid_at TEXT NOT NULL, winners TEXT)");
    await require("./arcade-scores")._ensure();
  })().catch(e => { ready = null; throw e; });
  return ready;
}

// everyone's best score that week on the featured game: signed-in players grouped by account, everyone else by name
async function standings(week, limit) {
  await ensure();
  const e = week.event, args = [e.game, e.mode, week.start, week.end];
  const mem = await db.all("SELECT user_id, MAX(score) AS score FROM arcade_scores WHERE game=? AND mode=? AND day>=? AND day<=? AND user_id IS NOT NULL GROUP BY user_id", ...args);
  const rows = [];
  for (const m of mem) {
    const last = await db.get("SELECT name FROM arcade_scores WHERE game=? AND mode=? AND day>=? AND day<=? AND user_id=? ORDER BY id DESC LIMIT 1", ...args, m.user_id);
    rows.push({ name: last ? last.name : "player", score: Number(m.score), userId: m.user_id, member: true });
  }
  const guests = await db.all("SELECT MAX(name) AS name, MAX(score) AS score FROM arcade_scores WHERE game=? AND mode=? AND day>=? AND day<=? AND user_id IS NULL GROUP BY lower(name)", ...args);
  for (const g of guests) rows.push({ name: g.name, score: Number(g.score), userId: null, member: false });
  rows.sort((a, b) => b.score - a.score);
  return rows.slice(0, limit || 50).map((r, i) => ({ ...r, rank: i + 1 }));
}

// pay the top three signed-in players of a finished week, once
async function settle(week) {
  await ensure();
  if (week.endsAt > Date.now()) return null;
  if (await db.get("SELECT week_id FROM arcade_tournament_paid WHERE week_id=?", week.id)) return null;
  const winners = (await standings(week, 200)).filter(r => r.member).slice(0, PRIZES.length);
  try { await db.run("INSERT INTO arcade_tournament_paid(week_id,paid_at,winners) VALUES(?,?,?)", week.id, new Date().toISOString(), JSON.stringify(winners.map(w => ({ name: w.name, score: w.score })))); }
  catch (e) { return null; } // another request got there first
  const place = ["1st", "2nd", "3rd"];
  for (let i = 0; i < winners.length; i++) await gifts.system(winners[i].userId, PRIZES[i], `${place[i]} in the weekly ${week.event.title} tournament (${week.start})`, "Weekly tournament");
  return winners;
}
async function settleDue(now) {
  const cur = weekOf(now);
  for (let k = 1; k <= 6; k++) { const w = weekOf((now || Date.now()) - k * 7 * DAY); if (w.index >= 0) { try { await settle(w); } catch (e) { /* retried on the next visit */ } } }
  return cur;
}

async function overview(user, now) {
  await ensure();
  const week = await settleDue(now), top = await standings(week, 200), me = user ? top.find(r => r.userId === user.id) : null;
  const prev = weekOf((now || Date.now()) - 7 * DAY), paid = await db.get("SELECT winners FROM arcade_tournament_paid WHERE week_id=?", prev.id);
  let last = null; try { if (paid) last = { title: prev.event.title, winners: JSON.parse(paid.winners || "[]") }; } catch (e) {}
  return { week: { id: week.id, start: week.start, end: week.end, endsInSeconds: Math.max(0, Math.floor((week.endsAt - (now || Date.now())) / 1000)) },
    game: week.event, prizes: PRIZES, top: top.slice(0, 5).map(r => ({ rank: r.rank, name: r.name, score: r.score, member: r.member })),
    entries: top.length, me: me ? { rank: me.rank, score: me.score } : null, last };
}

module.exports = { weekOf, standings, settle, settleDue, overview, EVENTS, PRIZES, _ensure: ensure };
