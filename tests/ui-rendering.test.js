const assert = require('assert');
const fs = require('fs');
const path = require('path');

console.log('Running UI rendering stability tests...');

const indexHtmlPath = path.join(__dirname, '..', 'public', 'index.html');
const htmlContent = fs.readFileSync(indexHtmlPath, 'utf8');

assert(htmlContent.includes('<section id="chatSection"'), 'chatSection should be present in index.html');
assert(htmlContent.includes('<section id="settingsSection"'), 'settingsSection should be present in index.html');
assert(htmlContent.includes('shortcutNewChat'), 'shortcutNewChat setting should be present in index.html');
assert(htmlContent.includes('<section id="upgradesSection"'), 'upgradesSection should be present in index.html');
assert(htmlContent.includes('<section id="commandSection"'), 'commandSection should be present in index.html');

console.log('  ✅ public/index.html structure verified');
console.log('UI rendering stability tests passed successfully.');
