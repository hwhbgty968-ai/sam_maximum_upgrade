// In-app notifications: messages that appear in a member's bell (from the Creator, or from Ezer itself).
// Admin and Investor invitations by username arrive here too, with Accept / Decline.
const { db } = require("./db");

const httpError = (status, message, code) => Object.assign(new Error(message), { status, code });
const clip = (s, n) => String(s || "").trim().slice(0, n);

// Which tab of the notifications centre each kind belongs to.
const CATEGORY = { friend: "social", admin_invite: "social", investor_invite: "social", group: "social", message: "social", report: "social", credits: "credits", update: "updates", sam: "sam" };
const categoryOf = k => CATEGORY[k] || "social";
async function send(userId, { kind = "message", title, body = "", data = null, fromId = null, push = true }) {
  // Also to the member's devices (push), if the server has set that up. Never blocks or fails the bell.
  if (push && module.exports.onSend) Promise.resolve().then(() => module.exports.onSend(userId, { kind, title: clip(title, 120) || "Notification", body: clip(body, 200) })).catch(() => {});
  return db.insert("INSERT INTO notifications(user_id, kind, title, body, data, from_id) VALUES(?,?,?,?,?,?)",
    userId, kind, clip(title, 120) || "Notification", clip(body, 2000), data ? JSON.stringify(data) : null, fromId);
}
async function list(userId, limit = 50) {
  const rows = await db.all(`SELECT n.id, n.kind, n.title, n.body, n.data, n.read_at, n.created_at, u.username AS from_name, u.role AS from_role
    FROM notifications n LEFT JOIN users u ON u.id=n.from_id WHERE n.user_id=? ORDER BY n.id DESC LIMIT ?`, userId, Math.min(Number(limit) || 50, 100));
  const out = [];
  for (const r of rows) {
    let data = null; try { data = r.data ? JSON.parse(r.data) : null; } catch {}
    // Invitations show whether they can still be answered. Each kind has its own table.
    if ((r.kind === "admin_invite" || r.kind === "investor_invite") && data?.inviteId) {
      const inv = await db.get(`SELECT status, expires_at FROM ${r.kind === "investor_invite" ? "investor_invites" : "admin_invites"} WHERE id=?`, data.inviteId);
      const expired = inv && inv.status === "pending" && String(inv.expires_at) <= new Date().toISOString().replace("T", " ").slice(0, 19);
      data.status = !inv ? "gone" : expired ? "expired" : inv.status;
    }
    out.push({ id: r.id, kind: r.kind, category: categoryOf(r.kind), title: r.title, body: r.body, data, read: !!r.read_at, createdAt: r.created_at, from: r.from_name ? (r.from_role === "owner" ? "the Creator" : r.from_name) : "Ezer" });
  }
  return out;
}
async function unread(userId) { return Number((await db.get("SELECT COUNT(*) AS c FROM notifications WHERE user_id=? AND read_at IS NULL", userId))?.c || 0); }
async function markRead(userId, id = null) {
  if (id) await db.run("UPDATE notifications SET read_at=datetime('now') WHERE user_id=? AND id=? AND read_at IS NULL", userId, id);
  else await db.run("UPDATE notifications SET read_at=datetime('now') WHERE user_id=? AND read_at IS NULL", userId);
}
// Only once per key (e.g. "credits-low:2026-11"), so a reminder never repeats.
async function sendOnce(userId, key, n) {
  const k = JSON.stringify({ ...(n.data || {}), once: key });
  if (await db.get("SELECT id FROM notifications WHERE user_id=? AND kind=? AND data=?", userId, n.kind || "message", k)) return null;
  return send(userId, { ...n, data: { ...(n.data || {}), once: key } });
}
// "What's new" in everyone's bell (one query), once per version.
async function announceToAll(version, note) {
  if (!note) return 0;
  const done = await db.get("SELECT value FROM app_settings WHERE key='bell_announced_version'");
  if (done?.value === version) return 0;
  await db.run("INSERT INTO app_settings(key,value) VALUES('bell_announced_version',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", version);
  const r = await db.run("INSERT INTO notifications(user_id, kind, title, body, data) SELECT id, 'update', ?, ?, ? FROM users WHERE COALESCE(disabled,0)=0",
    clip(note.title, 120), clip(note.body, 2000), JSON.stringify({ url: note.url || "/", version }));
  return Number(r?.changes ?? r ?? 0);
}
async function clearRead(userId) { return db.run("DELETE FROM notifications WHERE user_id=? AND read_at IS NOT NULL", userId); }
async function remove(userId, id) { return db.run("DELETE FROM notifications WHERE user_id=? AND id=?", userId, id); }
async function get(userId, id) {
  const r = await db.get("SELECT id, kind, data FROM notifications WHERE user_id=? AND id=?", userId, id);
  if (!r) throw httpError(404, "Notification not found.");
  let data = null; try { data = r.data ? JSON.parse(r.data) : null; } catch {}
  return { ...r, data };
}
module.exports = { send, sendOnce, announceToAll, clearRead, list, unread, markRead, remove, get, categoryOf };
