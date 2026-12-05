// Live voice starts speaking finished sentences while the reply streams, and Wikipedia backs up the free web search.
const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const V = require(repo + "/public/voice-text.js");
const R = require(repo + "/lib/ezer-research.js");
let failed = 0;
const t = async (n, f) => { try { await f(); console.log("✓ " + n); } catch (e) { failed++; console.log("✗ " + n + "\n" + e.stack); } };
(async () => {
  await t("only finished sentences are spoken, never half a link or code block", () => {
    const raw = "Hello there. This is half";
    assert.equal(raw.slice(0, V.cut(raw, 0)), "Hello there.");
    assert.equal(V.cut(raw, 12), 12);
    assert.equal(V.cut("Pi is 3.14 and", 0), 0);
    assert.equal(V.cut("See [the docs. Now](http://a", 0), 0);
    assert.equal(V.cut("```js\nconst a = 1;\n", 0), 0);
    assert.equal(V.cut("Use e.g. this", 0), 0);
  });
  await t("speech is cleaned and kept short", () => {
    assert.deepEqual(V.pieces("**Hi** [Ezer](https://ezer.uk). ```x=1``` Done!"), ["Hi Ezer.", "(code block) Done!"]);
    assert.ok(V.pieces("word ".repeat(200)).every(p => p.length <= 200));
  });
  await t("the most natural voice in the right language wins", () => {
    const vs = [{ name: "Basic", lang: "en-GB", default: true }, { name: "Sonia Online (Natural)", lang: "en-GB" }, { name: "Denise (Natural)", lang: "fr-FR" }];
    assert.equal(V.bestVoice(vs, "en-GB").name, "Sonia Online (Natural)");
    assert.equal(V.bestVoice(vs, "fr-FR").name, "Denise (Natural)");
    assert.equal(V.bestVoice(vs, "ja-JP"), null);
  });
  const wiki = async () => ({ ok: true, json: async () => ({ query: { pages: { 1: { index: 1, title: "Octopus", fullurl: "https://en.wikipedia.org/wiki/Octopus", extract: "An octopus is a soft-bodied mollusc with eight limbs and three hearts." } } } }) });
  await t("Wikipedia is added to a factual web search, and rescues a failed one", async () => {
    const ok = { text: "LIVE SEARCH RESULTS:\n\n1. x", results: [{ title: "x", link: "y" }] };
    const a = await R.addBackground("How many hearts does an octopus have?", ok, { fetchImpl: wiki });
    assert.ok(a.text.startsWith(ok.text) && /three hearts/.test(a.text) && !a.failed);
    const b = await R.addBackground("How many hearts does an octopus have?", { text: "Web search unavailable", results: [], failed: true }, { fetchImpl: wiki });
    assert.ok(!b.failed && /three hearts/.test(b.text) && !/unavailable/.test(b.text));
    assert.equal(await R.addBackground("write me a poem about the sea", ok, { fetchImpl: wiki }), ok);
    assert.equal(await R.addBackground("How many hearts does an octopus have?", ok, { fetchImpl: async () => { throw new Error("down"); } }), ok);
  });
  if (failed) process.exit(1);
})();
