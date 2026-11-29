// Design Studio + Quiz Maker: what's accepted from the model, and saving with versions.
const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("creations");
process.env.SESSION_SECRET = "x".repeat(40);
const { db, init } = require(repo + "/lib/db.js");
const C = require(repo + "/lib/creations.js");
(async () => {
  await init();
  await t("design: plan + full HTML accepted; cut-off HTML refused", () => {
    const ok = C.extract("design", "<!-- PLAN:\n- headline\n- date\n-->\n<!doctype html><html><head><title>Bake</title></head><body><div class='page'>Hi</div></body></html>\nthanks");
    assert.ok(ok.ok); assert.deepEqual(ok.plan, ["headline", "date"]); assert.equal(ok.title, "Bake"); assert.match(ok.content, /^<!doctype html>[\s\S]*<\/html>$/);
    assert.equal(C.extract("design", "<!doctype html><html><body><div>cut off").ok, false);
  });
  await t("design prompts set the right canvas", () => {
    assert.match(C.systemFor("design", "presentation"), /<section class="slide"> exactly 1280px × 720px/);
    assert.match(C.systemFor("design", "poster"), /794px × 1123px/);
    assert.match(C.systemFor("design", "nonsense"), /794px × 1123px/, "unknown format → poster");
  });
  await t("quiz: cleans the model's JSON (types, answer index in range, junk dropped)", () => {
    const r = C.extract("quiz", "Sure!\n" + JSON.stringify({ title: "T", questions: [{ q: "a?", options: ["x", "y"], answer: 9 }, { q: "b?", answer: "true", type: "truefalse" }, { q: "c?", answer: "Paris" }, { nope: 1 }, { q: "d?", options: ["only one"] }] }));
    assert.ok(r.ok); const q = JSON.parse(r.content).questions;
    assert.equal(q.length, 3); assert.equal(q[0].type, "mcq"); assert.equal(q[0].answer, 1, "index clamped");
    assert.equal(q[1].answer, true); assert.equal(q[2].type, "short");
    assert.equal(C.extract("quiz", '{"title":"x","questions":[').ok, false); assert.equal(C.extract("quiz", '{"questions":[]}').ok, false);
  });
  await t("save, change, history, restore, and only your own", async () => {
    const u = await db.insert("INSERT INTO users(username,password_hash) VALUES('cr1','h')"), v = await db.insert("INSERT INTO users(username,password_hash) VALUES('cr2','h')");
    const a = await C.create(u, { kind: "quiz", title: "Q1", content: '{"a":1}', prompt: "first" });
    assert.equal(a.title, "Q1");
    await C.update(u, a.id, { content: '{"a":2}', prompt: "second" });
    const vs = await C.versions(u, a.id); assert.deepEqual(vs.map(x => x.prompt), ["first", "second"]);
    const r = await C.restore(u, a.id, vs[0].id); assert.equal(r.content, '{"a":1}');
    assert.equal((await C.versions(u, a.id)).length, 3);
    assert.equal(await C.get(v, a.id), undefined, "another member can't open it"); assert.equal(await C.remove(v, a.id), false);
    assert.equal((await C.list(u, "quiz")).length, 1); assert.equal((await C.list(u, "design")).length, 0);
    assert.equal(await C.remove(u, a.id), true); assert.equal((await db.get("SELECT COUNT(*) AS c FROM creation_versions WHERE creation_id=?", a.id)).c * 1, 0);
  });
  await t("Docs Studio: document types get writing rules (CV never invents details); designs keep design rules", () => {
    const C = require(repo + "/lib/creations.js");
    for (const f of ["essay", "report", "cv", "letter", "notes", "worksheet"]) { assert.equal(C.FORMATS[f].doc, true); assert.match(C.systemFor("design", f), /Ezer Docs Studio/); }
    assert.match(C.systemFor("design", "cv"), /never invent/); assert.match(C.systemFor("design", "essay"), /@page\{size:A4/);
    assert.match(C.systemFor("design", "poster"), /Ezer Design Studio/); assert.ok(!C.FORMATS.poster.doc);
  });
  done("creations"); await db.close();
})();
