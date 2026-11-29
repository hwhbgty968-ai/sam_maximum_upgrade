const archiver = require('archiver');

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

module.exports = {
  generateTabViewerExtension
};
