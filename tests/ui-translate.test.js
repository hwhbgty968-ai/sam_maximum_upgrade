// App-wide translation: only Ezer's own wording is accepted, and each phrase is translated once.
const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("uitr");
const { init } = require(repo + "/lib/db.js");
const U = require(repo + "/lib/ui-translate.js");
const L = require(repo + "/lib/library.js");
const { db } = require(repo + "/lib/db.js");

(async () => {
  await init();
  await t("the catalogue holds page wording and script messages, not code or comments", () => {
    const c = U.catalogueOf("<body><button title=\"Open menu\">New &amp; shiny</button><script>// don't take this\nconst r=/'x/g; say('Saved your work');/* 'nor this' */</script></body>");
    assert.deepEqual([...c].sort(), ["New & shiny", "Open menu", "Saved your work"]);
    assert.ok(U.catalogue().has("New chat")); assert.ok(U.catalogue().has("App language"));
  });
  await t("only known wording is translated, once; private text is never sent to the AI", async () => {
    const sent = [];
    const fake = async m => { const list = JSON.parse(m[1].content); sent.push(...list); return { text: JSON.stringify(list.map(x => "fr:" + x)) }; };
    const a = await U.strings("fr", ["New chat", "my secret diary entry 12345"], fake);
    assert.equal(a.translations["New chat"], "fr:New chat"); assert.deepEqual(a.unknown, ["my secret diary entry 12345"]);
    await U.strings("fr", ["New chat"], fake);
    assert.deepEqual(sent, ["New chat"]);
    await assert.rejects(U.strings("de", ["New chat"], async () => ({ text: "nonsense" })), /didn't come through/);
  });
  await t("backend UI labels, dynamic count labels and fenced JSON replies are supported safely", async () => {
    assert.ok(U.catalogue().has("Sam (classic mix)"));
    assert.ok(U.catalogue().has("Google's Gemini models. Fast, multimodal (reads images)."));
    assert.deepEqual(U.parse('```json\n["Hola"]\n```', 1), ["Hola"]);
    const fake = async m => { const list = JSON.parse(m[1].content); return { text: '```json\n' + JSON.stringify(list.map(x => "es:" + x)) + '\n```' }; };
    const r = await U.strings("es", ["10 of 10 free messages left today", "Your quizzes (1)…", "About 200 everyday answers", "🧩 App Builder", "1,000 Ezer Credits a month", "(confirmed)", "super private note 9876"], fake);
    assert.equal(r.translations["10 of 10 free messages left today"], "es:10 of 10 free messages left today");
    assert.equal(r.translations["Your quizzes (1)…"], "es:Your quizzes (1)…");
    assert.equal(r.translations["About 200 everyday answers"], "es:About 200 everyday answers");
    assert.equal(r.translations["🧩 App Builder"], "es:🧩 App Builder");
    assert.equal(r.translations["1,000 Ezer Credits a month"], "es:1,000 Ezer Credits a month");
    assert.equal(r.translations["(confirmed)"], "es:(confirmed)");
    assert.deepEqual(r.unknown, ["super private note 9876"]);
    const pack = await U.saved("es");
    assert.equal(pack["🧩 App Builder"], "es:🧩 App Builder");
  });
  await t("each account keeps its own app language", async () => {
    const id = await db.insert("INSERT INTO users(username,password_hash) VALUES(?,?)", "lang", "h");
    assert.equal((await L.saveSettings(id, { uiLanguage: "cy", language: "cy" })).uiLanguage, "cy");
    await assert.rejects(L.saveSettings(id, { uiLanguage: "xx" }), /Unknown language/);
  });
  done("ui-translate");
})();
