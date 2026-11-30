// Runs ONLY on Ezer's own website, so Ezer can show "✅ Tab Guide installed". It reads nothing and sends nothing.
document.documentElement.setAttribute("data-ezer-tab-guide", chrome.runtime.getManifest().version);
