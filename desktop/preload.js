// The only things Ezer's page can ask the desktop app to do. Nothing else from Node or Electron is exposed.
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("ezerDesktop", {
  platform: process.platform,
  setBadge: n => ipcRenderer.send("ezer:badge", Number(n) || 0),
  focus: () => ipcRenderer.send("ezer:focus"),
  // Only the overlay window's own page can use these (the main process checks who is asking).
  overlay: {
    clipboard: () => ipcRenderer.invoke("ezer:ov-clipboard"),
    hide: () => ipcRenderer.send("ezer:ov-hide"),
    openMain: convId => ipcRenderer.send("ezer:ov-open-main", convId == null ? null : String(convId)),
    getPrefs: () => ipcRenderer.invoke("ezer:ov-prefs-get"),
    setPrefs: p => ipcRenderer.send("ezer:ov-prefs-set", p || {}),
    sources: () => ipcRenderer.invoke("ezer:ov-sources"),
    capture: (id, opts) => ipcRenderer.invoke("ezer:ov-capture", String(id || ""), opts || {}),
    screenSettings: () => ipcRenderer.send("ezer:ov-screen-settings"),
    screenStatus: () => ipcRenderer.invoke("ezer:ov-screen-status"),
    requestScreen: () => ipcRenderer.invoke("ezer:ov-screen-request"),
    resize: h => ipcRenderer.send("ezer:ov-resize", Number(h) || 0),
    sharing: on => ipcRenderer.send("ezer:ov-sharing", !!on),
    onStopShare: cb => ipcRenderer.on("ezer:ov-stop-share", () => cb()),
    onShown: cb => ipcRenderer.on("ezer:ov-shown", () => cb())
  }
});
