const { db } = require("./db");

async function listMessages(limit = 50) {
  const l = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 100);
  return await db.all(`SELECT m.id, m.sender_id, u.username as sender_username, m.recipient_id, m.content, m.created_at FROM community_messages m JOIN users u ON m.sender_id = u.id ORDER BY m.id DESC LIMIT ?`, l);
}

async function sendMessage(senderId, content, recipientId = null) {
  const id = await db.insert("INSERT INTO community_messages (sender_id, recipient_id, content) VALUES (?, ?, ?)", senderId, recipientId, content);
  return await db.get("SELECT m.id, m.sender_id, u.username as sender_username, m.recipient_id, m.content, m.created_at FROM community_messages m JOIN users u ON m.sender_id = u.id WHERE m.id = ?", id);
}

module.exports = { listMessages, sendMessage };
