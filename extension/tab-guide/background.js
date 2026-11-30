// Ezer Tab Guide background: right-click menu + first-run welcome. It never reads pages by itself.
const EZER = "__EZER__";
chrome.runtime.onInstalled.addListener(({ reason }) => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: "ask-selection", title: "Ask Sam about “%s”", contexts: ["selection"] });
    chrome.contextMenus.create({ id: "ask-page", title: "Ask Sam about this page", contexts: ["page"] });
  });
  if (reason === "install") chrome.tabs.create({ url: EZER + "/tab-guide?installed=1" });
});
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  // Hand the selected text to the popup, then open it (or, if Chrome won't open it from here, show a badge to click).
  await chrome.storage.session.set({ pending: { text: String(info.selectionText || "").slice(0, 4000), tabId: tab?.id, page: info.menuItemId === "ask-page", at: Date.now() } });
  try { await chrome.action.openPopup(); }
  catch { chrome.action.setBadgeBackgroundColor({ color: "#5ad1ee" }); chrome.action.setBadgeText({ text: "1", tabId: tab?.id }); }
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command === "_execute_action" || command === "open-ask-sam") {
    try {
      const commands = await chrome.commands.getAll();
      const cmd = commands.find(c => c.name === command || c.name === "_execute_action");
      if (cmd && !cmd.shortcut) {
        throw new Error("OS-level shortcut unassigned or restricted");
      }
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab) {
        await chrome.action.openPopup();
      }
    } catch (err) {
      if (chrome.notifications) {
        chrome.notifications.create({
          type: "basic",
          iconUrl: "icon48.png",
          title: "Ezer Tab Guide",
          message: "Global shortcut restricted or OS focus-stealing limited by the browser."
        });
      }
    }
  }
});
