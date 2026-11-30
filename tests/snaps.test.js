// Snaps (open once, 10 s, then the picture is deleted; expire after 24 h) and group pictures.
const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("snaps");
const { db, init } = require(repo + "/lib/db.js");
const M = require(repo + "/lib/messages.js");
const PIC = "data:image/jpeg;base64," + Buffer.alloc(300, 7).toString("base64");
(async () => {
  await init();
  const mk = async n => ({ id: await db.insert("INSERT INTO users(username,password_hash,plan,role) VALUES(?,?,?,?)", n, "h", "free", "user"), username: n });
  const a = await mk("snapa"), b = await mk("snapb"), c = await mk("snapc"), out = await mk("outsider");
  const pair = async (x, y) => { const [p, q] = x.id < y.id ? [x.id, y.id] : [y.id, x.id]; await db.run("INSERT INTO dm_friends(user_a,user_b,requested_by,status) VALUES(?,?,?,'accepted')", p, q, p); };
  await pair(a, b); await pair(a, c); await pair(b, c);
  const dm = (await M.startDirect(a, "snapb")).id, grp = (await M.startGroup(a, { title: "Squad", usernames: ["snapb", "snapc"] })).id;
  const list = async (who, th) => (await M.messages(who, th)).messages;
  let s1;
  await t("a snap is never in the message list (not even for the sender)", async () => {
    s1 = (await M.send(a, dm, { image: PIC, snap: true })).id;
    for (const who of [a, b]) { const m = (await list(who, dm)).find(x => x.id === s1); assert.equal(m.kind, "snap"); assert.equal(m.image, null); assert.ok(!JSON.stringify(m).includes(PIC.slice(30))); }
    assert.equal((await list(b, dm)).find(x => x.id === s1).snap.gone, false);
  });
  await t("opens once for the receiver (10 s), then the picture is deleted from Ezer; sender sees 'opened by'", async () => {
    await assert.rejects(M.openSnap(a, s1), /your own snap/); await assert.rejects(M.openSnap(out, s1), /not found|member|isn't/i);
    const r = await M.openSnap(b, s1); assert.equal(r.image, PIC); assert.equal(r.seconds, 10);
    await assert.rejects(M.openSnap(b, s1), /already opened/);
    assert.ok(!(await db.get("SELECT meta FROM dm_messages WHERE id=?", s1)).meta.includes("base64"));
    const mine = (await list(a, dm)).find(x => x.id === s1); assert.deepEqual(mine.snap.openedBy, ["snapb"]);
    const theirs = (await list(b, dm)).find(x => x.id === s1); assert.equal(theirs.snap.gone, true); assert.equal(theirs.snap.openedByMe, true);
  });
  await t("in a group the picture stays until everyone has opened it", async () => {
    const g = (await M.send(a, grp, { image: PIC, snap: true })).id;
    await M.openSnap(b, g); assert.ok((await db.get("SELECT meta FROM dm_messages WHERE id=?", g)).meta.includes("base64"));
    await M.openSnap(c, g); assert.ok(!(await db.get("SELECT meta FROM dm_messages WHERE id=?", g)).meta.includes("base64"));
  });
  await t("unopened snaps expire after 24 h (picture deleted when anyone next looks)", async () => {
    const x = (await M.send(a, dm, { image: PIC, snap: true })).id;
    await db.run("UPDATE dm_messages SET created_at=? WHERE id=?", new Date(Date.now() - 25 * 3600e3).toISOString(), x);
    const m = (await list(b, dm)).find(y => y.id === x); assert.equal(m.snap.gone, true); assert.equal(m.snap.expired, true);
    assert.ok(!(await db.get("SELECT meta FROM dm_messages WHERE id=?", x)).meta.includes("base64"));
    await assert.rejects(M.openSnap(b, x), /has gone/);
  });
  await t("group picture: members can set/remove it (announced), outsiders can't, only groups, checked image", async () => {
    const r = await M.setGroupPicture(b, grp, PIC); assert.ok(r.avatarAt);
    assert.ok((await M.threads(c)).find(x => x.id === grp).avatarAt);
    const p = await M.groupPicture(c, grp); assert.equal(p.type, "image/jpeg"); assert.equal(p.data.length, 300);
    await assert.rejects(M.groupPicture(out, grp), /not found|member|isn't/i); await assert.rejects(M.setGroupPicture(out, grp, PIC), /not found|member|isn't/i);
    await assert.rejects(M.setGroupPicture(a, dm, PIC), /Only groups/);
    await assert.rejects(M.setGroupPicture(a, grp, "data:text/html;base64,PGI+"), /supported image/);
    assert.match((await list(a, grp)).filter(x => x.kind === "system").at(-1).text, /@snapb changed the group picture/);
    await M.setGroupPicture(a, grp, null); await assert.rejects(M.groupPicture(a, grp), /No group picture/);
  });
  done("snaps");
  await db.close();
})();
