// Notifications centre: categories, once-only reminders, "what's new" to every bell once, clear read.
const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("notify-centre");
const { db, init } = require(repo + "/lib/db.js");
const N = require(repo + "/lib/notifications.js");
(async () => {
  await init();
  const a = await db.insert("INSERT INTO users(username,password_hash) VALUES('nca','h')");
  const b = await db.insert("INSERT INTO users(username,password_hash) VALUES('ncb','h')");
  const off = await db.insert("INSERT INTO users(username,password_hash,disabled) VALUES('ncoff','h',1)");
  await t("each kind has a tab", () => {
    assert.equal(N.categoryOf("friend"), "social"); assert.equal(N.categoryOf("group"), "social"); assert.equal(N.categoryOf("credits"), "credits");
    assert.equal(N.categoryOf("update"), "updates"); assert.equal(N.categoryOf("sam"), "sam"); assert.equal(N.categoryOf("weird"), "social");
  });
  await t("a once-only reminder (e.g. credits low this month) is sent once", async () => {
    assert.ok(await N.sendOnce(a, "credits-low:2026-11", { kind: "credits", title: "⚡ 150 left" }));
    assert.equal(await N.sendOnce(a, "credits-low:2026-11", { kind: "credits", title: "⚡ 120 left" }), null);
    assert.ok(await N.sendOnce(a, "credits-low:2026-12", { kind: "credits", title: "⚡ next month" }));
    const l = await N.list(a); assert.equal(l.filter(x => x.kind === "credits").length, 2); assert.equal(l[0].category, "credits");
  });
  await t("what's new reaches every active member's bell once per version (not disabled accounts)", async () => {
    assert.equal(await N.announceToAll("9.0.0", null), 0);
    assert.equal(await N.announceToAll("9.0.0", { title: "✨ New", body: "Lessons", url: "/?tab=lessons" }), 2);
    assert.equal(await N.announceToAll("9.0.0", { title: "✨ New" }), 0);
    const nb = await N.list(b); assert.equal(nb[0].kind, "update"); assert.equal(nb[0].data.url, "/?tab=lessons"); assert.equal(nb[0].category, "updates");
    assert.equal((await N.list(off)).length, 0);
  });
  await t("push:false keeps it off devices; clear read deletes only read ones", async () => {
    let pushed = 0; N.onSend = () => { pushed++; return Promise.resolve(); };
    await N.send(a, { kind: "sam", title: "📒 notes", push: false }); await N.send(a, { kind: "friend", title: "👋 hi" }); await new Promise(r => setTimeout(r, 50));
    assert.equal(pushed, 1); N.onSend = null;
    await N.markRead(a); await N.send(a, { kind: "group", title: "👥 new", push: false });
    await N.clearRead(a); const l = await N.list(a); assert.equal(l.length, 1); assert.equal(l[0].title, "👥 new");
  });
  done("notify-centre");
  await db.close();
})();
