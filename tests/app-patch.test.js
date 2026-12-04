// Unit tests for Ezer 44 surgical search-and-replace patching & virtual multi-file bundler (lib/app-patch.js).
const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("app-patch");
const P = require(repo + "/lib/app-patch.js");

const SAMPLE = `<!doctype html>
<html>
<head>
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Counter</title>
<style>
body { background: #fff; color: #111; }
button { background: blue; }
</style>
</head>
<body>
<h1>Counter</h1>
<button id="inc">0</button>
<script>
let n = 0;
document.getElementById("inc").onclick = () => { n++; document.getElementById("inc").textContent = n; };
</script>
</body>
</html>`;

(async () => {
  await t("parses and applies multiple surgical SEARCH/REPLACE blocks cleanly with diff stats", () => {
    const reply = `<!-- PLAN:
- Switch button colour to emerald green
- Increment by 2 instead of 1
-->
<<<SEARCH
button { background: blue; }
===
button { background: #10b981; color: #fff; }
>>>REPLACE

<<<SEARCH
let n = 0;
document.getElementById("inc").onclick = () => { n++; document.getElementById("inc").textContent = n; };
===
let n = 0;
document.getElementById("inc").onclick = () => { n += 2; document.getElementById("inc").textContent = n; };
>>>REPLACE`;
    const res = P.applyPatches(SAMPLE, reply);
    assert.equal(res.ok, true);
    assert.equal(res.applied, 2);
    assert.equal(res.failed, 0);
    assert.equal(res.plan.length, 2);
    assert.ok(res.html.includes("background: #10b981"));
    assert.ok(res.html.includes("n += 2"));
    assert.ok(res.stats.added >= 2 && res.stats.removed >= 2);
  });

  await t("handles minor indentation drift via trimmed-line fallback and flags truly missing targets", () => {
    const indented = `<<<SEARCH
    button { background: blue; }
===
  button { background: purple; }
>>>REPLACE`;
    const okRes = P.applyPatches(SAMPLE, indented);
    assert.equal(okRes.ok, true);
    assert.ok(okRes.html.includes("background: purple"));

    const miss = `<<<SEARCH
this line does not exist anywhere
===
replacement
>>>REPLACE`;
    const badRes = P.applyPatches(SAMPLE, miss);
    assert.equal(badRes.ok, false);
    assert.equal(badRes.applied, 0);
    assert.equal(badRes.failed, 1);
  });

  await t("splits single-file HTML into virtual index.html, styles.css, app.js and re-bundles losslessly", () => {
    const vf = P.splitVirtualFiles(SAMPLE);
    assert.ok(vf.css.includes("button { background: blue; }"));
    assert.ok(vf.js.includes("let n = 0;"));
    assert.ok(vf.html.includes("<h1>Counter</h1>") && !vf.html.includes("background: blue"));

    const rebuilt = P.bundleVirtualFiles({
      html: vf.html.replace("<h1>Counter</h1>", "<h1>Pro Counter</h1>"),
      css: vf.css.replace("blue", "crimson"),
      js: vf.js.replace("n++", "n += 5")
    });
    assert.ok(rebuilt.includes("<h1>Pro Counter</h1>"));
    assert.ok(rebuilt.includes("<style>\n") && rebuilt.includes("crimson"));
    assert.ok(rebuilt.includes("<script>\n") && rebuilt.includes("n += 5"));
    assert.ok(rebuilt.includes("</html>"));
  });

  done("app-patch");
})();
