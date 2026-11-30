// Friends (requests must be accepted; friends-only messaging), profile pictures, blocking with reasons,
// reports with Sam's check (conversation kept for admins only when escalated).
const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("friends");
const { db, init } = require(repo + "/lib/db.js");
const F = require(repo + "/lib/friends.js"), M = require(repo + "/lib/messages.js");
(async () => {
  await init();
  const mk = async n => ({ id: await db.insert("INSERT INTO users(username,password_hash,plan,role) VALUES(?,?,?,?)", n, "h", "free", "user"), username: n });
  const a = await mk("amy"), b = await mk("ben"), c = await mk("cat");
  await t("friend requests must be accepted; no messaging before", async () => {
    await assert.rejects(M.startDirect(a, "ben"), /aren't friends yet/);
    assert.equal((await F.request(a, "ben")).status, "sent"); assert.equal((await F.request(a, "BEN")).status, "sent");
    assert.deepEqual((await F.list(b)).incoming.map(x => x.username), ["amy"]); assert.deepEqual((await F.list(a)).sent.map(x => x.username), ["ben"]);
    await assert.rejects(F.respond(a, "ben", true), /no friend request from them/);
    await assert.rejects(M.startDirect(a, "ben"), /aren't friends yet/);
    assert.equal((await F.respond(b, "amy", true)).status, "friends");
    assert.deepEqual((await F.list(a)).friends.map(x => x.username), ["ben"]); assert.equal((await F.status(a, "ben")).status, "friends");
    const dm = await M.startDirect(a, "ben"); await M.send(b, dm.id, { text: "hi amy" });
    await assert.rejects(F.request(a, "amy"), /yourself/);
  });
  await t("asking someone who already asked you makes you friends; decline removes the request", async () => {
    await F.request(c, "amy"); assert.equal((await F.request(a, "cat")).status, "friends");
    await F.remove(a, "cat"); await F.request(c, "amy"); await F.respond(a, "cat", false); assert.equal((await F.status(c, "amy")).status, "none");
  });
  await t("groups: only your friends can be added", async () => {
    await assert.rejects(M.startGroup(a, { title: "G", usernames: ["ben", "cat"] }), /@cat aren't friends/);
    const g = await M.startGroup(a, { title: "G", usernames: ["ben"] }); assert.ok(g.id);
    await assert.rejects(M.addPeople(b, g.id, ["cat"]), /aren't friends/);
  });
  await t("unfriending stops new messages in your direct chat (old ones stay readable)", async () => {
    const dm = (await M.threads(a)).find(x => x.kind === "direct"); await F.remove(b, "amy");
    await assert.rejects(M.send(a, dm.id, { text: "still there?" }), /aren't friends/);
    assert.equal((await M.threads(a)).find(x => x.id === dm.id).friend, false); assert.ok((await M.messages(a, dm.id)).messages.length >= 1);
    await F.request(a, "ben"); await F.respond(b, "amy", true);
  });
  await t("blocking needs a reason, ends the friendship and stops requests both ways", async () => {
    await assert.rejects(M.block(a, "ben", true), /reason/);
    await M.block(a, "ben", true, "racism");
    assert.equal((await F.status(a, "ben")).status, "blocked"); assert.equal((await F.status(b, "amy")).status, "none");
    await assert.rejects(F.request(b, "amy"), /can't send/); await assert.rejects(F.request(a, "ben"), /can't send/);
    assert.deepEqual(await M.blockedList(a), [{ username: "ben", reason: "Racism or discrimination" }]);
    await M.block(a, "ben", false); await F.request(a, "ben"); await F.respond(b, "amy", true);
  });
  await t("profile pictures: images only, size-limited, removable", async () => {
    await assert.rejects(F.setAvatar(a.id, "data:text/html;base64,PGI+"), /isn't a picture/);
    await assert.rejects(F.setAvatar(a.id, "data:image/png;base64," + "A".repeat(230000)), /too big/);
    const r = await F.setAvatar(a.id, "data:image/png;base64,iVBORw0KGgo="); assert.ok(r.avatar);
    const img = await F.avatarOf("AMY"); assert.equal(img.type, "image/png"); assert.ok(Buffer.isBuffer(img.data));
    assert.deepEqual(Object.keys(await F.avatarStamps(["amy", "ben"])), ["amy"]);
    await F.clearAvatar(a.id); assert.equal(await F.avatarOf("amy"), null);
  });
  await t("reports: need a reason, only for messages you can see, never about Sam or yourself", async () => {
    const dm = (await M.threads(a)).find(x => x.kind === "direct");
    const m = await M.send(b, dm.id, { text: "you are [slur]" });
    await assert.rejects(F.report(a, { messageId: m.id }), /Pick a reason/);
    await assert.rejects(F.report(c, { messageId: m.id, reason: "racism" }), /not found/);
    await assert.rejects(F.report(a, { username: "amy", reason: "spam" }), /yourself/);
    await M.samReply(dm.id, "hello from Sam", a.id); const sam = (await M.messages(a, dm.id)).messages.at(-1);
    await assert.rejects(F.report(a, { messageId: sam.id, reason: "other" }), /from Sam/);
    const r = await F.report(a, { messageId: m.id, reason: "racism", details: "said a slur" });
    let list = await F.reports(); const rep = list.find(x => x.id === r.id);
    assert.equal(rep.ai.status, "pending"); assert.equal(rep.evidence, null); assert.equal(rep.snapshot, null, "no chat before Sam's check");
    const ctx = await F.context(r.id); assert.ok(ctx.messages.some(x => x.reported && /slur/.test(x.text)));
    await F.setTriage(r.id, { escalate: true, severity: "high", summary: "Racist insult.", messages: ctx.messages });
    list = await F.reports(); const esc = list.find(x => x.id === r.id);
    assert.equal(esc.ai.status, "escalated"); assert.ok(esc.evidence.some(x => x.reported)); assert.equal(list[0].id, r.id, "escalated first");
    const r2 = await F.report(a, { username: "ben", reason: "spam" }); await F.setTriage(r2.id, { escalate: false, severity: "low", summary: "Normal chat.", messages: (await F.context(r2.id)).messages });
    const cleared = (await F.reports()).find(x => x.id === r2.id); assert.equal(cleared.evidence, null, "not escalated → admins don't see the chat");
    await F.closeReport(a.id, r.id, "disabled"); assert.ok((await F.reports({ status: "closed" })).some(x => x.id === r.id && x.adminNote === "disabled"));
    await assert.rejects(F.closeReport(a.id, r.id), /not found/);
  });
  await t("staff: admins and the Creator can message each other without friend requests, plus an automatic staff group", async () => {
    const owner = await mk("creator1"), ad1 = await mk("admin1"), ad2 = await mk("admin2");
    await db.run("UPDATE users SET role='owner' WHERE id=?", owner.id); await db.run("UPDATE users SET role='admin' WHERE id IN (?,?)", ad1.id, ad2.id);
    owner.role = "owner"; ad1.role = "admin"; ad2.role = "admin";
    assert.ok(await F.areFriends(owner.id, ad1.id)); assert.ok(!(await F.areFriends(owner.id, a.id)));
    const d = await M.startDirect(ad1, "admin2"); await M.send(ad2, d.id, { text: "hi colleague" });
    assert.deepEqual((await M.people(ad1, "")).map(u => u.username).sort(), ["admin2", "creator1"]);
    const th = (await M.threads(owner)).find(x => x.staff); assert.ok(th, "staff group made"); assert.deepEqual(th.members.sort(), ["admin1", "admin2", "creator1"]);
    await assert.rejects(M.leave(ad1, th.id), /staff chat/); await assert.rejects(M.addPeople(owner, th.id, ["amy"]), /staff chat/); await assert.rejects(M.settings(owner, th.id, { title: "x" }), /staff chat/);
    await db.run("UPDATE users SET role='user' WHERE id=?", ad2.id); await M.threads(owner);
    assert.deepEqual((await M.threads(owner)).find(x => x.staff).members.sort(), ["admin1", "creator1"], "ex-admins leave the staff group");
    await assert.rejects(M.messages(ad2, th.id), /not found/);
    await db.run("UPDATE users SET role='admin' WHERE id=?", ad1.id);
  });
  await t("locked chats: hidden preview, nothing readable or sendable without unlocking; only Max can lock", async () => {
    const dm = (await M.threads(a)).find(x => x.kind === "direct");
    await assert.rejects(M.setLock(a, dm.id, true, { canLock: false, hasPin: true }), /Max members/);
    await assert.rejects(M.setLock(a, dm.id, true, { canLock: true, hasPin: false }), /PIN first/);
    await M.setLock(a, dm.id, true, { canLock: true, hasPin: true });
    const th = (await M.threads(a)).find(x => x.id === dm.id); assert.equal(th.locked, true); assert.equal(th.last.text, "🔒 Locked chat");
    await assert.rejects(M.messages(a, dm.id), /locked/); await assert.rejects(M.send(a, dm.id, { text: "x" }), /locked/); await assert.rejects(M.changes(a, dm.id, "1970"), /locked/);
    assert.ok((await M.messages(a, dm.id, {}, { unlocked: true })).messages.length > 0);
    assert.ok(!(await M.search(a, "hi amy")).length); assert.ok((await M.search(a, "hi amy", { unlocked: true })).length);
    assert.equal((await M.threads(b)).find(x => x.id === dm.id).locked, false, "only locks for the person who locked it");
    await assert.rejects(M.setLock(a, dm.id, false, {}), /locked/); await M.setLock(a, dm.id, false, { unlocked: true });
    await M.setLock(a, dm.id, true, { canLock: true, hasPin: true }); await M.unlockAll(a.id); assert.equal((await M.threads(a)).find(x => x.id === dm.id).locked, false);
  });
  done("friends");
  await db.close();
})();
