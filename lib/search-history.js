// Each account's recent Sam searches. The owner of the account can see them, clear them or switch saving off.
const { db } = require("./db");
const MAX = 50;
const key = userId => `search_hist:${Number(userId)}`;
async function list(userId) { try { return JSON.parse((await db.get("SELECT value FROM app_settings WHERE key=?", key(userId)))?.value || "[]"); } catch { return []; } }
async function add(userId, query, engine) {
  const q = String(query || "").replace(/\s+/g, " ").trim().slice(0, 200);
  if (!q) return;
  const next = [{ q, engine: String(engine || "").slice(0, 40), at: new Date().toISOString() }, ...(await list(userId))].slice(0, MAX);
  await db.run("INSERT INTO app_settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", key(userId), JSON.stringify(next));
}
const clear = userId => db.run("DELETE FROM app_settings WHERE key=?", key(userId));

module.exports = { MAX, list, add, clear };
