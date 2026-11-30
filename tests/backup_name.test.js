const assert = require("assert");
const { validateHtmlApp } = require("../lib/ai");

console.log("Testing validateHtmlApp...");
assert.strictEqual(validateHtmlApp(""), false);
assert.strictEqual(validateHtmlApp("<!DOCTYPE html><html><body><h1>Hello</h1></body></html>"), true);
assert.strictEqual(validateHtmlApp("```html\n<!DOCTYPE html><head></head><script></script>```"), true);
assert.strictEqual(validateHtmlApp("Just plain text with no HTML"), false);
console.log("validateHtmlApp tests passed!");
