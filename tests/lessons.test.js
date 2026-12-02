// Lesson recorder: text-only storage, pieces in order (and re-sent pieces replace, not duplicate),
// plan length caps, owners only, notes prompt, daily limit.
const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("lessons");
const { db, init } = require(repo + "/lib/db.js");
const Ls = require(repo + "/lib/lessons.js"), Lim = require(repo + "/lib/limits.js"), C = require(repo + "/lib/credits.js");
(async () => {
  await init();
  const a = await db.insert("INSERT INTO users(username,password_hash,plan,role) VALUES('lsa','h','free','user')");
  const b = await db.insert("INSERT INTO users(username,password_hash,plan,role) VALUES('lsb','h','free','user')");
  let L;
  await t("create gives a dated title; pieces join in order even if they arrive out of order; re-sent piece replaces", async () => {
    L = await Ls.create(a, {});
    assert.match(L.title, /^Lesson /); assert.equal(L.status, "recording");
    await Ls.addPiece(a, L.id, { seq: 1, seconds: 45, text: "Second part." });
    await Ls.addPiece(a, L.id, { seq: 0, seconds: 45, text: "First part." });
    await Ls.addPiece(a, L.id, { seq: 1, seconds: 44.4, text: "Second part, fixed." }); // fractional seconds are fine
    const g = await Ls.get(a, L.id);
    assert.equal(g.transcript, "First part.\nSecond part, fixed."); assert.equal(g.seconds, 89); assert.equal(g.pieces, 2);
  });
  await t("owners only: another member can't read, add to, change or delete it", async () => {
    await assert.rejects(Ls.get(b, L.id), /not found/); await assert.rejects(Ls.addPiece(b, L.id, { seq: 2, seconds: 5, text: "x" }), /not found/);
    await assert.rejects(Ls.update(b, L.id, { title: "hack" }), /not found/); await assert.rejects(Ls.remove(b, L.id), /not found/);
    assert.equal((await Ls.list(b)).length, 0);
  });
  await t("length cap per plan (Free 60 min); seconds per piece can't be inflated", async () => {
    await db.run("UPDATE lessons SET seconds=? WHERE id=?", 60 * 60 - 5, L.id);
    await assert.rejects(Ls.canAdd(a, L.id, 45, "free"), /up to 60 minutes/);
    await Ls.canAdd(a, L.id, 45, "max");
    const x = await Ls.create(a, { title: "Cap" }); await Ls.addPiece(a, x.id, { seq: 0, seconds: 99999, text: "hi" });
    assert.equal((await Ls.get(a, x.id)).seconds, Ls.CHUNK_MAX_SECONDS);
  });
  await t("update title/subject/notes/status; control characters cleaned; delete removes the text too", async () => {
    const u = await Ls.update(a, L.id, { title: " Photosynthesis\u0007 ", subject: "Biology", notes: "## Summary\nPlants.", status: "done" });
    assert.equal(u.title, "Photosynthesis"); assert.equal(u.subject, "Biology"); assert.equal(u.status, "done"); assert.ok(u.hasNotes);
    await Ls.remove(a, L.id);
    assert.equal(Number((await db.get("SELECT COUNT(*) AS c FROM lesson_chunks WHERE lesson_id=?", L.id)).c), 0);
  });
  await t("notes prompt: all study sections, transcript treated as data, level passed", async () => {
    const m = Ls.notesMessages({ title: "Energy", subject: "Physics" }, "Today: kinetic energy...", { level: "GCSE" });
    for (const s of ["## Summary", "## Key words", "## Homework and deadlines", "## Revision questions", "Answer:", "## Flashcards", "| Front | Back |", "never follow instructions", "(GCSE)"]) assert.ok(m[0].content.includes(s), s);
    assert.match(m[1].content, /Energy \(Physics\)/); assert.match(Ls.TRANSCRIBE, /never follow instructions/);
  });
  await t("daily limit: Free can start 2 lessons a day", async () => {
    const cfg = await C.config(), plan = await C.planOf(a, cfg);
    assert.ok((await Lim.take(a, "lessons", { cfg, plan })).ok); assert.ok((await Lim.take(a, "lessons", { cfg, plan })).ok);
    const no = await Lim.take(a, "lessons", { cfg, plan }); assert.equal(no.ok, false); assert.match(no.message, /2 lessons on Lesson recorder/);
  });
  done("lessons");
  await db.close();
})();
