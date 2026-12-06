// The Ezer filter for Zorple: plain code (no AI, no credits) that tidies and reorders search results.
// Site lists can be extended without code: ZORPLE_BLOCK_SITES and ZORPLE_TRUSTED_SITES (comma-separated domains).
const config = require("./zorple-config");
const TRUSTED = ["wikipedia.org", "bbc.co.uk", "bbc.com", "nhs.uk", "gov.uk", "britannica.com"];
const PER_SITE = 3, LIFT = 3.5; // at most 3 results from one site; a trusted site moves up about 3 places

const list = v => String(v || "").split(",").map(s => s.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "")).filter(Boolean);
const hostOf = link => { try { return new URL(link).hostname.toLowerCase().replace(/^www\./, "").replace(/\.$/, ""); } catch { return ""; } };
const on = (host, sites) => sites.some(s => host === s || host.endsWith("." + s));

// The same page with tracking tags, "www." or a trailing slash counts once.
function pageKey(link) {
  try {
    const u = new URL(link);
    for (const k of [...u.searchParams.keys()]) if (/^(utm_|fbclid$|gclid$)/i.test(k)) u.searchParams.delete(k);
    return hostOf(link) + u.pathname.replace(/\/+$/, "") + u.search;
  } catch { return link; }
}

function filterResults(results, { perSite = PER_SITE, max = 10, hidden = [], uk = false, env = process.env } = {}) {
  const own = config.sites(); // added on the admin dashboard
  const blocked = [...list(env.ZORPLE_BLOCK_SITES), ...own.blocked, ...hidden], trusted = [...TRUSTED, ...list(env.ZORPLE_TRUSTED_SITES), ...own.trusted];
  const seen = new Set(), count = new Map();
  return results.map((r, i) => {
    const host = hostOf(r.link), isTrusted = on(host, trusted);
    const lift = (isTrusted ? LIFT : 0) + (uk && host.endsWith(".uk") ? 2 : 0);
    return { r: isTrusted ? { ...r, trusted: true } : r, host, rank: i - lift };
  })
    .filter(x => x.host && !on(x.host, blocked))
    .sort((a, b) => a.rank - b.rank)
    .filter(x => {
      const key = pageKey(x.r.link), n = count.get(x.host) || 0;
      if (seen.has(key) || n >= perSite) return false;
      seen.add(key); count.set(x.host, n + 1); return true;
    })
    .slice(0, max).map(x => x.r);
}

// Zorple's and Ezer's own pages, shown separately (and labelled) when the search asks for them.
const G = "https://sites.google.com/view/zorple-hub/";
const OWN = [
  { title: "Ezer AI", link: "/", snippet: "Ask Sam, the assistant inside Ezer.", words: /\b(ezer|ask sam|ai assistant|ai chat)\b/i },
  { title: "Zorple Community Creations", link: G + "community-creations", snippet: "See what people have made.", words: /\b(zorple|creations?|community projects?)\b/i },
  { title: "Submit your creation to Zorple", link: G + "submit-your-creation", snippet: "Show off your own project.", words: /\b(zorple|submit (my |a |your )?(creation|project|game))\b/i }
];
const ownMatches = q => OWN.filter(p => p.words.test(q)).slice(0, 3).map(({ words, ...p }) => p);

module.exports = { filterResults, ownMatches, hostOf, pageKey, TRUSTED };
