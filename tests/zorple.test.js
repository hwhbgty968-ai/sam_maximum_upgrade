// Zorple search: Brave with safe search, the monthly cap, the news fallback and the short-lived result memory.
const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("zorple");
const { db, init } = require(repo + "/lib/db.js");
const Z = require(repo + "/lib/zorple.js");
(async () => {
  await init();
  delete process.env.BRAVE_API_KEY; delete process.env.BRAVE_SEARCH_API_KEY; delete process.env.ZORPLE_MONTHLY_SEARCHES;
  const news = async () => [{ title: "Headline", link: "https://example.com/n", snippet: "today" }];
  let seen = "", clock = 0;
  const fetchImpl = async url => { seen = url; return { ok: true, json: async () => ({ web: { results: [{ title: "A &amp; B", url: "https://example.com/a", description: "<strong>bold</strong> text" }, { title: "bad", url: "javascript:alert(1)" }] } }) }; };
  const z = Z.createZorple({ db, newsSearch: news, fetchImpl, now: () => clock });

  await t("without a key, Zorple shows news and says so", async () => {
    const r = await z.search("hello"); assert.equal(r.source, "news"); assert.match(r.notice, /news headlines/);
  });
  await t("with a key: Brave, strict safe search, clean text, web links only", async () => {
    process.env.BRAVE_SEARCH_API_KEY = "test"; process.env.ZORPLE_MONTHLY_SEARCHES = "2";
    const r = await z.search("  dirt   bikes ");
    assert.equal(r.source, "brave"); assert.match(seen, /safesearch=strict/); assert.equal(r.query, "dirt bikes");
    assert.deepEqual(r.results, [{ title: "A & B", link: "https://example.com/a", snippet: "bold text" }]);
    assert.equal(z.recall(r.id).q, "dirt bikes");
    clock += Z.KEEP_MS + 1; assert.equal(z.recall(r.id), null);
  });
  await t("past the monthly cap, no more paid searches", async () => {
    assert.equal((await z.search("two")).source, "brave");
    seen = ""; const r = await z.search("three");
    assert.equal(r.source, "news"); assert.equal(seen, ""); assert.match(r.notice, /this month/);
    assert.equal(await Z.takeMonthly(db, 0), false);
  });
  await t("an empty search is refused", async () => { await assert.rejects(() => z.search("   "), e => e.status === 400); });
  await t("Ezer filter: blocks, removes duplicates, limits one site and lifts trusted ones", async () => {
    const F = require(repo + "/lib/zorple-filter.js"), r = link => ({ title: link, link, snippet: "" });
    const out = F.filterResults([r("https://a.com/1"), r("https://www.a.com/1/?utm_source=x"), r("https://a.com/2"), r("https://a.com/3"), r("https://a.com/4"), r("https://bad.com/x"), r("https://sub.bad.com/y"), r("https://notbad.com/z"), r("https://en.wikipedia.org/wiki/B")], { env: { ZORPLE_BLOCK_SITES: "bad.com" } });
    assert.deepEqual(out.map(x => x.link).sort(), ["https://a.com/1", "https://a.com/2", "https://a.com/3", "https://en.wikipedia.org/wiki/B", "https://notbad.com/z"]);
    assert.equal(out.length, 5); assert.ok(out.findIndex(x => /wikipedia/.test(x.link)) < 4); assert.ok(out.find(x => /wikipedia/.test(x.link)).trusted);
    assert.equal(F.ownMatches("ask sam")[0].link, "/"); assert.deepEqual(F.ownMatches("free arcade games"), []); assert.deepEqual(F.ownMatches("bike chain"), []);
  });
  await t("free answers are capped per member and across the site", async () => {
    process.env.ZORPLE_ANSWERS_PER_DAY = "1"; process.env.ZORPLE_ANSWERS_PER_DAY_TOTAL = "2";
    assert.equal(await Z.takeAnswer(db, 1), ""); assert.match(await Z.takeAnswer(db, 1), /You've (?:had|used)/);
    assert.equal(await Z.takeAnswer(db, 2), ""); assert.match(await Z.takeAnswer(db, 3), /Zorple has used/);
    delete process.env.ZORPLE_ANSWERS_PER_DAY; delete process.env.ZORPLE_ANSWERS_PER_DAY_TOTAL;
    assert.match(Z.answerMessages("q", [{ title: "t", snippet: "s", link: "https://a.com" }])[0].content, /## Key points/);
  });
  await t("tabs only open signed links and public sites, and read pages as text", async () => {
    const P = require("../lib/zorple-page");
    const html = "<title>Chains</title><nav><p>menu menu</p></nav><article><h1>Chains</h1><p>" + "Oil the chain. ".repeat(60) + "</p><script>bad()</script></article>";
    const seen = [];
    const open = P.createPages({ check: async u => u, fetchPage: async u => { seen.push(u); return u.endsWith("/go") ? { status: 302, headers: { location: "/end" }, body: "" } : { status: 200, headers: { "x-frame-options": "DENY" }, body: html }; } });
    const link = "https://example.com/go";
    await assert.rejects(open(link, "wrong"), /can't open/);
    const page = await open(link, P.sign(link));
    assert.deepEqual(seen, [link, "https://example.com/end"]); assert.equal(page.framable, false); assert.equal(page.title, "Chains");
    assert.deepEqual(page.blocks.map(b => b.t), ["h", "p"]); assert.doesNotMatch(JSON.stringify(page.blocks), /bad|menu/);
    assert.equal(P.framable({}), true); assert.equal(P.framable({ "content-security-policy": "default-src *; frame-ancestors 'self'" }), false);
    for (const host of ["127.0.0.1", "localhost"]) await new Promise((ok, no) => P.publicLookup(host, {}, e => e ? ok() : no(new Error("allowed " + host))));
    const real = P.createPages({ fetchPage: async () => { throw new Error("should not fetch"); } });
    const inside = "https://127.0.0.1/"; assert.deepEqual((await real(inside, P.sign(inside))).blocks, []);
  });
  await t("reader view keeps pictures and headline links as plain data", async () => {
    const P = require("../lib/zorple-page");
    const story = '<article><a href="/news/1"><img src="data:image/gif;base64,x" srcset="/a-320.jpg 320w, /a-800.jpg 800w"><h2>Big story</h2></a><p>' + "Words. ".repeat(10) + "</p></article>";
    const out = P.readable("<title>News</title><main>" + story + story.replace("/news/1", "javascript:alert(1)").replace(/a-/g, "b-") + '<img width="20" src="/tiny.png"><p>' + "More words. ".repeat(40) + "</p></main>", "https://example.com/home");
    assert.deepEqual(out.blocks.filter(b => b.t === "img").map(b => b.src), ["https://example.com/a-800.jpg", "https://example.com/b-800.jpg"]);
    const heads = out.blocks.filter(b => b.t === "h");
    assert.equal(heads[0].href, "https://example.com/news/1"); assert.equal(heads[0].k, P.sign(heads[0].href)); assert.equal(heads[1].href, undefined);
  });
  await t("news, follow-ups and a member's own links and saved pages", async () => {
    process.env.BRAVE_SEARCH_API_KEY = "test"; delete process.env.ZORPLE_MONTHLY_SEARCHES;
    let asked = "";
    const brave = async url => { asked = url; return { ok: true, json: async () => ({ results: [{ title: "Rail news", url: "https://example.org/rail", description: "Trains.", age: "2 hours ago" }] }) }; };
    const found = await Z.createZorple({ db, newsSearch: news, fetchImpl: brave }).search("rail", "news");
    assert.match(asked, /\/news\/search\?.*safesearch=strict/); assert.equal(found.kind, "news"); assert.equal(found.results[0].age, "2 hours ago"); assert.deepEqual(found.own, []);
    const m = Z.followMessages("rail", found.results, [{ q: "rail", a: "x".repeat(5000) }], "when?");
    assert.match(m[1].content, /FOLLOW-UP QUESTION: when\?/); assert.ok(m[1].content.length < 2500);
    const L = require(repo + "/lib/zorple-library.js"), P = require(repo + "/lib/zorple-page.js");
    for (const bad of ["javascript:alert(1)", "data:text/html,x", "//evil.example", "/\\evil", "https://a:b@example.com/", "https:example.com"]) assert.equal(L.address(bad), "", bad);
    const link = "https://example.org/rail";
    await L.save(7, { url: link, title: "Rail", k: P.sign(link) });
    let v = await L.save(7, { url: "https://example.org/typed", title: "", k: "made-up" });
    assert.deepEqual(v.saved.map(x => !!x.k), [false, true]); assert.equal(v.saved[0].title, "example.org");
    await Promise.all([L.save(7, { url: "/games/" }), L.unsave(7, "https://example.org/typed")]);
    assert.deepEqual((await L.get(7)).saved.map(x => x.url), ["/games/", link]);
    v = await L.setLinks(7, [{ url: "https://sky.com", title: "Sky" }]); assert.equal(v.links[0].k, "");
    await assert.rejects(async () => L.setLinks(7, [{ url: "javascript:1" }]), /web address/);
    await assert.rejects(async () => L.setLinks(7, new Array(17).fill({ url: link })), /up to 16/);
    assert.equal((await L.setLinks(7, null)).links, null); assert.equal((await L.get(8)).saved.length, 0);
    await L.clear(7); assert.equal((await L.get(7)).saved.length, 0);
  });
  await t("instant answers: sums, units and money only when that's the whole search", async () => {
    const T = require(repo + "/lib/zorple-tools.js");
    assert.equal((await T.instant("2+2*10")).text, "2+2*10 = 22");
    assert.equal((await T.instant("what is 15% of 80?")).text, "15% of 80 = 12");
    assert.match((await T.instant("5 km to miles")).text, /^5 km = 3\.106/);
    const money = await T.instant("convert £50 to euros", { currency: async m => ({ found: true, source: "test", text: `${m.amount} ${m.from} ${m.to}` }) });
    assert.equal(money.text, "50 GBP EUR");
    assert.equal(await T.instant("£50 to euros", { currency: async () => { throw new Error("down"); } }), null);
    for (const q of ["chain repair", "formula 1 2025", "1999", "2026-12-05", "05/12/2026", "iphone 15 to 16", "trains from 5 to 6 in london", "covid-19", "9/11", "24/7", "2-1"]) assert.equal(await T.instant(q), null, q);
  });
  await t("videos and shopping come from Brave, shops first, prices only when stated", async () => {
    process.env.BRAVE_SEARCH_API_KEY = "test"; delete process.env.ZORPLE_MONTHLY_SEARCHES;
    let asked = [];
    const videosReply = { results: [{ title: "Fix a chain", url: "https://www.youtube.com/watch?v=1", description: "How to", age: "2 years ago", thumbnail: { src: "https://t.example/a.jpg" }, video: { duration: "05:12", creator: "Bike Shop" } }, { title: "No picture", url: "https://v.example/x" }] };
    const webReply = { web: { results: [{ title: "Blog about bikes", url: "https://blog.example.com/bikes", description: "Great bikes" }, { title: "Mountain bike", url: "https://www.argos.co.uk/bike", description: "Now only £249.99 delivered" }, { title: "Cheap bike", url: "https://random.example/b", description: "From £89 today" }] } };
    const brave = async url => { asked.push(url); return { ok: true, json: async () => (/videos/.test(url) ? videosReply : webReply) }; };
    const Zp = Z.createZorple({ db, newsSearch: news, fetchImpl: brave });
    const v = await Zp.search("bike chain", "videos");
    assert.match(asked[0], /\/videos\/search\?.*safesearch=strict/); assert.equal(v.kind, "videos"); assert.equal(v.results.length, 1);
    assert.deepEqual([v.results[0].duration, v.results[0].by, v.results[0].site], ["05:12", "Bike Shop", "youtube.com"]);
    const s = await Zp.search("mountain bike", "shopping");
    assert.match(asked[1], /web\/search\?.*country=GB.*buy%20price/); assert.deepEqual(s.results.map(r => r.title), ["Mountain bike", "Cheap bike"]);
    assert.deepEqual([s.results[0].price, s.results[0].shop, s.results[1].shop], ["£249.99", true, false]);
  });
  await t("filters, caching, duplicates, picture sizes and research", async () => {
    process.env.BRAVE_SEARCH_API_KEY = "test"; delete process.env.ZORPLE_MONTHLY_SEARCHES;
    const asked = [];
    const page = (u, t, d) => ({ title: t, url: u, description: d || "text" });
    const brave = async url => { asked.push(url); return { ok: true, json: async () => /images\//.test(url)
      ? { results: [{ title: "Bike", url: "https://a.example/b", thumbnail: { src: "https://t.example/1.jpg" }, properties: { width: 1920, height: 1080 } }] }
      : { web: { results: [page("https://www.a.example/x/", "Alpha story headline here"), page("https://a.example/x", "Alpha again"), page("https://b.example/y", "Beta"), page("https://c.example/z?utm=1", "Gamma")] } } }; };
    const Zp = Z.createZorple({ db, newsSearch: news, fetchImpl: brave, planQueries: async () => ["second angle", "third angle", "fourth"] });
    const f = await Zp.search("tides", "web", { uk: true, filters: { fresh: "week", region: "us", lang: "fr", junk: 1 } });
    assert.match(asked[0], /country=US/); assert.match(asked[0], /search_lang=fr/); assert.match(asked[0], /freshness=pw/);
    assert.deepEqual(f.results.map(r => r.title), ["Alpha story headline here", "Beta", "Gamma"], "www and trailing slash duplicates are dropped");
    const again = await Zp.search("Tides", "web", { uk: true, filters: { fresh: "week", region: "us", lang: "fr" } });
    assert.equal(asked.length, 1, "the same search is answered from memory"); assert.equal(again.results.length, 3);
    await Zp.search("tides", "web", { uk: true, filters: { fresh: "bogus", region: "mars" } });
    assert.ok(!/freshness|country=US|country=MARS/.test(asked[1]) && /country=GB/.test(asked[1]), "unknown filter values are ignored");
    const im = await Zp.search("bike", "images"); assert.equal(im.results[0].size, "1920×1080");
    const r = await Zp.search("is tea healthy", "research", { uk: true });
    assert.equal(r.kind, "research"); assert.deepEqual(r.steps, ["is tea healthy", "second angle", "third angle"]); assert.ok(r.id && Zp.recall(r.id).kind === "research");
    assert.equal(r.results[0].seen, 3, "a page found by every search ranks first");
    const msgs = Z.researchMessages(r.query, r.results, r.steps); assert.match(msgs[0].content, /never cite a number that isn't in the list/); assert.match(msgs[1].content, /\[1\] /);
    const none = await Z.createZorple({ db, newsSearch: news, fetchImpl: async () => ({ ok: false, status: 500 }) }).search("zzz qq", "research");
    assert.equal(none.id, null);
  });
  await t("a typo is reported and can be searched exactly", async () => {
    process.env.BRAVE_SEARCH_API_KEY = "test"; delete process.env.ZORPLE_MONTHLY_SEARCHES;
    const asked = [];
    const brave = async url => { asked.push(url); return { ok: true, json: async () => ({ query: { original: "recepie", altered: /spellcheck=0/.test(url) ? undefined : "recipe" }, web: { results: [{ title: "Pasta", url: "https://a.example/p", description: "d" }] } }) }; };
    const Zp = Z.createZorple({ db, newsSearch: news, fetchImpl: brave });
    const a = await Zp.search("recepie", "web"); assert.equal(a.corrected, "recipe");
    const b = await Zp.search("recepie", "web", { filters: { exact: "1" } }); assert.equal(b.corrected, ""); assert.match(asked[1], /spellcheck=0/);
    assert.equal((await Zp.search("recepie", "news")).corrected, "");
  });
  await t("Sam can search through Zorple with its own monthly allowance", async () => {
    process.env.BRAVE_SEARCH_API_KEY = "test"; delete process.env.ZORPLE_MONTHLY_SEARCHES; process.env.ZORPLE_SAM_MONTHLY = "2";
    const asked = [];
    const brave = async url => { asked.push(url); return { ok: true, json: async () => ({ web: { results: [{ title: "One", url: "https://a.example/1", description: "d1" }, { title: "Two", url: "https://b.example/2", description: "d2" }] } }) }; };
    const Zp = Z.createZorple({ db, newsSearch: news, fetchImpl: brave });
    const r = await Zp.forSam("sam question " + Date.now());
    assert.deepEqual(r.map(x => x.title), ["One", "Two"]); assert.deepEqual(Object.keys(r[0]).sort(), ["link", "snippet", "title"]);
    await Zp.forSam("another one " + Date.now());
    await assert.rejects(() => Zp.forSam("third " + Date.now()), /allowance for this month is used up/);
    const S = require(repo + "/lib/search.js"); S.useZorple(q => Zp.forSam(q));
    assert.ok(S.listProviders().some(p => p.id === "zorple" && p.available));
    delete process.env.ZORPLE_SAM_MONTHLY;
  });
  await t("pictures, UK first, hidden sites, settings and the weather", async () => {
    process.env.BRAVE_SEARCH_API_KEY = "test"; delete process.env.ZORPLE_MONTHLY_SEARCHES;
    let asked = "";
    const brave = async url => { asked = url; return { ok: true, json: async () => ({ results: [{ title: "Bike", url: "https://shop.example.com/b", thumbnail: { src: "https://imgs.example/t.jpg" } }, { title: "bad", url: "javascript:1", thumbnail: { src: "https://imgs.example/u.jpg" } }, { title: "Hidden", url: "https://www.hidden.org/x", thumbnail: { src: "https://imgs.example/v.jpg" } }] }) }; };
    const found = await Z.createZorple({ db, newsSearch: news, fetchImpl: brave }).search("bike", "images", { uk: true, hidden: ["hidden.org"] });
    assert.match(asked, /\/images\/search\?.*safesearch=strict&country=GB/); assert.deepEqual(found.results.map(r => r.title), ["Bike"]); assert.equal(found.id, null);
    const F = require(repo + "/lib/zorple-filter.js");
    assert.equal(F.filterResults([{ title: "a", link: "https://a.com/" }, { title: "b", link: "https://b.co.uk/" }], { uk: true })[0].title, "b");
    const L = require(repo + "/lib/zorple-library.js");
    let v = await L.setPrefs(9, { uk: true, hidden: ["https://www.Example.com/page", "example.com"], town: "<Elgin>" });
    assert.deepEqual(v.prefs, { uk: true, hidden: ["example.com"], town: "Elgin", answers: true, newTabs: false, kind: "web" });
    v = await L.setPrefs(9, { newTabs: true }); assert.equal(v.prefs.newTabs, true); v = await L.setPrefs(9, { newTabs: false });
    v = await L.setPrefs(9, { kind: "videos" }); assert.equal(v.prefs.kind, "videos"); await assert.rejects(() => L.setPrefs(9, { kind: "nope" })); v = await L.setPrefs(9, { kind: "web" });
    v = await L.setPrefs(9, { answers: false }); assert.equal(v.prefs.answers, false); v = await L.setPrefs(9, { answers: true });
    v = await L.setPrefs(9, { uk: false }); assert.deepEqual(v.prefs.hidden, ["example.com"]);
    await assert.rejects(async () => L.setPrefs(9, { hidden: ["not a site"] }), /website/);
    const T = require(repo + "/lib/zorple-tools.js");
    const fake = async url => ({ ok: true, json: async () => url.includes("postcodes.io") ? { result: [{ name_1: "Elgin", county_unitary: "Moray", local_type: "Town", latitude: 57.65, longitude: -3.31 }] } : { properties: { timeseries: [{ time: "2026-12-05T12:00:00Z", data: { instant: { details: { air_temperature: 5.6, wind_speed: 5 } }, next_1_hours: { summary: { symbol_code: "lightrainshowers_day" } } } }] } } });
    const w = await T.createWeather({ fetchImpl: fake })("Elgin");
    assert.equal(w.place, "Elgin"); assert.equal(w.temp, 6); assert.equal(w.words, "light rain showers"); assert.equal(w.wind, 11); assert.equal(w.days[0].day, "2026-12-05");
    assert.equal(T.pageText({ blocks: [{ t: "p", x: "one" }, { t: "img", x: "alt" }, { t: "h", x: "link", href: "https://x" }] }), "one");
  });
  await t("timer, world clock, dictionary, and live suggest", async () => {
    const T = require(repo + "/lib/zorple-tools.js");
    const tm = await T.instant("5 min timer");
    assert.equal(tm.kind, "Timer"); assert.equal(tm.seconds, 300);
    const clk = await T.instant("time in tokyo", { now: () => Date.UTC(2026, 11, 6, 10, 30) });
    assert.equal(clk.kind, "World clock"); assert.match(clk.text, /Tokyo:.*19:30/);
    const def = await T.instant("define serendipity", {
      fetchImpl: async () => ({ ok: true, json: async () => [{ word: "serendipity", phonetic: "/ˌsɛrənˈdɪpɪti/", meanings: [{ partOfSpeech: "noun", definitions: [{ definition: "Finding something good by chance." }] }] }] })
    });
    assert.equal(def.kind, "Dictionary"); assert.match(def.text, /serendipity.*Finding something good/i);
    const sug = T.createSuggest({ fetchImpl: async () => ({ ok: true, json: async () => ["pyth", ["Python", "Pythagoras"]] }) });
    assert.deepEqual(await sug("pyth"), ["Python", "Pythagoras"]);
  });
  done("zorple");
  process.exit(process.exitCode || 0);
})();
