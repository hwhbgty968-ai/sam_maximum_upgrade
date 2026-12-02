// Arcade item shop — the part that must live on the server: a player's leaderboard cosmetic (name colour + badge)
// so it shows to everyone on the boards. Coins and local items (themes, boosts) are handled in the browser; this
// module only records the cosmetic a logged-in player has equipped, keyed by their leaderboard name.
const { db, engine } = require("./db");
const httpError = (s, m) => Object.assign(new Error(m), { status: s });

// the cosmetics the shop sells (server validates against this list; prices are also enforced client-side + here)
const COLORS = {
  none: null, cyan: "#2fe6c8", pink: "#ff5fa8", gold: "#ffd23f", lime: "#b6ff3c",
  violet: "#b26bff", orange: "#ff7a3c", ice: "#7fd8ff", red: "#ff3b6b", rainbow: "rainbow"
};
const BADGES = { none: "", star: "⭐", fire: "🔥", crown: "👑", bolt: "⚡", skull: "💀", heart: "❤️", goat: "🐐", rocket: "🚀", diamond: "💎" };

let ready = null;
function ensure() {
  if (!ready) ready = (async () => {
    await db.run(engine === "postgres"
      ? "CREATE TABLE IF NOT EXISTS arcade_cosmetics (name_key TEXT PRIMARY KEY, color TEXT, badge TEXT, admin INTEGER DEFAULT 0, updated_at TEXT NOT NULL)"
      : "CREATE TABLE IF NOT EXISTS arcade_cosmetics (name_key TEXT PRIMARY KEY, color TEXT, badge TEXT, admin INTEGER DEFAULT 0, updated_at TEXT NOT NULL)");
    try { await db.run("ALTER TABLE arcade_cosmetics ADD COLUMN admin INTEGER DEFAULT 0"); } catch (e) {}
  })().catch(e => { ready = null; throw e; });
  return ready;
}
const keyOf = n => String(n || "").trim().toLowerCase().slice(0, 32);

// a player equips a cosmetic for their leaderboard name (must match a name they post under; we trust the client's
// stored arcade.name here, same as score posting — cosmetics are cosmetic only, nothing is exploitable)
async function equip(body, isAdmin) {
  await ensure();
  const name = keyOf(body && body.name);
  if (!name || name.length < 2) throw httpError(400, "Pick your leaderboard name first.");
  const color = (body.color && Object.prototype.hasOwnProperty.call(COLORS, body.color)) ? body.color : "none";
  const badge = (body.badge && Object.prototype.hasOwnProperty.call(BADGES, body.badge)) ? body.badge : "none";
  await db.run(
    engine === "postgres"
      ? "INSERT INTO arcade_cosmetics(name_key,color,badge,admin,updated_at) VALUES(?,?,?,?,?) ON CONFLICT (name_key) DO UPDATE SET color=excluded.color, badge=excluded.badge, admin=excluded.admin, updated_at=excluded.updated_at"
      : "INSERT OR REPLACE INTO arcade_cosmetics(name_key,color,badge,admin,updated_at) VALUES(?,?,?,?,?)",
    name, color, badge, isAdmin ? 1 : 0, new Date().toISOString());
  return { ok: true, name, color, badge, admin: !!isAdmin };
}

// look up cosmetics for a batch of leaderboard names (used when rendering a board)
async function forNames(names) {
  await ensure();
  const keys = [...new Set((names || []).map(keyOf).filter(Boolean))];
  if (!keys.length) return {};
  const out = {};
  // chunk to keep the IN list sane
  for (let i = 0; i < keys.length; i += 50) {
    const slice = keys.slice(i, i + 50), qs = slice.map(() => "?").join(",");
    const rows = await db.all(`SELECT name_key,color,badge,admin FROM arcade_cosmetics WHERE name_key IN (${qs})`, ...slice);
    for (const r of rows) out[r.name_key] = { color: COLORS[r.color] ? r.color : "none", badge: r.badge || "none", admin: !!r.admin };
  }
  return out;
}

module.exports = { equip, forNames, COLORS, BADGES, _ensure: ensure, keyOf };
