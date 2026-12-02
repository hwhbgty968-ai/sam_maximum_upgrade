// Daily play streak. A signed-in member who plays any Arcade game on a day (UTC) keeps their streak going;
// missing a whole day resets it. The first play of each new day pays coins, delivered through the gift system
// so it shows up as the usual "You got a gift" card. Guests have no account, so no streak.
const { db, engine } = require("./db");
const gifts = require("./arcade-gifts");

let ready = null;
function ensure() {
  if (!ready) ready = (async () => {
    await db.run("CREATE TABLE IF NOT EXISTS arcade_streaks (user_id INTEGER PRIMARY KEY, last_day TEXT, streak INTEGER NOT NULL DEFAULT 0, best INTEGER NOT NULL DEFAULT 0, total_days INTEGER NOT NULL DEFAULT 0)");
  })().catch(e => { ready = null; throw e; });
  return ready;
}

const dayOf = d => (d instanceof Date ? d : new Date(d)).toISOString().slice(0, 10);
const addDays = (day, n) => { const d = new Date(day + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return dayOf(d); };
// 50 coins on day 1, rising 25 a day up to 275, plus a bonus on the big milestones
const MILESTONES = { 7: 250, 14: 500, 30: 1500, 100: 5000 };
const rewardFor = n => 25 + 25 * Math.min(Math.max(1, n), 10) + (MILESTONES[n] || 0);

const chain = new Map(); // one update at a time per player, so two quick requests can never pay twice
function lock(id, fn) {
  const prev = chain.get(id) || Promise.resolve();
  const next = prev.catch(() => {}).then(fn);
  chain.set(id, next);
  next.finally(() => { if (chain.get(id) === next) chain.delete(id); }).catch(() => {});
  return next;
}

async function touch(user, now) {
  if (!user || !user.id) return null;
  await ensure();
  return lock(user.id, async () => {
    const today = dayOf(now || new Date());
    const row = await db.get("SELECT last_day, streak, best, total_days FROM arcade_streaks WHERE user_id=?", user.id);
    if (row && row.last_day === today) return { streak: row.streak, best: row.best, newDay: false, reward: 0 };
    const streak = row && row.last_day === addDays(today, -1) ? row.streak + 1 : 1;
    const best = Math.max(row ? row.best : 0, streak), total = (row ? row.total_days : 0) + 1;
    await db.run(row
      ? "UPDATE arcade_streaks SET last_day=?, streak=?, best=?, total_days=? WHERE user_id=?"
      : "INSERT INTO arcade_streaks(last_day,streak,best,total_days,user_id) VALUES(?,?,?,?,?)", today, streak, best, total, user.id);
    const reward = rewardFor(streak);
    await gifts.system(user.id, reward, streak === 1 ? "Streak started" : `Day ${streak} of your streak` + (MILESTONES[streak] ? " (milestone bonus!)" : ""), "Daily streak");
    return { streak, best, newDay: true, reward };
  });
}

async function state(user, now) {
  if (!user || !user.id) return { streak: 0, best: 0, today: false, next: rewardFor(1), days: 0 };
  await ensure();
  const today = dayOf(now || new Date()), row = await db.get("SELECT last_day, streak, best, total_days FROM arcade_streaks WHERE user_id=?", user.id);
  if (!row) return { streak: 0, best: 0, today: false, next: rewardFor(1), days: 0 };
  const alive = row.last_day === today || row.last_day === addDays(today, -1), cur = alive ? row.streak : 0;
  return { streak: cur, best: row.best, today: row.last_day === today, next: rewardFor(row.last_day === today ? cur + 1 : (alive ? cur + 1 : 1)), days: row.total_days };
}

module.exports = { touch, state, rewardFor, dayOf, addDays, _ensure: ensure };
