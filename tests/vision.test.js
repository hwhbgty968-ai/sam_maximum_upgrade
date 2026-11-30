const assert = require('node:assert/strict');
const vision = require('../lib/vision.js');

(async () => {
  console.log('Running vision tests...');
  const dummyPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const res = await vision.processScreenshot(dummyPng, 'image/png');
  assert.ok(res.startsWith('data:image/png;base64,'));
  console.log('  ✅ Vision test passed');
})();
