const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("private");
process.env.SESSION_SECRET = "x".repeat(40);
const { db, init } = require(repo + "/lib/db.js");
const chats = require(repo + "/lib/chats.js");
const pc = chats.privateChats;
const backup = require(repo + "/lib/backup.js");
const accounts = require(repo + "/lib/accounts.js");

(async () => {
  await init();
  const owner = await db.insert("INSERT INTO users(username,password_hash,role) VALUES('Creator','h','owner')");
  const other = await db.insert("INSERT INTO users(username,password_hash) VALUES('someone','h')");

  await t("private chats save, list, search, rename and delete", async () => {
    const id = await pc.createConversation(owner);
    const saved = await pc.saveExchange(owner, id, "chat", "secret plan about rockets", "Here is the rocket plan");
    assert.equal((await pc.listConversations(owner))[0].title, "secret plan about rockets");
    assert.equal((await pc.search(owner, "ROCKET PLAN")).messages.length, 1);
    assert.equal((await pc.search(owner, "bananas")).messages.length, 0);
    assert.equal((await pc.updateConversation(owner, id, { title: "Rockets", pinned: true })).title, "Rockets");
    assert.ok(await pc.setMessagePinned(owner, saved.assistantMessageId, true));
    assert.equal((await pc.listPins(owner)).messages.length, 1);
    assert.deepEqual((await pc.history(owner, id)).map(m => m.role), ["user", "assistant"]);
    assert.equal((await pc.prepareRegenerate(owner, id)).message, "secret plan about rockets");
    const id2 = await pc.createConversation(owner);
    assert.ok(await pc.deleteConversation(owner, id2));
    assert.equal(await pc.getConversation(owner, id2), null);
  });

  await t("strict separation: private never shows in normal chats, search, pins or memories — and the other way round", async () => {
    const n = await chats.createConversation(owner);
    await chats.saveExchange(owner, n, "chat", "normal hello about rockets", "normal reply");
    await db.insert("INSERT INTO memories(user_id, content) VALUES(?, 'normal memory')", owner);
    await db.insert("INSERT INTO private_memories(user_id, content) VALUES(?, 'private memory')", owner);
    const normalList = await chats.listConversations(owner);
    assert.ok(normalList.every(c => !/secret plan|Rockets/.test(c.title)));
    const s = await chats.search(owner, "rocket");
    assert.ok(s.messages.every(m => !/secret plan|rocket plan/i.test(m.snippet)));
    assert.equal(s.messages.length, 1, "only the normal message");
    assert.ok(!(await chats.listPins(owner)).conversations.some(c => c.title === "Rockets"));
    assert.equal((await chats.listPins(owner)).messages.length, 0, "private pins stay private");
    assert.equal((await pc.search(owner, "normal hello")).messages.length, 0);
    const pvList = await pc.listConversations(owner);
    assert.ok(pvList.every(c => c.title !== "normal hello about rockets"));
    assert.deepEqual((await db.all("SELECT content FROM memories WHERE user_id=?", owner)).map(m => m.content), ["normal memory"]);
    // A normal conversation id can't be opened in the private space (and vice versa).
    const viaPrivate = await pc.getConversation(owner, n), viaNormal = await chats.getConversation(owner, pvList[0].id);
    assert.ok(!viaPrivate || viaPrivate.messages.every(m => !/normal hello/.test(m.content)), "normal text never read through the private space");
    assert.ok(!viaNormal || viaNormal.messages.every(m => !/secret plan|rocket plan/i.test(m.content)), "private text never read through normal chats");
  });

  await t("scoped to the owner's account: another user id sees nothing", async () => {
    const c = (await pc.listConversations(owner))[0];
    assert.equal(await pc.getConversation(other, c.id), null);
    assert.equal(await pc.deleteConversation(other, c.id), false);
    assert.deepEqual(await pc.listConversations(other), []);
  });

  await t("admin backups leave private tables out; the Creator's own backup and export include them", async () => {
    const adminDump = await backup.dumpAll({ includePrivate: false });
    assert.ok(!("private_messages" in adminDump.tables) && !JSON.stringify(adminDump).includes("secret plan"));
    const ownerDump = await backup.dumpAll({ includePrivate: true });
    assert.ok(ownerDump.tables.private_messages.length >= 2);
    const exp = await accounts.exportUserData(owner);
    assert.ok(exp.privateMode.messages.some(m => m.content.includes("secret plan")));
    const expOther = await accounts.exportUserData(other);
    assert.equal(expOther.privateMode.messages.length, 0);
  });

  done("private");
  await db.close();
})();
