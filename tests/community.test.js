const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("community");
const { db, init } = require(repo + "/lib/db.js");
const community = require(repo + "/lib/community.js");

(async () => {
  await init();
  const u1 = await db.insert("INSERT INTO users(username,password_hash) VALUES(?,?)", "alice_comm", "h");
  const u2 = await db.insert("INSERT INTO users(username,password_hash) VALUES(?,?)", "bob_comm", "h");

  await t("can send and list community messages", async () => {
    const msg = await community.sendMessage(u1, "Hello everyone!");
    assert.equal(msg.content, "Hello everyone!");
    assert.equal(msg.sender_username, "alice_comm");
    
    const list = await community.listMessages(10);
    assert.ok(list.length > 0);
    assert.equal(list[0].content, "Hello everyone!");
  });

  await db.close();
  done("community.js");
})();
