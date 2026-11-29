// Web search via Google News RSS + DuckDuckGo fallback + article reading. No API key needed.
const cheerio = require("cheerio");

const DEFAULT_USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

async function searchGoogleNews(cleanQuery, originalQuery) {
  const url = "https://news.google.com/rss/search?q=" + encodeURIComponent(cleanQuery || originalQuery) + "&hl=en-GB&gl=GB&ceid=GB:en";
  const response = await fetch(url, {
    headers: {
      "User-Agent": DEFAULT_USER_AGENT,
      "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "en-US,en;q=0.9"
    },
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error(`Google News HTTP ${response.status}`);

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

async function searchDuckDuckGo(cleanQuery, originalQuery) {
  const url = "https://html.duckduckgo.com/html/?q=" + encodeURIComponent(cleanQuery || originalQuery);
  const response = await fetch(url, {
    headers: {
      "User-Agent": DEFAULT_USER_AGENT,
      "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "en-US,en;q=0.9"
    },
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error(`DuckDuckGo HTTP ${response.status}`);

  const $ = cheerio.load(await response.text());
  const results = [];
  $(".result").each((i, el) => {
    if (i >= 5) return false;
    const title = $(el).find(".result__title").text().trim();
    let link = $(el).find(".result__url").attr("href") || $(el).find(".result__title a").attr("href") || "";
    const snippet = $(el).find(".result__snippet").text().trim();
    if (title && link) {
      if (link.startsWith("//")) link = "https:" + link;
      if (link.includes("uddg=")) {
        try {
          const match = link.match(/uddg=([^&]+)/);
          if (match) link = decodeURIComponent(match[1]);
        } catch {}
      }
      results.push({ title, link, snippet });
    }
  });
  return results;
}

async function searchWeb(query) {
  const cleanQuery = query
    .split(/[.!?\n]/)[0]
    .replace(/^(please\s+)?(can you\s+)?(search|look up|find)\s+(the\s+)?(web\s+)?(for\s+)?/i, "")
    .replace(/^(the\s+)?(latest|recent|current|today'?s)\s+/i, "")
    .trim();

  try {
    const results = await searchGoogleNews(cleanQuery, query);
    if (results && results.length > 0) return results;
  } catch {
    // Fall back to DuckDuckGo search if Google News RSS fails or returns HTTP 503
  }

  try {
    const ddgResults = await searchDuckDuckGo(cleanQuery, query);
    if (ddgResults && ddgResults.length > 0) return ddgResults;
  } catch {
    // Fall back failed
  }

  throw new Error("Web search service is currently unavailable. Please try again shortly.");
}

async function readArticle(url) {
  try {
    const response = await fetch(url, {
      headers: { "User-Agent": DEFAULT_USER_AGENT },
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
async function buildWebContext(message) {
  try {
    const results = await searchWeb(message);
    const articles = await Promise.all(results.map(r => readArticle(r.link)));
    results.forEach((r, i) => { r.article = articles[i]; });
    if (!results.length) return { text: "No search results were found.", results };
    return {
      results,
      text: "LIVE SEARCH RESULTS:\n\n" + results.map((r, i) =>
        `${i + 1}. ${r.title}\nPublished: ${r.snippet}\nLink: ${r.link}\nArticle text: ${r.article || "Article could not be read."}`
      ).join("\n\n")
    };
  } catch (err) {
    return { text: "Web search unavailable: " + err.message, results: [] };
  }
}

module.exports = { searchWeb, readArticle, buildWebContext };
