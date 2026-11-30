// Prompt library: pins (yours, built-in, community; max 12), sharing with Sam's check, likes, uses, search,
// save to mine, reports auto-hide at 3, staff hide/unhide, delete cleans up.
const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("prompts");
const { db, init } = require(repo + "/lib/db.js");
const L = require(repo + "/lib/library.js");
(async () => {
  await init();
  const u = async n => db.insert("INSERT INTO users(username,password_hash) VALUES(?,?)", n, "h");
  const a = await u("pra"), b = await u("prb"), c = await u("prc"), d = await u("prd"), e = await u("pre");
  const mine = await L.createPrompt(a, { title: "Essay planner", body: "Plan an essay on [topic] with 5 paragraphs." });
  await t("pin yours and built-ins; pinned come first; max 12; others' private prompts can't be pinned", async () => {
    await L.pinPrompt(a, mine.id, true); await L.pinPrompt(a, "b:quiz", true);
    const l = await L.listPrompts(a); assert.deepEqual(l.slice(0, 2).map(x => x.id).sort(), [mine.id, "b:quiz"].sort()); assert.ok(l[0].pinned && l[1].pinned);
    await assert.rejects(L.pinPrompt(b, mine.id, true), /not found/); await assert.rejects(L.pinPrompt(a, "b:nope", true), /not found/); await assert.rejects(L.pinPrompt(a, "x:1", true), /Unknown/);
    await L.pinPrompt(a, "b:quiz", false); assert.ok(!(await L.listPrompts(a)).find(x => x.id === "b:quiz").pinned);
    for (let i = 0; i < 11; i++) await L.pinPrompt(a, (await L.createPrompt(a, { title: "p" + i, body: "x" })).id, true);
    await assert.rejects(L.pinPrompt(a, "b:quiz", true), /up to 12/);
  });
  let cref;
  await t("share: Sam's check can stop it; once shared it's in Community picks with your name", async () => {
    await assert.rejects(L.sharePrompt(a, mine.id, true, async () => ({ ok: false, reason: "spam" })), /couldn't share this one: spam/);
    assert.equal((await L.community(b)).length, 0);
    await L.sharePrompt(a, mine.id, true, async () => ({ ok: true }));
    const cm = await L.community(b); assert.equal(cm.length, 1); assert.equal(cm[0].by, "pra"); cref = cm[0].id; assert.match(cref, /^c:\d+$/);
    await assert.rejects(L.sharePrompt(b, mine.id, true), /not found/);
  });
  await t("likes (toggle), uses (not your own), search, sort, pin someone else's, save to mine", async () => {
    await L.likePrompt(b, cref, true); await L.likePrompt(c, cref, true); await L.likePrompt(c, cref, true);
    assert.equal((await L.likePrompt(c, cref, false)).likes, 1);
    await L.usePrompt(b, cref); await L.usePrompt(a, cref);
    const x = (await L.community(b))[0]; assert.equal(x.likes, 1); assert.equal(x.liked, true); assert.equal(x.uses, 1);
    assert.equal((await L.community(b, { q: "ESSAY" })).length, 1); assert.equal((await L.community(b, { q: "zebra" })).length, 0); assert.equal((await L.community(b, { sort: "new" })).length, 1);
    await L.pinPrompt(b, cref, true); assert.ok((await L.listPrompts(b)).find(p => p.id === cref && p.pinned && p.community));
    const copy = await L.copyPrompt(c, cref); assert.match(copy.id, /^p:/); assert.equal(copy.title, "Essay planner");
  });
  await t("3 reports hide it until staff look; staff can unhide (clears reports); you can't report your own", async () => {
    await assert.rejects(L.reportPrompt(a, cref, "x"), /your own/);
    await L.reportPrompt(b, cref, "rude"); await L.reportPrompt(c, cref, "rude"); assert.equal((await L.community(d)).length, 1);
    assert.equal((await L.reportPrompt(d, cref, "spam")).hidden, true); assert.equal((await L.community(e)).length, 0);
    await assert.rejects(L.likePrompt(e, cref, true), /not found/);
    await L.hidePrompt(cref, false); assert.equal((await L.community(e)).length, 1); assert.equal(Number((await db.get("SELECT COUNT(*) AS c FROM prompt_reports")).c), 0);
    await L.hidePrompt(cref, true); await assert.rejects(L.sharePrompt(a, mine.id, true), /taken down/);
  });
  await t("deleting a prompt removes its likes and reports too", async () => {
    await L.hidePrompt(cref, false); await L.likePrompt(e, cref, true);
    await L.deletePrompt(a, mine.id); assert.equal(Number((await db.get("SELECT COUNT(*) AS c FROM prompt_likes")).c), 0);
  });
  done("prompts");
  await db.close();
})();
