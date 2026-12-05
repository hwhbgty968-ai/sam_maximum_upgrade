// Sam Live Voice helpers: start speaking while the reply is still arriving, and pick the most natural voice.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.EzerVoice = factory();
})(typeof self !== "undefined" ? self : this, function () {
  function clean(text) {
    return String(text || "").replace(/\[\[SAM-UPGRADE:[\s\S]*$/, "").replace(/```[\s\S]*?(```|$)/g, " (code block) ")
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/https?:\/\/\S+/g, " link ").replace(/[*#`_>|]/g, " ").replace(/\s+/g, " ").trim();
  }
  // How far (index in the raw reply) it is safe to speak: the end of the last finished sentence after `from`,
  // never inside a code block or a half-written link. Returns `from` when there is nothing new yet.
  function cut(raw, from) {
    const s = String(raw || ""), re = /[.!?](?=\s)|[。！？]|\n/g;
    re.lastIndex = from;
    let end = from, m;
    while ((m = re.exec(s))) {
      const head = s.slice(0, m.index + 1);
      if ((head.match(/```/g) || []).length % 2) continue;
      if (/\[[^\]\n]*$|\]\([^)\n]*$/.test(head) || /\[\[SAM-UPGRADE:/.test(head)) continue;
      if (/(^|\s)(\d+|e\.g|i\.e|Mr|Mrs|Ms|Dr|St|vs)\.$/i.test(head)) continue;
      end = m.index + 1;
    }
    return end;
  }
  // Short pieces: some browsers cut off long utterances.
  function pieces(text, max = 200) {
    const out = [];
    for (let s of clean(text).match(/[^.!?。！？]+[.!?。！？]+|[^.!?。！？]+$/g) || []) {
      s = s.trim();
      while (s.length > max) { let i = s.lastIndexOf(" ", max); if (i < max / 2) i = max; out.push(s.slice(0, i).trim()); s = s.slice(i).trim(); }
      if (/[\p{L}\p{N}]/u.test(s)) out.push(s);
    }
    return out;
  }
  function bestVoice(voices, lang) {
    const want = String(lang || "en-GB").toLowerCase().replace("_", "-"), base = want.split("-")[0];
    const score = v => {
      const l = String(v.lang || "").toLowerCase().replace("_", "-");
      if (l.split("-")[0] !== base) return -1;
      return (l === want ? 4 : 0) + (/natural|neural/i.test(v.name) ? 8 : /premium|enhanced|siri/i.test(v.name) ? 6 : /google/i.test(v.name) ? 3 : 0) + (v.default ? 1 : 0);
    };
    let best = null, top = -1;
    for (const v of voices || []) { const n = score(v); if (n > top) { top = n; best = v; } }
    return best;
  }
  return { clean, cut, pieces, bestVoice };
});
