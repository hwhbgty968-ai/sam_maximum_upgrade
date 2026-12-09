// Community Creations moderation: one report per person, auto-hide at 3, admin can keep or remove.
const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("creation-mod");
const { db, init } = require(repo + "/lib/db.js");
const { createCreationMod } = require(repo + "/lib/creation-mod.js");
const feed = require(repo + "/lib/zorple-feed.js");
(async () => {
  await init();
  const mod = createCreationMod({ db });
  const user = n => db.insert("INSERT INTO users(username, password_hash) VALUES(?,?)", n, "x");
  const [owner, r1, r2, r3] = [await user("cm_owner"), await user("cm_r1"), await user("cm_r2"), await user("cm_r3")];
  const app = await db.insert("INSERT INTO workspace_apps(user_id,title,description,html,slug,published) VALUES(?,?,?,?,?,1)", owner, "Spammy", "d", "<p>x</p>", "spammy-cm");
  const listed = async () => (await feed.listFeed(db, { limit: 100 })).some(a => a.slug === "spammy-cm");

  await t("a creation is listed until it has 3 reports; one report per person; can't report your own", async () => {
    assert.ok(await listed());
    assert.deepEqual(await mod.report(app, r1, "spam"), { reports: 1, hidden: false });
    assert.deepEqual(await mod.report(app, r1, "spam"), { reports: 1, hidden: false });
    await assert.rejects(() => mod.report(app, owner, "spam"), /your own/);
    await mod.report(app, r2, "bogus");
    assert.deepEqual(await mod.report(app, r3, "inappropriate"), { reports: 3, hidden: true });
    assert.equal(await listed(), false);
  });
  await t("admin queue shows it with reasons; Keep puts it back for good", async () => {
    const q = await mod.queue(); assert.equal(q[0].reports, 3); assert.equal(q[0].reasons.spam, 1); assert.equal(q[0].reasons.other, 1);
    await mod.decide(app, "clear");
    assert.ok(await listed());
    assert.equal((await mod.queue()).length, 0);
  });
  await t("Remove unpublishes it and it never comes back; bad actions are refused", async () => {
    await mod.decide(app, "remove");
    assert.equal(await listed(), false);
    assert.equal(Number((await db.get("SELECT published FROM workspace_apps WHERE id=?", app)).published), 0);
    await assert.rejects(() => mod.decide(app, "nope"), /clear or remove/);
  });
  done();
})();
