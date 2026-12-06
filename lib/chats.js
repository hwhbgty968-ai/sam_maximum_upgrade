// Conversation + message operations. Every query is scoped to the user who owns the data.
const { db } = require("./db");

// makeChats(): the same chat logic over a pair of tables. Normal Ezer uses conversations/messages;
// Creator Private Mode uses private_conversations/private_messages, so the two can never mix.
function makeChats({ C = "conversations", M = "messages" } = {}) {
const parseMeta = s => { if (!s) return null; try { return JSON.parse(s); } catch { return null; } };
const httpError = (status, message) => Object.assign(new Error(message), { status });

async function listConversations(userId, { archived = false } = {}) {
  const rows = await db.all(
    `SELECT id, title, mode, pinned, archived, assistant, created_at, updated_at FROM ${C}
     WHERE user_id=? AND COALESCE(archived,0)=? ORDER BY COALESCE(pinned,0) DESC, updated_at DESC, id DESC`,
    userId, archived ? 1 : 0);
  return rows.map(c => ({ ...c, pinned: !!c.pinned, archived: !!c.archived }));
}

async function createConversation(userId, mode = "chat", assistant = null) {
  return db.insert("INSERT INTO " + C + " (user_id, title, mode, assistant) VALUES (?, 'New chat', ?, ?)", userId, mode, assistant);
}

async function ownsConversation(userId, id) {
  return !!(await db.get("SELECT id FROM " + C + " WHERE id=? AND user_id=?", id, userId));
}

async function getConversation(userId, id) {
  const conversation = await db.get("SELECT id, title, mode, pinned, archived, assistant FROM " + C + " WHERE id=? AND user_id=?", id, userId);
  if (!conversation) return null;
  const messages = (await db.all(
    "SELECT id, role, content, model, pinned, meta, created_at FROM " + M + " WHERE conversation_id=? AND user_id=? ORDER BY id",
    conversation.id, userId)).map(m => ({ ...m, pinned: !!m.pinned, meta: parseMeta(m.meta) }));
  return { conversation: { ...conversation, pinned: !!conversation.pinned, archived: !!conversation.archived }, messages };
}

async function conversationAssistant(userId, id) {
  return (await db.get("SELECT assistant FROM " + C + " WHERE id=? AND user_id=?", id, userId))?.assistant || null;
}

// Rename / pin / archive. Returns the updated conversation, or null if it isn't this user's.
async function updateConversation(userId, id, changes = {}) {
  if (!(await ownsConversation(userId, id))) return null;
  if (typeof changes.title === "string") {
    const title = changes.title.replace(/\s+/g, " ").trim().slice(0, 80);
    if (!title) throw httpError(400, "Title can't be empty.");
    await db.run("UPDATE " + C + " SET title=? WHERE id=? AND user_id=?", title, id, userId);
  }
  if (typeof changes.pinned === "boolean") await db.run("UPDATE " + C + " SET pinned=? WHERE id=? AND user_id=?", changes.pinned ? 1 : 0, id, userId);
  if (changes.assistant !== undefined) await db.run("UPDATE " + C + " SET assistant=? WHERE id=? AND user_id=?", changes.assistant || null, id, userId); // validated by the route
  if (typeof changes.archived === "boolean") await db.run("UPDATE " + C + " SET archived=? WHERE id=? AND user_id=?", changes.archived ? 1 : 0, id, userId);
  return (await getConversation(userId, id)).conversation;
}

async function deleteConversation(userId, id) {
  if (!(await ownsConversation(userId, id))) return false;
  await db.tx(async t => {
    await t.run("DELETE FROM " + M + " WHERE conversation_id=? AND user_id=?", id, userId);
    await t.run("DELETE FROM " + C + " WHERE id=? AND user_id=?", id, userId);
  });
  return true;
}

const likeEscape = s => s.replace(/[\\%_]/g, ch => "\\" + ch);
function snippet(text, q, radius = 70) {
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return text.slice(0, radius * 2);
  const start = Math.max(0, i - radius), end = Math.min(text.length, i + q.length + radius);
  return (start > 0 ? "…" : "") + text.slice(start, end).replace(/\s+/g, " ") + (end < text.length ? "…" : "");
}

// Search titles + message text across this user's chats (archived included, flagged). Case-insensitive on both engines.
async function search(userId, query, limit = 30) {
  const q = String(query || "").trim().slice(0, 100);
  if (q.length < 2) return { query: q, conversations: [], messages: [] };
  const like = "%" + likeEscape(q.toLowerCase()) + "%";
  const conversations = (await db.all(
    `SELECT id, title, mode, archived, updated_at FROM ${C}
     WHERE user_id=? AND lower(title) LIKE ? ESCAPE '\\' ORDER BY updated_at DESC LIMIT 10`,
    userId, like)).map(c => ({ ...c, archived: !!c.archived }));
  const messages = (await db.all(
    `SELECT m.id, m.conversation_id, m.role, m.content, c.title, c.archived FROM ${M} m
     JOIN ${C} c ON c.id = m.conversation_id AND c.user_id = m.user_id
     WHERE m.user_id=? AND lower(m.content) LIKE ? ESCAPE '\\' ORDER BY m.id DESC LIMIT ?`,
    userId, like, Math.min(Number(limit) || 30, 100)))
    .map(m => ({ id: m.id, conversationId: m.conversation_id, role: m.role, title: m.title, archived: !!m.archived, snippet: snippet(m.content, q) }));
  return { query: q, conversations, messages };
}

async function setMessagePinned(userId, messageId, pinned) {
  return (await db.run("UPDATE " + M + " SET pinned=? WHERE id=? AND user_id=?", pinned ? 1 : 0, messageId, userId)) > 0;
}

async function listPins(userId) {
  const messages = (await db.all(
    `SELECT m.id, m.conversation_id, m.role, m.content, m.created_at, c.title FROM ${M} m
     JOIN ${C} c ON c.id = m.conversation_id AND c.user_id = m.user_id
     WHERE m.user_id=? AND m.pinned=1 ORDER BY m.id DESC`, userId))
    .map(m => ({ id: m.id, conversationId: m.conversation_id, role: m.role, title: m.title, created_at: m.created_at, preview: m.content.slice(0, 300) }));
  const conversations = await db.all("SELECT id, title, mode, updated_at FROM " + C + " WHERE user_id=? AND pinned=1 ORDER BY updated_at DESC", userId);
  return { messages, conversations };
}

// The last N messages before a given message (or the end), for the AI's context.
async function history(userId, conversationId, { beforeId = null, limit = 20 } = {}) {
  const rows = beforeId
    ? await db.all("SELECT role, content FROM " + M + " WHERE user_id=? AND conversation_id=? AND id<? ORDER BY id DESC LIMIT ?", userId, conversationId, beforeId, limit)
    : await db.all("SELECT role, content FROM " + M + " WHERE user_id=? AND conversation_id=? ORDER BY id DESC LIMIT ?", userId, conversationId, limit);
  return rows.reverse();
}

async function touchTitle(t, userId, conversationId, userText) {
  const title = String(userText).replace(/^\[Image\]\s*/, "").replace(/\s+/g, " ").slice(0, 40) || "New chat";
  await t.run("UPDATE " + C + " SET title=CASE WHEN title='New chat' THEN ? ELSE title END, updated_at=datetime('now') WHERE id=? AND user_id=?", title, conversationId, userId);
  return (await t.get("SELECT title FROM " + C + " WHERE id=? AND user_id=?", conversationId, userId))?.title || "Chat";
}

const INSERT_MSG = "INSERT INTO " + M + "(user_id, role, content, conversation_id, mode, model, meta) VALUES(?,?,?,?,?,?,?)";

// Save a user message + Sam's reply together.
// replaceFromId (edit & resend): that message and everything after it are removed in the SAME transaction,
// so if the AI call failed earlier nothing was lost.
async function saveExchange(userId, conversationId, mode, userText, answer, modelLabel = null, meta = null, { replaceFromId = null } = {}) {
  return db.tx(async t => {
    if (replaceFromId) await t.run("DELETE FROM " + M + " WHERE user_id=? AND conversation_id=? AND id>=?", userId, conversationId, replaceFromId);
    const userMessageId = await t.insert(INSERT_MSG, userId, "user", userText, conversationId, mode, null, null);
    const assistantMessageId = await t.insert(INSERT_MSG, userId, "assistant", answer, conversationId, mode, modelLabel, meta ? JSON.stringify(meta) : null);
    const title = await touchTitle(t, userId, conversationId, userText);
    return { userMessageId, assistantMessageId, title };
  });
}

// Save a new reply to an existing user message (Regenerate). Older replies after it are replaced atomically.
async function saveAssistant(userId, conversationId, mode, answer, modelLabel = null, meta = null, { afterUserMessageId } = {}) {
  return db.tx(async t => {
    if (afterUserMessageId) await t.run("DELETE FROM " + M + " WHERE user_id=? AND conversation_id=? AND id>?", userId, conversationId, afterUserMessageId);
    const assistantMessageId = await t.insert(INSERT_MSG, userId, "assistant", answer, conversationId, mode, modelLabel, meta ? JSON.stringify(meta) : null);
    await t.run("UPDATE " + C + " SET updated_at=datetime('now') WHERE id=? AND user_id=?", conversationId, userId);
    const title = (await t.get("SELECT title FROM " + C + " WHERE id=? AND user_id=?", conversationId, userId))?.title;
    return { assistantMessageId, title };
  });
}

// Regenerate: find the user message to answer again. Nothing is deleted until the new answer is saved.
async function prepareRegenerate(userId, conversationId) {
  const lastUser = await db.get("SELECT id, content FROM " + M + " WHERE user_id=? AND conversation_id=? AND role='user' ORDER BY id DESC LIMIT 1", userId, conversationId);
  if (!lastUser) throw httpError(400, "There's nothing to regenerate yet.");
  if (lastUser.content.startsWith("[Image]")) throw httpError(400, "To redo an image answer, attach the image again.");
  return { message: lastUser.content, userMessageId: lastUser.id };
}

// Edit & resend: check the message can be edited. Deletion happens when the new answer is saved.
async function prepareEdit(userId, conversationId, messageId) {
  const m = await db.get("SELECT id, role FROM " + M + " WHERE id=? AND user_id=? AND conversation_id=?", messageId, userId, conversationId);
  if (!m) throw httpError(404, "Message not found.");
  if (m.role !== "user") throw httpError(400, "Only your own messages can be edited.");
  return { replaceFromId: m.id };
}

// Guest mode → account: copy a guest's chat into a new conversation (only when the guest chose to).
async function importConversation(userId, messages, mode = "chat") {
  const list = (messages || []).filter(m => (m.role === "user" || m.role === "assistant") && String(m.content || "").trim());
  if (!list.length) return null;
  return db.tx(async t => {
    const id = await t.insert("INSERT INTO " + C + " (user_id, title, mode, assistant) VALUES (?, 'New chat', ?, NULL)", userId, mode);
    for (const m of list) await t.insert(INSERT_MSG, userId, m.role, String(m.content).slice(0, 20000), id, mode, m.role === "assistant" ? (m.model || null) : null, null);
    await touchTitle(t, userId, id, list.find(m => m.role === "user")?.content || "Guest chat");
    return id;
  });
}

  // Snippets from this user's OTHER chats in this same space that mention any of the words (for "last time we…").
  async function recall(userId, words, excludeConversationId = null, limit = 4) {
    const ws = (words || []).slice(0, 4).map(w => "%" + likeEscape(String(w).toLowerCase()) + "%");
    if (!ws.length) return [];
    const where = ws.map(() => "lower(m.content) LIKE ? ESCAPE '\\'").join(" OR ");
    const rows = await db.all(
      `SELECT m.role, m.content, c.title FROM ${M} m JOIN ${C} c ON c.id = m.conversation_id AND c.user_id = m.user_id
       WHERE m.user_id=? AND m.conversation_id<>? AND (${where}) ORDER BY m.id DESC LIMIT ?`,
      userId, excludeConversationId == null ? -1 : excludeConversationId, ...ws, Math.min(limit, 8));
    return rows.map(r => ({ title: r.title, role: r.role, text: snippet(r.content, words.find(w => r.content.toLowerCase().includes(w)) || words[0], 160) }));
  }

  // Combine 2–20 of the user's chats into one conversation in a single transaction, preserving message order and pins.
  async function mergeConversations(userId, rawIds, { title = "", keepOriginals = false, order = "chronological" } = {}) {
    const ids = [...new Set((Array.isArray(rawIds) ? rawIds : []).map(x => Number(x)).filter(n => Number.isInteger(n) && n > 0))];
    if (ids.length < 2) throw httpError(400, "Pick at least 2 chats to merge.");
    if (ids.length > 20) throw httpError(400, "You can merge up to 20 chats at a time.");
    const cleanTitle = String(title || "").replace(/\s+/g, " ").trim().slice(0, 80);

    return db.tx(async t => {
      const convs = [];
      for (const id of ids) {
        const c = await t.get("SELECT id, title, mode, pinned, archived, assistant, created_at, updated_at FROM " + C + " WHERE id=? AND user_id=?", id, userId);
        if (!c) throw httpError(404, "Chat not found.");
        convs.push(c);
      }
      const ordered = order === "selected"
        ? convs
        : convs.slice().sort((a, b) => String(a.created_at || "").localeCompare(String(b.created_at || "")) || a.id - b.id);

      const first = ordered[0];
      const autoTitle = ordered.map(c => c.title || "Chat").filter(x => x !== "New chat").slice(0, 2).join(" + ").slice(0, 80) || "Merged chat";
      const finalTitle = cleanTitle || autoTitle;
      const mergedMode = ordered.find(c => c.mode && c.mode !== "chat")?.mode || first.mode || "chat";
      const mergedAssistant = ordered.find(c => c.assistant)?.assistant || null;
      const anyPinned = ordered.some(c => !!c.pinned) ? 1 : 0;

      const newId = await t.insert(
        "INSERT INTO " + C + " (user_id, title, mode, pinned, archived, assistant) VALUES (?, ?, ?, ?, 0, ?)",
        userId, finalTitle, mergedMode, anyPinned, mergedAssistant
      );

      let messageCount = 0;
      for (const c of ordered) {
        const msgs = await t.all(
          "SELECT role, content, mode, model, pinned, meta, created_at FROM " + M + " WHERE conversation_id=? AND user_id=? ORDER BY id",
          c.id, userId
        );
        for (const m of msgs) {
          await t.insert(
            "INSERT INTO " + M + "(user_id, role, content, conversation_id, mode, model, pinned, meta, created_at) VALUES(?,?,?,?,?,?,?,?,?)",
            userId, m.role, m.content, newId, m.mode || mergedMode, m.model || null, m.pinned ? 1 : 0, m.meta || null, m.created_at || null
          );
          messageCount++;
        }
      }

      if (!keepOriginals) {
        for (const c of ordered) {
          await t.run("DELETE FROM " + M + " WHERE conversation_id=? AND user_id=?", c.id, userId);
          await t.run("DELETE FROM " + C + " WHERE id=? AND user_id=?", c.id, userId);
        }
      }

      await t.run("UPDATE " + C + " SET updated_at=datetime('now') WHERE id=? AND user_id=?", newId, userId);
      const created = await t.get("SELECT id, title, mode, pinned, archived, assistant FROM " + C + " WHERE id=? AND user_id=?", newId, userId);
      return {
        conversation: { ...created, pinned: !!created.pinned, archived: !!created.archived },
        mergedCount: ordered.length,
        messageCount
      };
    });
  }

  // Fork a conversation up to a specific message into a brand-new chat (ChatGPT-style branching).
  async function branchConversation(userId, conversationId, upToMessageId = null) {
    return db.tx(async t => {
      const orig = await t.get("SELECT id, title, mode, assistant FROM " + C + " WHERE id=? AND user_id=?", conversationId, userId);
      if (!orig) throw Object.assign(new Error("Chat not found."), { status: 404 });
      const msgs = upToMessageId
        ? await t.all("SELECT role, content, mode, model, pinned, meta, created_at FROM " + M + " WHERE conversation_id=? AND user_id=? AND id<=? ORDER BY id", conversationId, userId, upToMessageId)
        : await t.all("SELECT role, content, mode, model, pinned, meta, created_at FROM " + M + " WHERE conversation_id=? AND user_id=? ORDER BY id", conversationId, userId);
      const baseTitle = String(orig.title || "Chat").replace(/\s*\(branch\)$/i, "").slice(0, 68);
      const branchTitle = baseTitle + " (branch)";
      const newId = await t.insert(
        "INSERT INTO " + C + " (user_id, title, mode, pinned, archived, assistant) VALUES (?, ?, ?, 0, 0, ?)",
        userId, branchTitle, orig.mode || "chat", orig.assistant || null
      );
      for (const m of msgs) {
        await t.insert(
          "INSERT INTO " + M + "(user_id, role, content, conversation_id, mode, model, pinned, meta, created_at) VALUES(?,?,?,?,?,?,?,?,?)",
          userId, m.role, m.content, newId, m.mode || orig.mode || "chat", m.model || null, 0, m.meta || null, m.created_at || null
        );
      }
      await t.run("UPDATE " + C + " SET updated_at=datetime('now') WHERE id=? AND user_id=?", newId, userId);
      const created = await t.get("SELECT id, title, mode, pinned, archived, assistant FROM " + C + " WHERE id=? AND user_id=?", newId, userId);
      return { conversation: { ...created, pinned: !!created.pinned, archived: !!created.archived }, messageCount: msgs.length };
    });
  }

  return { recall, importConversation, mergeConversations, branchConversation, listConversations, createConversation, ownsConversation, getConversation, conversationAssistant, updateConversation, deleteConversation, search, setMessagePinned, listPins, history, saveExchange, saveAssistant, prepareRegenerate, prepareEdit, _snippet: snippet };
}
const normal = makeChats();
const privateChats = makeChats({ C: "private_conversations", M: "private_messages" });
module.exports = { ...normal, snippet: (t, q, r) => normal._snippet(t, q, r), makeChats, privateChats };
