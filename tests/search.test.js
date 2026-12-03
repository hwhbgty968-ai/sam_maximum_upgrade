const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("sch");
const search = require(repo + "/lib/search.js");

(async () => {
  await t("searchWeb uses Tavily API when TAVILY_API_KEY is present", async () => {
    process.env.TAVILY_API_KEY = "test_tavily_key";
    const origFetch = global.fetch;
    global.fetch = async (url, opts) => {
      if (url === "https://api.tavily.com/search") {
        const body = JSON.parse(opts.body);
        assert.equal(body.api_key, "test_tavily_key");
        assert.equal(body.query, "quantum computing");
        return {
          ok: true,
          json: async () => ({
            results: [
              { title: "Tavily Quantum Result", url: "https://example.com/quantum", content: "Quantum computing breakdown" }
            ]
          })
        };
      }
      return origFetch(url, opts);
    };

    try {
      const res = await search.searchWeb("quantum computing");
      assert.equal(res.length, 1);
      assert.equal(res[0].title, "Tavily Quantum Result");
      assert.equal(res[0].link, "https://example.com/quantum");
    } finally {
      global.fetch = origFetch;
      delete process.env.TAVILY_API_KEY;
    }
  });

  await t("searchWeb uses Brave API when BRAVE_SEARCH_API_KEY is present", async () => {
    process.env.BRAVE_SEARCH_API_KEY = "test_brave_key";
    const origFetch = global.fetch;
    global.fetch = async (url, opts) => {
      if (url.includes("api.search.brave.com")) {
        assert.equal(opts.headers["X-Subscription-Token"], "test_brave_key");
        return {
          ok: true,
          json: async () => ({
            web: {
              results: [
                { title: "Brave AI Result", url: "https://example.com/brave", description: "Brave search result description" }
              ]
            }
          })
        };
      }
      return origFetch(url, opts);
    };

    try {
      const res = await search.searchWeb("AI developments");
      assert.equal(res.length, 1);
      assert.equal(res[0].title, "Brave AI Result");
      assert.equal(res[0].link, "https://example.com/brave");
    } finally {
      global.fetch = origFetch;
      delete process.env.BRAVE_SEARCH_API_KEY;
    }
  });

  await t("buildWebContext uses snippet fallback when article reading returns empty", async () => {
    process.env.TAVILY_API_KEY = "test_tavily_key";
    const origFetch = global.fetch;
    global.fetch = async (url, opts) => {
      if (url === "https://api.tavily.com/search") {
        return {
          ok: true,
          json: async () => ({
            results: [
              { title: "Snippet Only", url: "https://example.com/snippet", content: "This is a rich snippet from Tavily." }
            ]
          })
        };
      }
      return { ok: false };
    };

    try {
      const context = await search.buildWebContext("test query");
      assert.ok(context.text.includes("This is a rich snippet from Tavily."));
    } finally {
      global.fetch = origFetch;
      delete process.env.TAVILY_API_KEY;
    }
  });

  await t("each engine calls its own service; unconnected ones are refused, never swapped", async () => {
    const keys = ["SERPAPI_API_KEY", "SERPER_API_KEY", "BRAVE_SEARCH_API_KEY", "BRAVE_API_KEY", "TAVILY_API_KEY"], saved = keys.map(k => process.env[k]);
    keys.forEach(k => delete process.env[k]);
    const origFetch = global.fetch, urls = [];
    try {
      assert.equal(search.defaultProvider(), "news");
      await assert.rejects(search.searchWith("bing", "cats"), /isn't connected/);
      process.env.SERPAPI_API_KEY = "k";
      assert.equal(search.defaultProvider(), "google");
      global.fetch = async url => { urls.push(String(url)); return { ok: true, json: async () => ({ organic_results: [{ title: "A", link: "https://a.example" }, { title: "dup", link: "https://a.example" }, { title: "bad", link: "javascript:x" }] }) }; };
      for (const id of ["google", "bing", "duckduckgo"]) assert.equal((await search.searchWith(id, "cats")).length, 1);
      assert.deepEqual(urls.map(u => new URL(u).searchParams.get("engine")), ["google", "bing", "duckduckgo"]);
      global.fetch = async () => ({ ok: false, status: 429 });
      const c = await search.buildWebContext("cats", { provider: "bing" });
      assert.ok(c.failed); assert.match(c.text, /rate limit/);
    } finally { global.fetch = origFetch; keys.forEach((k, i) => saved[i] === undefined ? delete process.env[k] : process.env[k] = saved[i]); }
  });
  done("search.js");
})();
