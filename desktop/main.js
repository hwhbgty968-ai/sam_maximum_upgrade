// Ezer for Mac, Windows and Linux.
// A small native shell around https://ezer.uk: Ezer itself always loads live, so every Ezer update
// reaches the app straight away. The shell adds what a website can't: a Dock/taskbar icon with an
// unread badge, native menus and shortcuts, a menu-bar icon, a "Quick ask" hotkey from anywhere,
// a right-click menu with spelling fixes, remembered window size, and a friendly offline screen.
const { app, BrowserWindow, Menu, Tray, shell, session, globalShortcut, ipcMain, nativeImage, dialog, net, clipboard, screen, desktopCapturer, systemPreferences } = require("electron");
const path = require("path");
const fs = require("fs");
const { spawn, execFile } = require("child_process");

const START = (process.env.EZER_URL || "https://ezer.uk").replace(/\/+$/, "");
const ORIGIN = new URL(START).origin;
const SMOKE = process.argv.includes("--smoke");
const IS_MAC = process.platform === "darwin";
const QUICK_KEY = "CommandOrControl+Shift+Space";
const OPEN_KEYS = ["CommandOrControl+Shift+E", "CommandOrControl+Alt+E", "CommandOrControl+Shift+Alt+E"]; // first one that is free wins
let OPEN_KEY = OPEN_KEYS[0];
const OVERLAY_KEYS = ["CommandOrControl+Shift+J", "CommandOrControl+Alt+J", "CommandOrControl+Shift+Alt+J"]; // the Ezer overlay, from anywhere
let OVERLAY_KEY = OVERLAY_KEYS[0];
const OPEN_KEY_DEFAULT = OPEN_KEYS[0]; // opens Ezer from anywhere: a new window if it was closed, or straight to it if it's already open
const RELEASES = "https://api.github.com/repos/hwhbgty968-ai/sam_maximum_upgrade/releases/latest";

let win = null, quick = null, overlay = null, tray = null, quitting = false;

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
const backgroundOn = () => { const p = loadPrefs(); return p.background === undefined ? IS_MAC : p.background === true; };
function setBackground(on) {
  savePrefs({ background: !!on, asked: true });
  try { app.setLoginItemSettings({ openAtLogin: !!on, openAsHidden: !!on }); } catch {}
  buildMenu(); if (tray && !IS_MAC) tray.setContextMenu(trayMenu());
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
function showMain() { try { if (IS_MAC && app.dock) app.dock.show(); } catch {} if (!win) createMain(); else { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } }

// Ezer overlay: a small always-on-top chat with Sam. Works from anywhere, even when the main window is closed
// (Ezer just has to be running; "Keep Ezer running in the background" does that).
let ovCompact = false, ovFullBounds = null, ovBlurTimer = null;
function raiseOverlay() {
  if (!overlay || overlay.isDestroyed()) return;
  const pin = loadPrefs().overlayPinned !== false;
  if (pin) {
    try { overlay.setAlwaysOnTop(true, "screen-saver", 1); } catch { try { overlay.setAlwaysOnTop(true, "pop-up-menu"); } catch {} }
    try { overlay.moveTop(); } catch {}
  }
}
// macOS forgets "show on every desktop / over full-screen apps" when another app is active, so the overlay would only appear
// on Ezer's own desktop. Re-assert it (and hide the Dock icon, which is what lets a panel sit over other apps) every time it shows.
function overlayEverywhere() {
  if (!IS_MAC || !overlay || overlay.isDestroyed()) return;
  try { if (app.dock) app.dock.hide(); } catch {}
  try { overlay.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true }); } catch {}
  try { overlay.setAlwaysOnTop(true, "screen-saver", 1); } catch {}
  try { overlay.moveTop(); } catch {}
}
function setOverlayCompact(on) {
  if (!overlay || overlay.isDestroyed()) return;
  if (ovBlurTimer) { clearTimeout(ovBlurTimer); ovBlurTimer = null; }
  if (on && !ovCompact) {
    ovFullBounds = overlay.getBounds();
    ovCompact = true;
    const disp = screen.getDisplayMatching(ovFullBounds), wa = disp.workArea;
    overlay.setBounds({ x: Math.round(wa.x + wa.width - 354), y: Math.round(wa.y + 18), width: 340, height: 74 }, true);
    overlay.webContents.executeJavaScript("document.body.classList.add('compact')").catch(() => {});
    raiseOverlay();
  } else if (!on && ovCompact) {
    ovCompact = false;
    const cur = overlay.getBounds();
    const disp = screen.getDisplayMatching(cur), wa = disp.workArea;
    const b = ovFullBounds || { width: loadPrefs().ovW || 520, height: 340 };
    const w = Math.min(Math.max(460, b.width || 520), wa.width - 24);
    const h = Math.min(Math.max(180, b.height || 340), wa.height - 24);
    let x = typeof b.x === "number" ? b.x : Math.round(wa.x + (wa.width - w) / 2);
    let y = typeof b.y === "number" ? b.y : Math.round(wa.y + 40);
    x = Math.max(wa.x + 8, Math.min(x, wa.x + wa.width - w - 12));
    y = Math.max(wa.y + 8, Math.min(y, wa.y + wa.height - h - 12));
    overlay.setBounds({ x, y, width: w, height: h }, true);
    overlay.webContents.executeJavaScript("document.body.classList.remove('compact')").catch(() => {});
    raiseOverlay();
    overlay.focus();
  }
}
function scheduleOverlayCompact() {
  if (ovBlurTimer) clearTimeout(ovBlurTimer);
  ovBlurTimer = setTimeout(() => {
    ovBlurTimer = null;
    if (!overlay || overlay.isDestroyed() || !overlay.isVisible() || ovCompact) return;
    if (overlay.isFocused() || overlay.webContents.isDevToolsFocused()) return;
    setOverlayCompact(true);
  }, 120);
}
function toggleOverlay() {
  if (overlay && !overlay.isDestroyed() && overlay.isVisible()) {
    ovCompact = false;
    overlay.webContents.executeJavaScript("document.body.classList.remove('compact')").catch(() => {});
    overlay.hide();
    return;
  }
  showOverlay();
}
function showOverlay() {
  if (!overlay || overlay.isDestroyed()) {
    const p = loadPrefs(), pin = p.overlayPinned !== false;
    overlay = new BrowserWindow({ width: p.ovW || 700, height: 230, minWidth: 300, minHeight: 64, ...(IS_MAC ? { type: "panel" } : {}), frame: false, transparent: true, hasShadow: false, show: false, alwaysOnTop: pin, skipTaskbar: true,
      minimizable: false, fullscreenable: false, backgroundColor: "#00000000", title: "Ezer overlay", webPreferences, roundedCorners: true });
    wire(overlay);
    if (IS_MAC) { try { overlay.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true }); } catch {} }
    if (pin) raiseOverlay();
    overlay.loadURL(START + "/overlay.html");
    overlay.on("hide", () => { try { if (IS_MAC && app.dock && win && !win.isDestroyed() && win.isVisible()) app.dock.show(); } catch {} });
    overlay.on("blur", scheduleOverlayCompact);
    overlay.webContents.on("blur", scheduleOverlayCompact);
    overlay.on("focus", () => { if (ovBlurTimer) { clearTimeout(ovBlurTimer); ovBlurTimer = null; } if (ovCompact) setOverlayCompact(false); });
    const keep = () => { if (!overlay || overlay.isDestroyed() || ovCompact) return; const b = overlay.getBounds(); ovFullBounds = b; savePrefs({ ovW: b.width, ovX: b.x, ovY: b.y }); };
    overlay.on("resized", keep); overlay.on("moved", keep);
    overlay.on("closed", () => { agent = null; overlay = null; ovCompact = false; ovFullBounds = null; setSharing(false); });
    placeOverlay(true);
    overlay.webContents.once("did-finish-load", () => { overlayEverywhere(); overlay.show(); overlayEverywhere(); overlay.focus(); overlay.webContents.send("ezer:ov-shown"); });
    return;
  }
  if (ovCompact) setOverlayCompact(false);
  else placeOverlay(false);
  overlayEverywhere(); overlay.show(); overlayEverywhere(); overlay.focus(); overlay.webContents.send("ezer:ov-shown");
}
// Open on the screen the mouse is on: where you left it last time if that spot is still on screen, otherwise top-centre.
function placeOverlay(first) {
  if (!overlay || overlay.isDestroyed()) return;
  const p = loadPrefs(), cursor = screen.getCursorScreenPoint(), disp = screen.getDisplayNearestPoint(cursor), wa = disp.workArea, [w, h] = overlay.getSize();
  let x = Math.round(wa.x + (wa.width - w) / 2), y = Math.round(wa.y + Math.min(80, wa.height * 0.1));
  if (typeof p.ovX === "number" && typeof p.ovY === "number") {
    const d2 = screen.getDisplayMatching({ x: p.ovX, y: p.ovY, width: w, height: h });
    if (d2.id === disp.id && p.ovX >= wa.x - 20 && p.ovY >= wa.y - 20 && p.ovX + w <= wa.x + wa.width + 20 && p.ovY + h <= wa.y + wa.height + 20) { x = p.ovX; y = p.ovY; }
  }
  x = Math.max(wa.x + 8, Math.min(x, wa.x + wa.width - w - 12));
  y = Math.max(wa.y + 8, Math.min(y, wa.y + wa.height - h - 12));
  overlay.setPosition(x, y);
}
// While Sam has access to your screen, Esc works from ANY app to cut that access off. The key is only grabbed while sharing is on
// and handed back the moment you press it (or stop sharing), so Esc behaves normally the rest of the time.
let sharing = false;
function setSharing(on) {
  on = !!on; if (on === sharing) return; sharing = on;
  if (on) { try { globalShortcut.register("Escape", stopSharing); } catch {} } else { try { globalShortcut.unregister("Escape"); } catch {} }
  try { if (tray && IS_MAC) tray.setTitle(on ? " ● Ezer sees your screen · Esc stops" : ""); if (tray) tray.setToolTip(on ? "Ezer can see your screen. Press Esc to stop." : "Ezer"); } catch {}
}
let suppressActivate = 0; // timestamp: ignore app 'activate' until then (agent mode hides/shows the overlay)
let agent = null, agentHud = null; // Agent mode session: { app, name, bounds, allow:{click,type}, steps, started, lastX, lastY }. Only one at a time; Esc ends it instantly.
function hideAgentHud() {
  try { if (agentHud && !agentHud.isDestroyed()) agentHud.destroy(); } catch {}
  agentHud = null;
}
function showAgentHud(x, y, label, pulse) {
  try {
    if (!agentHud || agentHud.isDestroyed()) {
      agentHud = new BrowserWindow({
        width: 280, height: 84, frame: false, transparent: true, hasShadow: false, resizable: false, movable: false,
        focusable: false, skipTaskbar: true, alwaysOnTop: true, ...(IS_MAC ? { type: "panel" } : {}),
        backgroundColor: "#00000000", webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false }
      });
      agentHud.setIgnoreMouseEvents(true);
      try { agentHud.setContentProtection(true); } catch {}
      if (IS_MAC) { try { agentHud.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true }); } catch {} }
      try { agentHud.setAlwaysOnTop(true, "screen-saver", 2); } catch {}
      const html = `<!doctype html><html><head><meta charset="utf-8"><style>
        *{box-sizing:border-box;margin:0}html,body{background:transparent;overflow:hidden;font-family:-apple-system,BlinkMacSystemFont,Inter,sans-serif}
        .wrap{position:relative;width:280px;height:84px}
        .ring{position:absolute;left:18px;top:18px;width:28px;height:28px;margin:-14px 0 0 -14px;border-radius:50%;border:2.5px solid #f97316;background:rgba(249,115,22,.18);opacity:0;transform:scale(.4)}
        .ring.pop{animation:rip .55s ease-out forwards}
        @keyframes rip{0%{opacity:1;transform:scale(.35)}100%{opacity:0;transform:scale(1.95)}}
        .cur{position:absolute;left:18px;top:18px;width:22px;height:22px;filter:drop-shadow(0 2px 6px rgba(0,0,0,.55))}
        .tag{position:absolute;left:42px;top:24px;max-width:230px;padding:5px 10px;border-radius:999px;background:rgba(15,17,23,.92);border:1px solid rgba(249,115,22,.65);color:#fff;font-size:12px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;box-shadow:0 6px 18px rgba(0,0,0,.38);display:flex;align-items:center;gap:6px}
        .dot{width:7px;height:7px;border-radius:50%;background:#f97316;flex:none;box-shadow:0 0 8px #f97316}
      </style></head><body><div class="wrap">
        <div class="ring" id="r"></div>
        <svg class="cur" viewBox="0 0 24 24"><path d="M4 2l15 11-7 1.5L9 21z" fill="#f97316" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"/></svg>
        <div class="tag"><span class="dot"></span><span id="t">Ezer active</span></div>
      </div></body></html>`;
      agentHud.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(html));
    }
    const px = Math.round((Number(x) || 0) - 18), py = Math.round((Number(y) || 0) - 18);
    agentHud.setBounds({ x: px, y: py, width: 280, height: 84 });
    if (!agentHud.isVisible()) agentHud.showInactive();
    try { agentHud.moveTop(); } catch {}
    const safeTxt = JSON.stringify(String(label || "Ezer active").slice(0, 48));
    agentHud.webContents.executeJavaScript(`(function(){var t=document.getElementById('t'),r=document.getElementById('r');if(t)t.textContent=${safeTxt};if(r&&${pulse ? "true" : "false"}){r.classList.remove('pop');void r.offsetWidth;r.classList.add('pop');}})()`).catch(() => {});
  } catch {}
}
function endAgent() { const was = !!agent; agent = null; hideAgentHud(); try { if (was && overlay && !overlay.isDestroyed()) { overlay.webContents.send("ezer:ov-agent-stopped"); overlay.showInactive(); } } catch {} return was; }
function stopSharing() { endAgent(); setSharing(false); try { if (overlay && !overlay.isDestroyed()) overlay.webContents.send("ezer:ov-stop-share"); } catch {} }

const fromOverlay = e => overlay && !overlay.isDestroyed() && e.sender === overlay.webContents;
function registerOverlayKey() {
  for (const k of OVERLAY_KEYS) {
    let ok = false; try { ok = globalShortcut.register(k, toggleOverlay) && globalShortcut.isRegistered(k); } catch {}
    if (ok) { OVERLAY_KEY = k; if (k !== OVERLAY_KEYS[0] && !SMOKE) setTimeout(() => dialog.showMessageBox({ type: "info", message: "Another app already uses " + niceKey(OVERLAY_KEYS[0]), detail: "Ezer's overlay shortcut is " + niceKey(k) + " instead." }).catch(() => {}), 9000); return true; }
  }
  OVERLAY_KEY = OVERLAY_KEYS[0]; return false;
}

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
      { label: "Ezer overlay", accelerator: OVERLAY_KEY, click: toggleOverlay },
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
    { label: "Ezer overlay", accelerator: OVERLAY_KEY, click: showOverlay },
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
  tray.setToolTip("Ezer · Click for Overlay, Right-click for menu");
  if (IS_MAC) {
    tray.on("click", toggleOverlay);
    tray.on("right-click", () => tray.popUpContextMenu(trayMenu()));
  } else {
    tray.setContextMenu(trayMenu());
    tray.on("click", showMain);
  }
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

// ---------------------------------------------------------------- automatic background self-updater (Mac, Windows & Linux)
const newer = (a, b) => { const x = a.split(".").map(Number), y = b.split(".").map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
let updating = false, pendingUpdate = null, updateApplied = false;

function platformAssetName() {
  if (IS_MAC) return "Ezer-mac.dmg";
  if (process.platform === "win32") return "Ezer-windows-setup.exe";
  return "Ezer-linux.AppImage";
}

function runningMacAppBundle() {
  if (!IS_MAC) return null;
  const m = String(process.execPath || "").match(/^(.+?\.app)\/Contents\/MacOS\//);
  return m ? m[1] : null;
}

async function downloadFile(url, dest) {
  const r = await net.fetch(url, { headers: { "User-Agent": "EzerDesktop/" + app.getVersion() } });
  if (!r.ok || !r.body) throw new Error("Download failed (" + r.status + ")");
  const tmp = dest + ".part";
  const out = fs.createWriteStream(tmp);
  const reader = r.body.getReader();
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) out.write(Buffer.from(value));
    }
    await new Promise((res, rej) => { out.end(() => res()); out.on("error", rej); });
    const st = fs.statSync(tmp);
    if (!st.size || st.size < 1024 * 1024) throw new Error("Downloaded file too small");
    fs.renameSync(tmp, dest);
    return dest;
  } catch (e) {
    try { out.destroy(); } catch {}
    try { fs.unlinkSync(tmp); } catch {}
    throw e;
  }
}

function applyPendingUpdate(relaunch) {
  if (!pendingUpdate || updateApplied) return false;
  const { file } = pendingUpdate;
  if (!file || !fs.existsSync(file)) return false;
  updateApplied = true;
  try {
    if (IS_MAC) {
      const appBundle = runningMacAppBundle();
      let writable = false;
      if (appBundle) {
        try { fs.accessSync(path.dirname(appBundle), fs.constants.W_OK); writable = true; } catch {}
      }
      if (appBundle && writable) {
        const mnt = path.join(app.getPath("temp"), "ezer-mnt-" + Date.now());
        const script = [
          `PID=${process.pid}`,
          `DMG="$1"`,
          `APP="$2"`,
          `MNT="$3"`,
          `RELAUNCH="$4"`,
          `while kill -0 "$PID" 2>/dev/null; do sleep 0.3; done`,
          `mkdir -p "$MNT"`,
          `if hdiutil attach -nobrowse -noautoopen -mountpoint "$MNT" "$DMG" >/dev/null 2>&1; then`,
          `  SRC=$(find "$MNT" -maxdepth 2 -name "*.app" | head -n 1)`,
          `  if [ -n "$SRC" ] && [ -d "$SRC" ]; then`,
          `    rm -rf "$APP.old"`,
          `    mv "$APP" "$APP.old" && ditto "$SRC" "$APP" && rm -rf "$APP.old" || ( [ -d "$APP.old" ] && [ ! -d "$APP" ] && mv "$APP.old" "$APP" )`,
          `  fi`,
          `  hdiutil detach "$MNT" -force >/dev/null 2>&1 || true`,
          `fi`,
          `rmdir "$MNT" 2>/dev/null || true`,
          `rm -f "$DMG" 2>/dev/null || true`,
          `if [ "$RELAUNCH" = "1" ]; then open -a "$APP"; fi`
        ].join("\n");
        const child = spawn("/bin/sh", ["-c", script, "--", file, appBundle, mnt, relaunch ? "1" : "0"], { detached: true, stdio: "ignore" });
        child.unref();
        return true;
      }
      shell.openPath(file);
      return true;
    }
    if (process.platform === "win32") {
      const child = spawn(file, ["/S"], { detached: true, stdio: "ignore" });
      child.unref();
      return true;
    }
    if (process.platform === "linux") {
      fs.chmodSync(file, 0o755);
      const target = process.env.APPIMAGE;
      if (target) {
        const script = `PID=${process.pid}; while kill -0 "$PID" 2>/dev/null; do sleep 0.3; done; mv -f "$1" "$2" && chmod +x "$2"; [ "$3" = "1" ] && "$2" >/dev/null 2>&1 &`;
        const child = spawn("/bin/sh", ["-c", script, "--", file, target, relaunch ? "1" : "0"], { detached: true, stdio: "ignore" });
        child.unref();
        return true;
      }
      shell.showItemInFolder(file);
      return true;
    }
  } catch {}
  return false;
}

async function checkUpdates(manual) {
  if (SMOKE || updating) return;
  updating = true;
  try {
    const r = await net.fetch(RELEASES, { headers: { Accept: "application/vnd.github+json" } });
    const d = await r.json(), latest = String(d.tag_name || "").replace(/^desktop-v/, "");
    if (!latest || !newer(latest, app.getVersion())) {
      if (manual) dialog.showMessageBox({ type: "info", message: "You're up to date", detail: `Ezer desktop ${app.getVersion()}.` });
      return;
    }
    const want = platformAssetName();
    const asset = Array.isArray(d.assets) ? d.assets.find(a => a && a.name === want && a.browser_download_url) : null;
    if (!asset || !app.isPackaged) {
      const { response } = await dialog.showMessageBox({ type: "info", buttons: ["Download", "Later"], defaultId: 0, message: `Ezer ${latest} is available`, detail: `You have ${app.getVersion()}. Ezer itself always updates live; this updates the desktop app shell.` });
      if (response === 0) shell.openExternal(START + "/download");
      return;
    }
    const dest = path.join(app.getPath("temp"), `ezer-update-${latest}-${want}`);
    if (!pendingUpdate || pendingUpdate.version !== latest || !fs.existsSync(dest)) {
      await downloadFile(asset.browser_download_url, dest);
      pendingUpdate = { version: latest, file: dest };
      updateApplied = false;
    }
    const { response } = await dialog.showMessageBox({
      type: "info",
      buttons: ["Restart & Update", "Install on Quit"],
      defaultId: 0,
      message: `Ezer ${latest} is downloaded and ready`,
      detail: `Ezer automatically downloaded v${latest} in the background. Restart now to apply it, or it will install automatically when you quit.`
    });
    if (response === 0) {
      applyPendingUpdate(true);
      quitting = true;
      app.quit();
    }
  } catch {
    if (manual) dialog.showMessageBox({ type: "warning", message: "Couldn't check for updates", detail: "Check your internet connection and try again." });
  } finally { updating = false; }
}

// ---------------------------------------------------------------- start
app.on("second-instance", showMain);
// While Ezer is driving your screen (or has just hidden its overlay for a clean look), macOS "activates" the app: do not pop the main Ezer window over the page being worked on.
app.on("activate", () => { if (agent || Date.now() < suppressActivate) return; showMain(); });
app.on("before-quit", () => { quitting = true; });
app.on("will-quit", () => {
  try { globalShortcut.unregisterAll(); } catch {}
  if (pendingUpdate && !updateApplied) applyPendingUpdate(false);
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
  // Local Ollama bridge for Offline Ezer v1 (strictly loopback localhost / 127.0.0.1 / [::1] only).
  const safeOllamaBase = raw => {
    try {
      const u = new URL(String(raw || "http://127.0.0.1:11434").trim());
      if (u.protocol !== "http:" && u.protocol !== "https:") return null;
      if (!["127.0.0.1", "localhost", "::1", "[::1]"].includes(u.hostname.toLowerCase())) return null;
      return `${u.protocol}//${u.host}`;
    } catch { return null; }
  };
  const ollamaAborts = new Map();
  ipcMain.handle("ezer:ollama-tags", async (_, rawUrl) => {
    const base = safeOllamaBase(rawUrl);
    if (!base) return { ok: false, error: "Only local Ollama URLs (localhost / 127.0.0.1) are allowed." };
    try {
      const r = await fetch(`${base}/api/tags`, { signal: AbortSignal.timeout(4000) });
      if (!r.ok) return { ok: false, error: `Ollama returned HTTP ${r.status}` };
      const d = await r.json().catch(() => ({}));
      const models = (d.models || []).map(m => ({ name: String(m.name || m.model || ""), size: Number(m.size || 0) })).filter(m => m.name);
      return { ok: true, base, models };
    } catch (err) {
      return { ok: false, error: "Ollama isn't running on this device yet." };
    }
  });
  ipcMain.on("ezer:ollama-abort", (_, id) => {
    const ac = ollamaAborts.get(String(id || ""));
    if (ac) { try { ac.abort(); } catch {} ollamaAborts.delete(String(id || "")); }
  });
  ipcMain.handle("ezer:ollama-chat", async (e, req) => {
    const base = safeOllamaBase(req?.url);
    const id = String(req?.id || Date.now());
    if (!base) return { ok: false, error: "Only local Ollama URLs (localhost / 127.0.0.1) are allowed." };
    const model = String(req?.model || "").trim();
    if (!model) return { ok: false, error: "Choose an Ollama model first." };
    const messages = Array.isArray(req?.messages) ? req.messages.slice(-24).map(m => ({ role: m.role === "assistant" || m.role === "system" ? m.role : "user", content: String(m.content || "").slice(0, 16000) })) : [];
    const ac = new AbortController();
    ollamaAborts.set(id, ac);
    try {
      const r = await fetch(`${base}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model, messages, stream: true }),
        signal: ac.signal
      });
      if (!r.ok || !r.body) {
        const txt = await r.text().catch(() => "");
        return { ok: false, error: txt.slice(0, 200) || `Ollama returned HTTP ${r.status}` };
      }
      const dec = new TextDecoder();
      let buf = "";
      for await (const chunk of r.body) {
        buf += dec.decode(chunk, { stream: true });
        let nl;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line) continue;
          try {
            const j = JSON.parse(line);
            const delta = j?.message?.content || "";
            if (delta && !e.sender.isDestroyed()) e.sender.send("ezer:ollama-chunk", { id, delta, done: false });
            if (j?.done && !e.sender.isDestroyed()) e.sender.send("ezer:ollama-chunk", { id, delta: "", done: true });
          } catch {}
        }
      }
      if (!e.sender.isDestroyed()) e.sender.send("ezer:ollama-chunk", { id, delta: "", done: true });
      return { ok: true };
    } catch (err) {
      if (ac.signal.aborted) return { ok: false, aborted: true };
      return { ok: false, error: err?.message || "Couldn't reach local Ollama." };
    } finally {
      ollamaAborts.delete(id);
    }
  });
ipcMain.handle("ezer:capture-screen", async () => {
  if (!win) return null;
  const img = await win.webContents.capturePage();
  return img.toDataURL();
});
  ipcMain.on("ezer:system-overlay-toggle", () => { if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); win.webContents.send("ezer:toggle-overlay"); } });
  ipcMain.handle("ezer:ov-clipboard", e => fromOverlay(e) ? String(clipboard.readText() || "").slice(0, 20000) : "");
  ipcMain.on("ezer:ov-sharing", (e, on) => { if (fromOverlay(e)) setSharing(on); });
  ipcMain.on("ezer:ov-hide", e => { if (fromOverlay(e)) { ovCompact = false; overlay.webContents.executeJavaScript("document.body.classList.remove('compact')").catch(() => {}); overlay.hide(); } });
  ipcMain.on("ezer:ov-expand", e => { if (fromOverlay(e) && ovCompact) setOverlayCompact(false); });
  ipcMain.on("ezer:ov-open-main", (e, convId) => {
    if (!fromOverlay(e)) return; overlay.hide(); showMain();
    if (convId && /^[A-Za-z0-9_-]{1,64}$/.test(String(convId))) {
      const run = () => win.webContents.executeJavaScript("typeof openConversation==='function'&&openConversation(" + JSON.stringify(String(convId)) + ")").catch(() => {});
      if (win.webContents.isLoading()) win.webContents.once("did-finish-load", run); else run();
    }
  });
  // Screen / window picker for the overlay ("Ask Sam about this"). Captures happen here; the page only gets a JPEG.
  const screenOk = () => !IS_MAC || systemPreferences.getMediaAccessStatus("screen") === "granted";
  const SENSITIVE_WIN = /\b(1password|bitwarden|keychain|lastpass|dashlane|bank|barclays|hsbc|monzo|lloyds|natwest|santander|chase|paypal|stripe|messages|whatsapp|mail|system settings|private browsing|incognito|passwords?)\b/i;
  ipcMain.handle("ezer:ov-sources", async e => {
    if (!fromOverlay(e)) return { sources: [] };
    try {
      const list = await desktopCapturer.getSources({ types: ["window", "screen"], thumbnailSize: { width: 320, height: 200 }, fetchWindowIcons: false });
      const own = overlay ? overlay.getMediaSourceId() : "";
      const mapped = list.filter(x => x.id !== own && !(x.thumbnail.isEmpty() && x.id.startsWith("window:"))).slice(0, 30)
        .map(x => {
          const isScreen = x.id.startsWith("screen:");
          const name = x.name || (isScreen ? "Screen" : "Window");
          return { id: x.id, name, screen: isScreen, sensitive: !isScreen && SENSITIVE_WIN.test(name), thumb: x.thumbnail.isEmpty() ? "" : x.thumbnail.toDataURL() };
        });
      // Privacy-first ordering: single windows first, full screens last.
      mapped.sort((a, b) => Number(a.screen) - Number(b.screen));
      return { needsPermission: !screenOk(), sources: mapped };
    } catch (err) { return { sources: [], error: String(err && err.message || err) }; }
  });
  let capChain = Promise.resolve(); const capLock = fn => { const p = capChain.then(fn, fn); capChain = p.catch(() => {}); return p; };
  ipcMain.handle("ezer:ov-capture", async (e, id, opts) => {
    if (!fromOverlay(e) || !/^(screen|window):[\w:.-]{1,80}$/.test(String(id))) return { error: "Bad source." };
    if (!screenOk()) return { needsPermission: true };
    const isScreen = id.startsWith("screen:"), live = !!(opts && opts.live), wasVisible = overlay.isVisible();
    const crop = opts && opts.crop && typeof opts.crop === "object" ? opts.crop : null;
    const d = screen.getPrimaryDisplay();
    const maxW = crop ? Math.round(d.size.width * d.scaleFactor) : Math.min(Math.max(160, Math.min(2560, Number(opts && opts.width) || 1920)), Math.round(d.size.width * d.scaleFactor));
    try {
      if (isScreen && wasVisible && !live) { overlay.hide(); await new Promise(r => setTimeout(r, 260)); } // keep the overlay out of the screenshot
      // One capture at a time (overlapping desktopCapturer calls come back empty), and one quick retry before giving up.
      const grab = async () => { const list = await desktopCapturer.getSources({ types: [isScreen ? "screen" : "window"], thumbnailSize: { width: maxW, height: Math.round(maxW * 0.75) }, fetchWindowIcons: false }); const f = list.find(x => x.id === id); return f && !f.thumbnail.isEmpty() ? f : null; };
      const src = await capLock(async () => (await grab()) || (await sleep(180), await grab()));
      if (!src) return { error: "Couldn't capture that. Try another window." };
      let img = src.thumbnail;
      if (crop) {
        const sz0 = img.getSize();
        const cx = Math.max(0, Math.min(sz0.width - 16, Math.round(Number(crop.x) * sz0.width)));
        const cy = Math.max(0, Math.min(sz0.height - 16, Math.round(Number(crop.y) * sz0.height)));
        const cw = Math.max(16, Math.min(sz0.width - cx, Math.round(Number(crop.w) * sz0.width)));
        const ch = Math.max(16, Math.min(sz0.height - cy, Math.round(Number(crop.h) * sz0.height)));
        img = img.crop({ x: cx, y: cy, width: cw, height: ch });
      }
      const sz = img.getSize();
      const q = crop ? 90 : (live && maxW < 700 ? 60 : 82);
      return { name: src.name, screen: isScreen, sensitive: !isScreen && SENSITIVE_WIN.test(src.name || ""), width: sz.width, height: sz.height, jpeg: "data:image/jpeg;base64," + img.toJPEG(q).toString("base64") };
    } catch (err) { return { error: String(err && err.message || err) }; }
    finally { if (isScreen && wasVisible && !live && overlay && !overlay.isDestroyed()) { overlay.show(); overlay.focus(); } }
  });
  let snipWin = null;
  ipcMain.handle("ezer:ov-snip", async e => {
    if (!fromOverlay(e)) return { error: "Not allowed." };
    if (!screenOk()) return { needsPermission: true };
    if (snipWin && !snipWin.isDestroyed()) { try { snipWin.close(); } catch {} snipWin = null; }
    const cursor = screen.getCursorScreenPoint();
    const disp = screen.getDisplayNearestPoint(cursor);
    const b = disp.bounds;
    const wasVisible = overlay && !overlay.isDestroyed() && overlay.isVisible();
    if (wasVisible) overlay.hide();
    await new Promise(r => setTimeout(r, 140));
    const rect = await new Promise(resolve => {
      let done = false;
      const finish = val => {
        if (done) return; done = true;
        ipcMain.removeListener("ezer:snip-done", onDone);
        if (snipWin && !snipWin.isDestroyed()) { try { snipWin.close(); } catch {} }
        snipWin = null;
        resolve(val);
      };
      const onDone = (_, r) => finish(r);
      ipcMain.once("ezer:snip-done", onDone);
      snipWin = new BrowserWindow({
        x: b.x, y: b.y, width: b.width, height: b.height,
        frame: false, transparent: true, hasShadow: false, resizable: false, movable: false,
        skipTaskbar: true, alwaysOnTop: true, ...(IS_MAC ? { type: "panel" } : {}),
        backgroundColor: "#00000000",
        webPreferences: { contextIsolation: true, nodeIntegration: false, preload: path.join(__dirname, "snip-preload.js") }
      });
      if (IS_MAC) { try { snipWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true }); } catch {} }
      try { snipWin.setAlwaysOnTop(true, "screen-saver", 2); } catch {}
      snipWin.on("closed", () => finish(null));
      const html = `<!doctype html><meta charset="utf-8"><style>
        *{box-sizing:border-box;user-select:none}html,body{margin:0;width:100vw;height:100vh;overflow:hidden;background:rgba(10,14,22,.24);cursor:crosshair;font:13px/1.3 -apple-system,BlinkMacSystemFont,Inter,sans-serif}
        #hint{position:fixed;top:18px;left:50%;transform:translateX(-50%);background:rgba(15,18,26,.92);color:#f8fafc;border:1px solid rgba(249,115,22,.55);padding:7px 14px;border-radius:999px;box-shadow:0 8px 28px rgba(0,0,0,.45);pointer-events:none}
        #box{position:fixed;display:none;border:2px solid #f97316;background:rgba(249,115,22,.12);border-radius:6px;box-shadow:0 0 0 9999px rgba(10,14,22,.32);pointer-events:none}
        #dim{position:fixed;display:none;background:rgba(15,18,26,.9);color:#fff;font-size:11px;padding:2px 7px;border-radius:6px;pointer-events:none}
      </style><div id="hint">Drag to snip a region for Ezer · Esc cancels</div><div id="box"></div><div id="dim"></div><script>
        const box=document.getElementById('box'),dim=document.getElementById('dim');
        let sx=0,sy=0,drag=false;
        window.addEventListener('keydown',e=>{if(e.key==='Escape')window.ezerSnip.done(null)});
        window.addEventListener('mousedown',e=>{drag=true;sx=e.clientX;sy=e.clientY;box.style.display='block';dim.style.display='block';box.style.left=sx+'px';box.style.top=sy+'px';box.style.width='0px';box.style.height='0px'});
        window.addEventListener('mousemove',e=>{if(!drag)return;const x=Math.min(sx,e.clientX),y=Math.min(sy,e.clientY),w=Math.abs(e.clientX-sx),h=Math.abs(e.clientY-sy);box.style.left=x+'px';box.style.top=y+'px';box.style.width=w+'px';box.style.height=h+'px';dim.style.left=(x+w+8)+'px';dim.style.top=(y+h+8)+'px';dim.textContent=w+'×'+h});
        window.addEventListener('mouseup',e=>{if(!drag)return;drag=false;const x=Math.min(sx,e.clientX),y=Math.min(sy,e.clientY),w=Math.abs(e.clientX-sx),h=Math.abs(e.clientY-sy);if(w<16||h<16)return window.ezerSnip.done(null);window.ezerSnip.done({x:x/window.innerWidth,y:y/window.innerHeight,w:w/window.innerWidth,h:h/window.innerHeight})});
      </script>`;
      snipWin.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(html));
      snipWin.once("ready-to-show", () => { snipWin.show(); snipWin.focus(); });
    });
    try {
      if (!rect) return { cancelled: true };
      await new Promise(r => setTimeout(r, 90));
      const allDisplays = screen.getAllDisplays();
      const idx = Math.max(0, allDisplays.findIndex(x => x.id === disp.id));
      const nativeW = Math.round(b.width * disp.scaleFactor);
      const nativeH = Math.round(b.height * disp.scaleFactor);
      const list = await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: { width: nativeW, height: nativeH }, fetchWindowIcons: false });
      const src = list.find(s => String(s.display_id) === String(disp.id)) || list[idx] || list[0];
      if (!src || src.thumbnail.isEmpty()) return { error: "Couldn't capture that region." };
      const img0 = src.thumbnail, sz0 = img0.getSize();
      const cx = Math.max(0, Math.min(sz0.width - 16, Math.round(rect.x * sz0.width)));
      const cy = Math.max(0, Math.min(sz0.height - 16, Math.round(rect.y * sz0.height)));
      const cw = Math.max(16, Math.min(sz0.width - cx, Math.round(rect.w * sz0.width)));
      const ch = Math.max(16, Math.min(sz0.height - cy, Math.round(rect.h * sz0.height)));
      const cropped = img0.crop({ x: cx, y: cy, width: cw, height: ch });
      const sz = cropped.getSize();
      return { ok: true, name: "Selected region", width: sz.width, height: sz.height, jpeg: "data:image/jpeg;base64," + cropped.toJPEG(90).toString("base64") };
    } catch (err) {
      return { error: String(err && err.message || err) };
    } finally {
      if (wasVisible && overlay && !overlay.isDestroyed()) { overlay.show(); overlay.focus(); }
    }
  });
  ipcMain.handle("ezer:ov-screen-status", e => ({ granted: fromOverlay(e) ? screenOk() : false }));
  ipcMain.handle("ezer:ov-screen-request", async e => { // the Mac shows its own "Allow screen recording" prompt; if it was already refused, open the right settings page
    if (!fromOverlay(e)) return { granted: false };
    if (screenOk()) return { granted: true };
    try { await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: { width: 1, height: 1 } }); } catch {}
    if (!screenOk() && IS_MAC) shell.openExternal("x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture");
    return { granted: screenOk() };
  });
  ipcMain.on("ezer:ov-resize", (e, h) => { // grow/shrink the card to fit what's in it, keeping its top edge where it is
    if (!fromOverlay(e) || ovCompact || !(h > 0)) return; const wa = screen.getDisplayMatching(overlay.getBounds()).workArea, b = overlay.getBounds();
    const nh = Math.max(150, Math.min(Math.round(h), wa.height - 40)); if (Math.abs(nh - b.height) < 3) return;
    overlay.setBounds({ x: b.x, y: Math.min(b.y, wa.y + wa.height - nh - 10), width: b.width, height: nh });
  });
  ipcMain.on("ezer:ov-screen-settings", e => { if (fromOverlay(e) && IS_MAC) shell.openExternal("x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture"); });
  ipcMain.handle("ezer:ov-open-app", async (e, rawName) => {
    if (!fromOverlay(e)) return { ok: false, error: "Not allowed." };
    if (!IS_MAC) return { ok: false, error: "Opening apps is supported on Mac." };
    const clean = String(rawName || "").trim().replace(/[^a-zA-Z0-9 ._-]/g, "").slice(0, 50);
    if (!clean) return { ok: false, error: "Name an app to open." };
    const ALIAS = { chrome: "Google Chrome", vscode: "Visual Studio Code", "vs code": "Visual Studio Code", whatsapp: "WhatsApp", imessage: "Messages", mail: "Mail", notes: "Notes", safari: "Safari", finder: "Finder", terminal: "Terminal", spotify: "Spotify", discord: "Discord", slack: "Slack", zoom: "zoom.us", calendar: "Calendar", settings: "System Settings", calculator: "Calculator" };
    let target = ALIAS[clean.toLowerCase()] || clean;
    try {
      const dirs = ["/Applications", "/System/Applications", path.join(app.getPath("home"), "Applications")];
      const lower = target.toLowerCase();
      for (const dir of dirs) {
        if (!fs.existsSync(dir)) continue;
        const found = fs.readdirSync(dir).find(f => f.endsWith(".app") && f.slice(0, -4).toLowerCase() === lower);
        if (found) { target = found.slice(0, -4); break; }
      }
    } catch {}
    return new Promise(resolve => {
      execFile("open", ["-a", target], { timeout: 5000 }, err => {
        if (err) return resolve({ ok: false, error: "Couldn't find an app called \"" + target + "\" on this Mac." });
        resolve({ ok: true, app: target });
      });
    });
  });
  ipcMain.handle("ezer:ov-apps", async e => {
    if (!fromOverlay(e)) return { apps: [] };
    if (!IS_MAC) return { apps: [], unsupported: true };
    return new Promise(resolve => {
      execFile("osascript", ["-e", 'tell application "System Events" to get name of every application process whose background only is false'], { timeout: 4000 }, (err, out) => {
        if (err) return resolve({ apps: [] });
        const apps = String(out || "").split(",").map(s => s.trim()).filter(s => s && s !== "Ezer" && s !== "Electron" && s !== "Finder");
        resolve({ apps: [...new Set(apps)] });
      });
    });
  });
  ipcMain.handle("ezer:ov-insert", async (e, appName, text) => {
    if (!fromOverlay(e)) return { ok: false, error: "Not allowed." };
    if (!IS_MAC) return { ok: false, error: "Window insert is currently supported on Mac." };
    const target = String(appName || "").trim().slice(0, 80);
    const body = String(text || "").trim().slice(0, 12000);
    if (!target || !body) return { ok: false, error: "Pick a window and reply first." };
    if (!systemPreferences.isTrustedAccessibilityClient(true)) {
      return { ok: false, needsAccessibility: true, error: "Allow Ezer in System Settings → Privacy & Security → Accessibility, then try again." };
    }
    const preview = body.length > 260 ? body.slice(0, 260) + "…" : body;
    const { response } = await dialog.showMessageBox(overlay && !overlay.isDestroyed() ? overlay : undefined, {
      type: "question",
      buttons: ["Paste into " + target, "Cancel"],
      defaultId: 0,
      cancelId: 1,
      message: "Insert text into " + target + "?",
      detail: "Ezer will focus " + target + " and paste once (⌘V) at your cursor.\n\n" + preview
    });
    if (response !== 0) return { ok: false, cancelled: true };
    clipboard.writeText(body);
    return new Promise(resolve => {
      execFile("open", ["-a", target], { timeout: 4000 }, err => {
        if (err) return resolve({ ok: false, error: "Could not focus " + target + "." });
        setTimeout(() => {
          execFile("osascript", ["-e", 'tell application "System Events" to keystroke "v" using command down'], { timeout: 4000 }, err2 => {
            if (err2) return resolve({ ok: false, error: "Text copied to clipboard — press ⌘V in " + target + " (Accessibility permission needed for auto-paste)." });
            resolve({ ok: true });
          });
        }, 280);
      });
    });
  });
  // ---------- Agent mode: Ezer clicks and types for you, ONLY inside the scope you pick, ONLY the actions you tick ----------
  // Everything is enforced here in the main process (the page can only ask). Esc ends it at once. Mac only for now.
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const osa = script => new Promise((resolve, reject) => execFile("osascript", ["-e", script], { timeout: 5000 }, (err, out) => err ? reject(err) : resolve(String(out || "").trim())));
  // A real mouse click (move, press, release) at screen point X,Y. AppleScript's "click at" often does nothing on web pages and
  // canvases (chess boards, games), so post genuine mouse events instead. Needs the Accessibility permission, which Ezer already asks for.
  const jxa = script => new Promise((resolve, reject) => execFile("osascript", ["-l", "JavaScript", "-e", script], { timeout: 5000 }, (err, out) => err ? reject(err) : resolve(String(out || "").trim())));
  async function realClick(x, y, count) {
    x = Math.round(Number(x)); y = Math.round(Number(y)); count = count === 2 ? 2 : 1; if (!isFinite(x) || !isFinite(y)) throw new Error("bad point");
    await jxa("ObjC.import('ApplicationServices'); var p=$.CGPointMake(" + x + "," + y + "); $.CGWarpMouseCursorPosition(p); var post=function(t,n){var e=$.CGEventCreateMouseEvent(null,t,p,$.kCGMouseButtonLeft); $.CGEventSetIntegerValueField(e,$.kCGMouseEventClickState,n); $.CGEventPost($.kCGHIDEventTap,e);}; post($.kCGEventMouseMoved,0); delay(0.03); for (var i=1;i<=" + count + ";i++){post($.kCGEventLeftMouseDown,i); delay(0.03); post($.kCGEventLeftMouseUp,i); delay(0.04);} 'ok'");
  }
  const SAFE_APP = /^[\w .&()+-]{1,60}$/;
  const KEYS = { return: 36, tab: 48, delete: 51, space: 49, left: 123, right: 124, down: 125, up: 126, pageup: 116, pagedown: 121 };
  const LETTER_COMBOS = new Set(["a", "c", "v", "x", "z", "f"]); // ⌘ + these only. No ⌘Q, ⌘W, Esc, etc.
  const frontApp = () => osa('tell application "System Events" to get name of first application process whose frontmost is true').catch(() => "");
  async function appBounds(name) {
    const out = await osa('tell application "System Events" to tell process "' + name + '" to get {position, size} of window 1');
    const n = out.split(",").map(x => parseInt(x, 10)); if (n.length !== 4 || n.some(x => !isFinite(x)) || n[2] < 80 || n[3] < 80) throw new Error("no window");
    return { x: n[0], y: n[1], width: n[2], height: n[3] };
  }
  ipcMain.handle("ezer:ov-agent-start", async (e, req) => {
    if (!fromOverlay(e)) return { ok: false, error: "Not allowed." };
    if (!IS_MAC) return { ok: false, error: "Agent mode is Mac-only for now." };
    if (!screenOk()) return { ok: false, needsPermission: true, error: "Turn on Screen Recording for Ezer first." };
    if (!systemPreferences.isTrustedAccessibilityClient(true)) return { ok: false, needsAccessibility: true, error: "Allow Ezer in System Settings → Privacy & Security → Accessibility, then try again." };
    const allow = { click: !!(req && req.click), type: !!(req && req.type) };
    if (!allow.click && !allow.type) return { ok: false, error: "Tick at least one thing Ezer may do." };
    suppressActivate = Date.now() + 60000;
    const appName = req && req.app ? String(req.app).trim() : "";
    let bounds, name;
    try {
      if (appName) { if (!SAFE_APP.test(appName)) return { ok: false, error: "Bad app name." }; await osa('tell application "' + appName + '" to activate'); await sleep(500); bounds = await appBounds(appName); name = appName; }
      else { bounds = screen.getPrimaryDisplay().bounds; name = "your entire screen"; }
    } catch { return { ok: false, error: "Couldn't find a window for " + appName + ". Open it first." }; }
    const can = [allow.click && "click", allow.type && "type and press keys"].filter(Boolean).join(" and ");
    const { response } = await dialog.showMessageBox(overlay && !overlay.isDestroyed() ? overlay : undefined, {
      type: "warning", buttons: ["Allow", "Cancel"], defaultId: 1, cancelId: 1,
      message: "Let Ezer control " + name + "?",
      detail: "Ezer will look at " + name + " and " + can + " there to do the task you gave it.\n\nIt can't leave that area. Press Esc at any time to stop it instantly and remove all its access."
    });
    if (response !== 0) { suppressActivate = Date.now() + 1500; return { ok: false, cancelled: true }; }
    agent = { app: appName, name, bounds, allow, steps: 0, started: Date.now() };
    setSharing(true); // registers Esc as the kill switch + shows it in the menu bar
    return { ok: true, name };
  });
  ipcMain.handle("ezer:ov-agent-shot", async e => {
    if (!fromOverlay(e) || !agent) return { error: "Agent isn't on." };
    try {
      if (agent.app) agent.bounds = await appBounds(agent.app);
      const d = screen.getPrimaryDisplay(), f = d.scaleFactor, wasVisible = overlay && !overlay.isDestroyed() && overlay.isVisible();
      // Make overlay transparent during capture instead of hide()/showInactive() to avoid macOS WindowServer flickering.
      if (wasVisible) { try { overlay.setOpacity(0); } catch {} await sleep(60); }
      const capW = Math.min(1920, Math.round(d.size.width * f));
      const capH = Math.round(capW * (d.size.height / d.size.width));
      let list = [];
      try {
        list = await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: { width: capW, height: capH } });
      } finally {
        if (wasVisible && overlay && !overlay.isDestroyed()) { try { overlay.setOpacity(1); } catch {} }
      }
      const src = list[0]; if (!src || src.thumbnail.isEmpty()) return { error: "Couldn't capture the screen." };
      const thumb = src.thumbnail, tsz = thumb.getSize();
      const sx = tsz.width / d.size.width, sy = tsz.height / d.size.height;
      const b = agent.bounds;
      const cx = Math.max(0, Math.min(tsz.width - 16, Math.round((b.x - d.bounds.x) * sx)));
      const cy = Math.max(0, Math.min(tsz.height - 16, Math.round((b.y - d.bounds.y) * sy)));
      const cw = Math.max(16, Math.min(tsz.width - cx, Math.round(b.width * sx)));
      const ch = Math.max(16, Math.min(tsz.height - cy, Math.round(b.height * sy)));
      let img = thumb.crop({ x: cx, y: cy, width: cw, height: ch });
      const sz = img.getSize(); if (sz.width > 1024) img = img.resize({ width: 1024 });
      return { name: agent.name, jpeg: "data:image/jpeg;base64," + img.toJPEG(72).toString("base64") };
    } catch (err) { return { error: String(err && err.message || err) }; }
  });
  ipcMain.handle("ezer:ov-agent-act", async (e, a) => {
    if (!fromOverlay(e) || !agent) return { ok: false, error: "Agent isn't on." };
    if (agent.steps >= 80 || Date.now() - agent.started > 20 * 60 * 1000) { endAgent(); setSharing(false); return { ok: false, error: "Reached the step/time limit, so I stopped." }; }
    a = a || {}; const type = String(a.type || "");
    try {
      if (agent.app && (await frontApp()) !== agent.app) { await osa('tell application "' + agent.app + '" to activate'); await sleep(250); if ((await frontApp()) !== agent.app) return { ok: false, error: agent.app + " isn't in front any more, so I stopped." }; }
      const wasVisible = overlay && !overlay.isDestroyed() && overlay.isVisible();
      if (type === "wait") {
        if (agent.lastX != null) showAgentHud(agent.lastX, agent.lastY, "Ezer · Waiting…", false);
        await sleep(Math.max(200, Math.min(3000, Number(a.ms) || 800)));
        return { ok: true };
      }
      if (["click", "click_pair", "double_click", "scroll"].includes(type)) {
        if (!agent.allow.click) return { ok: false, error: "Clicking isn't allowed for this run." };
        const nx = Number(a.x), ny = Number(a.y);
        if (type !== "scroll" || isFinite(nx)) { if (!(nx >= 0 && nx <= 1 && ny >= 0 && ny <= 1)) return { ok: false, error: "That point is outside the allowed area." }; }
        const b = agent.bounds, d0 = screen.getPrimaryDisplay();
        const X = Math.round(b.x + (isFinite(nx) ? nx : 0.5) * b.width);
        let Y = Math.round(b.y + (isFinite(ny) ? ny : 0.5) * b.height);
        // Never click the bottom 10px edge where macOS reveals the Dock.
        if (!agent.app) Y = Math.min(Y, d0.bounds.y + d0.bounds.height - 10);
        let X2 = null, Y2 = null;
        if (type === "click_pair") {
          const nx2 = Number(a.x2), ny2 = Number(a.y2);
          if (!(nx2 >= 0 && nx2 <= 1 && ny2 >= 0 && ny2 <= 1)) return { ok: false, error: "Second point is outside the allowed area." };
          X2 = Math.round(b.x + nx2 * b.width);
          Y2 = Math.round(b.y + ny2 * b.height);
          if (!agent.app) Y2 = Math.min(Y2, d0.bounds.y + d0.bounds.height - 10);
        }
        agent.lastX = X2 != null ? X2 : X; agent.lastY = Y2 != null ? Y2 : Y;
        showAgentHud(X, Y, type === "scroll" ? ("Ezer · Scrolling " + (a.dir === "up" ? "up" : "down")) : type === "double_click" ? "Ezer · Double-clicking…" : type === "click_pair" ? "Ezer · Moving…" : "Ezer · Clicking…", true);
        // Only hide the overlay when the click point is actually underneath the overlay window (eliminates constant flickering).
        const ob = wasVisible ? overlay.getBounds() : null;
        const hitsOv = (px, py) => !!(ob && px >= ob.x - 4 && px <= ob.x + ob.width + 4 && py >= ob.y - 4 && py <= ob.y + ob.height + 4);
        const coversClick = hitsOv(X, Y) || (X2 != null && hitsOv(X2, Y2));
        if (coversClick) { suppressActivate = Date.now() + 3000; overlay.hide(); await sleep(60); }
        try {
          if (type === "scroll") { if (isFinite(nx)) await realClick(X, Y, 1); await osa('tell application "System Events" to key code ' + (a.dir === "up" ? 116 : 121)); }
          else if (type === "click_pair") { await realClick(X, Y, 1); await sleep(160); showAgentHud(X2, Y2, "Ezer · Moving…", true); await realClick(X2, Y2, 1); }
          else await realClick(X, Y, type === "double_click" ? 2 : 1);
        } finally { if (coversClick && agent && overlay && !overlay.isDestroyed()) overlay.showInactive(); }
      } else if (type === "type") {
        if (!agent.allow.type) return { ok: false, error: "Typing isn't allowed for this run." };
        const text = String(a.text || "").replace(/[\r\n]+/g, " ").slice(0, 300); if (!text) return { ok: false, error: "Nothing to type." };
        const hx = agent.lastX != null ? agent.lastX : Math.round(agent.bounds.x + agent.bounds.width * 0.5);
        const hy = agent.lastY != null ? agent.lastY : Math.round(agent.bounds.y + 80);
        showAgentHud(hx, hy, 'Ezer · Typing "' + text.slice(0, 22) + (text.length > 22 ? "…" : "") + '"', false);
        if (/^[\x20-\x7e]+$/.test(text)) await osa('tell application "System Events" to keystroke "' + text.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"');
        else { const old = clipboard.readText(); clipboard.writeText(text); await osa('tell application "System Events" to keystroke "v" using command down'); await sleep(200); clipboard.writeText(old); }
      } else if (type === "key") {
        if (!agent.allow.type) return { ok: false, error: "Pressing keys isn't allowed for this run." };
        const k = String(a.key || "").toLowerCase(), mods = (Array.isArray(a.mods) ? a.mods : []).map(String);
        const hx = agent.lastX != null ? agent.lastX : Math.round(agent.bounds.x + agent.bounds.width * 0.5);
        const hy = agent.lastY != null ? agent.lastY : Math.round(agent.bounds.y + 80);
        showAgentHud(hx, hy, "Ezer · Key " + (mods.length ? mods.join("+") + "+" : "") + k, true);
        if (k in KEYS && mods.every(m => m === "shift")) await osa('tell application "System Events" to key code ' + KEYS[k] + (mods.length ? " using shift down" : ""));
        else if (k.length === 1 && LETTER_COMBOS.has(k) && mods.length === 1 && mods[0] === "cmd") await osa('tell application "System Events" to keystroke "' + k + '" using command down');
        else return { ok: false, error: "That key isn't allowed." };
      } else return { ok: false, error: "Unknown action." };
      agent.steps++; return { ok: true };
    } catch (err) { return { ok: false, error: "Couldn't do that (" + String(err && err.message || err).slice(0, 80) + ")." }; }
  });
  ipcMain.handle("ezer:ov-agent-stop", e => { if (!fromOverlay(e)) return false; const w = !!agent; agent = null; hideAgentHud(); setSharing(false); return w; });
  ipcMain.handle("ezer:ov-prefs-get", e => { if (!fromOverlay(e)) return {}; const p = loadPrefs(); return { overlayBlurHide: !!p.overlayBlurHide, overlayPinned: p.overlayPinned !== false, speed: ["fast", "balanced", "deep"].includes(p.speed) ? p.speed : "" }; });
  ipcMain.on("ezer:ov-prefs-set", (e, p) => {
    if (!fromOverlay(e) || !p || typeof p !== "object") return;
    const o = {}; if (typeof p.overlayBlurHide === "boolean") o.overlayBlurHide = p.overlayBlurHide;
    if (typeof p.overlayPinned === "boolean") { o.overlayPinned = p.overlayPinned; try { overlay.setAlwaysOnTop(p.overlayPinned, "screen-saver", 1); if (p.overlayPinned) overlay.moveTop(); } catch {} }
    if (["fast", "balanced", "deep"].includes(p.speed)) o.speed = p.speed;
    savePrefs(o);
  });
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
  if (app.isPackaged && backgroundOn()) {
    try { app.setLoginItemSettings({ openAtLogin: true, openAsHidden: true }); } catch {}
  }
  registerOpenKey(); registerOverlayKey(); buildMenu(); buildTray(); createMain();
  try { globalShortcut.register(QUICK_KEY, toggleQuick); } catch {}
  setTimeout(() => checkUpdates(false), 8000);
  setInterval(() => checkUpdates(false), 4 * 60 * 60 * 1000).unref();
});
