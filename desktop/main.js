// Ezer for Mac, Windows and Linux.
// A small native shell around https://ezer.uk: Ezer itself always loads live, so every Ezer update
// reaches the app straight away. The shell adds what a website can't: a Dock/taskbar icon with an
// unread badge, native menus and shortcuts, a menu-bar icon, a "Quick ask" hotkey from anywhere,
// a right-click menu with spelling fixes, remembered window size, and a friendly offline screen.
const { app, BrowserWindow, Menu, Tray, shell, session, globalShortcut, ipcMain, nativeImage, dialog, net } = require("electron");
const path = require("path");
const fs = require("fs");

const START = (process.env.EZER_URL || "https://ezer.uk").replace(/\/+$/, "");
const ORIGIN = new URL(START).origin;
const SMOKE = process.argv.includes("--smoke");
const IS_MAC = process.platform === "darwin";
const QUICK_KEY = "CommandOrControl+Shift+Space";
const OPEN_KEYS = ["CommandOrControl+Shift+E", "CommandOrControl+Alt+E", "CommandOrControl+Shift+Alt+E"]; // first one that is free wins
let OPEN_KEY = OPEN_KEYS[0];
const OPEN_KEY_DEFAULT = OPEN_KEYS[0]; // opens Ezer from anywhere: a new window if it was closed, or straight to it if it's already open
const RELEASES = "https://api.github.com/repos/hwhbgty968-ai/sam_maximum_upgrade/releases/latest";

let win = null, quick = null, tray = null, quitting = false;

if (!SMOKE && !app.requestSingleInstanceLock()) app.quit();
app.setName("Ezer");

// ---------------------------------------------------------------- window size memory
const stateFile = () => path.join(app.getPath("userData"), "window-state.json");
function loadState() { try { return JSON.parse(fs.readFileSync(stateFile(), "utf8")); } catch { return { width: 1280, height: 820 }; } }
// Background mode: Ezer keeps running (tray / menu bar) after the window is closed and starts hidden at login,
// so the open-Ezer hotkey always works. Asked once; the choice is remembered and can be changed from the menu.
const prefsFile = () => path.join(app.getPath("userData"), "prefs.json");
function loadPrefs() { try { return JSON.parse(fs.readFileSync(prefsFile(), "utf8")); } catch { return {}; } }
function savePrefs(p) { try { fs.writeFileSync(prefsFile(), JSON.stringify({ ...loadPrefs(), ...p })); } catch {} }
const backgroundOn = () => loadPrefs().background === true;
function setBackground(on) {
  savePrefs({ background: !!on, asked: true });
  try { app.setLoginItemSettings({ openAtLogin: !!on, openAsHidden: !!on }); } catch {}
  buildMenu(); if (tray) tray.setContextMenu(trayMenu());
}
async function askBackgroundOnce() {
  if (SMOKE || loadPrefs().asked) return;
  const { response } = await dialog.showMessageBox(win && !win.isDestroyed() ? win : undefined, { type: "question", buttons: ["Yes, keep Ezer ready", "No thanks"], defaultId: 0, cancelId: 1,
    message: "Open Ezer from anywhere with " + (IS_MAC ? "⌘" : "Ctrl") + " + Shift + E?",
    detail: "Ezer will keep running quietly in the " + (IS_MAC ? "menu bar" : "tray") + " when you close the window, and start hidden when you log in. Then the shortcut opens Ezer even if you closed it, or jumps to it if it's already open. You can change this any time from the menu." });
  setBackground(response === 0);
}
function saveState() {
  if (!win || win.isDestroyed() || win.isMinimized()) return;
  try { fs.writeFileSync(stateFile(), JSON.stringify({ ...win.getNormalBounds(), maximized: win.isMaximized() })); } catch {}
}

// ---------------------------------------------------------------- shared web settings
const webPreferences = {
  preload: path.join(__dirname, "preload.js"),
  contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: true
};
const isEzer = url => { try { return new URL(url).origin === ORIGIN; } catch { return false; } };

function wire(w) {
  const wc = w.webContents;
  // Ezer pages open inside the app; everything else opens in the normal browser.
  wc.setWindowOpenHandler(({ url }) => {
    if (!url || url === "about:blank" || isEzer(url)) return { action: "allow", overrideBrowserWindowOptions: { width: 1100, height: 800, backgroundColor: "#0a0e16", webPreferences } };
    if (/^https?:|^mailto:/i.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  wc.on("will-navigate", (e, url) => { if (!/^https?:/i.test(url) && !url.startsWith("file:")) { e.preventDefault(); if (/^mailto:/i.test(url)) shell.openExternal(url); } });
  wc.on("did-create-window", child => wire(child));
  // No connection: show the offline screen instead of a blank window (it retries by itself).
  wc.on("did-fail-load", (e, code, desc, url, isMain) => {
    if (!isMain || code === -3 || SMOKE) return; // -3 = navigation replaced by another one
    w.loadFile(path.join(__dirname, "offline.html"), { query: { to: url && isEzer(url) ? url : START + "/" } });
  });
  wc.on("context-menu", (e, p) => contextMenu(w, p));
}

// ---------------------------------------------------------------- right-click menu
function contextMenu(w, p) {
  const wc = w.webContents, items = [];
  if (p.misspelledWord) {
    for (const s of p.dictionarySuggestions.slice(0, 5)) items.push({ label: s, click: () => wc.replaceMisspelling(s) });
    if (!p.dictionarySuggestions.length) items.push({ label: "No suggestions", enabled: false });
    items.push({ label: "Add to dictionary", click: () => wc.session.addWordToSpellCheckerDictionary(p.misspelledWord) }, { type: "separator" });
  }
  if (p.linkURL) items.push({ label: "Open link in browser", click: () => shell.openExternal(p.linkURL) }, { label: "Copy link", click: () => require("electron").clipboard.writeText(p.linkURL) }, { type: "separator" });
  if (p.mediaType === "image" && p.srcURL) items.push({ label: "Save image as…", click: () => wc.downloadURL(p.srcURL) }, { label: "Copy image", click: () => wc.copyImageAt(p.x, p.y) }, { type: "separator" });
  if (p.isEditable) items.push({ role: "undo" }, { role: "redo" }, { type: "separator" }, { role: "cut" }, { role: "copy" }, { role: "paste" }, { role: "selectAll" });
  else if (p.selectionText) items.push({ role: "copy" }, { label: `Ask Sam about “${p.selectionText.trim().slice(0, 24)}${p.selectionText.trim().length > 24 ? "…" : ""}”`, click: () => askSam(p.selectionText) });
  if (!items.length) items.push({ label: "Back", enabled: wc.navigationHistory?.canGoBack?.() ?? wc.canGoBack(), click: () => wc.goBack() }, { label: "Reload", click: () => wc.reload() });
  Menu.buildFromTemplate(items).popup({ window: w });
}

// ---------------------------------------------------------------- windows
function createMain() {
  const s = loadState();
  win = new BrowserWindow({
    x: s.x, y: s.y, width: s.width || 1280, height: s.height || 820, minWidth: 380, minHeight: 500,
    title: "Ezer", backgroundColor: "#0a0e16", show: false, webPreferences,
    icon: path.join(__dirname, "assets", "icon.png")
  });
  if (s.maximized) win.maximize();
  wire(win);
  const startHidden = !!(app.getLoginItemSettings().wasOpenedAtLogin || app.getLoginItemSettings().wasOpenedAsHidden) && backgroundOn();
  win.once("ready-to-show", () => { if (!SMOKE && !startHidden) { win.show(); setTimeout(() => askBackgroundOnce().catch(() => {}), 4000); } });
  win.on("resize", saveState); win.on("move", saveState);
  win.on("close", e => { saveState(); if ((IS_MAC || backgroundOn()) && !quitting && !SMOKE) { e.preventDefault(); win.hide(); } });
  win.on("closed", () => { win = null; });
  win.loadURL(START + "/?source=desktop");
  return win;
}
function showMain() { if (!win) createMain(); else { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } }

// Quick ask: a small window over everything, from anywhere, with ⌘/Ctrl + Shift + Space.
function toggleQuick() {
  if (quick && !quick.isDestroyed()) { if (quick.isVisible() && quick.isFocused()) quick.hide(); else { quick.show(); quick.focus(); } return; }
  quick = new BrowserWindow({ width: 440, height: 660, alwaysOnTop: true, title: "Ask Sam", backgroundColor: "#0a0e16", webPreferences, minimizable: false, fullscreenable: false });
  wire(quick);
  quick.loadURL(START + "/?source=desktop-quick");
  quick.on("closed", () => { quick = null; });
}

// Click a part of Ezer from the native menus (fixed snippets only, never anything from a page).
const GO = {
  newchat: "document.getElementById('newChat')?.click()",
  messages: "document.querySelector('.nav-item[data-tab=messages]')?.click()",
  builder: "document.querySelector('.nav-item[data-tab=appbuilder]')?.click()",
  settings: "document.querySelector('.nav-item[data-tab=settings]')?.click()",
  palette: "document.dispatchEvent(new KeyboardEvent('keydown',{key:'k',ctrlKey:true,metaKey:true,bubbles:true}))"
};
function go(where) { showMain(); const run = () => win.webContents.executeJavaScript(GO[where]).catch(() => {}); if (win.webContents.isLoading()) win.webContents.once("did-finish-load", run); else run(); }
function askSam(text) {
  showMain();
  const js = `(()=>{document.getElementById('newChat')?.click();const t=document.getElementById('prompt');if(t){t.value=${JSON.stringify("Explain this:\n\n" + String(text).slice(0, 4000))};t.dispatchEvent(new Event('input',{bubbles:true}));t.focus()}})()`;
  win.webContents.executeJavaScript(js).catch(() => {});
}

// ---------------------------------------------------------------- menus
function buildMenu() {
  const t = [
    ...(IS_MAC ? [{ label: "Ezer", submenu: [
      { role: "about" }, { label: "Check for updates…", click: () => checkUpdates(true) }, { type: "separator" },
      { label: "Settings…", accelerator: "Cmd+,", click: () => go("settings") }, { type: "separator" },
      { role: "services" }, { type: "separator" }, { role: "hide" }, { role: "hideOthers" }, { role: "unhide" }, { type: "separator" }, { role: "quit" }] }] : []),
    { label: "File", submenu: [
      { label: "New chat", accelerator: "CmdOrCtrl+N", click: () => go("newchat") },
      { label: "Quick ask", accelerator: QUICK_KEY, click: toggleQuick },
      { label: "Open Ezer from anywhere", accelerator: OPEN_KEY, click: showMain },
      { label: "Keep Ezer running in the background (start at login)", type: "checkbox", checked: backgroundOn(), click: m => setBackground(m.checked) },
      { label: "New window", accelerator: "CmdOrCtrl+Shift+N", click: () => { const w = new BrowserWindow({ width: 1100, height: 800, backgroundColor: "#0a0e16", webPreferences }); wire(w); w.loadURL(START + "/?source=desktop"); } },
      { type: "separator" },
      ...(IS_MAC ? [{ role: "close" }] : [{ label: "Settings", accelerator: "Ctrl+,", click: () => go("settings") }, { label: "Check for updates…", click: () => checkUpdates(true) }, { type: "separator" }, { role: "quit" }])] },
    { role: "editMenu" },
    { label: "View", submenu: [
      { label: "Search everything", accelerator: "CmdOrCtrl+K", click: () => go("palette") },
      { type: "separator" },
      { role: "reload" }, { role: "forceReload" }, { type: "separator" },
      { role: "resetZoom" }, { role: "zoomIn" }, { role: "zoomOut" }, { type: "separator" }, { role: "togglefullscreen" },
      ...(app.isPackaged ? [] : [{ role: "toggleDevTools" }])] },
    { label: "Go", submenu: [
      { label: "Back", accelerator: "CmdOrCtrl+[", click: () => win?.webContents.goBack() },
      { label: "Forward", accelerator: "CmdOrCtrl+]", click: () => win?.webContents.goForward() }, { type: "separator" },
      { label: "Messages", accelerator: "CmdOrCtrl+Shift+M", click: () => go("messages") },
      { label: "App Builder", accelerator: "CmdOrCtrl+Shift+B", click: () => go("builder") },
      { label: "Settings", click: () => go("settings") }] },
    { role: "windowMenu" },
    { role: "help", submenu: [{ label: "Ezer website", click: () => shell.openExternal(START) }, { label: "Download page", click: () => shell.openExternal(START + "/download") }] }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(t));
}

function trayMenu() {
  return Menu.buildFromTemplate([
    { label: "Open Ezer", accelerator: OPEN_KEY, click: showMain },
    { label: "Quick ask", accelerator: QUICK_KEY, click: toggleQuick },
    { label: "New chat", click: () => go("newchat") },
    { label: "Messages", click: () => go("messages") },
    { label: "Keep running in the background", type: "checkbox", checked: backgroundOn(), click: m => setBackground(m.checked) },
    { type: "separator" }, { label: "Quit Ezer", role: "quit" }]);
}
function buildTray() {
  const file = path.join(__dirname, "assets", IS_MAC ? "trayTemplate.png" : "tray.png");
  const img = nativeImage.createFromPath(file);
  if (IS_MAC) img.setTemplateImage(true);
  tray = new Tray(img);
  tray.setToolTip("Ezer");
  tray.setContextMenu(trayMenu());
  if (!IS_MAC) tray.on("click", showMain);
}

// Open-Ezer hotkey: try Cmd/Ctrl+Shift+E, and if another app already owns it fall back to the next free combo and say so.
function registerOpenKey() {
  for (const k of OPEN_KEYS) {
    let ok = false; try { ok = globalShortcut.register(k, showMain) && globalShortcut.isRegistered(k); } catch {}
    if (ok) { OPEN_KEY = k; if (k !== OPEN_KEY_DEFAULT && !SMOKE) setTimeout(() => dialog.showMessageBox({ type: "info", message: "Another app already uses " + niceKey(OPEN_KEY_DEFAULT), detail: "Ezer's open-from-anywhere shortcut is " + niceKey(k) + " instead." }).catch(() => {}), 6000); return true; }
  }
  OPEN_KEY = OPEN_KEY_DEFAULT;
  if (!SMOKE) setTimeout(() => dialog.showMessageBox({ type: "warning", message: "Couldn't set the open-Ezer shortcut", detail: "Every shortcut Ezer tried is taken by another app. You can still open Ezer from the menu bar icon." }).catch(() => {}), 6000);
  return false;
}
const niceKey = k => k.replace("CommandOrControl", IS_MAC ? "⌘" : "Ctrl").replace("Alt", IS_MAC ? "⌥" : "Alt").replace(/\+/g, " + ");

// ---------------------------------------------------------------- updates (of this small shell only)
const newer = (a, b) => { const x = a.split(".").map(Number), y = b.split(".").map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
async function checkUpdates(manual) {
  try {
    const r = await net.fetch(RELEASES, { headers: { Accept: "application/vnd.github+json" } });
    const d = await r.json(), latest = String(d.tag_name || "").replace(/^desktop-v/, "");
    if (latest && newer(latest, app.getVersion())) {
      const { response } = await dialog.showMessageBox({ type: "info", buttons: ["Download", "Later"], defaultId: 0, message: `Ezer ${latest} is available`, detail: `You have ${app.getVersion()}. Ezer itself always updates by itself; this updates the desktop app around it (menus, shortcuts and so on).` });
      if (response === 0) shell.openExternal(START + "/download");
    } else if (manual) dialog.showMessageBox({ type: "info", message: "You're up to date", detail: `Ezer desktop ${app.getVersion()}.` });
  } catch { if (manual) dialog.showMessageBox({ type: "warning", message: "Couldn't check for updates", detail: "Check your internet connection and try again." }); }
}

// ---------------------------------------------------------------- start
app.on("second-instance", showMain);
app.on("activate", showMain);
app.on("before-quit", () => { quitting = true; });
app.on("will-quit", () => {
  try { globalShortcut.unregisterAll(); } catch {}
});
app.on("window-all-closed", () => { if (!IS_MAC && !backgroundOn()) app.quit(); });

app.whenReady().then(() => {
  // Identify as the desktop app (Ezer hides "install" prompts) without the Electron token some sign-in pages dislike.
  const ua = session.defaultSession.getUserAgent().replace(/\s(Electron|Ezer|ezer-desktop)\/\S+/gi, "") + ` EzerDesktop/${app.getVersion()}`;
  session.defaultSession.setUserAgent(ua); app.userAgentFallback = ua;
  // Microphone, camera, notifications, clipboard and full screen: allowed for Ezer only.
  const OK = new Set(["media", "notifications", "clipboard-sanitized-write", "clipboard-read", "fullscreen", "pointerLock"]);
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb, details) => cb(OK.has(perm) && isEzer(details.requestingUrl || wc.getURL())));
  session.defaultSession.setPermissionCheckHandler((wc, perm, origin) => OK.has(perm) && (!origin || origin === ORIGIN));
  ipcMain.on("ezer:badge", (e, n) => { const v = Math.max(0, Math.min(999, Number(n) | 0)); app.setBadgeCount(v); tray?.setToolTip(v ? `Ezer: ${v} unread` : "Ezer"); });
  ipcMain.on("ezer:focus", () => showMain());
ipcMain.handle("ezer:capture-screen", async () => {
  if (!win) return null;
  const img = await win.webContents.capturePage();
  return img.toDataURL();
});
  ipcMain.on("ezer:system-overlay-toggle", () => { if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); win.webContents.send("ezer:toggle-overlay"); } });
  app.setAboutPanelOptions({ applicationName: "Ezer", applicationVersion: app.getVersion(), copyright: "Ezer: one platform, endless possibilities", website: START });

  if (SMOKE) { // CI check: the app starts, loads Ezer, and the page is really Ezer.
    const w = createMain();
    const fail = m => { console.error("SMOKE FAIL: " + m); app.exit(1); };
    const timer = setTimeout(() => fail("timed out"), 60000);
    w.webContents.once("did-fail-load", (e, c, d) => fail(`load failed ${c} ${d}`));
    w.webContents.once("did-finish-load", async () => {
      const title = w.webContents.getTitle(), ua = await w.webContents.executeJavaScript("navigator.userAgent"), api = await w.webContents.executeJavaScript("typeof window.ezerDesktop?.setBadge");
      clearTimeout(timer);
      if (!/Ezer/i.test(title)) return fail("unexpected title " + title);
      if (!/EzerDesktop\//.test(ua) || /Electron\//.test(ua)) return fail("user agent " + ua);
      if (api !== "function") return fail("preload bridge missing");
      console.log(`SMOKE OK: "${title}" ${ua.match(/EzerDesktop\/\S+/)[0]}`); app.exit(0);
    });
    return;
  }
  registerOpenKey(); buildMenu(); buildTray(); createMain();
  try { globalShortcut.register(QUICK_KEY, toggleQuick); } catch {}
  const sysKey = IS_MAC ? "CommandOrControl+Shift+J" : "Ctrl+Shift+J";
  try {
    globalShortcut.register(sysKey, () => {
      if (win) {
        if (win.isMinimized()) win.restore();
        win.show();
        win.focus();
        try { win.setAlwaysOnTop(true, "screen-saver"); } catch {}
        win.webContents.send("ezer:toggle-overlay");
      }
    });
  } catch {}
  setTimeout(() => checkUpdates(false), 8000);
});
