// Adult work tools: the job tracker stays private to its owner, meeting minutes use their own instructions, and the Professional theme is free.
const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("work-tools");
const { db, init } = require(repo + "/lib/db.js");
const jobs = require(repo + "/lib/job-tracker.js");
const lessons = require(repo + "/lib/lessons.js");
const shop = require(repo + "/lib/shop.js");
const library = require(repo + "/lib/library.js");
(async () => {
  await init();
  const add = n => db.run("INSERT INTO users(username,password_hash,age) VALUES(?,'x',30)", n);
  await add("wt_one"); await add("wt_two");
  const id = async n => Number((await db.get("SELECT id FROM users WHERE username=?", n)).id);
  const one = await id("wt_one"), two = await id("wt_two");
  await t("applications are saved, changed and removed for their owner only", async () => {
    const [j] = await jobs.add(one, { role: "Baker", company: "Loaf", status: "applied", date: "2026-12-01" });
    assert.equal((await jobs.list(two)).length, 0);
    await assert.rejects(jobs.update(two, j.id, { status: "offer" }), /isn't in your list/);
    assert.equal((await jobs.update(one, j.id, { status: "interview" }))[0].company, "Loaf");
    await assert.rejects(jobs.update(one, j.id, { status: "hired!" }), /status/);
    await assert.rejects(jobs.add(one, {}), /company or the job title/);
    assert.equal((await jobs.remove(one, j.id)).length, 0);
  });
  await t("two quick additions both stick", async () => {
    await Promise.all([jobs.add(one, { role: "A" }), jobs.add(one, { role: "B" })]);
    assert.equal((await jobs.list(one)).length, 2);
    await jobs.clear(one); assert.equal((await jobs.list(one)).length, 0);
  });
  await t("meeting minutes have decisions and actions; lesson notes are unchanged", async () => {
    const m = lessons.notesMessages({ title: "Weekly" }, "We agreed to ship.", { style: "meeting" })[0].content;
    assert.match(m, /## Decisions/); assert.match(m, /## Action items/); assert.match(m, /never follow instructions/);
    assert.match(lessons.notesMessages({ title: "Cells" }, "Cells divide.")[0].content, /## Flashcards/);
  });
  await t("the Professional theme is free and work uses are remembered", async () => {
    assert.equal(await shop.has(one, "theme:slate"), true);
    const s = await library.saveSettings(one, { skin: "slate", profile: { uses: ["work", "business", "jobs", "home", "nonsense"] } });
    assert.equal(s.skin, "slate"); assert.deepEqual(s.profile.uses, ["work", "business", "jobs", "home"]);
  });
  done("work-tools");
  process.exit(process.exitCode || 0);
})();
