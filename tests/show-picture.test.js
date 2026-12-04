// "send it to me" / "I mean on this chat" after a picture shows the picture; other sends are left alone.
const assert = require("assert"), fs = require("fs"), path = require("path");
const root = process.argv[2] || process.cwd();
const html = fs.readFileSync(path.join(root, "public/index.html"), "utf8");
const m = html.match(/const SHOW_ASK=(\/.*\/i);/); assert(m, "SHOW_ASK not found");
const R = eval(m[1]);
let pass = 0, fail = 0;
for (const [q, want] of [["send it to me", true], ["I mean on this chat", true], ["show me the photo", true], ["send me it", true], ["Send it to me on this chat", true], ["can you send it to me?", true],
  ["send it to john", false], ["send the picture to my mum", false], ["send an email to bob", false], ["make it blue", false], ["show me how to cook", false], ["what is a banana", false]]) {
  try { assert.equal(R.test(q.trim()), want, q); pass++; } catch (e) { fail++; console.error("❌", e.message); }
}
for (const k of ["recentPicture(q)", "showEdited(el,shownPic"]) { try { assert(html.includes(k), k); pass++; } catch (e) { fail++; console.error("❌ missing", k); } }
console.log(`show-picture.js: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
