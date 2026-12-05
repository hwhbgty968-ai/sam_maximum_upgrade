// Arcade live play: members of the same party see each other LIVE inside the same game.
// How it works: every player's game posts its state about 10 times a second (POST /api/arcade/live/pos); every player's
// game listens on one stream (GET /api/arcade/live/stream, server-sent events) and gets the OTHER party members'
// latest states about 10 times a second. Only people in the same party, in the same game that the leader picked,
// ever see each other. Nothing is stored: it all lives in memory and disappears a few seconds after someone stops.
// Add to server.js (once):   require("./lib/arcade-live")(app, { requireAuth, smallJson, api });
const { db } = require("./db");

const STALE_MS = 2500;      // a player who hasn't sent anything for this long disappears
const TICK_MS = 100;        // how often peers are pushed to each listener
const CTX_MS = 3000;        // how often a listener's party is re-read from the database
const MAX_STREAMS = 600;

const states = new Map();   // userId -> { game, s, t }
const streams = new Map();  // userId -> { res, game, ctx, ctxAt, last }
let timer = null;

const num = (v, lim = 1e6) => { const n = Number(v); return Number.isFinite(n) ? Math.max(-lim, Math.min(lim, n)) : 0; };
const colour = v => typeof v === "string" && /^(#[0-9a-f]{3,8}|rgba?\([\d.,\s%]+\))$/i.test(v.trim()) ? v.trim() : null;
const gameId = v => { const s = String(v || ""); return /^[a-z0-9-]{1,40}$/.test(s) ? s : ""; };

// Same seed for everyone in the party, so a game that builds its world from a seed builds the SAME world for all of them.
function seedOf(text) { let h = 2166136261; for (const c of String(text || "")) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0) % 900; }

async function readCtx(userId) {
  try {
    const row = await db.get("SELECT m.party_id AS pid, p.game AS game, p.game_at AS game_at FROM arcade_party_members m JOIN arcade_parties p ON p.id=m.party_id WHERE m.user_id=?", userId);
    if (!row) return null;
    const mem = await db.all("SELECT m.user_id AS id, u.username AS username FROM arcade_party_members m JOIN users u ON u.id=m.user_id WHERE m.party_id=?", row.pid);
    return { pid: row.pid, game: row.game || "", seed: row.game ? seedOf(row.pid + ":" + row.game_at) : null, members: mem.map(m => ({ id: Number(m.id), username: m.username })) };
  } catch (e) { return null; }   // party tables or columns not there yet
}

function send(res, event, data) { try { res.write("event: " + event + "\ndata: " + JSON.stringify(data) + "\n\n"); } catch (e) { /* closed */ } }

// The Lobby and Cock Peak are open to every party member at any time, whatever game the leader picked.
const OPEN_ROOMS = new Set(["lobby", "cock-peak", "drop-zone-3d"]);   // games any party member can be in together, without the leader picking them
const inRoom = (c, game) => !!(c && (OPEN_ROOMS.has(game) || (c.game && c.game === game)));

function hello(st) { const c = st.ctx; return { active: inRoom(c, st.game), party: !!c, game: c ? c.game : "", seed: c ? c.seed : null, members: c ? c.members.map(m => m.username) : [] }; }

async function refresh(userId, st) {
  const before = JSON.stringify(hello(st));
  st.ctx = await readCtx(userId); st.ctxAt = Date.now();
  const after = JSON.stringify(hello(st));
  if (after !== before) send(st.res, "hello", hello(st));
}

function tick() {
  const now = Date.now();
  for (const [id, st] of streams) {
    if (now - st.ctxAt > CTX_MS && !st.busy) { st.busy = true; refresh(id, st).finally(() => { st.busy = false; }); }
    const c = st.ctx, peers = [];
    if (inRoom(c, st.game)) {
      for (const m of c.members) {
        if (m.id === id) continue;
        const p = states.get(m.id);
        if (!p || p.game !== st.game || now - p.t > STALE_MS) continue;
        peers.push({ n: m.username, age: now - p.t, ...p.s });
      }
    }
    const out = JSON.stringify(peers);
    if (out !== "[]" || st.last !== "[]" || now - (st.beat || 0) > 15000) { send(st.res, "peers", peers); st.last = out; st.beat = now; }
  }
  for (const [id, p] of states) if (now - p.t > 30000) states.delete(id);
  if (!streams.size && !states.size && timer) { clearInterval(timer); timer = null; }
}
const ensureTimer = () => { if (!timer) { timer = setInterval(tick, TICK_MS); timer.unref && timer.unref(); } };

// Called by a game about 10 times a second. Returns quickly; nothing is written to the database.
function post(user, body) {
  const b = body || {}, game = gameId(b.game);
  if (!game) return { ok: false };
  const prev = states.get(user.id), now = Date.now();
  if (prev && now - prev.t < 40) return { ok: true };
  const s = { x: num(b.x), y: num(b.y), a: num(b.a, 1000), vx: num(b.vx, 5000), vy: num(b.vy, 5000), body: colour(b.body), roof: colour(b.roof), mode: String(b.mode || "").slice(0, 20) };
  if (b.extra && typeof b.extra === "object") { s.extra = {}; for (const k of Object.keys(b.extra).slice(0, 8)) if (/^[a-z0-9_]{1,16}$/i.test(k)) s.extra[k] = num(b.extra[k]); }
  states.set(user.id, { game, s, t: now });
  ensureTimer();
  return { ok: true };
}

function stream(req, res) {
  const user = req.user, game = gameId(req.query && req.query.game);
  if (!game) return res.status(400).json({ error: "Which game?" });
  if (streams.size >= MAX_STREAMS && !streams.has(user.id)) return res.status(503).json({ error: "Live play is busy. Try again in a moment." });
  const old = streams.get(user.id); if (old) { try { old.res.end(); } catch (e) { /* gone */ } }
  res.status(200).set({ "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" });
  res.flushHeaders && res.flushHeaders();
  const st = { res, game, ctx: null, ctxAt: 0, last: "[]", beat: 0, busy: false };
  streams.set(user.id, st);
  res.write("retry: 2000\n\n");
  refresh(user.id, st).then(() => send(res, "hello", hello(st)));
  ensureTimer();
  req.on("close", () => { if (streams.get(user.id) === st) streams.delete(user.id); });
}

module.exports = function registerArcadeLive(app, { requireAuth, smallJson, api }) {
  app.get("/api/arcade/live/stream", requireAuth, stream);
  app.post("/api/arcade/live/pos", requireAuth, smallJson, api(async (req, res) => res.json(post(req.user, req.body))));
};
module.exports._post = post; module.exports._seedOf = seedOf; module.exports._reset = () => { states.clear(); for (const s of streams.values()) { try { s.res.end(); } catch (e) { /* gone */ } } streams.clear(); if (timer) { clearInterval(timer); timer = null; } };
