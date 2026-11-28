// Creator Private Mode: a completely separate chat space for the Creator (owner) only.
//
// Separation is structural: private chats, messages and memories live in their OWN tables
// (private_conversations, private_messages, private_memories). No normal query (history, search, pins,
// memories, admin lists) reads these tables, so private data can't leak into normal Ezer, and normal
// chats can't appear here. Every function takes the owner's user id and scopes every query to it.
// Access control (Creator only, checked against the database) is enforced by the routes in server.js.
const { db } = require("./db");

const httpError = (status, message) => Object.assign(new Error(message), { status });
const clean = (s, n) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const likeEscape = s => s.replace(/[\\%_]/g, ch => "\\" + ch);
const parseMeta = s => { if (!s) return null; try { return JSON.parse(s); } catch { return null; } };

async function list(userId, { q = "" } = {}) {
  const query = clean(q, 100);
  if (query.length >= 2) {
    const like = "%" + likeEscape(query.toLowerCase()) + "%";
    return db.all(`SELECT DISTINCT c.id, c.title, c.created_at, c.updated_at FROM private_conversations c
      LEFT JOIN private_messages m ON m.conversation_id = c.id AND m.user_id = c.user_id
      WHERE c.user_id=? AND (lower(c.title) LIKE ? ESCAPE '\\' OR lower(m.content) LIKE ? ESCAPE '\\') ORDER BY c.updated_at DESC, c.id DESC LIMIT 100`, userId, like, like);
  }
  return db.all("SELECT id, title, created_at, updated_at FROM private_conversations WHERE user_id=? ORDER BY updated_at DESC, id DESC LIMIT 500", userId);
}
async function create(userId) {
  const id = await db.insert("INSERT INTO private_conversations(user_id, title) VALUES(?, 'New private chat')", userId);
  return { id, title: "New private chat" };
}
async function owns(userId, id) { return !!(await db.get("SELECT id FROM private_conversations WHERE id=? AND user_id=?", id, userId)); }
async function get(userId, id) {
  const c = await db.get("SELECT id, title, created_at, updated_at FROM private_conversations WHERE id=? AND user_id=?", id, userId);
  if (!c) return null;
  const messages = (await db.all("SELECT id, role, content, model, meta, created_at FROM private_messages WHERE conversation_id=? AND user_id=? ORDER BY id", id, userId))
    .map(m => ({ ...m, meta: parseMeta(m.meta) }));
  return { conversation: c, messages };
}
async function rename(userId, id, title) {
  const t = clean(title, 80);
  if (!t) throw httpError(400, "Title can't be empty.");
  return (await db.run("UPDATE private_conversations SET title=? WHERE id=? AND user_id=?", t, id, userId)) > 0;
}
async function remove(userId, id) {
  if (!(await owns(userId, id))) return false;
  await db.tx(async t => {
    await t.run("DELETE FROM private_messages WHERE conversation_id=? AND user_id=?", id, userId);
    await t.run("DELETE FROM private_conversations WHERE id=? AND user_id=?", id, userId);
  });
  return true;
}
async function history(userId, id, limit = 20) {
  return (await db.all("SELECT role, content FROM private_messages WHERE user_id=? AND conversation_id=? ORDER BY id DESC LIMIT ?", userId, id, limit)).reverse();
}
async function saveExchange(userId, id, userText, answer, model = null, meta = null) {
  return db.tx(async t => {
    const userMessageId = await t.insert("INSERT INTO private_messages(user_id, conversation_id, role, content) VALUES(?,?,?,?)", userId, id, "user", userText);
    const assistantMessageId = await t.insert("INSERT INTO private_messages(user_id, conversation_id, role, content, model, meta) VALUES(?,?,?,?,?,?)", userId, id, "assistant", answer, model, meta ? JSON.stringify(meta) : null);
    const title = clean(userText, 40) || "Private chat";
    await t.run("UPDATE private_conversations SET title=CASE WHEN title='New private chat' THEN ? ELSE title END, updated_at=datetime('now') WHERE id=? AND user_id=?", title, id, userId);
    return { userMessageId, assistantMessageId, title: (await t.get("SELECT title FROM private_conversations WHERE id=? AND user_id=?", id, userId))?.title };
  });
}

// Private memory: notes Sam uses only inside Private Mode.
const memories = userId => db.all("SELECT id, content, created_at FROM private_memories WHERE user_id=? ORDER BY id DESC LIMIT 200", userId);
async function addMemory(userId, content) {
  const c = String(content ?? "").trim().slice(0, 1000);
  if (!c) throw httpError(400, "Type a note first.");
  return { id: await db.insert("INSERT INTO private_memories(user_id, content) VALUES(?,?)", userId, c), content: c };
}
async function deleteMemory(userId, id) { return (await db.run("DELETE FROM private_memories WHERE id=? AND user_id=?", id, userId)) > 0; }

module.exports = { list, create, owns, get, rename, remove, history, saveExchange, memories, addMemory, deleteMemory };
