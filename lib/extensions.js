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
    description: "Inspects and lists saved browser bookmarks.",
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
    #bookmarks { max-height: 300px; overflow-y: auto; }
    .bookmark-item { background: #fff; border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px 10px; margin-bottom: 8px; font-size: 12px; word-break: break-all; }
    .bookmark-item a { color: #2563eb; text-decoration: none; }
    .bookmark-item a:hover { text-decoration: underline; }
  </style>
</head>
<body>
  <h2>Bookmarks</h2>
  <div id="bookmarks">Loading bookmarks...</div>
  <script src="popup.js"></script>
</body>
</html>`;

  const popupJs = `chrome.bookmarks.getTree((bookmarkTreeNodes) => {
  const container = document.getElementById('bookmarks');
  container.innerHTML = '';
  
  function traverse(nodes) {
    nodes.forEach(node => {
      if (node.url) {
        const div = document.createElement('div');
        div.className = 'bookmark-item';
        const a = document.createElement('a');
        a.href = node.url;
        a.textContent = node.title || node.url;
        a.target = '_blank';
        div.appendChild(a);
        container.appendChild(div);
      }
      if (node.children) {
        traverse(node.children);
      }
    });
  }
  traverse(bookmarkTreeNodes);
  if (container.innerHTML === '') {
    container.textContent = 'No bookmarks found.';
  }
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
    description: "Extracts the main text of the active page for quick summaries.",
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
    button { background: #2563eb; color: white; border: none; padding: 8px 12px; border-radius: 6px; font-weight: 500; cursor: pointer; width: 100%; margin-bottom: 12px; }
    button:hover { background: #1d4ed8; }
    .box { background: #fff; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px; font-size: 12px; line-height: 1.4; max-height: 200px; overflow-y: auto; }
  </style>
</head>
<body>
  <h2>Page Summariser</h2>
  <button id="summarise">Extract & Summarise Text</button>
  <div class="box" id="result">Click button to extract page text.</div>
  <script src="popup.js"></script>
</body>
</html>`;

  const popupJs = `document.getElementById('summarise').addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) return;

  chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: () => document.body.innerText
  }, (results) => {
    const resultDiv = document.getElementById('result');
    if (results && results[0] && results[0].result) {
      const text = results[0].result;
      const preview = text.substring(0, 300).trim();
      resultDiv.textContent = 'Preview (' + text.length + ' chars):\n\n' + preview + '...';
    } else {
      resultDiv.textContent = 'Could not extract text from this page.';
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

module.exports = {
  generateTabViewerExtension,
  generateBookmarkInspectorExtension,
  generatePageSummariserExtension
};
