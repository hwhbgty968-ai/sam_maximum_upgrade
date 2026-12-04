// Public share links for Sam chats: read-only, a snapshot of the chat at the moment you shared it (messages you
// send afterwards aren't shown), and can be turned off at any time. Only normal chats (never Private Mode).
const crypto = require("crypto");
const { db } = require("./db");
const referrals = require("./referrals");
const httpError = (status, message) => Object.assign(new Error(message), { status });

async function create(userId, conversationId) {
  const c = await db.get("SELECT id, title FROM conversations WHERE id=? AND user_id=?", Number(conversationId) || 0, userId);
  if (!c) throw httpError(404, "Chat not found.");
  const upto = Number((await db.get("SELECT MAX(id) AS m FROM messages WHERE conversation_id=? AND user_id=?", c.id, userId))?.m || 0);
  if (!upto) throw httpError(400, "This chat is empty: say something to Sam first.");
  const n = Number((await db.get("SELECT COUNT(*) AS c FROM chat_shares WHERE user_id=? AND revoked_at IS NULL", userId)).c);
  if (n >= 100) throw httpError(429, "You have 100 share links already. Turn some off first.");
  const token = crypto.randomBytes(12).toString("base64url");
  await db.insert("INSERT INTO chat_shares(token, conversation_id, user_id, upto_id, title) VALUES(?,?,?,?,?)", token, c.id, userId, upto, String(c.title || "Sam chat").slice(0, 120));
  return { token, path: "/s/" + token };
}
async function list(userId, conversationId) {
  return (await db.all("SELECT token, title, views, created_at, upto_id FROM chat_shares WHERE user_id=? AND conversation_id=? AND revoked_at IS NULL ORDER BY id DESC", userId, Number(conversationId) || 0))
    .map(r => ({ token: r.token, path: "/s/" + r.token, views: Number(r.views || 0), createdAt: r.created_at }));
}
async function revoke(userId, token) {
  const n = await db.run("UPDATE chat_shares SET revoked_at=datetime('now') WHERE token=? AND user_id=? AND revoked_at IS NULL", String(token), userId);
  if (!n) throw httpError(404, "Link not found."); return { ok: true };
}
async function view(token, { count = false } = {}) {
  if (!/^[A-Za-z0-9_-]{12,40}$/.test(String(token))) return null;
  const s = await db.get("SELECT s.*, u.username, u.disabled FROM chat_shares s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.revoked_at IS NULL", token);
  if (!s || s.disabled) return null;
  const c = await db.get("SELECT id FROM conversations WHERE id=? AND user_id=?", s.conversation_id, s.user_id); if (!c) return null; // chat deleted → link dead
  const msgs = await db.all("SELECT role, content, model, created_at FROM messages WHERE conversation_id=? AND user_id=? AND id<=? AND role IN ('user','assistant') ORDER BY id LIMIT 400", s.conversation_id, s.user_id, s.upto_id);
  if (count) await db.run("UPDATE chat_shares SET views=COALESCE(views,0)+1 WHERE id=?", s.id).catch(() => {});
  const refCode = await referrals.getOrCreateCode(s.user_id).catch(() => null);
  return { title: s.title, by: s.username, refCode, sharedAt: s.created_at, messages: msgs.map(m => ({ role: m.role, content: String(m.content || "").slice(0, 60000), model: m.model || null })) };
}
module.exports = { create, list, revoke, view };
