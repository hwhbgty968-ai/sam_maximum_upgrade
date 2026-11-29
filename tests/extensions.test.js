const assert = require('node:assert/strict');
const repo = process.argv[2] || require('path').join(__dirname, '..');
const { t, done } = require('./_env')('extensions');
const {
  generateTabViewerExtension,
  generateBookmarkInspectorExtension,
  generatePageSummariserExtension
} = require(repo + '/lib/extensions.js');

(async () => {
  await t('tab viewer extension generator creates valid files', () => {
    const ext = generateTabViewerExtension();
    assert.ok(ext.manifest);
    assert.ok(ext.popupHtml);
    assert.ok(ext.popupJs);
    
    const parsedManifest = JSON.parse(ext.manifest);
    assert.equal(parsedManifest.manifest_version, 3);
    assert.equal(parsedManifest.action.default_popup, 'popup.html');
    assert.ok(ext.popupHtml.includes('Tab Inspector'));
    assert.ok(ext.popupJs.includes('chrome.tabs.query'));
  });

  await t('bookmark inspector extension generator creates valid files', () => {
    const ext = generateBookmarkInspectorExtension();
    assert.ok(ext.manifest);
    assert.ok(ext.popupHtml);
    assert.ok(ext.popupJs);
    
    const parsedManifest = JSON.parse(ext.manifest);
    assert.equal(parsedManifest.manifest_version, 3);
    assert.ok(parsedManifest.permissions.includes('bookmarks'));
    assert.ok(ext.popupHtml.includes('Bookmark Inspector'));
    assert.ok(ext.popupJs.includes('chrome.bookmarks.getRecent'));
  });

  await t('page summariser extension generator creates valid files', () => {
    const ext = generatePageSummariserExtension();
    assert.ok(ext.manifest);
    assert.ok(ext.popupHtml);
    assert.ok(ext.popupJs);
    
    const parsedManifest = JSON.parse(ext.manifest);
    assert.equal(parsedManifest.manifest_version, 3);
    assert.ok(parsedManifest.permissions.includes('scripting'));
    assert.ok(ext.popupHtml.includes('Page Summariser'));
    assert.ok(ext.popupJs.includes('chrome.scripting.executeScript'));
  });

  done('extensions');
})();
