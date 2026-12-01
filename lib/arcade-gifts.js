// Arcade coin gifts (admins/owner only). An admin grants coins to a username (or themselves); the gift is stored
// server-side as "pending" and claimed the next time that member opens any Arcade game, which adds it to their
// shared coin wallet (which lives in their browser). Guests can't be gifted (no account). Read-only for everyone else.
const { db, engine } = require("./db");
const roles = require("./roles");
const admin = require("./admin");
const httpError = (s, m) => Object.assign(new Error(m), { status: s });

let ready = null;
function ensure() {
  if (!ready) ready = (async () => {
    await db.run(engine === "postgres"
      ? "CREATE TABLE IF NOT EXISTS arcade_gifts (id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, amount INTEGER NOT NULL, note TEXT, by_name TEXT, created_at TEXT NOT NULL, claimed_at TEXT)"
      : "CREATE TABLE IF NOT EXISTS arcade_gifts (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, amount INTEGER NOT NULL, note TEXT, by_name TEXT, created_at TEXT NOT NULL, claimed_at TEXT)");
    await db.run("CREATE INDEX IF NOT EXISTS arcade_gifts_pending ON arcade_gifts (user_id, claimed_at)");
  })().catch(e => { ready = null; throw e; });
  return ready;
}

const isStaff = u => !!u && (admin.isAdmin(u) || roles.isOwner(u));

// Admin grants coins to a username (or "me"). Returns the recipient and amount.
async function grant(byUser, username, amount, note) {
  await ensure();
  if (!isStaff(byUser)) throw httpError(403, "Admins only.");
  const amt = Math.round(Number(amount));
  if (!Number.isFinite(amt) || amt <= 0) throw httpError(400, "Enter a positive amount.");
  const name = String(username || "").trim();
  if (!name) throw httpError(400, "Who should get the coins?");
  const target = name.toLowerCase() === "me"
    ? byUser
    : await db.get("SELECT id, username FROM users WHERE lower(username)=lower(?)", name);
  if (!target || !target.id) throw httpError(404, "No player with that username.");
  await db.run("INSERT INTO arcade_gifts(user_id,amount,note,by_name,created_at) VALUES(?,?,?,?,?)",
    target.id, amt, String(note || "").slice(0, 120), byUser.username, new Date().toISOString());
  return { ok: true, to: target.username, amount: amt };
}

// A logged-in player claims any pending gifts when a game loads. Returns the total to add to their wallet.
async function claim(user) {
  await ensure();
  if (!user || !user.id) return { amount: 0, gifts: [] };
  const rows = await db.all("SELECT id, amount, note, by_name FROM arcade_gifts WHERE user_id=? AND claimed_at IS NULL", user.id);
  if (!rows.length) return { amount: 0, gifts: [] };
  const nowIso = new Date().toISOString();
  await db.run(`UPDATE arcade_gifts SET claimed_at=? WHERE user_id=? AND claimed_at IS NULL`, nowIso, user.id);
  const total = rows.reduce((s, r) => s + Number(r.amount), 0);
  return { amount: total, gifts: rows.map(r => ({ amount: Number(r.amount), note: r.note || "", by: r.by_name || "an admin" })) };
}

// Recent gifts for the dashboard (who got what, claimed or not). Investors may look at the list; only staff can grant.
async function recent(byUser, limit = 20) {
  await ensure();
  if (!isStaff(byUser) && !roles.isInvestor(byUser)) throw httpError(403, "Admins only.");
  const n = Math.min(50, Math.max(1, parseInt(limit, 10) || 20));
  const rows = await db.all(
    "SELECT g.amount, g.note, g.by_name, g.created_at, g.claimed_at, u.username FROM arcade_gifts g JOIN users u ON u.id=g.user_id ORDER BY g.id DESC LIMIT ?", n);
  return rows.map(r => ({ to: r.username, amount: Number(r.amount), note: r.note || "", by: r.by_name || "", at: r.created_at, claimed: !!r.claimed_at }));
}

// Automatic gifts from the Arcade itself (streak rewards etc.). No staff check: only server code calls this.
async function system(userId, amount, note, byName) {
  await ensure();
  const amt = Math.round(Number(amount));
  if (!userId || !Number.isFinite(amt) || amt <= 0) return false;
  await db.run("INSERT INTO arcade_gifts(user_id,amount,note,by_name,created_at) VALUES(?,?,?,?,?)", userId, amt, String(note || "").slice(0, 120), String(byName || "The Arcade").slice(0, 40), new Date().toISOString());
  return true;
}

module.exports = { grant, claim, recent, isStaff, system, _ensure: ensure };
