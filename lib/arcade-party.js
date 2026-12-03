// Arcade parties: a small group that plays together.
// - The party's LEADER (its creator, or whoever inherits it) decides the size limit through THEIR plan:
//   Max up to 6 players, Premium up to 4, Free up to 2.
// - Anyone signed in can be invited by username. One party per player at a time.
// - Only the leader can invite or kick. Anyone can leave. A leader who leaves hands the party to the longest-standing member.
// - THE RULE: while a party has even one Free-plan member in it, nobody in it can play a premium game.
//   The leader has to kick the free member (or the free member leaves) to unlock them again.
const fs = require("fs");
const path = require("path");
const { db, engine } = require("./db");
const httpError = (status, message) => Object.assign(new Error(message), { status });

const CAP = { max: 6, premium: 4, free: 2 };
const MAX_INVITES = 12; // pending invites a leader can have out at once

let ready = null;
function ensure() {
  if (!ready) ready = (async () => {
    await db.run("CREATE TABLE IF NOT EXISTS arcade_parties (id " + (engine === "postgres" ? "SERIAL PRIMARY KEY" : "INTEGER PRIMARY KEY AUTOINCREMENT") + ", owner_id INTEGER NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP)");
    try { await db.run("ALTER TABLE arcade_parties ADD COLUMN game TEXT"); } catch (e) { /* already there */ }
    try { await db.run("ALTER TABLE arcade_parties ADD COLUMN game_at TEXT"); } catch (e) { /* already there */ }
    await db.run("CREATE TABLE IF NOT EXISTS arcade_party_members (user_id INTEGER PRIMARY KEY, party_id INTEGER NOT NULL, joined_at TEXT DEFAULT CURRENT_TIMESTAMP)");
    await db.run("CREATE TABLE IF NOT EXISTS arcade_party_invites (party_id INTEGER NOT NULL, user_id INTEGER NOT NULL, invited_by INTEGER NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(party_id, user_id))");
  })().catch(e => { ready = null; throw e; });
  return ready;
}

let global = Promise.resolve(); // parties are tiny, so every change simply goes through one queue
const serial = fn => { const n = global.catch(() => {}).then(fn); global = n; return n; };

// "free" | "premium" | "max" for a player. Admins and Investors count as Max, like their premium access.
async function tierOf(userId) {
  const row = await db.get("SELECT plan, role, disabled FROM users WHERE id=?", userId);
  if (!row) return "free";
  if (!row.disabled && ["admin", "owner", "investor"].includes(row.role)) return "max";
  return row.plan === "max" ? "max" : row.plan && row.plan !== "free" ? "premium" : "free";
}
const capOf = tier => CAP[tier] || CAP.free;

async function partyOf(userId) {
  await ensure();
  const m = await db.get("SELECT party_id FROM arcade_party_members WHERE user_id=?", userId);
  return m ? m.party_id : null;
}
async function members(partyId) {
  const rows = await db.all("SELECT m.user_id, m.joined_at, u.username FROM arcade_party_members m JOIN users u ON u.id=m.user_id WHERE m.party_id=? ORDER BY m.joined_at, m.user_id", partyId);
  const out = [];
  for (const r of rows) { const tier = await tierOf(r.user_id); out.push({ id: r.user_id, username: r.username, tier, paid: tier !== "free" }); }
  return out;
}


// ---- Playing together: the leader picks a game, everyone in the party sees it and joins; the party scoreboard
// is built from the scores members post (signed in) to that game since the leader picked it.
const GAMES_DIR = path.join(__dirname, "..", "public", "games");
let listCache = null, listAt = 0;
function gameList() {
  if (!listCache || Date.now() - listAt > 60000) {
    try { listCache = JSON.parse(fs.readFileSync(path.join(GAMES_DIR, "arcade.json"), "utf8")).games || []; } catch (e) { listCache = listCache || []; }
    listAt = Date.now();
  }
  return listCache;
}
// Which modes of a game rank the LOWEST score first (times, shots, strokes)? Read from the game's own mode list.
const lowCache = new Map();
function lowModes(game) {
  if (lowCache.has(game)) return lowCache.get(game);
  const out = new Set();
  try {
    const src = fs.readFileSync(path.join(GAMES_DIR, game + ".html"), "utf8");
    const re = /\{id:'([a-z0-9-]+)',label:[^{}]*?low:(?:true|1)/g; let m;
    while ((m = re.exec(src))) out.add(m[1]);
  } catch (e) { /* no file: nothing is lower-is-better */ }
  lowCache.set(game, out); return out;
}
async function scoreboard(game, since, mem) {
  if (!game || !since || !mem.length) return [];
  const ids = mem.map(m => m.id), name = Object.fromEntries(mem.map(m => [m.id, m.username]));
  const rows = await db.all(`SELECT user_id, mode, MIN(score) AS lo, MAX(score) AS hi, COUNT(*) AS runs FROM arcade_scores WHERE game=? AND created_at>=? AND user_id IN (${ids.map(() => "?").join(",")}) GROUP BY user_id, mode`, game, since, ...ids).catch(() => []);
  const low = lowModes(game), by = {};
  for (const r of rows) { (by[r.mode] = by[r.mode] || []).push({ username: name[r.user_id], best: Number(low.has(r.mode) ? r.lo : r.hi), runs: Number(r.runs) }); }
  return Object.keys(by).map(mode => ({ mode, low: low.has(mode), rows: by[mode].sort((a, b) => low.has(mode) ? a.best - b.best : b.best - a.best) }));
}
async function setGame(user, game) {
  return serial(async () => {
    const p = await mine(user, true);
    if (game == null || game === "") { await db.run("UPDATE arcade_parties SET game=NULL, game_at=NULL WHERE id=?", p.id); return view(user.id); }
    const g = String(game);
    if (!gameList().some(x => x.id === g)) throw httpError(400, "Unknown game.");
    await db.run("UPDATE arcade_parties SET game=?, game_at=? WHERE id=?", g, new Date().toISOString(), p.id);
    return view(user.id);
  });
}

async function view(userId) {
  await ensure();
  const invites = (await db.all("SELECT i.party_id, u.username AS from_name FROM arcade_party_invites i JOIN users u ON u.id=i.invited_by WHERE i.user_id=? ORDER BY i.created_at", userId)).map(i => ({ id: i.party_id, from: i.from_name }));
  const pid = await partyOf(userId);
  if (!pid) return { party: null, invites };
  const p = await db.get("SELECT id, owner_id, game, game_at FROM arcade_parties WHERE id=?", pid);
  const mem = await members(pid);
  const ownerTier = await tierOf(p.owner_id);
  const free = mem.filter(m => !m.paid).map(m => m.username);
  const pending = (await db.all("SELECT u.username FROM arcade_party_invites i JOIN users u ON u.id=i.user_id WHERE i.party_id=? ORDER BY i.created_at", pid)).map(r => r.username);
  return {
    party: {
      id: pid, leader: mem.find(m => m.id === p.owner_id)?.username, isLeader: p.owner_id === userId,
      capacity: capOf(ownerTier), size: mem.length, plan: ownerTier,
      members: mem.map(m => ({ username: m.username, tier: m.tier, paid: m.paid, leader: m.id === p.owner_id, you: m.id === userId })),
      pending, freeMembers: free, premiumLocked: free.length > 0,
      game: p.game ? { id: p.game, title: (gameList().find(x => x.id === p.game) || {}).title || p.game, at: p.game_at, board: await scoreboard(p.game, p.game_at, mem) } : null,
    }, invites,
  };
}

// Is this player held back from premium games by a free member of their party? Returns the free members' names, or [].
async function blockedBy(userId) {
  if (!userId) return [];
  await ensure();
  const pid = await partyOf(userId);
  if (!pid) return [];
  return (await members(pid)).filter(m => !m.paid).map(m => m.username);
}

async function create(user) {
  await ensure();
  return serial(async () => {
    if (await partyOf(user.id)) throw httpError(409, "You're already in a party. Leave it first.");
    const id = await db.insert("INSERT INTO arcade_parties(owner_id) VALUES(?)", user.id);
    await db.run("INSERT INTO arcade_party_members(user_id, party_id) VALUES(?,?)", user.id, id);
    await db.run("DELETE FROM arcade_party_invites WHERE user_id=?", user.id);
    return view(user.id);
  });
}

async function mine(user, needLeader) {
  const pid = await partyOf(user.id);
  if (!pid) throw httpError(404, "You're not in a party.");
  const p = await db.get("SELECT id, owner_id FROM arcade_parties WHERE id=?", pid);
  if (needLeader && p.owner_id !== user.id) throw httpError(403, "Only the party leader can do that.");
  return p;
}

async function invite(user, username) {
  await ensure();
  return serial(async () => {
    const p = await mine(user, true);
    const name = String(username || "").replace(/^@/, "").trim();
    const target = name && await db.get("SELECT id, username, disabled FROM users WHERE LOWER(username)=LOWER(?)", name);
    if (!target || target.disabled) throw httpError(404, `There's no one called @${name} on Ezer.`);
    if (target.id === user.id) throw httpError(400, "You're already in your own party.");
    if (await db.get("SELECT 1 AS x FROM dm_blocks WHERE (user_id=? AND blocked_id=?) OR (user_id=? AND blocked_id=?)", user.id, target.id, target.id, user.id)) throw httpError(403, "You can't invite that player.");
    if (await db.get("SELECT 1 AS x FROM arcade_party_members WHERE user_id=? AND party_id=?", target.id, p.id)) throw httpError(409, `@${target.username} is already in your party.`);
    const cap = capOf(await tierOf(p.owner_id)), n = (await members(p.id)).length;
    if (n >= cap) throw httpError(409, `Your party is full (${n}/${cap}). ${cap < 6 ? "A higher plan fits more players." : ""}`.trim());
    const out = Number((await db.get("SELECT COUNT(*) AS c FROM arcade_party_invites WHERE party_id=?", p.id)).c);
    const dup = await db.get("SELECT 1 AS x FROM arcade_party_invites WHERE party_id=? AND user_id=?", p.id, target.id);
    if (!dup && out >= MAX_INVITES) throw httpError(429, "You have too many invites waiting. Wait for answers first.");
    if (!dup) await db.run("INSERT INTO arcade_party_invites(party_id, user_id, invited_by) VALUES(?,?,?)", p.id, target.id, user.id);
    return view(user.id);
  });
}

async function accept(user, partyId) {
  await ensure();
  return serial(async () => {
    const inv = await db.get("SELECT 1 AS x FROM arcade_party_invites WHERE party_id=? AND user_id=?", Number(partyId), user.id);
    if (!inv) throw httpError(404, "That invite is gone.");
    if (await partyOf(user.id)) throw httpError(409, "You're already in a party. Leave it first.");
    const p = await db.get("SELECT id, owner_id FROM arcade_parties WHERE id=?", Number(partyId));
    if (!p) { await db.run("DELETE FROM arcade_party_invites WHERE party_id=?", Number(partyId)); throw httpError(404, "That party no longer exists."); }
    const cap = capOf(await tierOf(p.owner_id)), n = (await members(p.id)).length;
    if (n >= cap) throw httpError(409, `That party is full (${n}/${cap}).`);
    await db.run("INSERT INTO arcade_party_members(user_id, party_id) VALUES(?,?)", user.id, p.id);
    await db.run("DELETE FROM arcade_party_invites WHERE user_id=?", user.id);
    return view(user.id);
  });
}

async function decline(user, partyId) {
  await ensure();
  await db.run("DELETE FROM arcade_party_invites WHERE party_id=? AND user_id=?", Number(partyId), user.id);
  return view(user.id);
}

async function dropParty(id) {
  await db.run("DELETE FROM arcade_party_invites WHERE party_id=?", id);
  await db.run("DELETE FROM arcade_party_members WHERE party_id=?", id);
  await db.run("DELETE FROM arcade_parties WHERE id=?", id);
}

async function leave(user) {
  await ensure();
  return serial(async () => {
    const p = await mine(user, false);
    await db.run("DELETE FROM arcade_party_members WHERE user_id=?", user.id);
    const left = await db.all("SELECT user_id FROM arcade_party_members WHERE party_id=? ORDER BY joined_at, user_id", p.id);
    if (!left.length) await dropParty(p.id);
    else if (p.owner_id === user.id) await db.run("UPDATE arcade_parties SET owner_id=? WHERE id=?", left[0].user_id, p.id);
    return view(user.id);
  });
}

async function kick(user, username) {
  await ensure();
  return serial(async () => {
    const p = await mine(user, true);
    const t = await db.get("SELECT m.user_id FROM arcade_party_members m JOIN users u ON u.id=m.user_id WHERE m.party_id=? AND LOWER(u.username)=LOWER(?)", p.id, String(username || "").replace(/^@/, "").trim());
    if (!t) throw httpError(404, "That player isn't in your party.");
    if (t.user_id === user.id) throw httpError(400, "You can't kick yourself. Use Leave or Disband.");
    await db.run("DELETE FROM arcade_party_members WHERE user_id=?", t.user_id);
    return view(user.id);
  });
}

async function cancelInvite(user, username) {
  await ensure();
  const p = await mine(user, true);
  const t = await db.get("SELECT id FROM users WHERE LOWER(username)=LOWER(?)", String(username || "").replace(/^@/, "").trim());
  if (t) await db.run("DELETE FROM arcade_party_invites WHERE party_id=? AND user_id=?", p.id, t.id);
  return view(user.id);
}

async function disband(user) {
  await ensure();
  return serial(async () => {
    const p = await mine(user, true);
    await dropParty(p.id);
    return view(user.id);
  });
}

module.exports = { CAP, tierOf, capOf, view, blockedBy, create, invite, accept, decline, leave, kick, cancelInvite, disband, setGame };
