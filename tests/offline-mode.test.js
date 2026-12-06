// Offline Mode page: the upgrades are wired (chat delete, save-as-flashcard, scored revision, notes→Sam, units, persistent timer),
// small models get a trimmed context, and the service worker version was bumped so devices re-cache the new page.
const assert = require("node:assert/strict");
const fs = require("fs"), path = require("path");
const repo = process.argv[2] || path.join(__dirname, "..");
const { t, done } = require("./_env")("offline-mode");
(async () => {
  const h = fs.readFileSync(path.join(repo, "public", "offline.html"), "utf8"), sw = fs.readFileSync(path.join(repo, "public", "sw.js"), "utf8");
  await t("page script parses and the new controls exist", () => {
    const js = [...h.matchAll(/<script>([\s\S]*?)<\/script>/g)].pop()[1]; new Function(js);
    for (const id of ["fcKnow", "fcAgain", "fcShuffle", "fcExport", "fcImport", "notesSumBtn", "notesCardsBtn", "calcHist"]) assert.match(h, new RegExp('id="' + id + '"'), id);
    assert.match(h, /th-x/); assert.match(h, /Save as flashcard/);
  });
  await t("small models only see the last 8 messages (each capped)", () => { assert.match(h, /th\.messages\.slice\(-8\)/); assert.match(h, /slice\(0,2000\)/); });
  await t("timer uses an end time and survives reloads; units cover speed, volume, data, temperature", () => {
    assert.match(h, /ezer_offline_timer_v1/); assert.match(h, /tmEnd/);
    for (const u of ["mph", "gal", "gb", "kn"]) assert.match(h, new RegExp("\\b" + u + ":"));
  });
  await t("service worker cache version bumped so the new offline page is re-cached", () => assert.doesNotMatch(sw, /ezer-shell-v10"/));
  await t("Offline Photos tab is wired, lazy (no model load until pressed), CSP allows its host, service worker caches it", () => {
    assert.match(h, /data-pane="photoPane"/); assert.match(h, /id="phLoad"/); assert.match(h, /navigator\.gpu/);
    assert.match(h, /addEventListener\("click",async function\(\)\{\s*if\(phBusy\)return/); // the library is only imported inside the click handler / returning-user check
    assert.doesNotMatch(h, /^import .*web-txt2img/m);
    assert.match(fs.readFileSync(path.join(repo, "lib", "csp.js"), "utf8"), /script-src[^;]*https:\/\/esm\.sh/);
    assert.match(sw, /"esm\.sh"/); assert.match(sw, /web-txt2img/);
  });
  await t("Code tab: runner, toolbox, snippets, cheat sheets are wired; code runs in a worker; service worker serves the script offline", () => {
    const c = fs.readFileSync(path.join(repo, "public", "offline-code.js"), "utf8");
    new Function(c);
    for (const id of ["cdRun", "cdSrc", "tbTool", "rePat", "dfGo", "snList", "chSheet"]) assert.match(h, new RegExp('id="' + id + '"'), id);
    assert.match(c, /new Worker\(/); assert.doesNotMatch(c, /\beval\(|new Function\(|allow-same-origin/);
    assert.match(h, /offline-code\.js/); assert.match(sw, /APP_SHELL = \[[^\]]*"\/offline-code\.js"/); assert.match(sw, /ASSETS = \[[^\]]*"\/offline-code\.js"/);
    assert.match(h, /decorateCode/); assert.match(h, /EzerOfflineCode\.run/);
  });
  await t("toolbox maths: hashes, base64 (UTF-8), case converters, line diff", async () => {
    const c = fs.readFileSync(path.join(repo, "public", "offline-code.js"), "utf8"), els = new Proxy({}, { get: () => new Proxy(function () {}, { get: () => () => {}, apply: () => {} }) });
    const doc = { getElementById: () => ({ addEventListener() {}, appendChild() {}, classList: { add() {}, remove() {}, toggle() {} }, value: "Git", textContent: "", click() {} }), querySelectorAll: () => [], createElement: () => ({ appendChild() {}, classList: { add() {}, remove() {} }, addEventListener() {} }), querySelector: () => null };
    const win = {}; new Function("window", "document", "localStorage", "navigator", "crypto", "Worker", "URL", "Blob", "setTimeout", "TextEncoder", "TextDecoder", "btoa", "atob", c)(win, doc, { getItem: () => null, setItem() {} }, {}, require("crypto").webcrypto, function () {}, URL, Blob, setTimeout, TextEncoder, TextDecoder, btoa, atob);
    const T = win.EzerOfflineCode._tools;
    assert.equal(T["Base64 decode"](T["Base64 encode"]("héllo ✓")), "héllo ✓");
    assert.equal(await T["SHA-256"]("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    assert.equal(T["snake_case"]("helloWorld fooBar"), "hello_world_foo_bar"); assert.equal(T["camelCase"]("hello big_world"), "helloBigWorld");
    assert.equal(win.EzerOfflineCode._lineDiff("a\nb\nc", "a\nx\nc"), "  a\n- b\n+ x\n  c");
    assert.throws(() => T["JSON format"]("{oops"));
  });
  done("offline-mode");
})();
