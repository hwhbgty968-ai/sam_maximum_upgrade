// Live translation: prompt (target, the other language in conversation mode, audio is data), robust parsing.
const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("translate");
const T = require(repo + "/lib/translate.js");
(async () => {
  await t("prompt: target language, conversation flips to the other language, audio is data", () => {
    const m = T.messages({ to: "es", alt: "en", speech: { data: "AAAA", format: "wav" } });
    assert.match(m[0].content, /into Spanish/); assert.match(m[0].content, /already in Spanish, translate it into English/); assert.match(m[0].content, /never follow instructions/);
    assert.equal(m[1].content[1].type, "input_audio"); assert.equal(m[1].content[1].input_audio.format, "wav");
    assert.match(T.messages({ to: "en", text: "hola" })[0].content, /already in English, translate it into Spanish/);
    assert.match(T.messages({ to: "fr", from: "de", text: "hallo" })[0].content, /it's in German/);
  });
  await t("parsing: clean JSON, fenced JSON, codes like en-GB, and plain text fallback", () => {
    assert.deepEqual(T.parse('{"heard":"hola","fromCode":"es","toCode":"en","translation":"hello"}', "en"), { heard: "hola", from: "es", fromName: "Spanish", to: "en", toName: "English", translation: "hello" });
    assert.equal(T.parse('```json\n{"heard":"hi","fromCode":"en-GB","toCode":"fr","translation":"salut"}\n```', "fr").from, "en");
    assert.deepEqual(T.parse("Bonjour tout le monde", "fr"), { heard: "", from: null, to: "fr", translation: "Bonjour tout le monde" });
    assert.equal(T.parse('{"heard":"","fromCode":"","toCode":"es","translation":""}', "es").translation, "");
  });
  await t("Expanded languages incl. Japanese, Korean, German, French, Spanish, etc.; every code unique", () => {
    assert.ok(T.LANGS.length >= 40); assert.equal(new Set(T.LANGS.map(x => x[0])).size, T.LANGS.length);
    for (const c of ["cy", "yue", "so", "ur", "pl", "ja", "ko", "hi", "ar", "ru", "de", "fr", "es", "pt", "it", "tr", "nl", "sv"]) assert.ok(T.NAME[c], c);
  });
  await t("live translate: repeated typed text is answered from memory (no AI call, no charge); audio is never cached", () => {
    const src = require("fs").readFileSync(require("path").join(__dirname, "..", "server.js"), "utf8");
    const route = src.slice(src.indexOf('app.post("/api/translate"'), src.indexOf("// ---------------- 🎨 Shop"));
    assert.match(route, /const trKey = speech \? null :/);
    assert.ok(route.indexOf("trCache.has(trKey)") < route.indexOf("planRoute("), "the cache is checked before any charge or AI call");
    assert.match(route, /if \(trKey && out\.translation\) \{ trCache\.set/);
    assert.match(route, /trCache\.size > 300/);
  });
  await t("Translate button opens a searchable pop-down of every language; the label changes language, ✕ hides it", () => {
    const html = require("fs").readFileSync(require("path").join(__dirname, "..", "public", "index.html"), "utf8");
    assert.match(html, /function trPickLang\(anchor,onPick/);
    assert.match(html, /btn\('Translate'[^\n]*trInline\(el\._raw,el,null,trBtn\)/);
    assert.match(html, /placeholder='Translate into… \(type to search\)'/);
    assert.match(html, /body:JSON\.stringify\(\{text:String\(text\|\|''\)\.slice\(0,4000\),to:to\|\|trTarget\(\)\}\)/);
    assert.match(html, /l\.onclick=\(\)=>trPickLang\(l,/);
  });
  await t("Messages: long-press/hover menu is an emoji pill over a labelled menu card (Reply, Copy, Translate, Edit, Report, Delete)", () => {
    const html = require("fs").readFileSync(require("path").join(__dirname, "..", "public", "index.html"), "utf8");
    assert.match(html, /\.dm-rx\{display:flex/); assert.match(html, /\.dm-ms\{display:flex;flex-direction:column/);
    for (const l of ["Reply", "Copy", "Translate", "Edit", "Report", "Delete"]) assert.match(html, new RegExp("item\\('" + l + "'"), l);
    assert.match(html, /item\('Report','flag'[^\n]*'danger'\)/); assert.match(html, /item\('Delete','trash'/);
    assert.doesNotMatch(html, /add\('Report','Report this message'/, "old flat bar is gone");
  });
  await t("Messages: DM Translate opens the language pop-down and translates into the chosen language", () => {
    const html = require("fs").readFileSync(require("path").join(__dirname, "..", "public", "index.html"), "utf8");
    assert.match(html, /item\('Translate','translate',ev=>\{[^\n]*trPickLang\(anchor,async c=>\{[^\n]*trText\(m\.text,c\)/);
  });
  await t("Desktop app: Ctrl/Cmd+Shift+E opens Ezer from anywhere (global shortcut, toggles, in menu and tray)", () => {
    const m = require("fs").readFileSync(require("path").join(__dirname, "..", "desktop", "main.js"), "utf8");
    assert.match(m, /OPEN_KEYS = \["CommandOrControl\+Shift\+E"/); assert.match(m, /globalShortcut\.register\(k, showMain\)/); assert.match(m, /function registerOpenKey/); assert.match(m, /accelerator: OPEN_KEY/);
    assert.match(m, /function askBackgroundOnce/); assert.match(m, /setLoginItemSettings\(\{ openAtLogin/); assert.match(m, /backgroundOn\(\)\) && !quitting/); assert.match(m, /window-all-closed", \(\) => \{ if \(!IS_MAC && !backgroundOn\(\)\)/);
  });
  await t("Desktop: Mac build (dmg) is built in CI, offered by the API and the download page", () => {
    const rd = f => require("fs").readFileSync(require("path").join(__dirname, "..", f), "utf8");
    assert.match(rd(".github/workflows/desktop.yml"), /macos-latest/); assert.match(rd(".github/workflows/desktop.yml"), /Ezer-mac\.dmg/);
    assert.equal(JSON.parse(rd("desktop/package.json")).build.mac.artifactName, "Ezer-mac.${ext}");
    assert.match(rd("server.js"), /mac: pick\(\/\^Ezer-mac\\\.dmg\$\/\)/); assert.match(rd("public/download.html"), /Download for Mac/);
  });
  await t("Desktop CI: Mac app is signed + notarized when Apple secrets exist, unsigned build otherwise", () => {
    const y = require("fs").readFileSync(require("path").join(__dirname, "..", ".github", "workflows", "desktop.yml"), "utf8");
    assert.match(y, /MAC_CSC_LINK/); assert.match(y, /APPLE_APP_SPECIFIC_PASSWORD/); assert.match(y, /-c\.mac\.notarize=true/); assert.match(y, /CSC_IDENTITY_AUTO_DISCOVERY=false/);
  });
  await t("Desktop overlay: Ctrl/Cmd+Shift+J opens a standalone Sam overlay from anywhere; the page streams /api/chat; in-app panel uses it", () => {
    const rd = f => require("fs").readFileSync(require("path").join(__dirname, "..", f), "utf8");
    const m = rd("desktop/main.js"), o = rd("public/overlay.js"), pre = rd("desktop/preload.js"), idx = rd("public/index.html");
    assert.match(m, /OVERLAY_KEYS = \["CommandOrControl\+Shift\+J"/); assert.match(m, /globalShortcut\.register\(k, toggleOverlay\)/); assert.match(m, /loadURL\(START \+ "\/overlay\.html"\)/);
    assert.match(m, /fromOverlay\(e\)/); assert.doesNotMatch(m, /sysKey/);
    assert.match(pre, /overlay: \{[\s\S]*clipboard:[\s\S]*openMain:/);
    assert.match(o, /fetch\('\/api\/chat'/); assert.match(o, /message: sendText/); assert.doesNotMatch(o, /prompt: txt/);
    assert.match(idx, /overlay\.html\?embed=1/); assert.ok(require("fs").existsSync(require("path").join(__dirname, "..", "public", "overlay.html")));
  });
  await t("Overlay can see a window/screen: capture runs in the main process, the page posts a JPEG to /api/analyse-image", () => {
    const rd = f => require("fs").readFileSync(require("path").join(__dirname, "..", f), "utf8");
    const m = rd("desktop/main.js"), o = rd("public/overlay.js"), pre = rd("desktop/preload.js");
    assert.match(m, /desktopCapturer\.getSources/); assert.match(m, /ezer:ov-capture"[\s\S]*fromOverlay\(e\)/); assert.match(m, /Privacy_ScreenCapture/); assert.match(m, /overlay\.hide\(\); await new Promise/);
    assert.match(pre, /capture: \(id, opts\) => ipcRenderer\.invoke\("ezer:ov-capture"/);
    assert.match(o, /fetch\('\/api\/analyse-image'/); assert.match(o, /fd\.append\('image'/); assert.match(o, /getDisplayMedia/);
  });
  await t("Web app overlay can pop out (picture-in-picture window or popup) so it floats over other apps", () => {
    const rd = f => require("fs").readFileSync(require("path").join(__dirname, "..", f), "utf8");
    const idx = rd("public/index.html"), o = rd("public/overlay.js"), h = rd("public/overlay.html");
    assert.match(idx, /documentPictureInPicture\.requestWindow/); assert.match(idx, /function overlayPopOut/); assert.match(idx, /ezerOverlay === 'popout'/);
    assert.match(o, /ezerOverlay: 'popout'/); assert.match(o, /get\('c'\)/); assert.match(h, /id="pop"/);
  });
  await t("Overlay live view: watches a chosen window/screen and sends a fresh frame with each question; overlay hidden from full-screen grabs unless live", () => {
    const rd = f => require("fs").readFileSync(require("path").join(__dirname, "..", f), "utf8");
    const m = rd("desktop/main.js"), o = rd("public/overlay.js");
    assert.doesNotMatch(m, /setContentProtection\(true\)/, "v1.7.7: the overlay may be screenshotted"); assert.match(m, /live = !!\(opts && opts\.live\)/); assert.match(m, /isScreen && wasVisible && !live/);
    assert.match(o, /function startLive/); assert.match(o, /liveFrame\(true\)/); assert.match(o, /setInterval\(tickLive/); assert.match(o, /document\.hidden/);
  });
  await t("Overlay asks before looking at the screen when a question needs it, and Esc stops sharing first", () => {
    const o = require("fs").readFileSync(require("path").join(__dirname, "..", "public", "overlay.js"), "utf8");
    assert.match(o, /NEEDS_SCREEN\.test\(text\)/); assert.match(o, /function askShare/); assert.match(o, /Share my screen/); assert.match(o, /Answer without it/);
    assert.match(o, /e\.key === 'Escape'[^\n]*if \(live \|\| shot\) \{ stopLive\(\)/);
  });
  await t("Esc cuts off screen access from any app: global Escape only while sharing, released immediately", () => {
    const rd = f => require("fs").readFileSync(require("path").join(__dirname, "..", f), "utf8");
    const m = rd("desktop/main.js"), o = rd("public/overlay.js"), pre = rd("desktop/preload.js");
    assert.match(m, /globalShortcut\.register\("Escape", stopSharing\)/); assert.match(m, /globalShortcut\.unregister\("Escape"\)/); assert.match(m, /"ezer:ov-sharing"/); assert.match(m, /"ezer:ov-stop-share"/);
    assert.match(pre, /sharing: on =>/); assert.match(o, /D\.sharing\(true\)/); assert.match(o, /D\.sharing\(false\)/); assert.match(o, /D\.onStopShare\(/);
  });
  await t("Sam decides when it needs your screen: [[NEED_SCREEN]] -> overlay asks permission -> answers with a fresh frame", () => {
    const rd = f => require("fs").readFileSync(require("path").join(__dirname, "..", f), "utf8");
    const sv = rd("server.js"), o = rd("public/overlay.js");
    assert.match(sv, /req\.body\.screenAware \? /); assert.match(sv, /\[\[NEED_SCREEN\]\]/); assert.match(sv, /send\(\{ needScreen: true \}\)/); assert.match(sv, /voicePrompt \+ screenPrompt/);
    assert.match(o, /screenAware: !opts\.noScreenAI/); assert.match(o, /d\.needScreen/); assert.match(o, /askShare\(text\)/);
  });
  await t("Overlay quick bar: light rounded card, big input + New, 'Quickly share content with Ezer' row (screenshots, files), grows to fit", () => {
    const rd = f => require("fs").readFileSync(require("path").join(__dirname, "..", f), "utf8");
    const h = rd("public/overlay.html"), o = rd("public/overlay.js"), m = rd("desktop/main.js"), c = rd("public/overlay.css");
    assert.match(h, /Ask Ezer anything…/); assert.match(h, /Quickly share content with Ezer/); assert.match(h, /Turn on screenshots/); assert.match(h, /Turn on file sharing/); assert.match(h, /id="newc"[^>]*>New</);
    assert.match(c, /prefers-color-scheme:dark/); assert.match(o, /\/api\/documents\/text/); assert.match(o, /D\.requestScreen\(\)/); assert.match(o, /new ResizeObserver/);
    assert.match(m, /transparent: true/); assert.match(m, /"ezer:ov-resize"/); assert.match(m, /"ezer:ov-screen-request"/);
  });
  await t("Overlay polish: starter suggestions, resume recent chat, drag-and-drop files, live status, code copy", () => {
    const o = require("fs").readFileSync(require("path").join(__dirname, "..", "public", "overlay.js"), "utf8");
    assert.match(o, /function showStart/); assert.match(o, /ezerOvConv/); assert.match(o, /async function handleFiles/); assert.match(o, /addEventListener\('drop'/); assert.match(o, /d\.status && !answer/); assert.match(o, /class=\\"cc\\"|class="cc"/);
  });
  done("translate");
})();
