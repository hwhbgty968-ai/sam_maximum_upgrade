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

  await t("ensureSeeded populates starter clips and discovery videos, and listFeed filters by category", async () => {
    const { clips: feed } = await clips.listFeed(alice.id, { category: "all", shuffle: true });
    assert.ok(feed.length >= clips.STARTER_CLIPS.length, "feed should include starter clips");
    assert.ok(feed.some(c => c.kind === "embed" && c.source === "youtube"), "feed should include random discovery YouTube videos");
    assert.ok(feed.some(c => c.scenes.length >= 2), "starter clips have multi-scene arrays");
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

  await t("social URL parser & importFromUrl support YouTube Shorts, TikTok, X, and Instagram Reels", async () => {
    const connected = require(repo + "/lib/connected.js");
    for (const id of ["youtube", "tiktok", "x", "instagram"]) {
      assert.ok(connected.PROVIDERS[id], `connected.PROVIDERS should include ${id}`);
    }

    const yt = clips.parseSocialUrl("https://www.youtube.com/shorts/dQw4w9WgXcQ");
    assert.equal(yt.source, "youtube");
    assert.equal(yt.externalId, "dQw4w9WgXcQ");
    assert.ok(yt.embedUrl.startsWith("https://www.youtube.com/embed/dQw4w9WgXcQ"));

    const tt = clips.parseSocialUrl("https://www.tiktok.com/@nasa/video/7123456789012345678");
    assert.equal(tt.source, "tiktok");
    assert.equal(tt.creatorHandle, "@nasa");
    assert.equal(tt.embedUrl, "https://www.tiktok.com/embed/v2/7123456789012345678");

    const xp = clips.parseSocialUrl("https://x.com/spacex/status/1899999999999999999");
    assert.equal(xp.source, "x");
    assert.equal(xp.creatorHandle, "@spacex");
    assert.ok(xp.embedUrl.includes("platform.twitter.com/embed/Tweet.html"));

    const ig = clips.parseSocialUrl("https://www.instagram.com/reel/C9xYz123AbC/");
    assert.equal(ig.source, "instagram");
    assert.equal(ig.embedUrl, "https://www.instagram.com/reel/C9xYz123AbC/embed/");

    assert.throws(() => clips.parseSocialUrl("https://evil.example.com/video/123"), /Supported links/i);

    const imp1 = await clips.importFromUrl(alice.id, { url: "https://www.youtube.com/shorts/dQw4w9WgXcQ", title: "Space Short" });
    assert.equal(imp1.kind, "embed");
    assert.equal(imp1.source, "youtube");
    assert.ok(imp1.embedUrl.startsWith("https://www.youtube.com/embed/dQw4w9WgXcQ"));
    assert.ok(imp1.privateEmbedUrl.startsWith("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"));
    const imp2 = await clips.importFromUrl(alice.id, { url: "https://youtu.be/dQw4w9WgXcQ" });
    assert.equal(imp2.id, imp1.id, "same video should deduplicate per user");

    const impTt = await clips.importFromUrl(alice.id, { url: "https://www.tiktok.com/@nasa/video/7123456789012345678", title: "NASA TikTok" });
    const { clips: ytOnly } = await clips.listFeed(alice.id, { category: "youtube" });
    assert.ok(ytOnly.length >= 1 && ytOnly.every(c => c.source === "youtube"));

    // Combined mode interleaves multiple sources rather than grouping one source first
    const { clips: combined } = await clips.listFeed(alice.id, { category: "all" });
    const first3Sources = new Set(combined.slice(0, 3).map(c => c.source));
    assert.ok(first3Sources.size >= 2, "combined feed should interleave sources");

    // Account History logs views when privateMode is false, skips when true
    await clips.recordView(imp1.id, alice.id, false);
    await clips.recordView(impTt.id, alice.id, true);
    const { clips: hist } = await clips.listFeed(alice.id, { category: "history" });
    assert.ok(hist.some(c => c.id === imp1.id), "watched clip appears in history");
    assert.ok(!hist.some(c => c.id === impTt.id), "privateMode view is excluded from history");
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
