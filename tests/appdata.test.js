// Ezer 44: each app's own database and public links. Owner vs visitor rules, limits, slugs, cleanup.
const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("appdata");
const { db, init } = require(repo + "/lib/db.js");
const A = require(repo + "/lib/appdata.js");
(async () => {
  await init();
  const u1 = await db.insert("INSERT INTO users(username,password_hash,plan,role) VALUES('maker','h','free','user')");
  const u2 = await db.insert("INSERT INTO users(username,password_hash,plan,role) VALUES('other','h','free','user')");
  const mk = async (u, title) => ({ id: await db.insert("INSERT INTO workspace_apps(user_id,title,description,html) VALUES(?,?,?,?)", u, title, "", "<html><body>hi</body></html>"), user_id: u });
  const app = await mk(u1, "Ski Dash"), app2 = await mk(u2, "Other");
  const V1 = "a".repeat(32), V2 = "b".repeat(32);

  await t("add, list, update, remove records; collections counted", async () => {
    const r = await A.add(app, "scores", { name: "Ryder", score: 120, id: 999 }, { visitor: V1 });
    assert.equal(r.name, "Ryder"); assert.notEqual(r.id, 999); assert.equal(r.mine, true);
    await A.add(app, "scores", { name: "Sam", score: 80 }, { visitor: V2 });
    const l = await A.list(app.id, "scores", { visitor: V1 }); assert.equal(l.length, 2); assert.deepEqual(l.map(x => x.mine), [true, false]);
    assert.equal((await A.update(app, "scores", r.id, { score: 150 }, { visitor: V1 })).score, 150);
    assert.deepEqual((await A.collections(app.id)).map(c => [c.collection, Number(c.count)]), [["scores", 2]]);
  });
  await t("visitors can only change or delete their own records; the owner can do anything", async () => {
    const [mine, theirs] = await A.list(app.id, "scores", { visitor: V1 });
    await assert.rejects(A.update(app, "scores", theirs.id, { score: 1 }, { visitor: V1 }), /only change records you added/);
    await assert.rejects(A.remove(app, "scores", theirs.id, { visitor: null }), /only delete/);
    await A.remove(app, "scores", theirs.id, { owner: true });
    assert.equal((await A.list(app.id, "scores")).length, 1); assert.ok(mine);
  });
  await t("apps can't reach each other's data", async () => {
    const [r] = await A.list(app.id, "scores");
    await assert.rejects(A.update(app2, "scores", r.id, { x: 1 }, { owner: true }), /not found/);
    assert.deepEqual(await A.list(app2.id, "scores"), []);
  });
  await t("bad collection names, non-objects and oversized records are refused", async () => {
    for (const c of ["", "1abc", "a/b", "x".repeat(41), "../x"]) await assert.rejects(A.add(app, c, { a: 1 }), /Collection names/, c);
    for (const d of [null, [1, 2], "text", 5]) await assert.rejects(A.add(app, "t", d), /must be an object/);
    await assert.rejects(A.add(app, "t", { big: "x".repeat(11000) }), /too big/);
  });
  await t("publish: clean unique slug, reserved names refused, only the owner, unpublish", async () => {
    assert.deepEqual(await A.publish(u1, app.id, { slug: "Ski Dash!!" }), { slug: "ski-dash", published: true, publicWrite: true });
    await assert.rejects(A.publish(u2, app2.id, { slug: "ski-dash" }), /already taken/);
    await assert.rejects(A.publish(u2, app2.id, { slug: "admin" }), /reserved/);
    await assert.rejects(A.publish(u2, app.id, { slug: "steal" }), /not found/);
    assert.equal((await A.bySlug("ski-dash")).title, "Ski Dash");
    await A.publish(u1, app.id, { slug: "ski-dash", publicWrite: false }); assert.equal((await A.bySlug("ski-dash")).public_write, 0);
    await A.unpublish(u1, app.id); assert.equal(await A.bySlug("ski-dash"), undefined);
    await assert.rejects(A.unpublish(u2, app.id), /not found/);
  });
  await t("deleting an app's data clears only that app", async () => {
    await A.add(app2, "notes", { t: 1 }); await A.clearAll(app.id);
    assert.deepEqual(await A.list(app.id, "scores"), []); assert.equal((await A.list(app2.id, "notes")).length, 1);
  });
  done("appdata");
  await db.close();
})();
