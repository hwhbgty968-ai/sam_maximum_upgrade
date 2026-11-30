// The only things Ezer's page can ask the desktop app to do. Nothing else from Node or Electron is exposed.
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("ezerDesktop", {
  platform: process.platform,
  setBadge: n => ipcRenderer.send("ezer:badge", Number(n) || 0),
  focus: () => ipcRenderer.send("ezer:focus")
});
