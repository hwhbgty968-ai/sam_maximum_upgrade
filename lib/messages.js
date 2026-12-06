// Ezer Messages: texting between Ezer members, like a normal messaging app.
// - One-to-one chats and group chats (up to 50 people), found by username.
// - Replies, reactions, edit, delete for everyone, photos, read receipts ("Seen"), typing dots, unread counts,
//   mute, pin, search, leave, block.
// - Share a Sam chat into a conversation: everyone in it can read that Sam chat (always the latest version) and
//   copy it into their own chats to carry on. Only normal chats can be shared (never Private Mode), and only by
//   their owner. Access stays while the share message exists; deleting the message removes the access.
// - @Sam: mention Sam in any conversation and he answers there (billed to the person who asked).
// Every check happens here on the server: you only ever see conversations you're a member of.
const { db } = require("./db");
const friends = require("./friends");
const NOT_FRIENDS = name => httpError(403, `You and @${name} aren't friends yet. Send a friend request first (Friends tab): they need to accept before you can message.`);
const httpError = (status, message) => Object.assign(new Error(message), { status });
const MAX_TEXT = 4000, MAX_IMAGE = 900000, MAX_GROUP = 50, EDIT_WINDOW_MS = 24 * 3600 * 1000;
const EMOJI = ["👍", "❤️", "😂", "😮", "😢", "🔥", "🎉", "👏", "🙏", "💯"];
const parse = s => { try { return JSON.parse(s || "{}") || {}; } catch { return {}; } };

const LOCKED = () => httpError(423, "This chat is locked. Enter your chat PIN to open it.");
// Locked chats (Max and above): only the person who locked it is affected; they need their PIN to open it.
function assertOpen(mem, opts = {}) { if (mem.locked && !opts.unlocked) throw LOCKED(); return mem; }
async function memberOf(userId, threadId) {
  const m = await db.get("SELECT * FROM dm_members WHERE thread_id=? AND user_id=? AND left_at IS NULL", Number(threadId) || 0, userId);
  if (!m) throw httpError(404, "Conversation not found.");
  return m;
}
async function blocked(a, b) { return !!(await db.get("SELECT 1 AS x FROM dm_blocks WHERE (user_id=? AND blocked_id=?) OR (user_id=? AND blocked_id=?)", a, b, b, a)); }
async function userByName(name) {
  const u = await db.get("SELECT id, username, disabled FROM users WHERE LOWER(username)=LOWER(?)", String(name || "").replace(/^@/, "").trim());
  if (!u || u.disabled) throw httpError(404, `There's no one called @${String(name || "").replace(/^@/, "")} on Ezer.`);
  return u;
}
async function system(threadId, userId, text) {
  await db.insert("INSERT INTO dm_messages(thread_id, user_id, kind, body) VALUES(?,?,?,?)", threadId, userId, "system", text);
  await db.run("UPDATE dm_threads SET updated_at=datetime('now') WHERE id=?", threadId);
}

// ---- The staff group: every admin and the Creator, kept up to date automatically ----
async function syncStaff() {
  const staff = await db.all("SELECT id, role FROM users WHERE role IN ('admin','owner') AND COALESCE(disabled,0)=0 ORDER BY CASE role WHEN 'owner' THEN 0 ELSE 1 END, id");
  let t = await db.get("SELECT id FROM dm_threads WHERE system='staff'");
  if (!t && staff.length < 2) return null;
  if (!t) { const id = await db.insert("INSERT INTO dm_threads(kind, title, created_by, system) VALUES('group', '👑 Ezer Staff', ?, 'staff')", staff[0].id); t = { id }; await system(id, staff[0].id, "Ezer's staff chat: every admin and the Creator are in here automatically."); }
  const ids = new Set(staff.map(u => u.id));
  const members = await db.all("SELECT user_id, left_at FROM dm_members WHERE thread_id=?", t.id), have = new Map(members.map(m => [m.user_id, m]));
  for (const u of staff) { const m = have.get(u.id); if (!m) await db.run("INSERT INTO dm_members(thread_id, user_id, role) VALUES(?,?,?)", t.id, u.id, u.role === "owner" ? "owner" : "member"); else if (m.left_at) await db.run("UPDATE dm_members SET left_at=NULL WHERE thread_id=? AND user_id=?", t.id, u.id); }
  for (const m of members) if (!ids.has(m.user_id) && !m.left_at) await db.run("UPDATE dm_members SET left_at=datetime('now') WHERE thread_id=? AND user_id=?", t.id, m.user_id);
  return t.id;
}
const STAFF_ONLY = () => httpError(400, "That's Ezer's staff chat: everyone on the staff is in it automatically.");
const CONFIRM_ONLY = () => httpError(400, "That's your personal Sam Confirmations inbox.");
async function systemType(threadId) { return (await db.get("SELECT system FROM dm_threads WHERE id=?", threadId))?.system || null; }
async function assertNotSystem(threadId) {
  const s = await systemType(threadId);
  if (s === "staff") throw STAFF_ONLY();
  if (s) throw CONFIRM_ONLY();
}
async function sendSecurityMessage(userId, text) {
  const uid = Number(userId);
  if (!uid) return null;
  const sysKey = `confirm:${uid}`;
  let t = await db.get("SELECT id FROM dm_threads WHERE system=?", sysKey);
  if (!t) {
    const id = await db.insert("INSERT INTO dm_threads(kind, title, created_by, system) VALUES('group', '🔒 Sam Confirmations', ?, ?)", uid, sysKey);
    await db.run("INSERT INTO dm_members(thread_id, user_id, role) VALUES(?,?,'member')", id, uid);
    t = { id };
  } else {
    await db.run("UPDATE dm_members SET left_at=NULL WHERE thread_id=? AND user_id=?", t.id, uid);
  }
  const msgId = await db.insert(
    "INSERT INTO dm_messages(thread_id, user_id, kind, body, meta) VALUES(?,?,?,?,?)",
    t.id, 0, "text", String(text || "").slice(0, MAX_TEXT), JSON.stringify({ sam: true, security: true })
  );
  await db.run("UPDATE dm_threads SET updated_at=datetime('now') WHERE id=?", t.id);
  return { threadId: t.id, messageId: msgId };
}

// ---- Conversations ----
async function startDirect(me, username) {
  const other = await userByName(username);
  if (other.id === me.id) throw httpError(400, "That's you! Pick someone else.");
  if (await blocked(me.id, other.id)) throw httpError(403, "You can't message this person.");
  if (!(await friends.areFriends(me.id, other.id))) throw NOT_FRIENDS(other.username);
  const existing = await db.get(`SELECT t.id FROM dm_threads t JOIN dm_members a ON a.thread_id=t.id AND a.user_id=? JOIN dm_members b ON b.thread_id=t.id AND b.user_id=?
    WHERE t.kind='direct'`, me.id, other.id);
  if (existing) { await db.run("UPDATE dm_members SET left_at=NULL WHERE thread_id=? AND user_id=?", existing.id, me.id); return { id: existing.id }; }
  return db.tx(async t => {
    const id = await t.insert("INSERT INTO dm_threads(kind, created_by) VALUES('direct', ?)", me.id);
    for (const u of [me.id, other.id]) await t.run("INSERT INTO dm_members(thread_id, user_id, role) VALUES(?,?,?)", id, u, u === me.id ? "owner" : "member");
    return { id };
  });
}
async function startGroup(me, { title, usernames = [] } = {}) {
  const name = String(title || "").trim().slice(0, 60); if (!name) throw httpError(400, "Give the group a name.");
  const people = [];
  for (const n of [...new Set((usernames || []).map(x => String(x).replace(/^@/, "").toLowerCase()))].slice(0, MAX_GROUP - 1)) {
    const u = await userByName(n); if (u.id === me.id || await blocked(me.id, u.id)) continue;
    if (!(await friends.areFriends(me.id, u.id))) throw NOT_FRIENDS(u.username);
    people.push(u);
  }
  if (!people.length) throw httpError(400, "Add at least one person.");
  const id = await db.tx(async t => {
    const id = await t.insert("INSERT INTO dm_threads(kind, title, created_by) VALUES('group', ?, ?)", name, me.id);
    await t.run("INSERT INTO dm_members(thread_id, user_id, role) VALUES(?,?,'owner')", id, me.id);
    for (const u of people) await t.run("INSERT INTO dm_members(thread_id, user_id, role) VALUES(?,?,'member')", id, u.id);
    return id;
  });
  await system(id, me.id, `@${me.username} made the group "${name}" with ${people.map(u => "@" + u.username).join(", ")}`);
  return { id };
}
async function addPeople(me, threadId, usernames = []) {
  await assertNotSystem(Number(threadId));
  const m = await memberOf(me.id, threadId), t = await db.get("SELECT * FROM dm_threads WHERE id=?", m.thread_id);
  if (t.kind !== "group") throw httpError(400, "Make a group to add more people.");
  const count = Number((await db.get("SELECT COUNT(*) AS c FROM dm_members WHERE thread_id=? AND left_at IS NULL", t.id)).c);
  const added = [];
  for (const n of usernames.slice(0, MAX_GROUP)) {
    if (count + added.length >= MAX_GROUP) break;
    const u = await userByName(n); if (await blocked(me.id, u.id)) continue;
    if (!(await friends.areFriends(me.id, u.id))) throw NOT_FRIENDS(u.username);
    const was = await db.get("SELECT left_at FROM dm_members WHERE thread_id=? AND user_id=?", t.id, u.id);
    if (was && !was.left_at) continue;
    if (was) await db.run("UPDATE dm_members SET left_at=NULL, joined_at=datetime('now') WHERE thread_id=? AND user_id=?", t.id, u.id);
    else await db.run("INSERT INTO dm_members(thread_id, user_id, role) VALUES(?,?,'member')", t.id, u.id);
    added.push(u.username);
  }
  if (added.length) await system(t.id, me.id, `@${me.username} added ${added.map(x => "@" + x).join(", ")}`);
  return { added };
}
async function removePerson(me, threadId, username) {
  await assertNotSystem(Number(threadId));
  const m = await memberOf(me.id, threadId); if (m.role !== "owner") throw httpError(403, "Only the group's creator can remove people.");
  const u = await userByName(username); if (u.id === me.id) throw httpError(400, "Use Leave to leave the group.");
  await db.run("UPDATE dm_members SET left_at=datetime('now') WHERE thread_id=? AND user_id=? AND left_at IS NULL", m.thread_id, u.id);
  await system(m.thread_id, me.id, `@${me.username} removed @${u.username}`); return { ok: true };
}
async function leave(me, threadId) {
  await assertNotSystem(Number(threadId));
  const m = await memberOf(me.id, threadId), t = await db.get("SELECT kind FROM dm_threads WHERE id=?", m.thread_id);
  await db.run("UPDATE dm_members SET left_at=datetime('now') WHERE thread_id=? AND user_id=?", m.thread_id, me.id);
  if (t.kind === "group") {
    await system(m.thread_id, me.id, `@${me.username} left`);
    if (m.role === "owner") { const next = await db.get("SELECT user_id FROM dm_members WHERE thread_id=? AND left_at IS NULL ORDER BY joined_at LIMIT 1", m.thread_id); if (next) await db.run("UPDATE dm_members SET role='owner' WHERE thread_id=? AND user_id=?", m.thread_id, next.user_id); }
  }
  return { ok: true };
}
async function settings(me, threadId, { title, muted, pinned } = {}) {
  const m = await memberOf(me.id, threadId);
  if (title !== undefined) { await assertNotSystem(m.thread_id);
    const t = await db.get("SELECT kind FROM dm_threads WHERE id=?", m.thread_id); const name = String(title).trim().slice(0, 60);
    if (t.kind !== "group" || !name) throw httpError(400, "Only groups have a name.");
    await db.run("UPDATE dm_threads SET title=? WHERE id=?", name, m.thread_id); await system(m.thread_id, me.id, `@${me.username} renamed the group to "${name}"`);
  }
  if (muted !== undefined) await db.run("UPDATE dm_members SET muted=? WHERE thread_id=? AND user_id=?", muted ? 1 : 0, m.thread_id, me.id);
  if (pinned !== undefined) await db.run("UPDATE dm_members SET pinned=? WHERE thread_id=? AND user_id=?", pinned ? 1 : 0, m.thread_id, me.id);
  return { ok: true };
}

async function threads(me, { unlocked = false } = {}) {
  if (["admin", "owner"].includes(me.role)) await syncStaff().catch(() => {});
  const rows = await db.all(`SELECT t.id, t.kind, t.title, t.system, t.updated_at, t.avatar_at, t.sam_mode, m.muted, m.pinned, m.locked, m.last_read_id, m.role
    FROM dm_threads t JOIN dm_members m ON m.thread_id=t.id AND m.user_id=? AND m.left_at IS NULL ORDER BY m.pinned DESC, t.updated_at DESC LIMIT 200`, me.id);
  const out = [];
  for (const r of rows) {
    const members = await db.all("SELECT u.id, u.username, u.display_name FROM dm_members m JOIN users u ON u.id=m.user_id WHERE m.thread_id=? AND m.left_at IS NULL ORDER BY u.username", r.id);
    const last = await db.get("SELECT m.id, m.kind, m.body, CASE WHEN m.kind IN ('image','snap') THEN NULL ELSE m.meta END AS meta, m.deleted_at, m.created_at, u.username FROM dm_messages m LEFT JOIN users u ON u.id=m.user_id WHERE m.thread_id=? ORDER BY m.id DESC LIMIT 1", r.id);
    const unread = Number((await db.get("SELECT COUNT(*) AS c FROM dm_messages WHERE thread_id=? AND id>? AND user_id<>? AND kind<>'system'", r.id, r.last_read_id || 0, me.id)).c);
    const others = members.filter(x => x.id !== me.id);
    out.push({ id: r.id, kind: r.kind, title: r.kind === "group" ? r.title : (others[0] ? "@" + others[0].username : "Just you"), subName: r.kind === "direct" && others[0] ? others[0].display_name || null : null, friend: r.kind === "direct" && others[0] ? await friends.areFriends(me.id, others[0].id) : null, members: members.map(x => x.username),
      avatarAt: r.kind === "group" ? r.avatar_at || null : null, samMode: !!Number(r.sam_mode || 0), muted: !!r.muted, pinned: !!r.pinned, owner: r.role === "owner", unread, updatedAt: r.updated_at, staff: r.system === "staff", locked: !!r.locked,
      last: r.locked && !unlocked ? { who: null, text: "🔒 Locked chat", at: last?.created_at || r.updated_at } : last ? { who: parse(last.meta).sam ? "Sam" : last.username, text: last.deleted_at ? "Message deleted" : preview(last), at: last.created_at } : null });
  }
  return out;
}
function preview(m) { return m.kind === "snap" ? "📸 Snap" : m.kind === "image" ? "📷 Photo" : m.kind === "chat" ? "💬 Shared a Sam chat" : String(m.body || "").replace(/\*\*|__|`|^#+\s*/gm, "").replace(/\s+/g, " ").slice(0, 90); }
async function unreadTotal(userId) {
  return Number((await db.get(`SELECT COUNT(*) AS c FROM dm_messages x JOIN dm_members m ON m.thread_id=x.thread_id AND m.user_id=? AND m.left_at IS NULL AND m.muted=0
    WHERE x.id>COALESCE(m.last_read_id,0) AND x.user_id<>? AND x.kind<>'system'`, userId, userId))?.c || 0);
}

// ---- Messages ----
function shape(m, me, reactions, byId) {
  const meta = parse(m.meta), r = reactions.filter(x => x.message_id === m.id);
  const reacts = {}; for (const x of r) (reacts[x.emoji] = reacts[x.emoji] || []).push(x.username);
  const reply = m.reply_to && byId[m.reply_to] ? { id: m.reply_to, who: byId[m.reply_to].username, text: byId[m.reply_to].deleted_at ? "Message deleted" : preview(byId[m.reply_to]) } : (m.reply_to ? { id: m.reply_to, who: "", text: "Earlier message" } : null);
  const mine = !meta.sam && m.user_id === me.id;
  if (m.kind === "snap") { // never sends the picture in a list; it's fetched once with openSnap()
    const opened = meta.openedBy || [], gone = !!meta.snapGone || snapExpired(m) || (!mine && opened.includes(me.username));
    return { id: m.id, kind: "snap", who: m.username, mine, text: "", deleted: !!m.deleted_at, edited: false, at: m.created_at, image: null, chat: null, sam: false, reply: null, reactions: reacts,
      snap: { gone: !!m.deleted_at || gone, openedBy: mine ? opened : [], openedByMe: opened.includes(me.username), expired: snapExpired(m) && !opened.length } };
  }
  return { id: m.id, kind: m.kind, who: meta.sam ? "Sam" : m.username, mine, text: m.deleted_at ? "" : m.body, deleted: !!m.deleted_at, edited: !!m.edited_at, at: m.created_at,
    image: m.deleted_at ? null : meta.image || null, chat: m.deleted_at ? null : meta.chat || null, sam: !!meta.sam, reply, reactions: reacts };
}
// ---------------------------------------------------------------- snaps (open once, then gone)
const SNAP_HOURS = 24;
const at = m => new Date(String(m.created_at).replace(" ", "T") + (/[zZ]|[+-]\d\d:?\d\d$/.test(String(m.created_at)) ? "" : "Z")).getTime();
const snapExpired = m => Date.now() - at(m) > SNAP_HOURS * 3600e3;
// Old unopened snaps: delete the picture (lazily, when someone looks at the chat).
// This runs on every chat poll, so it asks for dates only: a picture is downloaded just once, when it's due to go.
async function purgeSnaps(threadId) {
  const rows = await db.all("SELECT id, created_at FROM dm_messages WHERE thread_id=? AND kind='snap' AND meta LIKE ?", threadId, '%"image"%');
  for (const r of rows.filter(snapExpired)) {
    const meta = parse((await db.get("SELECT meta FROM dm_messages WHERE id=?", r.id))?.meta);
    delete meta.image; meta.snapGone = true;
    await db.run("UPDATE dm_messages SET meta=?, changed_at=? WHERE id=?", JSON.stringify(meta), new Date().toISOString(), r.id);
  }
}
async function openSnap(me, messageId) {
  const m = await db.get("SELECT * FROM dm_messages WHERE id=?", Number(messageId) || 0);
  if (!m || m.kind !== "snap") throw httpError(404, "Snap not found.");
  await memberOf(me.id, m.thread_id);
  if (m.user_id === me.id) throw httpError(403, "You can't open your own snap.");
  const meta = parse(m.meta), opened = meta.openedBy || [];
  if (opened.includes(me.username)) throw httpError(410, "You've already opened this snap.");
  if (m.deleted_at || meta.snapGone || !meta.image || snapExpired(m)) throw httpError(410, "This snap has gone.");
  const image = meta.image;
  opened.push(me.username); meta.openedBy = opened;
  const left = await db.all("SELECT u.username FROM dm_members dm JOIN users u ON u.id=dm.user_id WHERE dm.thread_id=? AND dm.left_at IS NULL AND dm.user_id<>?", m.thread_id, m.user_id);
  if (left.every(x => opened.includes(x.username))) { delete meta.image; meta.snapGone = true; } // everyone's seen it: delete the picture
  await db.run("UPDATE dm_messages SET meta=?, changed_at=? WHERE id=?", JSON.stringify(meta), new Date().toISOString(), m.id);
  return { image, seconds: 10 };
}
// ---------------------------------------------------------------- group pictures
async function setGroupPicture(me, threadId, image) {
  const mem = await memberOf(me.id, threadId), t = await db.get("SELECT id, kind FROM dm_threads WHERE id=?", mem.thread_id);
  if (t.kind !== "group") throw httpError(400, "Only groups have a group picture.");
  if (image) {
    if (!/^data:image\/(png|jpe?g|webp);base64,[A-Za-z0-9+/=]+$/.test(String(image))) throw httpError(400, "That picture isn't a supported image.");
    if (String(image).length > 300000) throw httpError(413, "That picture is too big.");
  }
  const now = new Date().toISOString();
  await db.run("UPDATE dm_threads SET avatar=?, avatar_at=?, updated_at=datetime('now') WHERE id=?", image || null, image ? now : null, t.id);
  await system(t.id, me.id, image ? `@${me.username} changed the group picture` : `@${me.username} removed the group picture`);
  return { avatarAt: image ? now : null };
}
// ✦ Ezer Spaces: Sam replies to every message in this chat (not just @Sam).
async function setSamMode(me, threadId, on) {
  const mem = await memberOf(me.id, threadId), t = await db.get("SELECT id, system FROM dm_threads WHERE id=?", mem.thread_id);
  if (t.system === "staff") throw httpError(400, "Spaces can't be used in the staff chat.");
  await db.run("UPDATE dm_threads SET sam_mode=? WHERE id=?", on ? 1 : 0, t.id);
  await system(t.id, me.id, on ? `✦ @${me.username} made this an Ezer Space: Sam now joins in on every message` : `@${me.username} turned off Space mode: Sam only answers @Sam again`);
  return { samMode: !!on };
}
async function samMode(threadId) { return !!Number((await db.get("SELECT sam_mode FROM dm_threads WHERE id=?", Number(threadId) || 0))?.sam_mode || 0); }
async function groupPicture(me, threadId) {
  const mem = await memberOf(me.id, threadId), r = await db.get("SELECT avatar FROM dm_threads WHERE id=?", mem.thread_id);
  if (!r?.avatar) throw httpError(404, "No group picture.");
  const m = r.avatar.match(/^data:(image\/[a-z]+);base64,(.+)$/); return { type: m[1], data: Buffer.from(m[2], "base64") };
}
async function messages(me, threadId, { after = 0, before = 0, limit = 60 } = {}, opts = {}) {
  const mem = assertOpen(await memberOf(me.id, threadId), opts), n = Math.min(Number(limit) || 60, 200);
  await purgeSnaps(mem.thread_id).catch(() => {});
  let rows;
  if (after) rows = await db.all("SELECT m.*, u.username FROM dm_messages m LEFT JOIN users u ON u.id=m.user_id WHERE m.thread_id=? AND m.id>? ORDER BY m.id LIMIT ?", mem.thread_id, Number(after), n);
  else rows = (await db.all(`SELECT m.*, u.username FROM dm_messages m LEFT JOIN users u ON u.id=m.user_id WHERE m.thread_id=? ${before ? "AND m.id<?" : ""} ORDER BY m.id DESC LIMIT ?`, ...(before ? [mem.thread_id, Number(before), n] : [mem.thread_id, n]))).reverse();
  const ids = rows.map(r => r.id), replyIds = rows.map(r => r.reply_to).filter(Boolean);
  const quoted = [...new Set(replyIds)]; // only what a quote shows, never the quoted message's picture
  const extra = quoted.length ? await db.all(`SELECT m.id, m.kind, m.body, m.deleted_at, u.username FROM dm_messages m LEFT JOIN users u ON u.id=m.user_id WHERE m.thread_id=? AND m.id IN (${quoted.map(() => "?").join(",")})`, mem.thread_id, ...quoted) : [];
  const byId = Object.fromEntries(extra.map(x => [x.id, x]));
  const reactions = ids.length ? await db.all(`SELECT r.message_id, r.emoji, u.username FROM dm_reactions r JOIN users u ON u.id=r.user_id WHERE r.message_id IN (${ids.map(() => "?").join(",")}) ORDER BY r.created_at`, ...ids) : [];
  // Changes since you last looked (edits, deletes, reactions) for messages already on screen.
  const members = await db.all("SELECT u.username, m.last_read_id FROM dm_members m JOIN users u ON u.id=m.user_id WHERE m.thread_id=? AND m.left_at IS NULL AND m.user_id<>?", mem.thread_id, me.id);
  return { messages: rows.map(m => shape(m, me, reactions, byId)), seen: members.map(x => ({ who: x.username, upTo: x.last_read_id || 0 })), typing: typingIn(mem.thread_id, me.id) };
}
async function changes(me, threadId, sinceIso, opts = {}) {
  const mem = assertOpen(await memberOf(me.id, threadId), opts);
  const rows = await db.all("SELECT m.*, u.username FROM dm_messages m LEFT JOIN users u ON u.id=m.user_id WHERE m.thread_id=? AND m.changed_at>?", mem.thread_id, String(sinceIso || "1970"));
  if (!rows.length) return [];
  const ids = rows.map(r => r.id), reactions = await db.all(`SELECT r.message_id, r.emoji, u.username FROM dm_reactions r JOIN users u ON u.id=r.user_id WHERE r.message_id IN (${ids.map(() => "?").join(",")})`, ...ids);
  return rows.map(m => shape(m, me, reactions, {}));
}
async function send(me, threadId, { text, replyTo, image, chatId, snap } = {}, opts = {}) {
  const mem = assertOpen(await memberOf(me.id, threadId), opts);
  const t = await db.get("SELECT * FROM dm_threads WHERE id=?", mem.thread_id);
  if (t.kind === "direct") { const o = await db.get("SELECT user_id FROM dm_members WHERE thread_id=? AND user_id<>?", t.id, me.id); if (o && await blocked(me.id, o.user_id)) throw httpError(403, "You can't message this person.");
    if (o && !(await friends.areFriends(me.id, o.user_id))) { const n = await db.get("SELECT username FROM users WHERE id=?", o.user_id); throw NOT_FRIENDS(n?.username || "them"); } }
  const body = String(text || "").slice(0, MAX_TEXT).trim(); let kind = "text", meta = {};
  if (image) {
    if (!/^data:image\/(png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=]+$/.test(String(image))) throw httpError(400, "That photo isn't a supported image.");
    if (String(image).length > MAX_IMAGE) throw httpError(413, "That photo is too big (max about 650 KB). Try a smaller one.");
    kind = snap ? "snap" : "image"; meta.image = String(image);
  }
  if (chatId) {
    const c = await db.get("SELECT id, title, mode FROM conversations WHERE id=? AND user_id=?", Number(chatId) || 0, me.id);
    if (!c) throw httpError(404, "You can only share your own Sam chats.");
    const n = Number((await db.get("SELECT COUNT(*) AS c FROM messages WHERE conversation_id=?", c.id)).c);
    kind = "chat"; meta.chat = { id: c.id, title: c.title || "Sam chat", mode: c.mode, messages: n };
  }
  if (!body && kind === "text") throw httpError(400, "Type a message first.");
  let reply = null;
  if (replyTo) { const r = await db.get("SELECT id FROM dm_messages WHERE id=? AND thread_id=?", Number(replyTo) || 0, t.id); reply = r ? r.id : null; }
  const id = await db.insert("INSERT INTO dm_messages(thread_id, user_id, kind, body, reply_to, meta) VALUES(?,?,?,?,?,?)", t.id, me.id, kind, body, reply, JSON.stringify(meta));
  await db.run("UPDATE dm_threads SET updated_at=datetime('now') WHERE id=?", t.id);
  await db.run("UPDATE dm_members SET last_read_id=? WHERE thread_id=? AND user_id=?", id, t.id, me.id);
  stopTyping(t.id, me.id);
  return { id, threadId: t.id };
}
async function own(me, messageId) {
  const m = await db.get("SELECT * FROM dm_messages WHERE id=?", Number(messageId) || 0);
  if (!m) throw httpError(404, "Message not found."); await memberOf(me.id, m.thread_id); return m;
}
async function edit(me, messageId, text) {
  const m = await own(me, messageId);
  if (m.user_id !== me.id || m.kind !== "text" || m.deleted_at || parse(m.meta).sam) throw httpError(403, "You can only edit your own text messages.");
  if (Date.now() - new Date(String(m.created_at).replace(" ", "T") + (/Z|[+-]\d\d:?\d\d$/.test(m.created_at) ? "" : "Z")) > EDIT_WINDOW_MS) throw httpError(403, "Messages can only be edited for 24 hours.");
  const body = String(text || "").slice(0, MAX_TEXT).trim(); if (!body) throw httpError(400, "A message can't be empty: delete it instead.");
  const now = new Date().toISOString(); await db.run("UPDATE dm_messages SET body=?, edited_at=?, changed_at=? WHERE id=?", body, now, now, m.id); return { ok: true };
}
async function remove(me, messageId) {
  const m = await own(me, messageId);
  if (m.user_id !== me.id) throw httpError(403, "You can only delete your own messages.");
  // Deleting for everyone also wipes the text/photo and ends access to any shared Sam chat.
  const now = new Date().toISOString(); await db.run("UPDATE dm_messages SET body='', meta='{}', deleted_at=?, changed_at=? WHERE id=?", now, now, m.id); return { ok: true };
}
async function react(me, messageId, emoji) {
  const m = await own(me, messageId); if (!EMOJI.includes(emoji)) throw httpError(400, "Pick one of the reactions.");
  if (m.deleted_at || m.kind === "system") throw httpError(400, "You can't react to that.");
  const had = await db.get("SELECT 1 AS x FROM dm_reactions WHERE message_id=? AND user_id=? AND emoji=?", m.id, me.id, emoji);
  if (had) await db.run("DELETE FROM dm_reactions WHERE message_id=? AND user_id=? AND emoji=?", m.id, me.id, emoji);
  else await db.run("INSERT INTO dm_reactions(message_id, user_id, emoji) VALUES(?,?,?)", m.id, me.id, emoji);
  await db.run("UPDATE dm_messages SET changed_at=? WHERE id=?", new Date().toISOString(), m.id);
  return { on: !had };
}
async function markRead(me, threadId, upTo) {
  const mem = await memberOf(me.id, threadId);
  const max = Number((await db.get("SELECT MAX(id) AS m FROM dm_messages WHERE thread_id=?", mem.thread_id))?.m || 0);
  const v = Math.min(Number(upTo) || max, max);
  if (v > (mem.last_read_id || 0)) await db.run("UPDATE dm_members SET last_read_id=? WHERE thread_id=? AND user_id=?", v, mem.thread_id, me.id);
  return { ok: true };
}
async function search(me, q, { unlocked = false } = {}) {
  const s = String(q || "").trim(); if (s.length < 2) return [];
  return (await db.all(`SELECT x.id, x.thread_id, x.body, x.created_at, u.username FROM dm_messages x JOIN dm_members m ON m.thread_id=x.thread_id AND m.user_id=? AND m.left_at IS NULL${unlocked ? "" : " AND COALESCE(m.locked,0)=0"}
    LEFT JOIN users u ON u.id=x.user_id WHERE x.kind='text' AND x.deleted_at IS NULL AND LOWER(x.body) LIKE ? ORDER BY x.id DESC LIMIT 40`, me.id, "%" + s.toLowerCase().replace(/[%_]/g, "") + "%"))
    .map(r => ({ id: r.id, threadId: r.thread_id, who: r.username, text: r.body.slice(0, 160), at: r.created_at }));
}
async function block(me, username, on = true, reason = null) {
  const u = await userByName(username); if (u.id === me.id) throw httpError(400, "You can't block yourself.");
  if (on && !friends.BLOCK_REASONS[reason]) throw httpError(400, "Pick a reason for blocking.");
  if (on) { if (!(await db.get("SELECT 1 AS x FROM dm_blocks WHERE user_id=? AND blocked_id=?", me.id, u.id))) await db.run("INSERT INTO dm_blocks(user_id, blocked_id, reason) VALUES(?,?,?)", me.id, u.id, reason); else await db.run("UPDATE dm_blocks SET reason=? WHERE user_id=? AND blocked_id=?", reason, me.id, u.id); await friends.onBlock(me.id, u.id); }
  else await db.run("DELETE FROM dm_blocks WHERE user_id=? AND blocked_id=?", me.id, u.id);
  return { blocked: on };
}
async function blockedList(me) { return (await db.all("SELECT u.username, b.reason FROM dm_blocks b JOIN users u ON u.id=b.blocked_id WHERE b.user_id=? ORDER BY u.username", me.id)).map(r => ({ username: r.username, reason: friends.BLOCK_REASONS[r.reason] || null })); }

async function setLock(me, threadId, on, { canLock = false, hasPin = false, unlocked = false } = {}) {
  const mem = await memberOf(me.id, threadId);
  if (on) { if (!canLock) throw httpError(403, "Locked chats are for Max members."); if (!hasPin) throw httpError(400, "Set a chat PIN first."); }
  else if (mem.locked && !unlocked) throw LOCKED();
  await db.run("UPDATE dm_members SET locked=? WHERE thread_id=? AND user_id=?", on ? 1 : 0, mem.thread_id, me.id); return { locked: !!on };
}
async function unlockAll(userId) { await db.run("UPDATE dm_members SET locked=0 WHERE user_id=?", userId); }
// A Sam chat shared into a conversation you're in: read-only, always the latest version.
async function sharedChat(me, chatId) {
  const id = Number(chatId) || 0;
  const share = await db.get(`SELECT x.id FROM dm_messages x JOIN dm_members m ON m.thread_id=x.thread_id AND m.user_id=? AND m.left_at IS NULL
    WHERE x.kind='chat' AND x.deleted_at IS NULL AND x.meta LIKE ? ORDER BY x.id DESC LIMIT 1`, me.id, `%"id":${id},%`);
  const c = share && await db.get("SELECT c.id, c.title, c.mode, c.user_id, u.username FROM conversations c JOIN users u ON u.id=c.user_id WHERE c.id=?", id);
  if (!c) throw httpError(404, "That Sam chat isn't shared with you (or it was unshared).");
  const msgs = await db.all("SELECT role, content, model, created_at FROM messages WHERE conversation_id=? ORDER BY id LIMIT 400", c.id);
  return { chat: { id: c.id, title: c.title || "Sam chat", mode: c.mode, owner: c.username, mine: c.user_id === me.id }, messages: msgs };
}

// Finding people to message: type part of a username. Empty search shows people you already talk to.
async function people(me, q, { friendsOnly = true } = {}) {
  const s = String(q || "").replace(/^@/, "").trim().toLowerCase().replace(/[%_]/g, "");
  // Empty search: everyone (people you already talk to first), so you can just scroll and tap.
  const recent = new Set((await db.all(`SELECT DISTINCT b.user_id FROM dm_members a JOIN dm_members b ON b.thread_id=a.thread_id AND b.user_id<>a.user_id WHERE a.user_id=? AND a.left_at IS NULL`, me.id)).map(r => r.user_id));
  const blockedIds = new Set((await db.all("SELECT blocked_id AS id FROM dm_blocks WHERE user_id=? UNION SELECT user_id AS id FROM dm_blocks WHERE blocked_id=?", me.id, me.id)).map(r => r.id));
  const rows = s
    ? await db.all("SELECT id, username, avatar_at FROM users WHERE LOWER(username) LIKE ? AND id<>? AND (disabled IS NULL OR disabled=0) ORDER BY CASE WHEN LOWER(username) LIKE ? THEN 0 ELSE 1 END, LENGTH(username), username LIMIT 40", "%" + s + "%", me.id, s + "%")
    : await db.all("SELECT id, username, avatar_at FROM users WHERE id<>? AND (disabled IS NULL OR disabled=0) ORDER BY LOWER(username) LIMIT 300", me.id);
  const fr = friendsOnly ? await friends.friendIds(me.id) : null;
  return rows.filter(r => !blockedIds.has(r.id) && (!fr || fr.has(r.id))).sort((a, b) => s ? 0 : (recent.has(b.id) - recent.has(a.id))).map(r => ({ username: r.username, avatar: r.avatar_at || null, ...(recent.has(r.id) ? { recent: true } : {}) }));
}
// Typing dots: kept in memory only, for a few seconds.
const typing = new Map();
function setTyping(threadId, userId, username) { const k = Number(threadId); if (!typing.has(k)) typing.set(k, new Map()); typing.get(k).set(userId, { username, at: Date.now() }); }
function stopTyping(threadId, userId) { typing.get(Number(threadId))?.delete(userId); }
function typingIn(threadId, exceptId) { const m = typing.get(Number(threadId)); if (!m) return []; const now = Date.now(); return [...m.entries()].filter(([id, v]) => id !== exceptId && now - v.at < 6000).map(([, v]) => v.username); }
async function typingPing(me, threadId) { const m = await memberOf(me.id, threadId); setTyping(m.thread_id, me.id, me.username); return { ok: true }; }

// @Sam in a conversation: the last few messages become the context for his answer.
async function samContext(me, threadId) {
  const m = await memberOf(me.id, threadId);
  const rows = (await db.all("SELECT x.kind, x.body, x.meta, u.username FROM dm_messages x LEFT JOIN users u ON u.id=x.user_id WHERE x.thread_id=? AND x.deleted_at IS NULL AND x.kind IN ('text','chat') ORDER BY x.id DESC LIMIT 20", m.thread_id)).reverse();
  return rows.map(r => parse(r.meta).sam ? { role: "assistant", content: r.body } : { role: "user", content: `@${r.username}: ${r.kind === "chat" ? "[shared a Sam chat: " + (parse(r.meta).chat?.title || "") + "]" : r.body}` });
}
async function samReply(threadId, text, askerId) {
  const id = await db.insert("INSERT INTO dm_messages(thread_id, user_id, kind, body, meta) VALUES(?,?,?,?,?)", threadId, askerId, "text", String(text).slice(0, 12000), JSON.stringify({ sam: true }));
  await db.run("UPDATE dm_threads SET updated_at=datetime('now') WHERE id=?", threadId); return id;
}

function samTyping(threadId, on) { on ? setTyping(threadId, 0, "Sam") : stopTyping(threadId, 0); }
module.exports = { setSamMode, samMode, openSnap, setGroupPicture, groupPicture, syncStaff, sendSecurityMessage, setLock, unlockAll, people, samTyping, EMOJI, startDirect, startGroup, addPeople, removePerson, leave, settings, threads, unreadTotal, messages, changes, send, edit, remove, react, markRead, search, block, blockedList, sharedChat, typingPing, samContext, samReply, memberOf };
