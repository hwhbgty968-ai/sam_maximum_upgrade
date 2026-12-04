// Admin queries. Every function here is only reachable through routes guarded by requireAdmin,
// except the one-time setup-code claim, which only works while Sam has no admin at all.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { db, engine, DB_PATH, DATA_DIR } = require("./db");
const funnel = require("./funnel");

const START = Date.now();
const BACKUP_DIR = process.env.BACKUP_DIR || path.join(DATA_DIR, "backups");
const BACKUP_KEEP = Number(process.env.BACKUP_KEEP) || 14;
const httpError = (status, message) => Object.assign(new Error(message), { status });

// ---------------- Who is an admin ----------------
// Admin rights live in the database (users.role). Nobody can promote themselves, with one exception:
// while Sam has no admin, whoever enters the one-time setup code becomes the first admin.
// Admins and the Creator (owner) both count as admins; the owner-only rules live in lib/roles.js.
const roles = require("./roles");
const isAdmin = roles.isAdmin;

async function hasAdmin() {
  return !!(await db.get("SELECT 1 AS x FROM users WHERE role IN ('admin','owner') AND COALESCE(disabled,0)=0"));
}

let setupCode = null;
const normCode = s => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
function newCode() {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O or 1/I mix-ups
  const raw = Array.from(crypto.randomBytes(12), b => abc[b % abc.length]).join("");
  return raw.match(/.{4}/g).join("-");
}

// Called at startup (and when a claim is attempted without a live code). Logs where to find the code.
async function ensureSetupCode(say = console.log) {
  if (await hasAdmin()) { setupCode = null; return null; }
  if (process.env.ADMIN_SETUP_CODE) {
    setupCode = process.env.ADMIN_SETUP_CODE;
    say("[sam] No admin yet. Log in, open Settings → Become admin, and enter your ADMIN_SETUP_CODE.");
  } else {
    setupCode = newCode();
    say(`[sam] No admin yet. Admin setup code: ${setupCode}  (log in, open Settings → Become admin, enter it. A new code is made on every restart until an admin exists.)`);
  }
  if (process.env.ADMIN_USERNAMES) say("[sam] ADMIN_USERNAMES is no longer used; admins are set with the setup code and the admin dashboard. You can delete that setting.");
  return setupCode;
}

const sameCode = (a, b) => {
  const h = s => crypto.createHash("sha256").update(normCode(s)).digest();
  return normCode(a).length > 0 && crypto.timingSafeEqual(h(a), h(b));
};

async function claimAdmin(userId, code) {
  if (await hasAdmin()) throw httpError(409, "Ezer already has an admin. Ask them to make you one.");
  if (!setupCode) await ensureSetupCode();
  if (!sameCode(code, setupCode)) throw httpError(400, "That setup code isn't right. Check Ezer's server logs for the current code.");
  // The setup code makes the very first person the Creator (owner). It only works while Ezer has no admin at all.
  await db.tx(async t => {
    if (await t.get("SELECT 1 AS x FROM users WHERE role IN ('admin','owner')")) throw httpError(409, "Ezer already has an admin.");
    await t.run("UPDATE users SET role='owner' WHERE id=?", userId);
    const u = await t.get("SELECT username FROM users WHERE id=?", userId);
    if (roles.validHandle(u.username)) await t.run("UPDATE users SET creator_handle=? WHERE id=? AND creator_handle IS NULL", u.username, userId);
    await roles.audit(t, { actorId: userId, action: "owner_set", targetId: userId, detail: "claimed with the one-time setup code" });
  });
  setupCode = null;
  return true;
}

const status = () => ({ setupOpen: !!setupCode });

// ---------------- Dashboard data ----------------
const count = async (sql, ...a) => Number((await db.get(sql, ...a))?.c || 0);

async function dbSize() {
  try {
    if (engine === "sqlite") return fs.statSync(DB_PATH).size;
    return Number((await db.get("SELECT pg_database_size(current_database()) AS c")).c);
  } catch { return null; }
}

async function overview() {
  const usage = since => db.get(
    `SELECT COUNT(*) AS requests, COALESCE(SUM(input_tokens),0) AS input_tokens, COALESCE(SUM(output_tokens),0) AS output_tokens,
            COALESCE(SUM(CASE WHEN ok=0 THEN 1 ELSE 0 END),0) AS failures
     FROM usage_log WHERE created_at >= datetime('now', ?)`, since);
  return {
    users: await count("SELECT COUNT(*) AS c FROM users"),
    admins: (await db.all("SELECT username FROM users WHERE role IN ('owner','admin') ORDER BY id")).map(r => r.username),
    disabledUsers: await count("SELECT COUNT(*) AS c FROM users WHERE disabled=1"),
    activeUsers7d: await count("SELECT COUNT(*) AS c FROM users WHERE last_login_at >= datetime('now','-7 days')"),
    conversations: await count("SELECT COUNT(*) AS c FROM conversations"),
    messages: await count("SELECT COUNT(*) AS c FROM messages"),
    memories: await count("SELECT COUNT(*) AS c FROM memories"),
    usageToday: await usage("-1 day"),
    usage30d: await usage("-30 days"),
    errors24h: await count("SELECT COUNT(*) AS c FROM error_log WHERE created_at >= datetime('now','-1 day')"),
    database: { engine, sizeBytes: await dbSize() },
    dbSizeBytes: await dbSize(),
    uptimeSeconds: Math.round((Date.now() - START) / 1000),
    node: process.version
  };
}

async function listUsers({ q = "", limit = 50, offset = 0 } = {}) {
  limit = Math.min(Math.max(Number(limit) || 50, 1), 200);
  offset = Math.max(Number(offset) || 0, 0);
  const month = new Date().toISOString().slice(0, 7);
  // Wildcards typed in the search box are matched literally (usernames can contain "_").
  const like = "%" + String(q).toLowerCase().slice(0, 50).replace(/[\\%_]/g, ch => "\\" + ch) + "%";
  const rows = await db.all(
    `SELECT u.id, u.username, u.age, u.role, u.disabled, u.created_at, u.last_login_at, COALESCE(u.plan,'free') AS plan,
            (SELECT COALESCE(SUM(-c.delta),0) FROM credit_ledger c WHERE c.user_id=u.id AND c.month=? AND c.kind IN ('use','hold')) AS credits_used,
            (SELECT COUNT(*) FROM messages m WHERE m.user_id=u.id) AS messages,
            (SELECT COUNT(*) FROM usage_log l WHERE l.user_id=u.id AND l.created_at >= datetime('now','-30 days')) AS requests30d,
            (SELECT COALESCE(SUM(input_tokens+output_tokens),0) FROM usage_log l WHERE l.user_id=u.id AND l.created_at >= datetime('now','-30 days')) AS tokens30d
     FROM users u WHERE lower(u.username) LIKE ? ESCAPE '\\' ORDER BY u.id DESC LIMIT ? OFFSET ?`, month, like, limit, offset);
  const total = await count("SELECT COUNT(*) AS c FROM users WHERE lower(username) LIKE ? ESCAPE '\\'", like);
  return { users: rows.map(r => ({ ...r, credits_used: Number(r.credits_used), disabled: !!r.disabled, isAdmin: r.role === "admin" || r.role === "owner", isOwner: r.role === "owner", isInvestor: r.role === "investor" })), total };
}

async function setDisabled(userId, disabled) {
  return (await db.run("UPDATE users SET disabled=? WHERE id=?", disabled ? 1 : 0, userId)) > 0;
}

// MODEL_PRICES='{"gemini-3.7-flash":[0.30,2.50]}' → USD per 1M input/output tokens.
// No price configured → cost is shown as unknown rather than guessed.
function prices() {
  try { return JSON.parse(process.env.MODEL_PRICES || "{}"); } catch { return {}; }
}

// Founders' numbers: who uses Ezer and for how long. Time on site is stored as whole seconds per member per day in daily_usage (tool "time_s").
const dayStr = off => new Date(Date.now() - off * 86400000).toISOString().slice(0, 10);
async function insights() {
  const d30 = dayStr(29), d7 = dayStr(6), d1 = dayStr(0), d28 = dayStr(28);
  const t = (sql, ...a) => db.get(sql, ...a);
  const perDay = await db.all("SELECT day, COUNT(DISTINCT user_id) AS users, COALESCE(SUM(n),0) AS seconds FROM daily_usage WHERE tool='time_s' AND day >= ? GROUP BY day ORDER BY day", d30);
  const byDay = Object.fromEntries(perDay.map(r => [r.day, r]));
  const series = []; for (let i = 29; i >= 0; i--) { const k = dayStr(i), r = byDay[k]; series.push({ day: k, users: r ? Number(r.users) : 0, hours: r ? +(Number(r.seconds) / 3600).toFixed(2) : 0 }); }
  const active = async from => Number((await t("SELECT COUNT(DISTINCT user_id) AS c FROM daily_usage WHERE tool='time_s' AND day >= ?", from)).c);
  const secs = async from => Number((await t("SELECT COALESCE(SUM(n),0) AS c FROM daily_usage WHERE tool='time_s' AND day >= ?", from)).c);
  const [dau, wau, mau, s1, s7, s30, tracked] = await Promise.all([active(d1), active(d7), active(d30), secs(d1), secs(d7), secs(d30), t("SELECT MIN(day) AS d FROM daily_usage WHERE tool='time_s'")]);
  const cnt = async (sql, ...a) => Number((await t(sql, ...a)).c);
  const created = from => cnt("SELECT COUNT(*) AS c FROM users WHERE created_at >= ?", from);
  // 30-day retention: of members who signed up 30 to 60 days ago, how many were active in the last 7 days
  const cohort = await cnt("SELECT COUNT(*) AS c FROM users WHERE created_at >= ? AND created_at < ?", dayStr(59), dayStr(29));
  const kept = cohort ? await cnt("SELECT COUNT(DISTINCT u.id) AS c FROM users u JOIN daily_usage d ON d.user_id=u.id AND d.tool='time_s' AND d.day >= ? WHERE u.created_at >= ? AND u.created_at < ?", d7, dayStr(59), dayStr(29)) : 0;
  const top = await db.all("SELECT u.username, SUM(d.n) AS seconds, COUNT(DISTINCT d.day) AS days FROM daily_usage d JOIN users u ON u.id=d.user_id WHERE d.tool='time_s' AND d.day >= ? GROUP BY u.id, u.username ORDER BY seconds DESC LIMIT 10", d30);
  const paying = await cnt("SELECT COUNT(*) AS c FROM users WHERE COALESCE(plan,'free') IN ('premium','max') AND role NOT IN ('owner','admin')");
  const cost = (await usageReport(30)).totalCostUsd || 0;
  const funnelSummary = await funnel.summary();
  return { generatedAt: new Date().toISOString(), trackingSince: tracked?.d || null,
    users: { total: await cnt("SELECT COUNT(*) AS c FROM users"), new7d: await created(d7), new30d: await created(d30), paying },
    active: { dau, wau, mau, stickiness: mau ? +(dau / mau * 100).toFixed(1) : 0 },
    time: { hoursToday: +(s1 / 3600).toFixed(3), hours7d: +(s7 / 3600).toFixed(3), hours30d: +(s30 / 3600).toFixed(3), minutesPerActiveUserToday: dau ? +(s1 / dau / 60).toFixed(1) : 0, minutesPerActiveUserPerDay30d: mau && perDay.length ? +(s30 / Math.max(1, perDay.reduce((a, r) => a + Number(r.users), 0)) / 60).toFixed(1) : 0 },
    retention30d: { cohort, kept, percent: cohort ? Math.round(kept / cohort * 100) : null },
    aiCost30dUsd: +cost.toFixed(2), aiCostPerActiveUserUsd: mau ? +(cost / mau).toFixed(3) : null,
    funnel: funnelSummary,
    series, top: top.map(r => ({ username: r.username, hours: +(Number(r.seconds) / 3600).toFixed(1), days: Number(r.days) })) };
}
const lastBeat = new Map();
// A heartbeat adds up to 60 seconds, and at most one is accepted every 20 seconds per member, so the number can't be inflated.
async function heartbeat(userId, seconds) {
  const now = Date.now(), prev = lastBeat.get(userId) || 0; if (now - prev < 20000) return false;
  lastBeat.set(userId, now); if (lastBeat.size > 5000) for (const k of lastBeat.keys()) { lastBeat.delete(k); if (lastBeat.size < 4000) break; }
  const n = Math.min(60, Math.max(1, Math.round(Number(seconds) || 0))); const day = dayStr(0);
  await db.run("INSERT INTO daily_usage(user_id, day, tool, n) VALUES(?,?,'time_s',?) ON CONFLICT(user_id, day, tool) DO UPDATE SET n = daily_usage.n + ?", userId, day, n, n);
  return true;
}

// ---- Arcade numbers (time played comes from the heartbeat every game already sends while someone is playing) ----
const arcBeat = new Map();
// Each accepted beat adds the time since the member's last beat, at most 30 seconds, so idle or duplicate beats can't inflate it.
async function arcadeBeat(userId, game) {
  if (!/^[a-z0-9-]{1,32}$/.test(String(game || ""))) return false;
  const now = Date.now(), prev = arcBeat.get(userId) || 0, gap = now - prev; if (prev && gap < 10000) return false;
  arcBeat.set(userId, now); if (arcBeat.size > 5000) for (const k of arcBeat.keys()) { arcBeat.delete(k); if (arcBeat.size < 4000) break; }
  const n = prev && gap < 60000 ? Math.min(30, Math.round(gap / 1000)) : 10;
  await db.run("INSERT INTO daily_usage(user_id, day, tool, n) VALUES(?,?,?,?) ON CONFLICT(user_id, day, tool) DO UPDATE SET n = daily_usage.n + ?", userId, dayStr(0), "arc:" + game, n, n);
  return true;
}
let arcTitles = null;
function arcadeTitle(id) {
  if (!arcTitles) { arcTitles = {}; try { for (const g of JSON.parse(require("fs").readFileSync(require("path").join(__dirname, "..", "public", "games", "arcade.json"), "utf8")).games) arcTitles[g.id] = g.title; } catch {} }
  return arcTitles[id] || id;
}
async function arcadeInsights() {
  try { await require("./arcade-admin")._ensure(); } catch {}
  const d30 = dayStr(29), d7 = dayStr(6), d1 = dayStr(0), t = (sql, ...a) => db.get(sql, ...a), cnt = async (sql, ...a) => { try { return Number((await t(sql, ...a)).c || 0); } catch { return 0; } };
  const W = "tool LIKE 'arc:%'";
  const perDay = await db.all(`SELECT day, COUNT(DISTINCT user_id) AS users, COALESCE(SUM(n),0) AS seconds FROM daily_usage WHERE ${W} AND day >= ? GROUP BY day ORDER BY day`, d30);
  const byDay = Object.fromEntries(perDay.map(r => [r.day, r]));
  const series = []; for (let i = 29; i >= 0; i--) { const k = dayStr(i), r = byDay[k]; series.push({ day: k, users: r ? Number(r.users) : 0, hours: r ? +(Number(r.seconds) / 3600).toFixed(3) : 0 }); }
  const active = from => cnt(`SELECT COUNT(DISTINCT user_id) AS c FROM daily_usage WHERE ${W} AND day >= ?`, from);
  const secs = from => cnt(`SELECT COALESCE(SUM(n),0) AS c FROM daily_usage WHERE ${W} AND day >= ?`, from);
  const [dau, wau, mau, s1, s7, s30, siteSecs, tracked] = await Promise.all([active(d1), active(d7), active(d30), secs(d1), secs(d7), secs(d30), cnt("SELECT COALESCE(SUM(n),0) AS c FROM daily_usage WHERE tool='time_s' AND day >= ?", d30), t(`SELECT MIN(day) AS d FROM daily_usage WHERE ${W}`)]);
  const perGame = await db.all(`SELECT substr(tool, 5) AS game, SUM(n) AS seconds, COUNT(DISTINCT user_id) AS players FROM daily_usage WHERE ${W} AND day >= ? GROUP BY tool ORDER BY seconds DESC`, d30);
  let plays = []; try { plays = await db.all("SELECT game, COUNT(*) AS c FROM arcade_plays WHERE created_at >= ? GROUP BY game", d30); } catch {}
  const pm = Object.fromEntries(plays.map(r => [r.game, Number(r.c)])), seen = new Set();
  const games = perGame.map(r => { seen.add(r.game); return { game: r.game, title: arcadeTitle(r.game), hours: +(Number(r.seconds) / 3600).toFixed(3), players: Number(r.players), plays: pm[r.game] || 0 }; });
  for (const [g, c] of Object.entries(pm)) if (!seen.has(g)) games.push({ game: g, title: arcadeTitle(g), hours: 0, players: 0, plays: c });
  games.sort((a, b) => b.hours - a.hours || b.plays - a.plays);
  const top = await db.all(`SELECT u.username, SUM(d.n) AS seconds, COUNT(DISTINCT d.day) AS days FROM daily_usage d JOIN users u ON u.id=d.user_id WHERE d.${W} AND d.day >= ? GROUP BY u.id, u.username ORDER BY seconds DESC LIMIT 10`, d30);
  const live = await cnt("SELECT COUNT(*) AS c FROM arcade_live WHERE seen_at >= ?", new Date(Date.now() - 60000).toISOString());
  const plays7 = await cnt("SELECT COUNT(*) AS c FROM arcade_plays WHERE created_at >= ?", d7), guest7 = await cnt("SELECT COUNT(*) AS c FROM arcade_plays WHERE user_id IS NULL AND created_at >= ?", d7);
  return { trackingSince: tracked?.d || null, liveNow: live,
    active: { dau, wau, mau, stickiness: mau ? +(dau / mau * 100).toFixed(1) : 0 },
    time: { hoursToday: +(s1 / 3600).toFixed(3), hours7d: +(s7 / 3600).toFixed(3), hours30d: +(s30 / 3600).toFixed(3), minutesPerActivePlayerPerDay30d: perDay.length ? +(s30 / Math.max(1, perDay.reduce((a, r) => a + Number(r.users), 0)) / 60).toFixed(2) : 0, shareOfAllTimePercent: s30 + siteSecs ? Math.round(s30 / (s30 + siteSecs) * 100) : null },
    plays: { today: await cnt("SELECT COUNT(*) AS c FROM arcade_plays WHERE created_at >= ?", d1), last7d: plays7, guestShare7dPercent: plays7 ? Math.round(guest7 / plays7 * 100) : null },
    series, games: games.slice(0, 30), top: top.map(r => ({ username: r.username, hours: +(Number(r.seconds) / 3600).toFixed(3), days: Number(r.days) })) };
}

async function usageReport(days = 30) {
  days = Math.min(Math.max(Number(days) || 30, 1), 365);
  const p = prices();
  const rows = await db.all(
    `SELECT substr(created_at, 1, 10) AS day, provider, model,
            COUNT(*) AS requests, SUM(CASE WHEN ok=0 THEN 1 ELSE 0 END) AS failures,
            COALESCE(SUM(input_tokens),0) AS input_tokens, COALESCE(SUM(output_tokens),0) AS output_tokens,
            MAX(estimated) AS estimated
     FROM usage_log WHERE created_at >= datetime('now', ?)
     GROUP BY substr(created_at, 1, 10), provider, model ORDER BY day DESC, requests DESC`, `-${days} days`);
  let totalCost = 0, unpriced = 0;
  for (const r of rows) {
    const price = p[r.model];
    if (Array.isArray(price) && price.length === 2) {
      r.costUsd = +((r.input_tokens * price[0] + r.output_tokens * price[1]) / 1e6).toFixed(4);
      totalCost += r.costUsd;
    } else {
      r.costUsd = null;
      unpriced += r.requests;
    }
    r.estimated = !!r.estimated;
  }
  return { days, rows, totalCostUsd: +totalCost.toFixed(4), unpricedRequests: unpriced };
}

async function recentErrors(limit = 100) {
  return db.all(
    `SELECT e.id, e.created_at, e.request_id, e.route, e.message, e.stack, u.username
     FROM error_log e LEFT JOIN users u ON u.id = e.user_id ORDER BY e.id DESC LIMIT ?`, Math.min(Number(limit) || 100, 500));
}

// ---------------- Server-side backup files (SQLite only) ----------------
// With Postgres, the database provider keeps point-in-time history, and admins download full backups instead.
function listBackups() {
  if (engine !== "sqlite") return [];
  try {
    return fs.readdirSync(BACKUP_DIR).filter(f => /^sam-.*\.sqlite$/.test(f)).sort().reverse()
      .map(f => ({ file: f, bytes: fs.statSync(path.join(BACKUP_DIR, f)).size }));
  } catch { return []; }
}

async function runBackup() {
  if (engine !== "sqlite") throw httpError(400, "On Postgres, use “Download full backup” instead. Your database provider also keeps its own restore history.");
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 19).replace(/:/g, "-");
  const rand = crypto.randomBytes(4).toString("hex");
  const file = `sam-${stamp}-${rand}.sqlite`;
  await db.raw.backup(path.join(BACKUP_DIR, file));
  const old = listBackups().slice(BACKUP_KEEP);
  for (const b of old) fs.unlinkSync(path.join(BACKUP_DIR, b.file));
  return { file, removed: old.length };
}

module.exports = {
  isAdmin, hasAdmin, ensureSetupCode, claimAdmin, status, overview, listUsers, setDisabled,
  insights, heartbeat, arcadeInsights, arcadeBeat, usageReport, recentErrors, listBackups, runBackup, BACKUP_DIR
};
