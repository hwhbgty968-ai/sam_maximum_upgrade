// Ezer Canvas — split-screen Document & Code co-editor with Sam AI selection editing & version history.
const { db } = require("./db");

const KINDS = Object.freeze(["doc", "code"]);
const MAX_CONTENT = 120000;
const nowIso = () => new Date().toISOString();

async function listDocs(userId) {
  return db.all(
    "SELECT id, title, kind, language, substr(content, 1, 180) AS preview, length(content) AS chars, created_at, updated_at FROM canvas_docs WHERE user_id=? ORDER BY updated_at DESC, id DESC LIMIT 100",
    userId
  );
}

async function countDocs(userId) {
  const row = await db.get("SELECT COUNT(*) AS c FROM canvas_docs WHERE user_id=?", userId);
  return Number(row?.c || 0);
}

async function getDoc(userId, docId) {
  return (await db.get("SELECT id, title, kind, language, content, created_at, updated_at FROM canvas_docs WHERE id=? AND user_id=?", docId, userId)) || null;
}

async function createDoc(userId, { title, kind = "doc", language = "", content = "" }) {
  const t = String(title || "Untitled Canvas").trim().slice(0, 140) || "Untitled Canvas";
  const k = KINDS.includes(String(kind).toLowerCase()) ? String(kind).toLowerCase() : "doc";
  const lang = String(language || (k === "code" ? "javascript" : "markdown")).trim().slice(0, 40);
  const body = String(content || "").slice(0, MAX_CONTENT);
  const ts = nowIso();
  const id = await db.insert(
    "INSERT INTO canvas_docs(user_id, title, kind, language, content, created_at, updated_at) VALUES(?,?,?,?,?,?,?)",
    userId, t, k, lang, body, ts, ts
  );
  if (body) {
    await db.run("INSERT INTO canvas_versions(doc_id, user_id, content, note, created_at) VALUES(?,?,?,?,?)", id, userId, body, "Initial version", ts);
  }
  return getDoc(userId, id);
}

async function saveDoc(userId, docId, { title, kind, language, content, snapshotNote = null }) {
  const cur = await getDoc(userId, docId);
  if (!cur) return null;
  const t = title !== undefined ? (String(title || "").trim().slice(0, 140) || cur.title) : cur.title;
  const k = kind !== undefined && KINDS.includes(String(kind).toLowerCase()) ? String(kind).toLowerCase() : cur.kind;
  const lang = language !== undefined ? String(language || "").trim().slice(0, 40) : cur.language;
  const body = content !== undefined ? String(content || "").slice(0, MAX_CONTENT) : cur.content;
  const ts = nowIso();
  if (snapshotNote && cur.content !== body) {
    await db.run("INSERT INTO canvas_versions(doc_id, user_id, content, note, created_at) VALUES(?,?,?,?,?)", docId, userId, cur.content, String(snapshotNote).slice(0, 160), ts);
    // Keep last 30 versions per document
    const old = await db.all("SELECT id FROM canvas_versions WHERE doc_id=? AND user_id=? ORDER BY id DESC LIMIT 100 OFFSET 30", docId, userId);
    for (const r of old) await db.run("DELETE FROM canvas_versions WHERE id=?", r.id);
  }
  await db.run("UPDATE canvas_docs SET title=?, kind=?, language=?, content=?, updated_at=? WHERE id=? AND user_id=?", t, k, lang, body, ts, docId, userId);
  return getDoc(userId, docId);
}

async function listVersions(userId, docId) {
  const cur = await getDoc(userId, docId);
  if (!cur) return null;
  return db.all("SELECT id, note, length(content) AS chars, content, created_at FROM canvas_versions WHERE doc_id=? AND user_id=? ORDER BY id DESC LIMIT 30", docId, userId);
}

async function deleteDoc(userId, docId) {
  const cur = await getDoc(userId, docId);
  if (!cur) return false;
  await db.run("DELETE FROM canvas_versions WHERE doc_id=? AND user_id=?", docId, userId);
  await db.run("DELETE FROM canvas_docs WHERE id=? AND user_id=?", docId, userId);
  return true;
}

// Strips wrapping markdown fences when Sam returns a full code/doc rewrite.
function cleanAiOutput(text, kind) {
  const raw = String(text || "").trim();
  if (kind === "code") {
    const m = raw.match(/^```[a-z0-9_+-]*\n([\s\S]*?)\n```$/i);
    if (m) return m[1];
  }
  return raw;
}

// Applies a selection replacement safely, returning updated full document + diff summary.
function applySelectionEdit(fullContent, replacement, start, end) {
  const s = Math.max(0, Math.min(fullContent.length, Number(start) || 0));
  const e = Math.max(s, Math.min(fullContent.length, Number(end) || s));
  const updated = (fullContent.slice(0, s) + replacement + fullContent.slice(e)).slice(0, MAX_CONTENT);
  return {
    content: updated,
    linesBefore: fullContent.split("\n").length,
    linesAfter: updated.split("\n").length
  };
}

module.exports = {
  KINDS,
  MAX_CONTENT,
  listDocs,
  countDocs,
  getDoc,
  createDoc,
  saveDoc,
  listVersions,
  deleteDoc,
  cleanAiOutput,
  applySelectionEdit
};
