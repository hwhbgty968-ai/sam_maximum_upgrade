// Web search via Google News RSS + article reading. No API key needed.
const cheerio = require("cheerio");

// ---- Selectable search engines ----
// Each choice calls that engine for real. Nothing is relabelled and a chosen engine never falls back to another.
// Google's and Bing's own search APIs are closed or retiring, so those (and DuckDuckGo) go through SerpApi;
// Google can also use Serper.
const PROVIDERS = {
  google: { label: "Google", keys: ["SERPER_API_KEY", "SERPAPI_API_KEY"] }, // + Google's own Gemini grounding, when EZER_GEMINI_SEARCH=on (see geminiSearch)
  bing: { label: "Microsoft Bing", keys: ["SERPAPI_API_KEY"] },
  duckduckgo: { label: "DuckDuckGo", keys: ["SERPAPI_API_KEY"] },
  brave: { label: "Brave Search", keys: ["BRAVE_SEARCH_API_KEY", "BRAVE_API_KEY"] },
  tavily: { label: "Tavily", keys: ["TAVILY_API_KEY"] },
  news: { label: "News (free)", keys: [] }
};
// Google search through Gemini's built-in "Grounding with Google Search". It uses the existing GEMINI_API_KEY but is
// billed by Google (paid tier: 5,000 free searches a month, then per 1,000), so it only switches on when you say so.
const geminiSearchOn = () => /^(on|1|true|yes)$/i.test(String(process.env.EZER_GEMINI_SEARCH || "")) && !!(process.env.GEMINI_API_KEY || "").trim();
const available = id => !!PROVIDERS[id] && (!PROVIDERS[id].keys.length || PROVIDERS[id].keys.some(k => process.env[k]) || (id === "google" && geminiSearchOn()));
const listProviders = () => Object.entries(PROVIDERS).map(([id, p]) => ({ id, label: p.label, available: available(id) }));
// Google is the default. Until its key is added, the default is the free news search, shown under its own name.
const defaultProvider = () => (available("google") ? "google" : "news");
const resolveProvider = id => (PROVIDERS[id] ? id : defaultProvider());

const tidy = list => (list || []).map(r => ({ title: r.title || "", link: r.link || "", snippet: r.snippet || "" }))
  .filter(r => r.title && /^https?:\/\//i.test(r.link)).filter((r, i, a) => a.findIndex(x => x.link === r.link) === i).slice(0, 5);

async function getJson(url, opts, label) {
  const res = await fetch(url, { ...opts, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(res.status === 429 ? `${label} rate limit reached.` : `${label} search failed (HTTP ${res.status}).`);
  return res.json();
}

async function searchWith(id, query) {
  const p = PROVIDERS[id];
  if (!p) throw new Error("Unknown search engine.");
  if (!available(id)) throw new Error(`${p.label} isn't connected on this server yet.`);
  const q = cleanUp(query);
  if (id === "news") return googleNews(q);
  if (id === "google" && !process.env.SERPER_API_KEY && geminiSearchOn()) return geminiSearch(q);
  if (id === "google" && process.env.SERPER_API_KEY) {
    const d = await getJson("https://google.serper.dev/search", { method: "POST", headers: { "Content-Type": "application/json", "X-API-KEY": process.env.SERPER_API_KEY }, body: JSON.stringify({ q, num: 5 }) }, p.label);
    return tidy(d.organic);
  }
  if ((id === "google" || id === "bing" || id === "duckduckgo") && !process.env.SERPAPI_API_KEY && id === "google" && geminiSearchOn()) return geminiSearch(q);
  if (id === "google" || id === "bing" || id === "duckduckgo") {
    const params = new URLSearchParams({ engine: id, q, api_key: process.env.SERPAPI_API_KEY });
    const d = await getJson("https://serpapi.com/search.json?" + params, {}, p.label);
    return tidy(d.organic_results);
  }
  if (id === "brave") {
    const d = await getJson("https://api.search.brave.com/res/v1/web/search?count=5&q=" + encodeURIComponent(q), { headers: { Accept: "application/json", "X-Subscription-Token": process.env.BRAVE_SEARCH_API_KEY || process.env.BRAVE_API_KEY } }, p.label);
    return tidy((d.web?.results || []).map(r => ({ title: r.title, link: r.url, snippet: r.description })));
  }
  const d = await getJson("https://api.tavily.com/search", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ api_key: process.env.TAVILY_API_KEY, query: q, max_results: 5, search_depth: "basic" }) }, p.label);
  return tidy((d.results || []).map(r => ({ title: r.title, link: r.url, snippet: r.content })));
}

async function geminiSearch(q) {
  const model = (process.env.EZER_GEMINI_SEARCH_MODEL || "gemini-3.5-flash").trim();
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST", signal: AbortSignal.timeout(30000),
    headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY.trim() },
    body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: q }] }], tools: [{ google_search: {} }] })
  });
  if (!r.ok) {
    const quota = r.status === 429 || r.status === 403;
    throw new Error(quota ? "Google search (via Gemini) has no quota on this key. Google search needs billing switched on at Google." : `Google search (via Gemini) failed (HTTP ${r.status}).`);
  }
  const j = await r.json().catch(() => ({}));
  const cand = j?.candidates?.[0];
  const said = (cand?.content?.parts || []).map(p => p.text || "").join("").replace(/\s+/g, " ").trim().slice(0, 700);
  const chunks = (cand?.groundingMetadata?.groundingChunks || []).map(c => c.web).filter(w => w?.uri);
  const out = tidy(chunks.map((w, i) => ({ title: w.title || "Google result", link: w.uri, snippet: i === 0 ? said : "" })));
  if (!out.length && said) return [];
  return out;
}

const cleanUp = query => String(query)
    .split(/[.!?\n]/)[0]
    .replace(/^(please\s+)?(can you\s+)?(search|look up|find)\s+(the\s+)?(web\s+)?(for\s+)?/i, "")
    .replace(/^(the\s+)?(latest|recent|current|today'?s)\s+/i, "")
    .trim() || String(query);

async function searchWeb(query) {
  const cleanQuery = cleanUp(query);

  const tavilyKey = process.env.TAVILY_API_KEY;
  const braveKey = process.env.BRAVE_SEARCH_API_KEY || process.env.BRAVE_API_KEY;

  if (tavilyKey) {
    try {
      const res = await fetch("https://api.tavily.com/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          api_key: tavilyKey,
          query: cleanQuery || query,
          max_results: 5,
          search_depth: "basic"
        }),
        signal: AbortSignal.timeout(15000)
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.results) && data.results.length > 0) {
          return data.results.slice(0, 5).map(r => ({
            title: r.title || "",
            link: r.url || "",
            snippet: r.content || r.snippet || ""
          })).filter(r => r.title && r.link);
        }
      }
    } catch (e) {
      console.warn("[search] Tavily search failed, falling back:", e.message);
    }
  }

  if (braveKey) {
    try {
      const res = await fetch("https://api.search.brave.com/res/v1/web/search?q=" + encodeURIComponent(cleanQuery || query) + "&count=5", {
        headers: {
          "Accept": "application/json",
          "X-Subscription-Token": braveKey
        },
        signal: AbortSignal.timeout(15000)
      });
      if (res.ok) {
        const data = await res.json();
        const results = data.web?.results;
        if (Array.isArray(results) && results.length > 0) {
          return results.slice(0, 5).map(r => ({
            title: r.title || "",
            link: r.url || "",
            snippet: r.description || ""
          })).filter(r => r.title && r.link);
        }
      }
    } catch (e) {
      console.warn("[search] Brave search failed, falling back:", e.message);
    }
  }

  return googleNews(cleanQuery || query);
}

async function googleNews(query) {
  const url = "https://news.google.com/rss/search?q=" + encodeURIComponent(query) + "&hl=en-GB&gl=GB&ceid=GB:en";
  const response = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0 SamAssistant/1.0" },
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error(`Google News search is temporarily unavailable (HTTP ${response.status}).`);

  const $ = cheerio.load(await response.text(), { xmlMode: true });
  const results = [];
  $("item").each((i, el) => {
    if (i >= 5) return false;
    const title = $(el).find("title").first().text().trim();
    const link = $(el).find("link").first().text().trim();
    const date = $(el).find("pubDate").first().text().trim();
    if (title && link) results.push({ title, link, snippet: date });
  });
  return results;
}

async function readArticle(url) {
  try {
    const response = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 SamAssistant/1.0" },
      redirect: "follow",
      signal: AbortSignal.timeout(12000)
    });
    if (!response.ok) return "";
    const $ = cheerio.load(await response.text());
    $("script, style, nav, footer, header, noscript, iframe").remove();
    const text = $("article").text().trim() || $("main").text().trim() || $("body").text().trim();
    return text.replace(/\s+/g, " ").slice(0, 7000);
  } catch {
    return "";
  }
}

// Search + read all articles in parallel. Returns a context block for the model.
async function buildWebContext(message, { provider } = {}) {
  const name = provider ? PROVIDERS[provider]?.label : null;
  try {
    const results = provider ? await searchWith(provider, message) : await searchWeb(message);
    const articles = await Promise.all(results.map(r => readArticle(r.link)));
    results.forEach((r, i) => { r.article = articles[i] || r.snippet; });
    if (!results.length) return { text: `No search results were found${name ? " by " + name : ""}.`, results, failed: true };
    return {
      results,
      text: `LIVE SEARCH RESULTS${name ? " (from " + name + ")" : ""}:\n\n` + results.map((r, i) =>
        `${i + 1}. ${r.title}\nPublished: ${r.snippet}\nLink: ${r.link}\nArticle text: ${r.article || "Article could not be read."}`
      ).join("\n\n")
    };
  } catch (err) {
    return { text: "Web search unavailable: " + err.message + " Tell the user the search failed; don't present remembered facts as search results.", results: [], failed: true, error: err.message };
  }
}

module.exports = { PROVIDERS, geminiSearchOn, available, listProviders, defaultProvider, resolveProvider, searchWith, searchWeb, readArticle, buildWebContext };
