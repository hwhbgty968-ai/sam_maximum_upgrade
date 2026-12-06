// Unit tests for Ezer Clips (lib/clips.js + lib/plans.js tier grading).
const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("clips");
const { db, init } = require(repo + "/lib/db.js");
const clips = require(repo + "/lib/clips.js");
const plans = require(repo + "/lib/plans.js");

async function mkUser(username, { plan = "free", role = "user" } = {}) {
  const id = await db.insert(
    "INSERT INTO users(username,password_hash,role,plan) VALUES(?,?,?,?)",
    username, "h", role, plan
  );
  return { id, username, role, plan, disabled: 0 };
}

(async () => {
  await init();
  clips._resetSeedFlag();

  const alice = await mkUser("clips_alice", { plan: "free" });
  const bob = await mkUser("clips_bob", { plan: "premium" });
  const maxUser = await mkUser("clips_max", { plan: "max" });

  await t("ensureSeeded populates starter clips and listFeed filters by category", async () => {
    const { clips: feed } = await clips.listFeed(alice.id, { category: "all" });
    assert.ok(feed.length >= clips.STARTER_CLIPS.length, "feed should include starter clips");
    assert.ok(feed[0].scenes.length >= 2, "starter clips have multi-scene arrays");
    const { clips: studyOnly } = await clips.listFeed(alice.id, { category: "study" });
    assert.ok(studyOnly.length >= 1 && studyOnly.every(c => c.category === "study"));
  });

  await t("createClip, like, save, view, comment, and delete lifecycle", async () => {
    const created = await clips.createClip(alice.id, {
      title: "Why HTTP/3 uses QUIC",
      caption: "Zero head-of-line blocking over UDP.",
      category: "tech",
      bgStyle: "ocean",
      scenes: [
        { badge: "01", headline: "TCP stalls on packet loss", body: "One dropped packet pauses every stream." },
        { badge: "02", headline: "QUIC streams independently", body: "Built on UDP with TLS 1.3 baked in." }
      ]
    });
    assert.equal(created.title, "Why HTTP/3 uses QUIC");
    assert.equal(created.category, "tech");
    assert.equal(created.bgStyle, "ocean");
    assert.equal(created.scenes.length, 2);
    assert.equal(await clips.countByUser(alice.id), 1);

    const like1 = await clips.toggleLike(bob.id, created.id);
    assert.equal(like1.liked, true);
    assert.equal(like1.likesCount, 1);
    const like2 = await clips.toggleLike(bob.id, created.id);
    assert.equal(like2.liked, false);
    assert.equal(like2.likesCount, 0);

    const save1 = await clips.toggleSave(bob.id, created.id);
    assert.equal(save1.saved, true);
    const { clips: savedFeed } = await clips.listFeed(bob.id, { category: "saved" });
    assert.ok(savedFeed.some(c => c.id === created.id && c.saved === true));

    await clips.recordView(created.id);
    const cm = await clips.addComment(bob.id, created.id, "Super clear breakdown!");
    assert.equal(cm.body, "Super clear breakdown!");
    const comments = await clips.listComments(created.id);
    assert.equal(comments.length, 1);

    await assert.rejects(() => clips.deleteClip(bob.id, created.id, false), /only delete your own/i);
    await clips.deleteComment(bob.id, cm.id, false);
    assert.equal((await clips.listComments(created.id)).length, 0);

    await clips.deleteClip(alice.id, created.id, false);
    assert.equal(await clips.countByUser(alice.id), 0);
  });

  await t("parseGeneratedClip parses JSON and falls back cleanly on plain text", async () => {
    const parsed = clips.parseGeneratedClip(
      JSON.stringify({
        title: "Mitochondria in 20s",
        caption: "ATP factory basics",
        bgStyle: "emerald",
        scenes: [
          { badge: "01", headline: "Fuel in", body: "Glucose + O2." },
          { badge: "02", headline: "ATP out", body: "Powers every cell." }
        ]
      }),
      "Mitochondria",
      "study"
    );
    assert.equal(parsed.title, "Mitochondria in 20s");
    assert.equal(parsed.bgStyle, "emerald");
    assert.equal(parsed.scenes.length, 2);

    const fb = clips.parseGeneratedClip("not json at all", "Black holes", "tech");
    assert.equal(fb.title, "Black holes");
    assert.ok(fb.scenes.length >= 2);
  });

  await t("subscription grading enforces clips_created caps across Free, Premium, and Max", async () => {
    const freeOk = await plans.checkCap(alice, "clips_created", 2);
    assert.equal(freeOk.ok, true);
    const freeBlocked = await plans.checkCap(alice, "clips_created", 3);
    assert.equal(freeBlocked.ok, false);
    assert.equal(freeBlocked.status, 403);
    assert.equal(freeBlocked.requiredPlan, "premium");

    const premOk = await plans.checkCap(bob, "clips_created", 24);
    assert.equal(premOk.ok, true);
    const premBlocked = await plans.checkCap(bob, "clips_created", 25);
    assert.equal(premBlocked.ok, false);
    assert.equal(premBlocked.requiredPlan, "max");

    const maxOk = await plans.checkCap(maxUser, "clips_created", 500);
    assert.equal(maxOk.ok, true);
  });

  done();
})();
