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
  done("offline-mode");
})();
