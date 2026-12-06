// Unit tests for Spaced-Repetition Flashcards (SM-2), Ezer Canvas, and Public /explore Remix Gallery.
const assert = require("node:assert/strict");
const path = require("path");
const repo = process.argv[2] || path.join(__dirname, "..");
const { t, done } = require("./_env")("fce");
process.env.SESSION_SECRET = "x".repeat(40);
const { db, init } = require(repo + "/lib/db.js");
const flashcards = require(repo + "/lib/flashcards.js");
const canvas = require(repo + "/lib/canvas.js");
const plans = require(repo + "/lib/plans.js");
const csp = require(repo + "/lib/csp.js");
const publicPages = require(repo + "/lib/public-pages.js");

(async () => {
  await init();
  const u1 = await db.insert("INSERT INTO users(username,password_hash,plan) VALUES('fceu1','h','free')");
  const u2 = await db.insert("INSERT INTO users(username,password_hash,plan) VALUES('fceu2','h','premium')");

  await t("Flashcards SM-2 scheduling, deck CRUD, isolation, AI parser, and plan caps", async () => {
    const baseNow = Date.UTC(2026, 11, 4, 12, 0, 0);
    // SM-2 progression: good -> 1d -> 6d -> 15d; again -> resets to 0 reps & 10 min
    const s1 = flashcards.scheduleSM2({ ease: 2.5, interval_days: 0, reps: 0, lapses: 0 }, "good", baseNow);
    assert.deepEqual([s1.interval_days, s1.reps], [1, 1]);
    const s2 = flashcards.scheduleSM2(s1, "good", baseNow);
    assert.deepEqual([s2.interval_days, s2.reps], [6, 2]);
    const s3 = flashcards.scheduleSM2(s2, "good", baseNow);
    assert.deepEqual([s3.interval_days, s3.reps], [15, 3]);
    const sAgain = flashcards.scheduleSM2(s3, "again", baseNow);
    assert.deepEqual([sAgain.interval_days, sAgain.reps, sAgain.lapses], [0, 0, 1]);
    assert.equal(sAgain.ease, 2.3);
    assert.equal(Date.parse(sAgain.due_at), baseNow + 10 * 60 * 1000);

    // DB CRUD & isolation
    const dk = await flashcards.createDeck(u1, { title: "GCSE Biology", subject: "Science" });
    const c1 = await flashcards.addCard(u1, dk.id, { front: "Powerhouse of the cell?", back: "Mitochondria", hint: "Starts with M" });
    assert.equal(c1.front, "Powerhouse of the cell?");
    assert.equal(await flashcards.getDeck(u2, dk.id), null, "user 2 cannot read user 1 deck");

    const reviewed = await flashcards.reviewCard(u1, c1.id, "easy", baseNow);
    assert.equal(reviewed.reps, 1);
    assert.equal(reviewed.interval_days, 4);
    assert.ok(reviewed.ease > 2.5);

    const parsed = flashcards.parseGeneratedCards("```json\n[{\"front\":\"2+2?\",\"back\":\"4\",\"hint\":\"even\"}]\n```", 10);
    assert.equal(parsed.length, 1);
    assert.equal(parsed[0].back, "4");

    // Plan caps: Free=3, Premium=25, Max=unlimited
    assert.equal(plans.tierLimit("free", "flashcard_decks"), 3);
    assert.equal(plans.tierLimit("premium", "flashcard_decks"), 25);
    assert.equal(plans.tierLimit("max", "flashcard_decks"), null);
    assert.equal(await flashcards.deleteDeck(u1, dk.id), true);
  });

  await t("Ezer Canvas CRUD, selection editing, version history, isolation, and plan caps", async () => {
    const doc = await canvas.createDoc(u1, { title: "Essay Draft", kind: "doc", content: "Hello world.\nSecond line." });
    assert.equal(doc.title, "Essay Draft");
    assert.equal(await canvas.getDoc(u2, doc.id), null, "user 2 cannot read user 1 canvas");

    const sel = canvas.applySelectionEdit(doc.content, "Ezer Universe", 6, 11);
    assert.equal(sel.content, "Hello Ezer Universe.\nSecond line.");

    const updated = await canvas.saveDoc(u1, doc.id, { content: sel.content, snapshotNote: "Before AI: expand world" });
    assert.equal(updated.content, "Hello Ezer Universe.\nSecond line.");

    const versions = await canvas.listVersions(u1, doc.id);
    assert.ok(versions.length >= 2, "initial + pre-edit snapshot saved");
    assert.equal(versions[0].note, "Before AI: expand world");

    assert.equal(canvas.cleanAiOutput("```js\nconst x = 1;\n```", "code"), "const x = 1;");

    // Plan caps: Free=5, Premium=25, Max=unlimited
    assert.equal(plans.tierLimit("free", "canvas_docs"), 5);
    assert.equal(plans.tierLimit("premium", "canvas_docs"), 25);
    assert.equal(plans.tierLimit("max", "canvas_docs"), null);
    assert.equal(await canvas.deleteDoc(u1, doc.id), true);
  });

  await t("Public /explore gallery query only uses columns that exist (regression: a.prompt crashed /explore)", async () => {
    const src = require("fs").readFileSync(repo + "/lib/app-rank.js", "utf8");
    const m = src.match(/"(SELECT a\.id, a\.user_id[^"]*FROM workspace_apps a[^"]*)"/);
    assert.ok(m, "explore query found in server.js");
    await db.run("INSERT INTO workspace_apps(user_id,title,description,html,published,slug) VALUES(?,?,?,?,1,?)", u1, "Gallery app", "A tiny game", "<p>x</p>", "gallery-app-fce");
    const rows = await db.all(m[1]);
    const row = rows.find(r => r.slug === "gallery-app-fce");
    assert.ok(row, "published app is listed"); assert.equal(row.prompt, "A tiny game");
  });

  await t("Public /explore gallery renders CSP-clean SEO HTML with referral remix links", () => {
    assert.ok(csp.ENFORCED_PAGES.includes("/explore"), "/explore is CSP-enforced");
    assert.ok(plans.FEATURE_BY_ID.explore_gallery, "explore_gallery registered in lib/plans.js");
    const html = publicPages.renderExplorePage({
      baseUrl: "https://ezer.uk",
      apps: [{ id: 1, title: "Space Dodge", slug: "space-dodge", prompt: "Arcade game", username: "ryder", refCode: "REF123" }],
      query: ""
    });
    assert.match(html, /Space Dodge/);
    assert.match(html, /\/a\/space-dodge/);
    assert.match(html, /\/\?remix=space-dodge&ref=REF123&source=explore/);
    assert.doesNotMatch(html, /\son[a-z]+\s*=/i, "zero inline event handlers");
    assert.doesNotMatch(html, /javascript:/i, "zero javascript: URLs");
  });

  await db.close();
  done("fce");
})();
