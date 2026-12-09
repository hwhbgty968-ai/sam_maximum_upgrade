// Arcade leaderboards (v6.8): online top scores for the games at /games/.
// Anyone can read a board. Anyone can post a score without an account, so every post is checked: the game must be
// one listed in public/games/arcade.json, the score must be a sane number, names are cleaned and screened, and the
// route has its own tight rate limit. A browser game's score can still be faked by someone determined; this keeps
// casual cheating and rude names off the boards. Visitors' IP addresses are never stored, only a salted hash.
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const { db, engine } = require("./db");
const httpError = (status, message) => Object.assign(new Error(message), { status });

let ready = null;
function ensure() {
  if (!ready) ready = (async () => {
    await db.run(engine === "postgres"
      ? "CREATE TABLE IF NOT EXISTS arcade_scores (id SERIAL PRIMARY KEY, game TEXT NOT NULL, mode TEXT NOT NULL, name TEXT NOT NULL, score DOUBLE PRECISION NOT NULL, day TEXT NOT NULL, who TEXT, created_at TEXT NOT NULL)"
      : "CREATE TABLE IF NOT EXISTS arcade_scores (id INTEGER PRIMARY KEY AUTOINCREMENT, game TEXT NOT NULL, mode TEXT NOT NULL, name TEXT NOT NULL, score REAL NOT NULL, day TEXT NOT NULL, who TEXT, created_at TEXT NOT NULL)");
    await db.run("CREATE INDEX IF NOT EXISTS arcade_scores_board ON arcade_scores (game, mode, day)");
    try { await db.run("ALTER TABLE arcade_scores ADD COLUMN user_id INTEGER"); } catch (e) { /* already there */ }
  })().catch(e => { ready = null; throw e; });
  return ready;
}

// The games that exist, from the Arcade's own list (re-read at most once a minute).
const LIST = path.join(__dirname, "..", "public", "games", "arcade.json");
let games = null, gamesAt = 0;
function knownGames() {
  if (!games || Date.now() - gamesAt > 60000) {
    try { games = new Set(JSON.parse(fs.readFileSync(LIST, "utf8")).games.map(g => g.id)); } catch { games = games || new Set(); }
    gamesAt = Date.now();
  }
  return games;
}
const _setGames = ids => { games = new Set(ids); gamesAt = Date.now() + 1e12; };

// Names: 2 to 16 letters, numbers, spaces, dots, dashes or underscores, and nothing rude (leetspeak included).
const RUDE = ["fuck", "shit", "cunt", "bitch", "bastard", "dick", "cock", "pussy", "wank", "twat", "slut", "whore", "nigg", "fag", "retard", "rape", "nazi", "hitler", "penis", "vagina", "porn", "sex", "anal", "arse", "asshole", "bollock", "prick", "spastic", "paki", "kike", "chink", "tranny", "dyke"];
const LEET = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "8": "b", "@": "a", "$": "s", "!": "i" };
function cleanName(raw) {
  const name = String(raw || "").normalize("NFKC").replace(/\s+/g, " ").trim();
  if (!/^[\p{L}\p{N} ._-]{2,16}$/u.test(name)) throw httpError(400, "Names are 2 to 16 letters or numbers.");
  const flat = name.toLowerCase().replace(/[0-9@$!]/g, c => LEET[c] || c).replace(/[^a-z]/g, "");
  if (RUDE.some(w => flat.includes(w))) throw httpError(400, "Please pick a different name.");
  return name;
}
const cleanMode = m => { const s = String(m || "").toLowerCase(); if (!/^[a-z0-9][a-z0-9-]{0,23}$/.test(s)) throw httpError(400, "Unknown game mode."); return s; };
function cleanGame(g) { const s = String(g || ""); if (!knownGames().has(s)) throw httpError(400, "Unknown game."); return s; }
const today = () => new Date().toISOString().slice(0, 10);
const SALT = crypto.randomBytes(16).toString("hex");
const hashWho = ip => crypto.createHash("sha256").update(SALT + String(ip || "")).digest("hex").slice(0, 16);

async function submit(body, ip, userId) {
  await ensure();
  const game = cleanGame(body.game), mode = cleanMode(body.mode), name = cleanName(body.name), low = !!body.low;
  const score = Number(body.score);
  if (!Number.isFinite(score) || score <= 0 || score > 1e15) throw httpError(400, "That score doesn't look right.");
  const day = today();
  // one visitor can't flood a board: at most 60 scores a day from the same address
  const who = hashWho(ip), n = await db.get("SELECT COUNT(*) AS n FROM arcade_scores WHERE who=? AND day=?", who, day);
  if (Number(n && n.n) >= 60) throw httpError(429, "That's a lot of scores for one day: come back tomorrow.");
  await db.run("INSERT INTO arcade_scores(game,mode,name,score,day,who,created_at,user_id) VALUES(?,?,?,?,?,?,?,?)", game, mode, name, score, day, who, new Date().toISOString(), userId || null);
  const better = low ? "<" : ">", agg = low ? "MIN" : "MAX";
  const rank = async extra => 1 + Number((await db.get(`SELECT COUNT(*) AS n FROM (SELECT name, ${agg}(score) AS s FROM arcade_scores WHERE game=? AND mode=?${extra ? " AND day=?" : ""} AND lower(name)<>lower(?) GROUP BY name) b WHERE b.s ${better} ?`, ...[game, mode, ...(extra ? [day] : []), name, score])).n);
  return { ok: true, name, score, rank: await rank(false), rankToday: await rank(true) };
}

async function board(q) {
  await ensure();
  const game = cleanGame(q.game), mode = cleanMode(q.mode), low = q.low === "1" || q.low === true, period = q.period === "today" ? "today" : "all";
  const limit = Math.min(50, Math.max(1, parseInt(q.limit, 10) || 10)), agg = low ? "MIN" : "MAX";
  const rows = await db.all(`SELECT name, ${agg}(score) AS score FROM arcade_scores WHERE game=? AND mode=?${period === "today" ? " AND day=?" : ""} GROUP BY name ORDER BY score ${low ? "ASC" : "DESC"} LIMIT ?`,
    ...[game, mode, ...(period === "today" ? [today()] : []), limit]);
  return { game, mode, period, rows: rows.map(r => ({ name: r.name, score: Number(r.score) })) };
}

module.exports = { submit, board, cleanName, _setGames, _ensure: ensure };
