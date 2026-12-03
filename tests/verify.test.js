const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("verify");
const V = require(repo + "/lib/verify.js");
(async () => {
  const web = "LIVE SEARCH RESULTS\n1. BBC - https://www.bbc.co.uk/news/a-1\n2. Gov https://www.gov.uk/x";
  await t("searched + every link came from the results → sourced (and says it isn't proof)", () => {
    const v = V.check({ answer: "See [BBC](https://www.bbc.co.uk/news/a-1) and https://gov.uk/other.", webContext: web, searched: true });
    assert.equal(v.status, "sourced"); assert.match(v.detail, /not that every sentence is right/); assert.equal(v.links, 2);
  });
  await t("a link that wasn't in the search results is flagged by name", () => {
    const v = V.check({ answer: "Read https://www.bbc.co.uk/news/a-1 and https://madeup-news.com/story.", webContext: web, searched: true });
    assert.equal(v.status, "unmatched_links"); assert.deepEqual(v.unmatched, ["https://madeup-news.com/story"]); assert.match(v.detail, /madeup-news\.com/);
  });
  await t("searched but no links → says sources weren't given; no search + links → unchecked; plain answers get no badge", () => {
    assert.equal(V.check({ answer: "It rained.", webContext: web, searched: true }).status, "no_links");
    assert.equal(V.check({ answer: "Try https://example.com.", searched: false }).status, "unchecked_links");
    assert.equal(V.check({ answer: "Paris is the capital of France.", searched: false }), null);
  });
  await t("trailing punctuation and brackets don't break matching", () => {
    assert.equal(V.check({ answer: "(https://www.gov.uk/x).", webContext: web, searched: true }).status, "sourced");
    assert.deepEqual(V.urls("a https://a.com/x, b https://a.com/x."), ["https://a.com/x"]);
  });
  done("verify.js");
})();
