// Ezer v1 reads Wikipedia (+ free web search for current questions) before answering factual questions.
const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const R = require(repo + "/lib/ezer-research.js");
let pass = 0, fail = 0;
const t = async (n, f) => { try { await f(); pass++; console.log("  ✅", n); } catch (e) { fail++; console.error("  ❌", n, "\n    ", e.message); } };
const wikiReply = { query: { pages: {
  "2": { pageid: 2, index: 2, title: "Roman Empire", fullurl: "https://en.wikipedia.org/wiki/Roman_Empire", extract: "The Roman Empire was the post-Republican state of ancient Rome, with extensive territories around the Mediterranean Sea in Europe, North Africa and Western Asia." },
  "1": { pageid: 1, index: 1, title: "Fall of the Western Roman Empire", fullurl: "https://en.wikipedia.org/wiki/Fall_of_the_Western_Roman_Empire", extract: "The fall of the Western Roman Empire was the loss of central political control in the Western Roman Empire, a process in which it failed to enforce its rule." },
  "3": { pageid: 3, index: 3, title: "Rome (disambiguation)", fullurl: "https://en.wikipedia.org/wiki/Rome_(disambiguation)", extract: "Rome may refer to:" } } } };
(async () => {
  await t("which messages count as factual questions (and which don't)", () => {
    for (const q of ["Why did the Roman Empire fall?", "What is photosynthesis", "explain how vaccines work", "Who was Ada Lovelace?", "what's the difference between TCP and UDP", "tell me about the Great Fire of London"]) assert.equal(R.wantsKnowledge(q), true, q);
    for (const q of ["hi", "thanks!", "write me a poem about the sea", "Write a python function to reverse a list", "what does my code do ```x=1```", "rewrite my essay to be shorter please", "ok", "make it blue", "x".repeat(700)]) assert.equal(R.wantsKnowledge(q), false, q);
  });
  await t("topic extraction strips the question wording so the Wikipedia search is clean", () => {
    assert.equal(R.topic("What is photosynthesis?"), "photosynthesis");
    assert.equal(R.topic("Who was Ada Lovelace?"), "Ada Lovelace");
    assert.equal(R.topic("tell me about the Great Fire of London"), "the Great Fire of London");
    assert.equal(R.topic("explain quantum entanglement"), "quantum entanglement");
  });
  await t("Wikipedia: best-ranked articles first, disambiguation stubs dropped, request is well-formed and identifies itself", async () => {
    let seen;
    const w = await R.wikipedia("Why did the Roman Empire fall?", { fetchImpl: async (u, o) => { seen = { u: String(u), ua: o.headers["User-Agent"] }; return { ok: true, json: async () => wikiReply }; } });
    assert.deepEqual(w.map(x => x.title), ["Fall of the Western Roman Empire", "Roman Empire"]);
    assert.match(seen.u, /generator=search/); assert.match(seen.u, /exintro=1/); assert.match(seen.u, /explaintext=1/); assert.match(seen.ua, /EzerBot/);
    assert.match(w[0].link, /^https:\/\/en\.wikipedia\.org\/wiki\//);
  });
  await t("slow lookups never hold up the answer: gather and addBackground give up after their time limit", async () => {
    const hang = () => new Promise(() => {}), t0 = Date.now();
    assert.equal(await R.gather("Why did the Roman Empire fall?", { fetchImpl: hang, maxMs: 60 }), null);
    const found = { text: "web", results: [] };
    assert.equal(await R.addBackground("Why did the Roman Empire fall?", found, { fetchImpl: hang, maxMs: 60 }), found);
    assert.ok(Date.now() - t0 < 1500, "returned quickly instead of waiting on the hung requests");
  });

  await t("gather: Wikipedia only for timeless questions; adds the free web search for current ones; null when nothing found", async () => {
    let webCalls = 0;
    const fetchImpl = async () => ({ ok: true, json: async () => wikiReply });
    const webSearch = async () => { webCalls++; return { text: "LIVE SEARCH RESULTS:\n\n1. Headline\nPublished: today\nLink: https://news.example/a\nArticle text: Something happened.", results: [{ title: "Headline", link: "https://news.example/a" }] }; };
    let g = await R.gather("Why did the Roman Empire fall?", { fetchImpl, webSearch });
    assert.equal(webCalls, 0); assert.match(g.text, /^LIVE SEARCH RESULTS \(from Wikipedia\)\./); assert.match(g.text, /Link: https:\/\/en\.wikipedia\.org/); assert.equal(g.sources.length, 2);
    g = await R.gather("What is the latest news about the Roman Empire exhibition?", { fetchImpl, webSearch });
    assert.equal(webCalls, 1); assert.match(g.text, /from Wikipedia and the web/); assert.match(g.text, /WEB \(recent\)/); assert.ok(g.sources.some(s => s.link === "https://news.example/a"));
    assert.equal(await R.gather("What is zzqqxx?", { fetchImpl: async () => ({ ok: true, json: async () => ({ query: { pages: {} } }) }), webSearch }), null);
    // Ezer Ultra deep mode: requests up to 5 Wikipedia articles x 2600 chars and runs web search on comparison/guide asks
    let deepUrl = "", deepWeb = 0;
    const gDeep = await R.gather("Compare React vs Svelte benchmarks for a web app", {
      deep: true,
      fetchImpl: async u => { deepUrl = String(u); return { ok: true, json: async () => wikiReply }; },
      webSearch: async () => { deepWeb++; return { text: "LIVE SEARCH RESULTS:\n\n1. Bench\nLink: https://bench.example", results: [{ title: "Bench", link: "https://bench.example" }] }; }
    });
    assert.match(deepUrl, /gsrlimit=5/); assert.match(deepUrl, /exchars=2600/);
    assert.equal(deepWeb, 1); assert.ok(gDeep && /from Wikipedia and the web/.test(gDeep.text));
  });
  await t("a failing Wikipedia or web search never breaks the answer", async () => {
    const boom = async () => { throw new Error("offline"); };
    assert.equal(await R.gather("Who was Ada Lovelace?", { fetchImpl: boom }), null);
    const g = await R.gather("What is the latest on Ada Lovelace?", { fetchImpl: boom, webSearch: async () => ({ text: "LIVE SEARCH RESULTS:\n\n1. A\nLink: https://a.example", results: [{ title: "A", link: "https://a.example" }] }) });
    assert.ok(g && /WEB/.test(g.text) && !/WIKIPEDIA/.test(g.text));
    assert.equal(await R.gather("What is the latest on X?", { fetchImpl: async () => ({ ok: false, status: 500, json: async () => ({}) }), webSearch: boom }), null);
  });
  await t("current-affairs questions (who is the current X, prices, standings, newest...) trigger a live search; timeless ones don't", () => {
    for (const q of ["who is the current prime minister of the UK", "what is the newest iphone", "how much does a ps5 cost", "is twitter still available", "what is the exchange rate gbp to usd", "premier league standings", "who is the president of france"]) assert.ok(R.wantsFresh(q), q);
    for (const q of ["what is photosynthesis", "explain how a bridge works", "who wrote hamlet", "what is the capital of france"]) assert.ok(!R.wantsFresh(q), q);
  });
  await t("server wires it in for every model, only when Search is on", () => {
    const src = require("fs").readFileSync(repo + "/server.js", "utf8");
    assert.match(src, /!webContext && searchOn && !onScreenAsk && ezerResearch\.wantsKnowledge\(asked\)/); assert.match(src, /ezerResearch\.wantsKnowledge\(asked\)/);
  });
  console.log(`ezer-research.js: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
