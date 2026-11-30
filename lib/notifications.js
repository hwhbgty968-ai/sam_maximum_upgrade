// In-app notifications: messages that appear in a member's bell (from the Creator, or from Ezer itself).
// Admin invitations by username arrive here too, with Accept / Decline.
const { db } = require("./db");

const httpError = (status, message, code) => Object.assign(new Error(message), { status, code });
const clip = (s, n) => String(s || "").trim().slice(0, n);

async function send(userId, { kind = "message", title, body = "", data = null, fromId = null }) {
  // Also to the member's devices (push), if the server has set that up. Never blocks or fails the bell.
  if (module.exports.onSend) Promise.resolve().then(() => module.exports.onSend(userId, { kind, title: clip(title, 120) || "Notification", body: clip(body, 200) })).catch(() => {});
  return db.insert("INSERT INTO notifications(user_id, kind, title, body, data, from_id) VALUES(?,?,?,?,?,?)",
    userId, kind, clip(title, 120) || "Notification", clip(body, 2000), data ? JSON.stringify(data) : null, fromId);
}
async function list(userId, limit = 50) {
  const rows = await db.all(`SELECT n.id, n.kind, n.title, n.body, n.data, n.read_at, n.created_at, u.username AS from_name, u.role AS from_role
    FROM notifications n LEFT JOIN users u ON u.id=n.from_id WHERE n.user_id=? ORDER BY n.id DESC LIMIT ?`, userId, Math.min(Number(limit) || 50, 100));
  const out = [];
  for (const r of rows) {
    let data = null; try { data = r.data ? JSON.parse(r.data) : null; } catch {}
    // Admin invitations show whether they can still be answered.
    if (r.kind === "admin_invite" && data?.inviteId) {
      const inv = await db.get("SELECT status, expires_at FROM admin_invites WHERE id=?", data.inviteId);
      const expired = inv && inv.status === "pending" && String(inv.expires_at) <= new Date().toISOString().replace("T", " ").slice(0, 19);
      data.status = !inv ? "gone" : expired ? "expired" : inv.status;
    }
    out.push({ id: r.id, kind: r.kind, title: r.title, body: r.body, data, read: !!r.read_at, createdAt: r.created_at, from: r.from_name ? (r.from_role === "owner" ? "the Creator" : r.from_name) : "Ezer" });
  }
  return out;
}
async function unread(userId) { return Number((await db.get("SELECT COUNT(*) AS c FROM notifications WHERE user_id=? AND read_at IS NULL", userId))?.c || 0); }
async function markRead(userId, id = null) {
  if (id) await db.run("UPDATE notifications SET read_at=datetime('now') WHERE user_id=? AND id=? AND read_at IS NULL", userId, id);
  else await db.run("UPDATE notifications SET read_at=datetime('now') WHERE user_id=? AND read_at IS NULL", userId);
}
async function remove(userId, id) { return db.run("DELETE FROM notifications WHERE user_id=? AND id=?", userId, id); }
async function get(userId, id) {
  const r = await db.get("SELECT id, kind, data FROM notifications WHERE user_id=? AND id=?", userId, id);
  if (!r) throw httpError(404, "Notification not found.");
  let data = null; try { data = r.data ? JSON.parse(r.data) : null; } catch {}
  return { ...r, data };
}
module.exports = { send, list, unread, markRead, remove, get };
