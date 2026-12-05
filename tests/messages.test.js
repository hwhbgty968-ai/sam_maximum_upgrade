// Ezer Messages: membership, DMs and groups, replies, reactions, edit/delete, read receipts, block, search,
// shared Sam chats (and losing access when unshared), @Sam replies.
const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("messages");
const { db, init } = require(repo + "/lib/db.js");
const M = require(repo + "/lib/messages.js");
(async () => {
  await init();
  const mk = async n => ({ id: await db.insert("INSERT INTO users(username,password_hash,plan,role) VALUES(?,?,?,?)", n, "h", "free", "user"), username: n });
  const ryder = await mk("Ryder"), alex = await mk("alex"), jo = await mk("jo"), eve = await mk("eve");
  const pairUp = async (a, b) => { const [x, y] = a.id < b.id ? [a.id, b.id] : [b.id, a.id]; await db.run("DELETE FROM dm_friends WHERE user_a=? AND user_b=?", x, y); await db.run("INSERT INTO dm_friends(user_a,user_b,requested_by,status) VALUES(?,?,?,'accepted')", x, y, a.id); };
  for (const [a, b] of [[ryder, alex], [ryder, jo], [alex, jo], [alex, eve]]) await pairUp(a, b);
  let dm, grp;
  await t("start a direct chat by username (case-insensitive, @ allowed); starting again reuses it", async () => {
    dm = (await M.startDirect(ryder, "@ALEX")).id;
    assert.equal((await M.startDirect(alex, "ryder")).id, dm);
    await assert.rejects(M.startDirect(ryder, "ryder"), /That's you/);
    await assert.rejects(M.startDirect(ryder, "nobody"), /no one called @nobody/);
  });
  await t("send, unread counts, read receipts", async () => {
    const a = await M.send(ryder, dm, { text: "hey alex" }); await M.send(ryder, dm, { text: "you there?" });
    assert.equal(await M.unreadTotal(alex.id), 2); assert.equal(await M.unreadTotal(ryder.id), 0);
    const th = (await M.threads(alex))[0]; assert.equal(th.title, "@Ryder"); assert.equal(th.unread, 2); assert.equal(th.last.text, "you there?");
    await M.markRead(alex, dm);
    assert.equal(await M.unreadTotal(alex.id), 0);
    const r = await M.messages(ryder, dm); assert.ok(r.seen[0].upTo >= a.id);
  });
  await t("photos stay out of the chat list and quotes; old snaps lose their picture", async () => {
    const pic = "data:image/png;base64,iVBORw0KGgo=", id = (await M.startDirect(jo, "alex")).id;
    const photo = await M.send(jo, id, { image: pic });
    assert.equal((await M.threads(alex)).find(x => x.id === id).last.text, "📷 Photo");
    await M.send(alex, id, { text: "nice", replyTo: photo.id });
    const list = (await M.messages(alex, id)).messages;
    assert.equal(list.find(m => m.id === photo.id).image, pic); assert.match(list.at(-1).reply.text, /Photo/);
    const newer = (await M.messages(alex, id, { after: photo.id })).messages; assert.match(newer[0].reply.text, /Photo/);
    const snap = await M.send(jo, id, { image: pic, snap: true });
    await M.messages(alex, id); assert.match((await db.get("SELECT meta FROM dm_messages WHERE id=?", snap.id)).meta, /"image"/);
    await db.run("UPDATE dm_messages SET created_at=datetime('now','-2 day') WHERE id=?", snap.id);
    await M.messages(alex, id);
    const meta = (await db.get("SELECT meta FROM dm_messages WHERE id=?", snap.id)).meta; assert.ok(!meta.includes('"image"') && meta.includes("snapGone"), meta);
  });
  await t("outsiders can't read, send, react or see the thread", async () => {
    await assert.rejects(M.messages(eve, dm), /not found/); await assert.rejects(M.send(eve, dm, { text: "hi" }), /not found/);
    const [m] = (await M.messages(ryder, dm)).messages; await assert.rejects(M.react(eve, m.id, "👍"), /not found/);
    assert.deepEqual(await M.threads(eve), []);
  });
  await t("reply, react (toggle), edit own only, delete for everyone", async () => {
    const [m1] = (await M.messages(alex, dm)).messages;
    const r = await M.send(alex, dm, { text: "yes!", replyTo: m1.id });
    assert.equal((await M.react(alex, m1.id, "❤️")).on, true); await M.react(ryder, m1.id, "❤️");
    let list = (await M.messages(ryder, dm)).messages;
    assert.deepEqual(list.find(x => x.id === m1.id).reactions["❤️"].slice().sort(), ["Ryder", "alex"]);
    assert.deepEqual(list.find(x => x.id === r.id).reply, { id: m1.id, who: "Ryder", text: "hey alex" });
    assert.equal((await M.react(alex, m1.id, "❤️")).on, false);
    await assert.rejects(M.react(alex, m1.id, "💩"), /Pick one/);
    await assert.rejects(M.edit(alex, m1.id, "hacked"), /only edit your own/);
    await M.edit(ryder, m1.id, "hey alex!!"); await assert.rejects(M.remove(alex, m1.id), /only delete your own/);
    list = (await M.messages(alex, dm)).messages; assert.equal(list[0].text, "hey alex!!"); assert.equal(list[0].edited, true);
    const since = new Date(Date.now() - 5000).toISOString();
    await M.remove(ryder, m1.id);
    list = (await M.messages(alex, dm)).messages; assert.equal(list[0].deleted, true); assert.equal(list[0].text, "");
    assert.ok((await M.changes(alex, dm, since)).some(c => c.id === m1.id && c.deleted));
  });
  await t("groups: create, add, rename, remove (creator only), leave, owner hands over", async () => {
    grp = (await M.startGroup(ryder, { title: "Study squad", usernames: ["alex", "@jo"] })).id;
    assert.deepEqual((await M.threads(jo)).find(x => x.id === grp).members.sort(), ["Ryder", "alex", "jo"].sort());
    await M.addPeople(alex, grp, ["eve"]); assert.ok((await M.threads(eve)).some(x => x.id === grp));
    await M.settings(jo, grp, { title: "Squad" }); assert.equal((await M.threads(ryder)).find(x => x.id === grp).title, "Squad");
    await assert.rejects(M.removePerson(alex, grp, "eve"), /Only the group's creator/);
    await M.removePerson(ryder, grp, "eve"); await assert.rejects(M.messages(eve, grp), /not found/);
    await M.leave(ryder, grp); assert.equal((await M.threads(alex)).find(x => x.id === grp).owner, true);
    const sys = (await M.messages(jo, grp)).messages.filter(m => m.kind === "system").map(m => m.text).join(" | ");
    assert.match(sys, /made the group/); assert.match(sys, /removed @eve/); assert.match(sys, /@Ryder left/);
  });
  await t("block: no new DMs either way; unblock", async () => {
    await assert.rejects(M.block(alex, "eve"), /reason/); await M.block(alex, "eve", true, "spam");
    await assert.rejects(M.startDirect(eve, "alex"), /can't message/); await assert.rejects(M.startDirect(alex, "eve"), /can't message/);
    assert.deepEqual(await M.blockedList(alex), [{ username: "eve", reason: "Spam or scams" }]); await M.block(alex, "eve", false);
    await assert.rejects(M.startDirect(eve, "alex"), /aren't friends yet/); // blocking ended the friendship
    await pairUp(alex, eve); await M.startDirect(eve, "alex");
  });
  await t("photos: only real images, size-limited", async () => {
    await assert.rejects(M.send(ryder, dm, { image: "data:text/html;base64,PHNjcmlwdD4=" }), /supported image/);
    await assert.rejects(M.send(ryder, dm, { image: "data:image/png;base64," + "A".repeat(950000) }), /too big/);
    const p = await M.send(ryder, dm, { image: "data:image/png;base64,iVBORw0KGgo=" });
    assert.equal((await M.messages(alex, dm)).messages.find(m => m.id === p.id).image, "data:image/png;base64,iVBORw0KGgo=");
  });
  await t("share a Sam chat: members can read it live; others can't; deleting the share ends access", async () => {
    const cid = await db.insert("INSERT INTO conversations(user_id, title, mode) VALUES(?,?,?)", ryder.id, "Photosynthesis", "chat");
    await db.run("INSERT INTO messages(conversation_id, user_id, role, content) VALUES(?,?,?,?)", cid, ryder.id, "user", "explain photosynthesis");
    await assert.rejects(M.send(alex, dm, { chatId: cid }), /only share your own/);
    const s = await M.send(ryder, dm, { chatId: cid });
    let r = await M.sharedChat(alex, cid); assert.equal(r.chat.title, "Photosynthesis"); assert.equal(r.chat.owner, "Ryder"); assert.equal(r.messages.length, 1);
    await db.run("INSERT INTO messages(conversation_id, user_id, role, content) VALUES(?,?,?,?)", cid, ryder.id, "assistant", "Plants make food from light.");
    assert.equal((await M.sharedChat(alex, cid)).messages.length, 2);
    await assert.rejects(M.sharedChat(jo, cid), /isn't shared with you/);
    await M.remove(ryder, s.id); await assert.rejects(M.sharedChat(alex, cid), /isn't shared/);
  });
  await t("search finds your messages only; @Sam context and reply", async () => {
    await M.send(alex, dm, { text: "the maths homework is page 42" });
    assert.equal((await M.search(ryder, "HOMEWORK"))[0].text, "the maths homework is page 42"); assert.deepEqual(await M.search(jo, "homework"), []);
    await M.send(alex, dm, { text: "@sam what's 6x7?" });
    const ctx = await M.samContext(alex, dm); assert.equal(ctx.at(-1).content, "@alex: @sam what's 6x7?");
    await M.samReply(dm, "42!", alex.id);
    const last = (await M.messages(ryder, dm)).messages.at(-1); assert.equal(last.who, "Sam"); assert.equal(last.sam, true); assert.equal(last.mine, false);
    await assert.rejects(M.edit(alex, last.id, "x"), /only edit your own/);
    M.samTyping(dm, true); assert.deepEqual((await M.messages(alex, dm)).typing, ["Sam"]); M.samTyping(dm, false);
  });
  await t("people dropdown: empty search lists everyone (people you talk to first), hides you and blocked people", async () => {
    assert.deepEqual((await M.people(jo, "")).map(u => u.username).sort(), ["Ryder", "alex"].sort()); // messaging: friends only
    const all = await M.people(jo, "", { friendsOnly: false }); assert.ok(!all.some(u => u.username === "jo"));
    assert.deepEqual(all.map(u => u.username).sort(), ["Ryder", "alex", "eve"].sort());
    assert.equal(all[0].recent, true); assert.ok(["Ryder", "alex"].includes(all[0].username));
    await M.block(jo, "eve", true, "spam"); assert.ok(!(await M.people(jo, "", { friendsOnly: false })).some(u => u.username === "eve")); assert.ok(!(await M.people(eve, "j", { friendsOnly: false })).some(u => u.username === "jo"));
    assert.deepEqual((await M.people(ryder, "LE", { friendsOnly: false })).map(u => u.username), ["alex"]);
  });
  done("messages");
  await db.close();
})();
