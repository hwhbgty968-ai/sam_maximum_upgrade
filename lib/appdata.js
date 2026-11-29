// Ezer 44: every app gets its own little database ("collections" of JSON records), used through window.ezer.db
// inside the app. The app runs in a sandbox and talks to Ezer only by postMessage, through Ezer's own page.
//   - In the App Builder preview, the app's owner reads and writes everything.
//   - In a published app (ezer.uk/a/<name>), visitors can read all records and add new ones (if the owner allows
//     it); they can only change or delete records they added themselves.
const crypto = require("crypto");
const { db } = require("./db");
const httpError = (status, message) => Object.assign(new Error(message), { status });
const MAX_ROWS = Number(process.env.APP_DATA_MAX_ROWS) || 5000, MAX_BYTES = 10000, COL_RE = /^[A-Za-z][\w-]{0,39}$/;
const RESERVED = new Set(["admin", "api", "games", "oauth", "privacy", "terms", "invite", "reset", "verify-email", "a", "ezer", "sam", "login", "static", "assets"]);

function col(c) { c = String(c || ""); if (!COL_RE.test(c)) throw httpError(400, "Collection names are letters, numbers, - and _ (start with a letter)."); return c; }
function clean(obj) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) throw httpError(400, "A record must be an object, like { name: 'Sam' }.");
  const o = {}; for (const [k, v] of Object.entries(obj)) if (!["id", "createdAt", "updatedAt", "mine"].includes(k)) o[String(k).slice(0, 60)] = v;
  const s = JSON.stringify(o); if (s.length > MAX_BYTES) throw httpError(413, "That record is too big (max 10 KB).");
  return s;
}
const out = (r, visitor) => ({ ...JSON.parse(r.data), id: r.id, createdAt: r.created_at, updatedAt: r.updated_at, ...(visitor !== undefined ? { mine: !!visitor && r.visitor === visitor } : {}) });

async function list(appId, collection, { limit = 500, visitor } = {}) {
  const rows = await db.all("SELECT * FROM app_data WHERE app_id=? AND collection=? ORDER BY id LIMIT ?", appId, col(collection), Math.min(Number(limit) || 500, 2000));
  return rows.map(r => out(r, visitor));
}
async function add(app, collection, data, { visitor = null } = {}) {
  const c = col(collection), s = clean(data);
  const n = Number((await db.get("SELECT COUNT(*) AS c FROM app_data WHERE app_id=?", app.id))?.c || 0);
  if (n >= MAX_ROWS) throw httpError(409, `This app's database is full (${MAX_ROWS} records).`);
  const id = await db.insert("INSERT INTO app_data(app_id, user_id, collection, data, visitor) VALUES(?,?,?,?,?)", app.id, app.user_id, c, s, visitor);
  return out(await db.get("SELECT * FROM app_data WHERE id=?", id), visitor ?? undefined);
}
async function update(app, collection, id, patch, { visitor = null, owner = false } = {}) {
  const r = await db.get("SELECT * FROM app_data WHERE id=? AND app_id=? AND collection=?", Number(id) || 0, app.id, col(collection));
  if (!r) throw httpError(404, "Record not found.");
  if (!owner && (!visitor || r.visitor !== visitor)) throw httpError(403, "You can only change records you added.");
  const s = clean({ ...JSON.parse(r.data), ...(patch && typeof patch === "object" ? patch : {}) });
  await db.run("UPDATE app_data SET data=?, updated_at=datetime('now') WHERE id=?", s, r.id);
  return out(await db.get("SELECT * FROM app_data WHERE id=?", r.id), owner ? undefined : visitor);
}
async function remove(app, collection, id, { visitor = null, owner = false } = {}) {
  const r = await db.get("SELECT * FROM app_data WHERE id=? AND app_id=? AND collection=?", Number(id) || 0, app.id, col(collection));
  if (!r) throw httpError(404, "Record not found.");
  if (!owner && (!visitor || r.visitor !== visitor)) throw httpError(403, "You can only delete records you added.");
  await db.run("DELETE FROM app_data WHERE id=?", r.id); return { ok: true };
}
async function collections(appId) { return db.all("SELECT collection, COUNT(*) AS count FROM app_data WHERE app_id=? GROUP BY collection ORDER BY collection", appId); }
async function clearAll(appId) { return db.run("DELETE FROM app_data WHERE app_id=?", appId); }

// Publishing: a short, unique public name.
function cleanSlug(s) { return String(s || "").toLowerCase().trim().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40); }
async function publish(userId, appId, { slug, publicWrite = true } = {}) {
  const app = await db.get("SELECT * FROM workspace_apps WHERE id=? AND user_id=?", appId, userId);
  if (!app) throw httpError(404, "App not found.");
  let s = cleanSlug(slug || app.slug || app.title);
  if (s.length < 3) s = (s + "-app-" + crypto.randomBytes(2).toString("hex")).replace(/^-/, "");
  if (RESERVED.has(s)) throw httpError(400, "That name is reserved. Pick another.");
  const taken = await db.get("SELECT id FROM workspace_apps WHERE slug=? AND id<>?", s, app.id);
  if (taken) throw httpError(409, `"${s}" is already taken. Try another name.`);
  await db.run("UPDATE workspace_apps SET slug=?, published=1, published_at=datetime('now'), public_write=? WHERE id=?", s, publicWrite ? 1 : 0, app.id);
  return { slug: s, published: true, publicWrite: !!publicWrite };
}
async function unpublish(userId, appId) {
  const n = await db.run("UPDATE workspace_apps SET published=0 WHERE id=? AND user_id=?", appId, userId);
  if (!n) throw httpError(404, "App not found."); return { published: false };
}
async function bySlug(slug) { return db.get("SELECT id, user_id, title, html, slug, published, public_write FROM workspace_apps WHERE slug=? AND published=1", cleanSlug(slug)); }

module.exports = { list, add, update, remove, collections, clearAll, publish, unpublish, bySlug, cleanSlug, MAX_ROWS };
