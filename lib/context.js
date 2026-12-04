// Smarter context for Sam and Preview AI — all local, no extra AI calls, no extra cost.
//  * terms: keeps meaningful words AND key 2-3 char domain terms (SQL, API, C++, UK, CSS, JS, etc.)
//  * rankMemories: uses the saved notes that match the message, not just the newest 20
//  * condense: keeps the latest messages word for word, surfaces topic-relevant older turns even
//    beyond the 6,000-char cap, and trims oversized mid-chat pastes so history never blows out
//  * recall: when someone says "last time…", looks through their OTHER chats (same space only)
const STOP = new Set("about after again also been before being could does doing from have here into just like make more most much only other over some such than that their them then there these they this very what when where which while will with would your you the and for are but not can was were how why who our out any all has had its let get got".split(" "));
const SHORT_OK = new Set("sql api css c++ c# go js ts py php aws gcp uk us eu ai ml db ui ux ci cd dns ssh tls ssl csp jwt sat act pdf csv xml git npm cpu gpu ram led dna rna ph atp ks1 ks2 ks3 ks4 llm rag ocr sse ws".split(" "));

const terms = (text, max = 8) => {
  const seen = new Set();
  for (const w of String(text || "").toLowerCase().match(/[a-z0-9£$][a-z0-9'£$.+#-]{1,}/g) || []) {
    const t = w.replace(/^['.-]+|['.-]+$/g, "");
    if (!t || STOP.has(t)) continue;
    if (t.length >= 4 || SHORT_OK.has(t)) seen.add(t);
  }
  return [...seen].sort((a, b) => b.length - a.length).slice(0, max);
};

// Escape term for whole-word matching on short tokens so "ai" doesn't match "said" or "uk" match "duke".
const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function matchesTerm(lowerText, term) {
  if (term.length >= 4) return lowerText.includes(term);
  if (/[+#]/.test(term)) return lowerText.includes(term);
  return new RegExp(`(?:^|[^a-z0-9])${escRe(term)}(?:$|[^a-z0-9])`).test(lowerText);
}

// rows: newest first ({content}). Up to `n` notes: matching ones first, then the newest.
function rankMemories(rows, message, n = 20) {
  const q = terms(message, 12);
  const scored = rows.map((r, i) => {
    const c = String(r.content || "").toLowerCase();
    return { r, i, s: q.reduce((a, t) => a + (matchesTerm(c, t) ? 1 : 0), 0) };
  });
  const hits = scored.filter(x => x.s > 0).sort((a, b) => b.s - a.s || a.i - b.i).slice(0, Math.ceil(n * 0.6));
  const used = new Set(hits.map(x => x.i));
  const rest = scored.filter(x => !used.has(x.i)).slice(0, n - hits.length);
  return [...hits, ...rest].sort((a, b) => a.i - b.i).map(x => x.r);
}

function trimLongRecent(rows, maxPerMsg = 12000) {
  return rows.map((m, idx) => {
    const c = String(m.content || "");
    if (idx >= rows.length - 2 || c.length <= maxPerMsg) return m;
    const head = Math.floor(maxPerMsg * 0.6), tail = Math.floor(maxPerMsg * 0.35);
    return { ...m, content: c.slice(0, head) + "\n…[earlier long message trimmed]…\n" + c.slice(-tail) };
  });
}

// rows: oldest first ({role, content}). Returns { recent, earlier } — earlier is a short text note or "".
// When opts.message is passed, topic-relevant older turns are prioritised so facts from deep in long chats survive.
function condense(rows, keep = 24, per = 240, opts = {}) {
  if (rows.length <= keep) return { recent: trimLongRecent(rows), earlier: "" };
  const old = rows.slice(0, rows.length - keep);
  const formatLine = m => `- ${m.role === "assistant" ? "Sam" : "User"}: ${String(m.content || "").replace(/\s+/g, " ").slice(0, per)}${String(m.content || "").length > per ? "…" : ""}`;
  const lines = old.map(formatLine);
  const budget = 6000;
  const totalLen = lines.reduce((a, l) => a + l.length + 1, 0);

  let earlier = "";
  if (totalLen <= budget) {
    earlier = lines.join("\n");
  } else {
    const q = opts?.message ? terms(opts.message, 10) : [];
    const chosen = new Set();
    let used = 0;
    const tryAdd = idx => {
      if (chosen.has(idx) || idx < 0 || idx >= lines.length) return false;
      const cost = lines[idx].length + 1;
      if (used + cost > budget) return false;
      chosen.add(idx);
      used += cost;
      return true;
    };
    // 1) Topic-relevant older turns (if message given)
    if (q.length) {
      const scored = old.map((m, idx) => {
        const c = String(m.content || "").toLowerCase();
        return { idx, s: q.reduce((a, t) => a + (matchesTerm(c, t) ? 1 : 0), 0) };
      }).filter(x => x.s > 0).sort((a, b) => b.s - a.s || b.idx - a.idx);
      for (const x of scored.slice(0, 12)) tryAdd(x.idx);
    }
    // 2) Opening turns (often set the goal/context) then fill chronologically from oldest
    for (let i = 0; i < lines.length; i++) tryAdd(i);
    const ordered = [...chosen].sort((a, b) => a - b).map(i => lines[i]);
    const omitted = lines.length - ordered.length;
    earlier = ordered.join("\n") + (omitted > 0 ? `\n(…${omitted} more earlier messages not shown)` : "");
  }
  return { recent: trimLongRecent(rows.slice(-keep)), earlier };
}

const RECALL_CUE = /\b(last time|earlier|before|we (talked|discussed|spoke|did|decided)|remember (when|that|what)|you (said|told|suggested|recommended|mentioned)|i (said|told you|mentioned)|previous(ly)?|other (chat|conversation)|another (chat|conversation)|yesterday|last (week|month|night)|a while ago|again)\b/i;
const wantsRecall = message => RECALL_CUE.test(String(message || "")) && terms(message).length > 0;

// "Remember that I'm vegetarian": an explicit request to keep something. Returns the note text, or null.
// Local rules only (no AI call). Refuses anything that looks like a card/account number.
const REMEMBER = /^\s*(?:(?:hey |ok |okay )?sam[,:]?\s*)?(?:please\s+)?(?:remember|note|keep in mind|don'?t forget)(?:\s+that|\s*:)?\s+(.{4,400}?)\s*$/is;
function extractRemember(message) {
  const line = String(message || "").split(/\n/)[0];
  const m = line.match(REMEMBER);
  if (!m) return null;
  let note = m[1].replace(/\s+/g, " ").replace(/[.!\s]+$/, "").trim();
  if (note.length < 4 || /\?$/.test(note) || /\b(?:\d[ -]?){13,19}\b/.test(note) || /^(when|what|how|why|who|where|if)\b/i.test(note)) return null;
  return note.charAt(0).toUpperCase() + note.slice(1);
}

module.exports = { extractRemember, terms, rankMemories, condense, wantsRecall, RECALL_CUE };
