const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("appcheck");
const C = require(repo + "/lib/app-check.js");
(async () => {
  const page = js => `<!doctype html><html><head><meta name="viewport" content="width=device-width"></head><body><script>${js}</script></body></html>`;
  await t("a good app passes", () => assert.deepEqual(C.check(page("let a=1;function f(){return a}")), { ok: true, problems: [] }));
  await t("a script syntax error is found and named", () => { const r = C.check(page("function f({ return 1")); assert.equal(r.ok, false); assert.match(r.problems[0], /Script 1 has a syntax error/); });
  await t("code from another site is flagged; local src and modules are fine", () => {
    assert.match(C.check(page("1").replace("<body>", '<body><script src="https://cdn.evil.com/x.js"></script>')).problems.join(), /cdn\.evil\.com/);
    assert.equal(C.check(page("1").replace("<body>", '<body><script type="module">import x from "./a.js"</script>')).ok, true);
  });
  await t("missing viewport tag is flagged; JSON data scripts are ignored", () => {
    assert.match(C.check("<!doctype html><html><body><script>1</script></body></html>").problems.join(), /viewport/);
    assert.equal(C.check(page("1").replace("<body>", '<body><script type="application/json">{not js}</script>')).ok, true);
  });
  await t("audit catches external stylesheets, unguarded localStorage, sandbox SecurityError traps, and scores quality", () => {
    const clean = C.audit('<!doctype html><html><head><title>App</title><meta name="viewport" content="width=device-width"><style>body{margin:0}</style></head><body><script>try{localStorage.getItem("k")}catch{}</script></body></html>');
    assert.equal(clean.ok, true);
    assert.equal(clean.score, 100);
    assert.deepEqual(clean.warnings, []);

    const badCss = C.audit('<!doctype html><html><head><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter"></head><body><script>localStorage.setItem("a","1");document.cookie="x=1";</script></body></html>');
    assert.equal(badCss.ok, false);
    assert.match(badCss.problems.join(" "), /fonts\.googleapis\.com/);
    assert.match(badCss.warnings.join(" "), /localStorage/);
    assert.match(badCss.warnings.join(" "), /document\.cookie/);
    assert.ok(badCss.score < 70);
  });
  done("app-check.js");
})();
