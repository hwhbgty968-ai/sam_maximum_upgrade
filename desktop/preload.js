// The only things Ezer's page can ask the desktop app to do. Nothing else from Node or Electron is exposed.
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("ezerDesktop", {
  platform: process.platform,
  setBadge: n => ipcRenderer.send("ezer:badge", Number(n) || 0),
  focus: () => ipcRenderer.send("ezer:focus"),
  // Local Ollama bridge (strictly localhost/127.0.0.1 only in main.js) for offline Ezer v1 without CORS setup.
  ollama: {
    tags: url => ipcRenderer.invoke("ezer:ollama-tags", String(url || "")),
    chat: req => ipcRenderer.invoke("ezer:ollama-chat", req || {}),
    abort: id => ipcRenderer.send("ezer:ollama-abort", String(id || "")),
    onChunk: cb => {
      const fn = (_, data) => cb(data);
      ipcRenderer.on("ezer:ollama-chunk", fn);
      return () => ipcRenderer.removeListener("ezer:ollama-chunk", fn);
    }
  },
  // Only the overlay window's own page can use these (the main process checks who is asking).
  overlay: {
    clipboard: () => ipcRenderer.invoke("ezer:ov-clipboard"),
    hide: () => ipcRenderer.send("ezer:ov-hide"),
    expand: () => ipcRenderer.send("ezer:ov-expand"),
    openMain: convId => ipcRenderer.send("ezer:ov-open-main", convId == null ? null : String(convId)),
    getPrefs: () => ipcRenderer.invoke("ezer:ov-prefs-get"),
    setPrefs: p => ipcRenderer.send("ezer:ov-prefs-set", p || {}),
    sources: () => ipcRenderer.invoke("ezer:ov-sources"),
    capture: (id, opts) => ipcRenderer.invoke("ezer:ov-capture", String(id || ""), opts || {}),
    snip: () => ipcRenderer.invoke("ezer:ov-snip"),
    screenSettings: () => ipcRenderer.send("ezer:ov-screen-settings"),
    screenStatus: () => ipcRenderer.invoke("ezer:ov-screen-status"),
    requestScreen: () => ipcRenderer.invoke("ezer:ov-screen-request"),
    resize: h => ipcRenderer.send("ezer:ov-resize", Number(h) || 0),
    sharing: on => ipcRenderer.send("ezer:ov-sharing", !!on),
    onStopShare: cb => ipcRenderer.on("ezer:ov-stop-share", () => cb()),
    onShown: cb => ipcRenderer.on("ezer:ov-shown", () => cb()),
    listApps: () => ipcRenderer.invoke("ezer:ov-apps"),
    openApp: name => ipcRenderer.invoke("ezer:ov-open-app", String(name || "")),
    insertText: (appName, text) => ipcRenderer.invoke("ezer:ov-insert", String(appName || ""), String(text || "")),
    // Agent mode (Mac): the main process enforces the scope + allowed actions; Esc ends it.
    agent: {
      start: req => ipcRenderer.invoke("ezer:ov-agent-start", { app: String((req && req.app) || ""), click: !!(req && req.click), type: !!(req && req.type) }),
      shot: () => ipcRenderer.invoke("ezer:ov-agent-shot"),
      act: a => ipcRenderer.invoke("ezer:ov-agent-act", a || {}),
      stop: () => ipcRenderer.invoke("ezer:ov-agent-stop"),
      onStopped: cb => ipcRenderer.on("ezer:ov-agent-stopped", () => cb())
    }
  }
});
