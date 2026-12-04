// Smarter context for Sam and Preview AI — all local, no extra AI calls, no extra cost.
//  * rankMemories: use the saved notes that match the message, not just the newest 20
//  * condense: long chats keep the latest messages word for word and the older ones shortened
//  * recall: when someone says "last time…", look through their OTHER chats (same space only)
const STOP = new Set("about after again also been before being could does doing from have here into just like make more most much only other over some such than that their them then there these they this very what when where which while will with would your you the and for are but not can was were how why who our out any all has had its let get got".split(" "));
const SHORT_TERMS = new Set("ai uk us eu js ts py go db ui ux os ip id hr pr cv qa ml dl nn vr ar 3d 2d sql api css dom svg pdf csv xml ssh tls ssl dns tcp udp jwt aws gcp npm git cli ide sdk orm ram cpu gpu ssd ios mac c++ c# f# php lua zig nix vim vue tax vat nhs bbc fps rpg seo roi kpi mrr arr b2b b2c age sat act phd bsc msc".split(" "));
const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const matchTerm = (text, term) => term.length >= 4
  ? text.includes(term)
  : new RegExp(`(?:^|[^a-z0-9])${escRe(term)}(?:$|[^a-z0-9])`).test(text);
const terms = (text, max = 8) => {
  const seen = new Set();
  for (const w of String(text || "").toLowerCase().match(/c\+\+|[cf]#|[a-z0-9£$][a-z0-9'£$.-]{1,}/g) || []) {
    const t = w.replace(/^['.-]+|['.-]+$/g, "");
    if (!STOP.has(t) && (t.length >= 4 || SHORT_TERMS.has(t))) seen.add(t);
  }
  return [...seen].sort((a, b) => b.length - a.length).slice(0, max);
};

// rows: newest first ({content}). Up to `n` notes: matching ones first, then the newest.
function rankMemories(rows, message, n = 20) {
  const q = terms(message, 12);
  const scored = rows.map((r, i) => {
    const c = String(r.content || "").toLowerCase();
    return { r, i, s: q.reduce((a, t) => a + (matchTerm(c, t) ? 1 : 0), 0) };
  });
  const hits = scored.filter(x => x.s > 0).sort((a, b) => b.s - a.s || a.i - b.i).slice(0, Math.ceil(n * 0.6));
  const used = new Set(hits.map(x => x.i));
  const rest = scored.filter(x => !used.has(x.i)).slice(0, n - hits.length);
  return [...hits, ...rest].sort((a, b) => a.i - b.i).map(x => x.r);
}

// rows: oldest first ({role, content}). Returns { recent, earlier } — earlier is a short text note or "".
function condense(rows, keep = 24, per = 240) {
  if (rows.length <= keep) return { recent: rows, earlier: "" };
  const old = rows.slice(0, rows.length - keep);
  const lines = old.map(m => `- ${m.role === "assistant" ? "Sam" : "User"}: ${String(m.content || "").replace(/\s+/g, " ").slice(0, per)}${String(m.content || "").length > per ? "…" : ""}`);
  // Keep the opening message (usually the goal), then as many of the NEWEST older messages as fit: they matter
  // most, and filling from the start used to drop exactly the part just before the full messages.
  const kept = []; let used = lines[0].length;
  for (let i = lines.length - 1; i > 0 && used + lines[i].length <= 6000; i--) { kept.unshift(lines[i]); used += lines[i].length; }
  const skipped = lines.length - 1 - kept.length;
  const earlier = [lines[0], ...(skipped ? [`(…${skipped} messages not shown…)`] : []), ...kept].join("\n");
  return { recent: rows.slice(-keep), earlier };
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
