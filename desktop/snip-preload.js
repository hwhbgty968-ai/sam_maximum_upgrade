const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("ezerSnip", {
  done: rect => ipcRenderer.send("ezer:snip-done", rect || null)
});
