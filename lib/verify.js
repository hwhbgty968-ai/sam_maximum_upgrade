// Honest answer checks that need no extra AI call. This does NOT judge whether an answer is true: it only reports
// what can be shown, namely whether the links in a web answer really came from the search results Sam was given.
const URL_RE = /https?:\/\/[^\s)\]>"'<]+/gi;
const clean = u => String(u).replace(/[.,;:!?]+$/, "");
const host = u => { try { return new URL(clean(u)).hostname.replace(/^www\./, "").toLowerCase(); } catch { return null; } };
const urls = t => [...new Set((String(t || "").match(URL_RE) || []).map(clean))];

// Returns null (nothing worth saying) or { status, label, detail, links, unmatched }.
function check({ answer, webContext = null, searched = false } = {}) {
  const links = urls(answer);
  if (searched && webContext != null) {
    if (!links.length) return { status: "no_links", label: "Searched, but no sources linked", detail: "Sam searched the web but didn't link where the facts came from. Treat the details as unchecked, or ask for sources.", links: 0, unmatched: [] };
    const got = urls(webContext), exact = new Set(got), hosts = new Set(got.map(host).filter(Boolean));
    const unmatched = links.filter(l => !exact.has(l) && !hosts.has(host(l)));
    if (!unmatched.length) return { status: "sourced", label: "Sources match the search", detail: `All ${links.length} link${links.length > 1 ? "s" : ""} came from the web results Sam was given. (That shows where it read it, not that every sentence is right.)`, links: links.length, unmatched: [] };
    return { status: "unmatched_links", label: "Some links weren't in the search", detail: `${unmatched.length} of ${links.length} link${links.length > 1 ? "s" : ""} did not appear in the search results, so Sam may have guessed them. Check before relying on them: ${unmatched.slice(0, 3).map(host).join(", ")}.`, links: links.length, unmatched };
  }
  if (links.length) return { status: "unchecked_links", label: "Links not checked", detail: "Sam didn't search the web for this answer, so any links come from memory and may be wrong or outdated.", links: links.length, unmatched: links };
  return null;
}
module.exports = { check, urls };
