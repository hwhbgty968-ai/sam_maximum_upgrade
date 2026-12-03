// Friends, profile pictures and reports (for Ezer Messages).
// - Friend requests must be accepted. Only friends can start a chat with you or add you to a group.
// - Blocking removes the friendship and pending requests, and stops new requests and messages both ways.
// - Reports go to Ezer's admins (with a copy of the reported message) and stay until an admin reviews them.
// - Profile pictures are small images (resized in the browser); only logged-in members can see them.
const { db } = require("./db");
const httpError = (status, message) => Object.assign(new Error(message), { status });
const MAX_AVATAR = 220000;
const pair = (a, b) => (a < b ? [a, b] : [b, a]);

async function byName(name) {
  const u = await db.get("SELECT id, username, disabled FROM users WHERE LOWER(username)=LOWER(?)", String(name || "").replace(/^@/, "").trim());
  if (!u || u.disabled) throw httpError(404, `There's no one called @${String(name || "").replace(/^@/, "")} on Ezer.`);
  return u;
}
async function blockedEither(a, b) { return !!(await db.get("SELECT 1 AS x FROM dm_blocks WHERE (user_id=? AND blocked_id=?) OR (user_id=? AND blocked_id=?)", a, b, b, a)); }
async function rel(a, b) { const [x, y] = pair(a, b); return db.get("SELECT * FROM dm_friends WHERE user_a=? AND user_b=?", x, y); }
// Admins and the Creator can always message each other, no friend request needed.
async function isStaff(id) { return !!(await db.get("SELECT 1 AS x FROM users WHERE id=? AND role IN ('admin','owner') AND COALESCE(disabled,0)=0", id)); }
async function areFriends(a, b) { if (await isStaff(a) && await isStaff(b)) return true; const r = await rel(a, b); return !!r && r.status === "accepted"; }

async function request(me, username) {
  const u = await byName(username);
  if (u.id === me.id) throw httpError(400, "You can't friend yourself.");
  if (await blockedEither(me.id, u.id)) throw httpError(403, "You can't send a friend request to this person.");
  const r = await rel(me.id, u.id), [x, y] = pair(me.id, u.id);
  if (r?.status === "accepted") return { status: "friends", username: u.username };
  if (r?.status === "pending") {
    if (r.requested_by === me.id) return { status: "sent", username: u.username };
    await db.run("UPDATE dm_friends SET status='accepted', responded_at=datetime('now') WHERE user_a=? AND user_b=?", x, y); // they'd already asked you
    return { status: "friends", username: u.username, accepted: true };
  }
  const pendingOut = Number((await db.get("SELECT COUNT(*) AS c FROM dm_friends WHERE requested_by=? AND status='pending'", me.id)).c);
  if (pendingOut >= 100) throw httpError(429, "You have lots of friend requests waiting already. Wait for some answers first.");
  await db.run("INSERT INTO dm_friends(user_a, user_b, requested_by, status) VALUES(?,?,?,'pending')", x, y, me.id);
  return { status: "sent", username: u.username, toId: u.id };
}
async function respond(me, username, accept) {
  const u = await byName(username), r = await rel(me.id, u.id), [x, y] = pair(me.id, u.id);
  if (!r || r.status !== "pending" || r.requested_by === me.id) throw httpError(404, "There's no friend request from them.");
  if (accept) await db.run("UPDATE dm_friends SET status='accepted', responded_at=datetime('now') WHERE user_a=? AND user_b=?", x, y);
  else await db.run("DELETE FROM dm_friends WHERE user_a=? AND user_b=?", x, y);
  return { status: accept ? "friends" : "declined", username: u.username, toId: u.id };
}
async function remove(me, username) { // unfriend, or cancel a request you sent
  const u = await byName(username), [x, y] = pair(me.id, u.id);
  await db.run("DELETE FROM dm_friends WHERE user_a=? AND user_b=?", x, y); return { ok: true };
}
async function list(me) {
  const rows = await db.all(`SELECT f.*, u.id AS uid, u.username, u.display_name, u.avatar_at FROM dm_friends f JOIN users u ON u.id = CASE WHEN f.user_a=? THEN f.user_b ELSE f.user_a END
    WHERE (f.user_a=? OR f.user_b=?) AND (u.disabled IS NULL OR u.disabled=0) ORDER BY LOWER(u.username)`, me.id, me.id, me.id);
  const card = r => ({ username: r.username, name: r.display_name || null, avatar: r.avatar_at || null, since: r.responded_at || r.created_at });
  return { friends: rows.filter(r => r.status === "accepted").map(card), incoming: rows.filter(r => r.status === "pending" && r.requested_by !== me.id).map(card), sent: rows.filter(r => r.status === "pending" && r.requested_by === me.id).map(card) };
}
async function friendIds(userId) {
  const staff = (await isStaff(userId)) ? (await db.all("SELECT id FROM users WHERE role IN ('admin','owner') AND COALESCE(disabled,0)=0 AND id<>?", userId)).map(r => r.id) : [];
  return new Set([...staff, ...(await db.all("SELECT CASE WHEN user_a=? THEN user_b ELSE user_a END AS id FROM dm_friends WHERE (user_a=? OR user_b=?) AND status='accepted'", userId, userId, userId)).map(r => r.id)]); }
async function status(me, username) {
  const u = await byName(username); if (u.id === me.id) return { status: "you" };
  if (await db.get("SELECT 1 AS x FROM dm_blocks WHERE user_id=? AND blocked_id=?", me.id, u.id)) return { status: "blocked" };
  const r = await rel(me.id, u.id); return { status: !r ? "none" : r.status === "accepted" ? "friends" : r.requested_by === me.id ? "sent" : "incoming" };
}
async function onBlock(meId, otherId) { const [x, y] = pair(meId, otherId); await db.run("DELETE FROM dm_friends WHERE user_a=? AND user_b=?", x, y); }

// ---- Profile pictures ----
async function setAvatar(userId, dataUrl) {
  const s = String(dataUrl || "");
  if (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(s)) throw httpError(400, "That isn't a picture Ezer can use (PNG, JPG or WebP).");
  if (s.length > MAX_AVATAR) throw httpError(413, "That picture is too big. Try a smaller one.");
  const at = new Date().toISOString();
  await db.run("UPDATE users SET avatar=?, avatar_at=? WHERE id=?", s, at, userId); return { avatar: at };
}
async function clearAvatar(userId) { await db.run("UPDATE users SET avatar=NULL, avatar_at=NULL WHERE id=?", userId); return { avatar: null }; }
async function avatarOf(username) {
  const r = await db.get("SELECT avatar, avatar_at FROM users WHERE LOWER(username)=LOWER(?) AND (disabled IS NULL OR disabled=0)", String(username || ""));
  if (!r?.avatar) return null;
  const m = r.avatar.match(/^data:(image\/(?:png|jpeg|webp));base64,(.+)$/); return m ? { type: m[1], data: Buffer.from(m[2], "base64"), at: r.avatar_at } : null;
}
async function avatarStamps(usernames) {
  const names = [...new Set(usernames.map(String))].slice(0, 500); if (!names.length) return {};
  const rows = await db.all(`SELECT username, avatar_at FROM users WHERE username IN (${names.map(() => "?").join(",")}) AND avatar_at IS NOT NULL`, ...names);
  return Object.fromEntries(rows.map(r => [r.username, r.avatar_at]));
}

// ---- Reports ----
const REASONS = { racism: "Racism or discrimination", bullying: "Bullying or harassment", hate: "Hate speech or threats", sexual: "Sexual or inappropriate content", grooming: "An adult acting creepy or asking to meet", selfharm: "Self-harm or someone at risk", violence: "Violence or dangerous activities", spam: "Spam, scams or phishing", impersonation: "Pretending to be someone else", privacy: "Sharing private info or photos", other: "Something else" };
const BLOCK_REASONS = { racism: "Racism or discrimination", bullying: "Bullying or harassment", hate: "Hate speech or threats", sexual: "Sexual or inappropriate content", creepy: "Makes me uncomfortable", spam: "Spam or scams", annoying: "Too many messages", dontknow: "I don't know them", other: "Something else" };
async function report(me, { username, messageId, reason, details } = {}) {
  if (!REASONS[reason]) throw httpError(400, "Pick a reason.");
  let msg = null, u;
  if (messageId) {
    msg = await db.get("SELECT x.id, x.thread_id, x.user_id, x.body, x.kind, x.meta FROM dm_messages x JOIN dm_members m ON m.thread_id=x.thread_id AND m.user_id=? WHERE x.id=?", me.id, Number(messageId) || 0);
    if (!msg) throw httpError(404, "Message not found.");
    if (/"sam":true/.test(msg.meta || "")) throw httpError(400, "That message is from Sam. Use 💡 Ideas or tell the Creator if Sam said something wrong.");
    u = await db.get("SELECT id, username FROM users WHERE id=?", msg.user_id);
  } else u = await byName(username);
  if (!u || u.id === me.id) throw httpError(400, "You can't report yourself.");
  const recent = Number((await db.get("SELECT COUNT(*) AS c FROM dm_reports WHERE reporter_id=? AND created_at > ?", me.id, new Date(Date.now() - 3600e3).toISOString().replace("T", " ").slice(0, 19))).c);
  if (recent >= 20) throw httpError(429, "You've sent a lot of reports this hour. An admin will look at them soon.");
  const snapshot = msg ? (msg.kind === "image" ? "[photo]" : msg.kind === "chat" ? "[shared Sam chat]" : String(msg.body || "").slice(0, 2000)) : null;
  const id = await db.insert("INSERT INTO dm_reports(reporter_id, reported_id, message_id, thread_id, reason, details, snapshot, ai_status) VALUES(?,?,?,?,?,?,?,'pending')",
    me.id, u.id, msg?.id || null, msg?.thread_id || null, reason, String(details || "").trim().slice(0, 1000), snapshot);
  return { id, reported: u.username, reportedId: u.id };
}
// The conversation around a report, for Sam's check. Message report: up to 40 messages around it in that chat.
// User report: the latest 40 messages from chats the reporter shares with them. Only kept if Sam escalates.
async function context(reportId) {
  const r = await db.get("SELECT * FROM dm_reports WHERE id=?", reportId); if (!r) return null;
  let rows;
  if (r.message_id) {
    const before = await db.all("SELECT x.id, x.kind, x.body, x.meta, x.created_at, x.deleted_at, u.username FROM dm_messages x LEFT JOIN users u ON u.id=x.user_id WHERE x.thread_id=? AND x.id<=? ORDER BY x.id DESC LIMIT 25", r.thread_id, r.message_id);
    const after = await db.all("SELECT x.id, x.kind, x.body, x.meta, x.created_at, x.deleted_at, u.username FROM dm_messages x LEFT JOIN users u ON u.id=x.user_id WHERE x.thread_id=? AND x.id>? ORDER BY x.id LIMIT 15", r.thread_id, r.message_id);
    rows = [...before.reverse(), ...after];
  } else {
    rows = (await db.all(`SELECT x.id, x.kind, x.body, x.meta, x.created_at, x.deleted_at, u.username FROM dm_messages x LEFT JOIN users u ON u.id=x.user_id
      WHERE x.thread_id IN (SELECT a.thread_id FROM dm_members a JOIN dm_members b ON b.thread_id=a.thread_id WHERE a.user_id=? AND b.user_id=?) AND (x.user_id=? OR x.user_id=?) ORDER BY x.id DESC LIMIT 40`, r.reporter_id, r.reported_id, r.reporter_id, r.reported_id)).reverse();
  }
  return { report: r, messages: rows.filter(m => m.kind !== "system").map(m => ({ id: m.id, who: /"sam":true/.test(m.meta || "") ? "Sam" : m.username, text: m.deleted_at ? (m.id === r.message_id ? "[deleted after the report] " + (r.snapshot || "") : "[deleted]") : m.kind === "image" ? "[photo]" : m.kind === "chat" ? "[shared a Sam chat]" : String(m.body || "").slice(0, 1500), at: m.created_at, reported: m.id === r.message_id })) };
}
async function setTriage(reportId, { escalate, severity, summary, messages }) {
  await db.run("UPDATE dm_reports SET ai_status=?, ai_severity=?, ai_summary=?, evidence=? WHERE id=?", escalate ? "escalated" : "cleared",
    ["low", "medium", "high", "urgent"].includes(severity) ? severity : "medium", String(summary || "").slice(0, 800), escalate ? JSON.stringify(messages || []) : null, reportId);
}
async function reports({ status = "open" } = {}) {
  const rows = await db.all(`SELECT r.*, a.username AS reporter, b.username AS reported, b.disabled AS reported_disabled,
      (SELECT COUNT(*) FROM dm_reports z WHERE z.reported_id=r.reported_id) AS total_against
    FROM dm_reports r LEFT JOIN users a ON a.id=r.reporter_id LEFT JOIN users b ON b.id=r.reported_id WHERE r.status=? ORDER BY CASE r.ai_status WHEN 'escalated' THEN 0 WHEN 'pending' THEN 1 ELSE 2 END, CASE r.ai_severity WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END, r.id DESC LIMIT 200`, status === "closed" ? "closed" : "open");
  // Admins only ever see the chat when Sam escalated the report; otherwise just the report itself.
  return rows.map(r => ({ id: r.id, reporter: r.reporter, reported: r.reported, reportedId: r.reported_id, reportedDisabled: !!r.reported_disabled, totalAgainst: Number(r.total_against),
    reason: r.reason, details: r.details, createdAt: r.created_at, status: r.status, ai: { status: r.ai_status, severity: r.ai_severity, summary: r.ai_summary },
    snapshot: r.ai_status === "escalated" ? r.snapshot : null, evidence: r.ai_status === "escalated" && r.evidence ? JSON.parse(r.evidence) : null, adminNote: r.admin_note }));
}
async function closeReport(adminId, id, note) {
  const n = await db.run("UPDATE dm_reports SET status='closed', reviewed_by=?, reviewed_at=datetime('now'), admin_note=? WHERE id=? AND status='open'", adminId, String(note || "").slice(0, 500), Number(id) || 0);
  if (!n) throw httpError(404, "Report not found (or already closed)."); return { ok: true };
}
module.exports = { isStaff, BLOCK_REASONS, context, setTriage, request, respond, remove, list, friendIds, areFriends, status, onBlock, setAvatar, clearAvatar, avatarOf, avatarStamps, report, reports, closeReport, REASONS, byName };
