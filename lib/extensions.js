function generateTabViewerExtension() {
  const manifest = {
    manifest_version: 3,
    name: "Ezer Tab Inspector",
    version: "1.0",
    description: "Inspects the active browser tab title and URL.",
    permissions: ["tabs", "activeTab"],
    action: {
      default_popup: "popup.html"
    }
  };

  const popupHtml = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Tab Inspector</title>
  <style>
    body { width: 300px; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; margin: 0; padding: 16px; background: #f8fafc; color: #0f172a; }
    h2 { font-size: 16px; margin: 0 0 12px; font-weight: 600; }
    .group { background: #fff; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px; margin-bottom: 10px; word-break: break-all; }
    label { font-size: 11px; text-transform: uppercase; color: #64748b; font-weight: 700; display: block; margin-bottom: 4px; }
    .val { font-size: 13px; color: #1e293b; }
  </style>
</head>
<body>
  <h2>Tab Inspector</h2>
  <div class="group">
    <label>Title</label>
    <div class="val" id="title">Loading...</div>
  </div>
  <div class="group">
    <label>URL</label>
    <div class="val" id="url">Loading...</div>
  </div>
  <script src="popup.js"></script>
</body>
</html>`;

  const popupJs = `chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
  const tab = tabs[0];
  if (tab) {
    document.getElementById('title').textContent = tab.title || 'Untitled';
    document.getElementById('url').textContent = tab.url || 'No URL';
  } else {
    document.getElementById('title').textContent = 'No active tab found';
    document.getElementById('url').textContent = '';
  }
});
`;

  return {
    manifest: JSON.stringify(manifest, null, 2),
    popupHtml,
    popupJs
  };
}

function generateBookmarkInspectorExtension() {
  const manifest = {
    manifest_version: 3,
    name: "Ezer Bookmark Inspector",
    version: "1.0",
    description: "Inspects recent browser bookmarks.",
    permissions: ["bookmarks"],
    action: {
      default_popup: "popup.html"
    }
  };

  const popupHtml = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Bookmark Inspector</title>
  <style>
    body { width: 320px; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; margin: 0; padding: 16px; background: #f8fafc; color: #0f172a; }
    h2 { font-size: 16px; margin: 0 0 12px; font-weight: 600; }
    ul { padding-left: 18px; margin: 0; max-height: 250px; overflow-y: auto; }
    li { font-size: 12px; margin-bottom: 6px; word-break: break-all; }
    a { color: #2563eb; text-decoration: none; }
    a:hover { text-decoration: underline; }
  </style>
</head>
<body>
  <h2>Bookmarks</h2>
  <ul id="list">Loading bookmarks...</ul>
  <script src="popup.js"></script>
</body>
</html>`;

  const popupJs = `chrome.bookmarks.getRecent(10, (items) => {
  const list = document.getElementById('list');
  list.innerHTML = '';
  if (!items || items.length === 0) {
    list.innerHTML = '<li>No bookmarks found</li>';
    return;
  }
  items.forEach((item) => {
    if (item.url) {
      const li = document.createElement('li');
      const a = document.createElement('a');
      a.href = item.url;
      a.textContent = item.title || item.url;
      a.target = '_blank';
      li.appendChild(a);
      list.appendChild(li);
    }
  });
});
`;

  return {
    manifest: JSON.stringify(manifest, null, 2),
    popupHtml,
    popupJs
  };
}

function generatePageSummariserExtension() {
  const manifest = {
    manifest_version: 3,
    name: "Ezer Page Summariser",
    version: "1.0",
    description: "Extracts page text for automated summarisation.",
    permissions: ["activeTab", "scripting"],
    action: {
      default_popup: "popup.html"
    }
  };

  const popupHtml = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Page Summariser</title>
  <style>
    body { width: 300px; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; margin: 0; padding: 16px; background: #f8fafc; color: #0f172a; }
    h2 { font-size: 16px; margin: 0 0 12px; font-weight: 600; }
    button { background: #2563eb; color: white; border: none; padding: 8px 12px; border-radius: 6px; cursor: pointer; font-weight: 500; width: 100%; margin-bottom: 12px; }
    button:hover { background: #1d4ed8; }
    .box { background: #fff; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px; font-size: 12px; max-height: 150px; overflow-y: auto; }
  </style>
</head>
<body>
  <h2>Page Summariser</h2>
  <button id="summarise">Extract & Summarise</button>
  <div class="box" id="output">Click the button to process this page.</div>
  <script src="popup.js"></script>
</body>
</html>`;

  const popupJs = `document.getElementById('summarise').addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const output = document.getElementById('output');
  if (!tab || !tab.id) {
    output.textContent = 'No active tab.';
    return;
  }
  output.textContent = 'Extracting page text...';
  chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: () => document.body.innerText.slice(0, 2000)
  }, (results) => {
    if (chrome.runtime.lastError || !results || !results[0]) {
      output.textContent = 'Error extracting text: ' + (chrome.runtime.lastError?.message || 'unknown');
      return;
    }
    const text = results[0].result;
    output.textContent = 'Extracted ' + text.length + ' characters. Ready for summarisation API call.';
  });
});
`;

  return {
    manifest: JSON.stringify(manifest, null, 2),
    popupHtml,
    popupJs
  };
}

module.exports = {
  generateTabViewerExtension,
  generateBookmarkInspectorExtension,
  generatePageSummariserExtension
};
