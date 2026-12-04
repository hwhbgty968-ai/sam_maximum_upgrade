// The table that makes offline sending safe: one row per message id per member, so a retry can never double up.
const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("offsend");
process.env.SESSION_SECRET = "x".repeat(40);
const { db, init } = require(repo + "/lib/db.js");
(async () => {
  await init();
  await t("chat_requests exists; the same member can't register the same message id twice, other members can", async () => {
    await db.run("INSERT INTO chat_requests(user_id, client_id, conversation_id, state) VALUES(1,'abc-12345678',5,'running')");
    await assert.rejects(db.run("INSERT INTO chat_requests(user_id, client_id, conversation_id, state) VALUES(1,'abc-12345678',6,'running')"));
    await db.run("INSERT INTO chat_requests(user_id, client_id, conversation_id, state) VALUES(2,'abc-12345678',7,'running')");
    await db.run("UPDATE chat_requests SET state='done' WHERE user_id=1 AND client_id='abc-12345678'");
    assert.equal((await db.get("SELECT state, conversation_id FROM chat_requests WHERE user_id=1 AND client_id='abc-12345678'")).state, "done");
  });
  await t("old rows can be cleaned by age", async () => {
    await db.run("UPDATE chat_requests SET created_at=datetime('now','-8 days') WHERE user_id=2");
    await db.run("DELETE FROM chat_requests WHERE created_at < datetime('now', '-7 days')");
    assert.equal(Number((await db.get("SELECT COUNT(*) AS n FROM chat_requests")).n), 1);
  });
  await db.close(); done("offline-send.js");
})();
