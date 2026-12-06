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
  await t("a cut-off or short reply no longer loses the whole batch", async () => {
    const words = [...U.catalogue()].filter(s => s.length < 60).slice(0, 80);
    const sizes = [], tries = [];
    // fails any list longer than 10, and always fails one particular word
    const flaky = async (m, attempt) => { const list = JSON.parse(m[1].content); sizes.push(list.length); tries.push(attempt); return { text: list.length > 10 || list.includes(words[3]) ? '["cut off' : JSON.stringify(list.map(x => "it:" + x)) }; };
    const r = await U.strings("it", words, flaky);
    assert.ok(Math.max(...sizes) <= 30, "sent in small pieces");
    assert.ok(tries.some(a => a > 0), "retries are marked so another model can be used");
    assert.ok(Object.keys(r.translations).length > 20);
    assert.ok(r.failed.includes(words[3]));
    assert.equal(Object.keys(r.translations).length + r.failed.length, words.length);
    const second = await U.strings("it", words, async m => ({ text: JSON.stringify(JSON.parse(m[1].content).map(x => "it:" + x)) }));
    assert.deepEqual(second.failed, []); assert.equal(Object.keys(second.translations).length, words.length);
    // the AI going down part-way keeps what already came back
    let n = 0; const dies = async m => { if (n++) throw Object.assign(new Error("down"), { status: 503 }); return { text: JSON.stringify(JSON.parse(m[1].content).map(x => "pt:" + x)) }; };
    assert.equal(Object.keys((await U.strings("pt", words, dies)).translations).length, 30);
  });
  await t("words from Ezer's own script files can be translated too", () => { assert.ok(U.catalogue().has("Keyboard shortcuts")); });
  await t("pieces are translated in parallel (not one after another) and every result is kept", async () => {
    const words = [...U.catalogue()].filter(w => w.length > 4 && w.length < 40).slice(0, 100);
    assert.ok(words.length >= 90, "enough catalogue phrases for several pieces");
    let running = 0, peak = 0;
    const fake = async m => { const list = JSON.parse(m[1].content); running++; peak = Math.max(peak, running); await new Promise(r => setTimeout(r, 40)); running--; return { text: JSON.stringify(list.map(x => "sv:" + x)) }; };
    const t0 = Date.now(), r = await U.strings("sv", words, fake), ms = Date.now() - t0;
    assert.ok(peak >= 2, "several pieces were in flight at once, peak " + peak);
    assert.equal(Object.keys(r.translations).length, words.length); assert.deepEqual(r.failed, []);
    assert.ok(ms < 40 * Math.ceil(words.length / 30) , "faster than serial: " + ms + "ms");
    assert.equal(Object.keys(await U.saved("sv")).length, words.length);
  });
  await t("one piece failing doesn't lose the others, and a dead AI is reported", async () => {
    const words = [...U.catalogue()].filter(w => w.length > 4 && w.length < 40).slice(200, 290);
    let n = 0;
    const flaky = async m => { const list = JSON.parse(m[1].content); if (++n === 2) return { text: "garbage" }; return { text: JSON.stringify(list.map(x => "pt:" + x)) }; };
    const r = await U.strings("pt", words, flaky);
    assert.equal(Object.keys(r.translations).length, words.length, "the garbled piece was split and retried");
    await assert.rejects(U.strings("ro", words.slice(0, 5), async () => { throw Object.assign(new Error("no model"), { status: 503 }); }), /no model/);
  });
  await t("each account keeps its own app language", async () => {
    const id = await db.insert("INSERT INTO users(username,password_hash) VALUES(?,?)", "lang", "h");
    assert.equal((await L.saveSettings(id, { uiLanguage: "cy", language: "cy" })).uiLanguage, "cy");
    await assert.rejects(L.saveSettings(id, { uiLanguage: "xx" }), /Unknown language/);
  });
  done("ui-translate");
})();
