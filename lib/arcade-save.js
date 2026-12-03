// Arcade account save: stores a logged-in player's arcade progress (coin wallet + owned skins/avatar/shop state)
// on their Ezer account, so it follows them across devices and survives logout. Guests keep using localStorage.
// The payload is an opaque JSON blob the games own; we only cap its size and merge on conflict (coins = max,
// owned lists = union) so nothing is ever lost when local and server data differ.
const { db, engine } = require("./db");
const httpError = (s, m) => Object.assign(new Error(m), { status: s });
const MAX = 256 * 1024; // every game's save together for an active player (ghost replays are dropped before this check)

let ready = null;
function ensure() {
  if (!ready) ready = (async () => {
    await db.run(engine === "postgres"
      ? "CREATE TABLE IF NOT EXISTS arcade_saves (user_id INTEGER PRIMARY KEY, data TEXT NOT NULL, updated_at TEXT NOT NULL)"
      : "CREATE TABLE IF NOT EXISTS arcade_saves (user_id INTEGER PRIMARY KEY, data TEXT NOT NULL, updated_at TEXT NOT NULL)");
  })().catch(e => { ready = null; throw e; });
  return ready;
}

// Ghost replays are large and only matter on the device that recorded them, so they never go on the account:
// they would push a save past the size limit and block the coins and skins from syncing.
function slim(blob) {
  if (blob && typeof blob === "object" && blob.games && typeof blob.games === "object") {
    for (const k of Object.keys(blob.games)) { const g = blob.games[k]; if (g && typeof g === "object" && !Array.isArray(g) && "ghosts" in g) delete g.ghosts; }
  }
  return blob;
}

async function load(user) {
  await ensure();
  if (!user || !user.id) return { save: null };
  const row = await db.get("SELECT data FROM arcade_saves WHERE user_id=?", user.id);
  if (!row) return { save: null };
  try { return { save: slim(JSON.parse(row.data)) }; } catch (e) { return { save: null }; }
}

// merge two save blobs so nothing is lost: coins take the higher value, owned/skin lists are unioned.
function merge(a, b) {
  a = a && typeof a === "object" ? a : {};
  b = b && typeof b === "object" ? b : {};
  const out = Object.assign({}, a, b);
  // wallet coins: keep the larger
  const ac = (a.wallet && a.wallet.coins) || a.coins || 0, bc = (b.wallet && b.wallet.coins) || b.coins || 0;
  const coins = Math.max(Number(ac) || 0, Number(bc) || 0);
  if (a.wallet || b.wallet) out.wallet = Object.assign({}, a.wallet, b.wallet, { coins });
  else out.coins = coins;
  // union any array fields named like owned lists, and merge shop.owned maps
  const unionArr = (x, y) => Array.from(new Set([...(Array.isArray(x) ? x : []), ...(Array.isArray(y) ? y : [])]));
  for (const k of Object.keys(out)) {
    if (Array.isArray(a[k]) || Array.isArray(b[k])) out[k] = unionArr(a[k], b[k]);
  }
  // games: a map of per-game save objects → merge owned arrays within each
  const mergeGames = (ga, gb) => {
    const g = Object.assign({}, ga);
    for (const key of Object.keys(gb || {})) {
      const va = (ga || {})[key], vb = gb[key];
      if (va && vb && typeof va === "object" && typeof vb === "object") {
        g[key] = Object.assign({}, va, vb);
        if (Array.isArray(va.owned) || Array.isArray(vb.owned)) g[key].owned = unionArr(va.owned, vb.owned);
        if (typeof va.coins === "number" || typeof vb.coins === "number") g[key].coins = Math.max(va.coins || 0, vb.coins || 0);
      } else g[key] = vb;
    }
    return g;
  };
  if (a.games || b.games) out.games = mergeGames(a.games, b.games);
  // shop.owned map union (booleans)
  if (a.shop || b.shop) {
    out.shop = Object.assign({}, a.shop, b.shop);
    out.shop.owned = Object.assign({}, (a.shop || {}).owned, (b.shop || {}).owned);
  }
  return out;
}

// Things you own only ever grow. Coins can go down (you spend them), but a purchase can never be un-bought, so whatever the stored
// save says is owned stays owned, even if the save being written is older.
function keepOwned(cur, blob) {
  const union = (x, y) => Array.from(new Set([...(Array.isArray(x) ? x : []), ...(Array.isArray(y) ? y : [])]));
  if (cur.shop && cur.shop.owned && typeof cur.shop.owned === "object") {
    blob.shop = blob.shop && typeof blob.shop === "object" ? blob.shop : {};
    blob.shop.owned = Object.assign({}, cur.shop.owned, blob.shop.owned);
  }
  // universal skins (shop.u): what you own and which games already refunded their old skins only ever grow
  if (cur.shop && cur.shop.u && typeof cur.shop.u === "object") {
    blob.shop = blob.shop && typeof blob.shop === "object" ? blob.shop : {};
    const a = cur.shop.u, b = blob.shop.u && typeof blob.shop.u === "object" ? blob.shop.u : {};
    const obj = x => (x && typeof x === "object" && !Array.isArray(x) ? x : {});
    blob.shop.u = Object.assign({}, a, b, { owned: Object.assign({}, obj(a.owned), obj(b.owned)), mig: Object.assign({}, obj(a.mig), obj(b.mig)) });
    if (!b.cur && a.cur) blob.shop.u.cur = a.cur;
  }
  if (cur.games && typeof cur.games === "object") {
    blob.games = blob.games && typeof blob.games === "object" ? blob.games : {};
    for (const k of Object.keys(cur.games)) {
      const a = cur.games[k], b = blob.games[k];
      if (a && Array.isArray(a.owned)) { blob.games[k] = Object.assign({}, b || a); blob.games[k].owned = union(a.owned, b && b.owned); }
    }
  }
  return blob;
}

// save the player's blob. If mergeWith is passed (first sync from a device), merge it with what's stored.
async function save(user, data, doMerge) {
  await ensure();
  if (!user || !user.id) throw httpError(401, "Log in to save your progress.");
  if (data == null || typeof data !== "object") throw httpError(400, "Nothing to save.");
  let blob = slim(JSON.parse(JSON.stringify(data)));
  const cur = await load(user);
  if (cur.save) blob = doMerge ? merge(cur.save, blob) : blob;
  if (cur.save) blob = keepOwned(cur.save, blob); // a stale save from another device must never take away something already owned
  const str = JSON.stringify(blob);
  if (str.length > MAX) throw httpError(413, "Save is too large.");
  const nowIso = new Date().toISOString();
  await db.run(
    engine === "postgres"
      ? "INSERT INTO arcade_saves(user_id,data,updated_at) VALUES(?,?,?) ON CONFLICT (user_id) DO UPDATE SET data=excluded.data, updated_at=excluded.updated_at"
      : "INSERT OR REPLACE INTO arcade_saves(user_id,data,updated_at) VALUES(?,?,?)",
    user.id, str, nowIso);
  return { ok: true, save: blob };
}

module.exports = { load, save, merge, keepOwned, slim, _ensure: ensure };
