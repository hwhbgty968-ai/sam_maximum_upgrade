// Ezer v1 looks things up before answering factual questions: Wikipedia (several articles at once) and, when the question is
// about something current, Sam's free web search. Small open models forget facts, so this is what makes their answers detailed
// and checkable. Costs no credits. Only used for Ezer v1; respects the Search switch and Private Mode (see server.js).
const UA = "EzerBot/1.0 (https://ezer.uk; contact via site) research";
const CURRENT = /\b(latest|news|today|tonight|yesterday|this (week|month|year)|right now|current(ly)?|recent(ly)?|price of|score|results?|released?|20(2[4-9]|3\d)|who won|stock|weather|forecast|still (alive|open|available|running|a thing)|how much (does|is|are)|cost of|release date|latest version|new(est)? (version|model|iphone|android|game|film|movie|season)|(who|what) is the (current |new |present )?(president|prime minister|pm|ceo|king|queen|champion|leader|governor|mayor|manager|captain|owner|chancellor)|(is|are) (there )?(a |an |any )?(strike|outage|election|recall)|opening (hours|times)|(on|showing) (now|at the cinema)|standings?|fixtures?|transfer news|exchange rate|bitcoin|crypto)\b/i;
const DEEP_WEB = /\b(compare|versus|\bvs\.?\b|best|top \d+|benchmark|review|guide|how much|worth|valuation|alternative|roadmap|market|competitor|trend|update)\b/i;
const QUESTION = /^(who|what|when|where|why|how|which|whose|is|are|was|were|did|does|do|can|could|tell me|explain|describe|define|compare|list|give me|summari[sz]e|history of|difference between|what's|who's)\b|\?\s*$/i;
const NOT_FACTUAL = /(```|\bwrite (me )?(a|an|the)\b|\b(poem|story|essay|email|letter|speech|rewrite|rephrase|proofread|translate|joke|roleplay|pretend)\b|\bmy (code|file|document|homework|essay|cv|resume)\b|^(hi|hey|hello|thanks|thank you|ok|okay|yes|no|lol)\b)/i;

const topic = q => String(q || "").replace(/[?!.]+$/g, "").replace(/^(please\s+)?(can you\s+|could you\s+)?(tell me|explain|describe|define|give me|summari[sz]e)\s+(about\s+|to me\s+)?/i, "")
  .replace(/^(who|what|when|where|why|how)\s+(is|are|was|were|did|does|do|to|can|could)\s+(the\s+|a\s+|an\s+)?/i, "").replace(/^(what's|who's)\s+/i, "").trim().slice(0, 120);

// Is this a question where looking things up would help? (Not code, not creative writing, not small talk.)
function wantsKnowledge(message) {
  const q = String(message || "").trim();
  if (q.length < 12 || q.length > 600) return false;
  if (NOT_FACTUAL.test(q)) return false;
  return QUESTION.test(q);
}
const wantsFresh = (message, deep = false) => CURRENT.test(String(message || "")) || (deep && DEEP_WEB.test(String(message || "")));

async function getJSON(url, fetchImpl, ms = 8000) {
  const r = await fetchImpl(url, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.json();
}

// Up to 3 best-matching Wikipedia articles with the start of each one (plain text), in one request.
async function wikipedia(query, { fetchImpl = globalThis.fetch, max = 3, chars = 1800 } = {}) {
  const t = topic(query);
  if (!t) return [];
  const url = "https://en.wikipedia.org/w/api.php?action=query&format=json&redirects=1&generator=search&gsrlimit=" + max +
    "&gsrsearch=" + encodeURIComponent(t) + "&prop=extracts%7Cinfo&exintro=1&explaintext=1&exchars=" + chars + "&inprop=url";
  const j = await getJSON(url, fetchImpl);
  return Object.values(j?.query?.pages || {}).sort((a, b) => (a.index || 99) - (b.index || 99))
    .filter(p => p.extract && p.extract.trim().length > 40 && !/may refer to:?$/i.test(p.extract.trim().slice(0, 200)))
    .slice(0, max).map(p => ({ title: p.title, link: p.fullurl || "https://en.wikipedia.org/wiki/" + encodeURIComponent(String(p.title).replace(/ /g, "_")), text: p.extract.replace(/\s+/g, " ").trim() }));
}

// -> { text, results, sources } or null when nothing useful was found. `webSearch(q)` is Sam's free chain (search.buildWebContext).
// When deep=true (Ezer Ultra), fetches richer Wikipedia coverage (up to 5 articles x 2600 chars) and broadens live web lookup.
// The answer never waits long for background reading: if Wikipedia or the web is slow, Sam answers without it
// instead of making every reply wait (each lookup used to be allowed up to 8 seconds before the model even started).
function within(promise, ms, fallback) {
  let timer; const slow = new Promise(res => { timer = setTimeout(() => res(fallback), ms); });
  return Promise.race([promise, slow]).finally(() => clearTimeout(timer));
}
const gather = (message, opts = {}) => within(gatherAll(message, opts), opts.maxMs ?? (opts.deep ? 12000 : 4000), null);
async function gatherAll(message, { fetchImpl = globalThis.fetch, webSearch, deep = false } = {}) {
  const [wiki, web] = await Promise.all([
    wikipedia(message, { fetchImpl, max: deep ? 5 : 3, chars: deep ? 2600 : 1800 }).catch(() => []),
    wantsFresh(message, deep) && webSearch ? webSearch(message).catch(() => null) : Promise.resolve(null)
  ]);
  const webOk = web && !web.failed && (web.results || []).length;
  if (!wiki.length && !webOk) return null;
  const parts = [];
  if (wiki.length) parts.push("WIKIPEDIA:\n\n" + wiki.map((w, i) => `${i + 1}. ${w.title}\nLink: ${w.link}\nArticle text: ${w.text}`).join("\n\n"));
  if (webOk) parts.push("WEB (recent):\n\n" + web.text.replace(/^LIVE SEARCH RESULTS[^\n]*\n\n/, ""));
  const sources = [...wiki.map(w => ({ title: w.title, link: w.link })), ...(webOk ? web.results.map(r => ({ title: r.title, link: r.link })) : [])];
  return {
    results: sources,
    sources,
    text: "LIVE SEARCH RESULTS (from Wikipedia" + (webOk ? " and the web" : "") + "). Use these to give a detailed, accurate answer in your own words. " +
      "Only state facts that the sources support or that you are certain of; say when the sources don't cover something. " +
      "Add markdown links to the sources you used. Wikipedia text is CC BY-SA 4.0.\n\n" + parts.join("\n\n")
  };
}

// Adds Wikipedia background to a free web search (which often only gets headlines), or stands in when it failed.
async function addBackground(message, found, { fetchImpl = globalThis.fetch, maxMs = 3000 } = {}) {
  if (!wantsKnowledge(message)) return found;
  const wiki = await within(wikipedia(message, { fetchImpl }).catch(() => []), maxMs, []);
  if (!wiki.length) return found;
  const text = "WIKIPEDIA (background; add markdown links to what you use):\n\n" + wiki.map((w, i) => `${i + 1}. ${w.title}\nLink: ${w.link}\nArticle text: ${w.text}`).join("\n\n");
  const links = wiki.map(w => ({ title: w.title, link: w.link }));
  if (found.failed) return { text: "LIVE SEARCH RESULTS: the web search failed, so only Wikipedia was read. Say so if the question needs recent news.\n\n" + text, results: links };
  return { ...found, text: found.text + "\n\n" + text, results: [...(found.results || []), ...links] };
}

// Questions asked from the screen overlay that are about what is ON the screen ("what is the answer", "solve this", "explain this error",
// "next question") must go to the screen, never to a Wikipedia/web lookup for the words themselves.
const SCREEN_Q = /\b(this|that|these|those|here|above|below|on (my |the )?screen|my screen|the (answer|question|problem|error|page|code|text|image|picture|chart|table|email|message|form|task|exercise|quiz)|next (one|question|problem)|solve|work (it|this) out|answer (it|this|that|them)|what('?s| is| are) (the )?(answer|solution|result|mistake|issue|wrong)|help me with (it|this)|fix (it|this)|read (it|this)|translate (it|this)|summari[sz]e (it|this)|what am i looking at)\b/i;
const isScreenQuestion = (text) => { const t = String(text || "").trim(); return !!t && (SCREEN_Q.test(t) || t.split(/\s+/).length <= 2); };

module.exports = { isScreenQuestion, addBackground, wantsKnowledge, wantsFresh, topic, wikipedia, gather };
