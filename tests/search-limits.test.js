// Google search via Gemini (opt-in) + per-plan daily search limits that fall back to free News instead of stopping.
const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("searchlim");
const { db, init } = require(repo + "/lib/db.js");
const C = require(repo + "/lib/credits.js"), L = require(repo + "/lib/limits.js"), S = require(repo + "/lib/search.js"), M = require(repo + "/lib/search-meter.js");
(async () => {
  await init();
  const mk = (n, plan, role = "user") => db.insert("INSERT INTO users(username,password_hash,plan,role) VALUES(?,?,?,?)", n, "h", plan, role);
  const free = await mk("sfree", "free"), prem = await mk("sprem", "premium"), adm = await mk("sadmin", "free", "admin");
  for (const k of ["SERPER_API_KEY", "SERPAPI_API_KEY", "TAVILY_API_KEY", "BRAVE_SEARCH_API_KEY", "BRAVE_API_KEY", "EZER_GEMINI_SEARCH", "GEMINI_API_KEY"]) delete process.env[k];

  await t("Gemini key alone does NOT switch Google search on (it costs money; opt-in only)", async () => {
    process.env.GEMINI_API_KEY = "gem-test-key-123456";
    assert.equal(S.available("google"), false); assert.equal(S.defaultProvider(), "news");
    process.env.EZER_GEMINI_SEARCH = "on";
    assert.equal(S.available("google"), true); assert.equal(S.defaultProvider(), "google");
  });
  await t("Google via Gemini grounding returns real links; the key never appears in errors", async () => {
    const real = global.fetch; let seen;
    global.fetch = async (url, o) => { seen = { url: String(url), body: JSON.parse(o.body), key: o.headers["x-goog-api-key"] };
      return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: "Sam is an AI. " }, { text: "More." }] }, groundingMetadata: { groundingChunks: [{ web: { uri: "https://example.com/a", title: "example.com" } }, { web: { uri: "https://example.org/b", title: "example.org" } }, { web: { uri: "not a link" } }] } }] }) }; };
    try {
      const r = await S.searchWith("google", "what is sam");
      assert.deepEqual(r.map(x => x.link), ["https://example.com/a", "https://example.org/b"]); assert.match(r[0].snippet, /Sam is an AI\. More\./); assert.equal(r[1].snippet, "");
      assert.ok(seen.body.tools[0].google_search && /gemini-3\.5-flash:generateContent/.test(seen.url)); assert.equal(seen.key, "gem-test-key-123456");
      global.fetch = async () => ({ ok: false, status: 429, json: async () => ({}) });
      await assert.rejects(() => S.searchWith("google", "x"), e => /no quota.*billing/i.test(e.message) && !/gem-test-key/.test(e.message));
      global.fetch = async () => ({ ok: false, status: 500, json: async () => ({}) });
      await assert.rejects(() => S.searchWith("google", "x"), /HTTP 500/);
    } finally { global.fetch = real; }
  });
  await t("Serper still wins over Gemini when both are set", async () => {
    process.env.SERPER_API_KEY = "serper-test-key-1"; const real = global.fetch; let url;
    global.fetch = async u => { url = String(u); return { ok: true, status: 200, json: async () => ({ organic: [{ title: "T", link: "https://e.com/x", snippet: "s" }] }) }; };
    try { const r = await S.searchWith("google", "q"); assert.match(url, /serper\.dev/); assert.equal(r[0].link, "https://e.com/x"); } finally { global.fetch = real; delete process.env.SERPER_API_KEY; }
  });

  await t("plans get a daily search allowance: Free 5 < Premium 30 < Max 100, admins unlimited", async () => {
    const cfg = await C.config(); const lim = async id => L.limitFor(cfg, await C.planOf(id, cfg), "search");
    assert.equal(await lim(free), 5); assert.equal(await lim(prem), 30); assert.equal(await lim(adm), null);
    assert.equal(L.DEFAULT_LIMITS.max.search, 100);
  });
  await t("paid engine: uses are counted; past the limit Sam falls back to News (not an error); failures refund", async () => {
    const eng = "tavily", st = { searchProvider: "tavily" };
    for (let i = 0; i < 5; i++) { const m = await M.meteredSearch(free, eng, st); assert.equal(m.provider, "tavily"); assert.equal(m.capped, false); }
    const over = await M.meteredSearch(free, eng, st);
    assert.equal(over.provider, "news"); assert.equal(over.capped, true); assert.match(over.message, /used today's 5 searches/);
    // a different user is unaffected; refunds work
    const m1 = await M.meteredSearch(prem, eng, st); assert.equal(m1.provider, "tavily"); assert.equal(await L.usedToday(prem, "search"), 1);
    await m1.release(); assert.equal(await L.usedToday(prem, "search"), 0);
  });
  await t("free News search and the default chain are never metered; admins are unlimited", async () => {
    for (let i = 0; i < 8; i++) { const m = await M.meteredSearch(free, "news", { searchProvider: "news" }); assert.equal(m.provider, "news"); assert.equal(m.capped, false); }
    const d = await M.meteredSearch(free, "news", { searchProvider: "" }); assert.equal(d.provider, undefined);
    for (let i = 0; i < 40; i++) assert.equal((await M.meteredSearch(adm, "google", { searchProvider: "google" })).provider, "google");
  });
  await t("limits are admin-editable: search is part of the validated limits table", async () => {
    const v = L.validateLimits({ free: { search: 7 } }); assert.equal(v.free.search, 7); assert.equal(v.max.search, 100);
    assert.throws(() => L.validateLimits({ free: { search: -1 } }));
  });
  done();
})();
