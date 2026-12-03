// Smarter context: matching memories first, long chats condensed, "last time…" recall (own chats only, same space only).
const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("context");
process.env.SESSION_SECRET = "x".repeat(40);
const { db, init } = require(repo + "/lib/db.js");
const chats = require(repo + "/lib/chats.js"), cx = require(repo + "/lib/context.js");
(async () => {
  await init();
  await t("memories: a matching old note beats newer unrelated ones", async () => {
    const rows = [...Array(30)].map((_, i) => ({ content: `unrelated note ${i}` }));
    rows.push({ content: "Allergic to cashews" });            // oldest
    const picked = cx.rankMemories(rows, "what snacks avoid cashews?", 20).map(r => r.content);
    assert.equal(picked.length, 20); assert.ok(picked.includes("Allergic to cashews"));
    assert.deepEqual(cx.rankMemories(rows, "hello", 5).map(r => r.content), rows.slice(0, 5).map(r => r.content)); // no match → newest
  });
  await t("condense: short chats untouched; long chats keep the latest word for word and shorten the rest", async () => {
    const short = [...Array(10)].map((_, i) => ({ role: "user", content: "m" + i }));
    assert.equal(cx.condense(short).earlier, ""); assert.equal(cx.condense(short).recent.length, 10);
    const long = [{ role: "user", content: "My budget is £4,350 for the trip " + "x".repeat(500) }, ...[...Array(60)].map((_, i) => ({ role: i % 2 ? "assistant" : "user", content: "filler " + i }))];
    const c = cx.condense(long); assert.equal(c.recent.length, 24); assert.match(c.earlier, /£4,350/); assert.ok(c.earlier.length < 6300);
  });
  await t("recall cues and search words", () => {
    assert.ok(cx.wantsRecall("What was that budget we talked about last time?")); assert.ok(!cx.wantsRecall("What is photosynthesis?"));
    assert.ok(cx.terms("the budget for Lisbon trip").includes("lisbon"));
  });
  await t("recall: finds other chats of the same user in the same space only", async () => {
    const A = await db.insert("INSERT INTO users(username,password_hash) VALUES('ca','h')"), B = await db.insert("INSERT INTO users(username,password_hash) VALUES('cb','h')");
    const c1 = await db.insert("INSERT INTO conversations(user_id,title) VALUES(?,?)", A, "New chat"), c2 = await db.insert("INSERT INTO conversations(user_id,title) VALUES(?,?)", A, "New chat"), cb = await db.insert("INSERT INTO conversations(user_id,title) VALUES(?,?)", B, "New chat");
    const p1 = await db.insert("INSERT INTO private_conversations(user_id,title) VALUES(?,?)", A, "New chat");
    await chats.saveExchange(A, c1, "chat", "My Lisbon trip budget is £4,350", "Noted.");
    await chats.saveExchange(B, cb, "chat", "Lisbon secret of bob", "ok");
    await chats.privateChats.saveExchange(A, p1, "chat", "Lisbon private plan", "ok");
    const got = await chats.recall(A, ["lisbon"], c2);
    assert.equal(got.length, 1); assert.match(got[0].text, /4,350/);                       // not bob's, not the private one
    assert.equal((await chats.recall(A, ["lisbon"], c1)).length, 0);                       // the current chat is excluded
    const priv = await chats.privateChats.recall(A, ["lisbon"], null); assert.equal(priv.length, 1); assert.match(priv[0].text, /private/);
    assert.deepEqual(await chats.recall(A, [], c2), []);
  });
  await t("language: Sam answers in the chosen language, or follows the user's (auto); unknown languages refused", async () => {
    const lib = require(repo + "/lib/library.js");
    const U = await db.insert("INSERT INTO users(username,password_hash) VALUES('cl','h')");
    assert.equal((await lib.getSettings(U)).language, "auto");
    assert.match(lib.personaPrompt(await lib.getSettings(U), null), /reply in the language the user writes in/);
    await lib.saveSettings(U, { language: "es" });
    assert.match(lib.personaPrompt(await lib.getSettings(U), null), /always reply in Spanish/);
    await assert.rejects(() => lib.saveSettings(U, { language: "klingon" }), /Unknown language/);
    assert.ok(lib.options().languages.length > 40 && lib.options().languages[0].id === "auto");
  });
  await db.close();
  await t("'remember that…' is picked up locally; questions, card numbers and chatter are not", () => {
    const R = cx.extractRemember;
    assert.equal(R("Remember that I'm vegetarian."), "I'm vegetarian");
    assert.equal(R("Sam, please remember my sister's birthday is 3 May"), "My sister's birthday is 3 May");
    assert.equal(R("don't forget: the exam is on Friday!"), "The exam is on Friday");
    assert.equal(R("Remember that I like tea\nand also write me a poem"), "I like tea");
    for (const no of ["Do you remember when we talked?", "remember that card 4111 1111 1111 1111", "remember what?", "I remember that day", "note", "Please note that how does this work?"]) assert.equal(R(no), null, no);
  });
  done("context.js");
})();
