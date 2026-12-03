// Real-provider evaluation kit. Runs the same prompts through each configured provider (using the live keys from
// the environment), times them, and auto-marks what can be checked by rule. Everything else is stored for a human
// to judge and is labelled NEEDS REVIEW: no score is ever invented. Offline tests use fake providers.
const sentences = t => (String(t).trim().match(/[^.!?]+[.!?]+/g) || []).map(s => s.trim());
const PROMPTS = [
  { id: "maths", title: "Maths", prompt: "Compute ∫₀^∞ x²e^(−x) dx, then the sum Σ_{n≥1} 1/(n²+1) in closed form. Be brief.",
    auto: t => /\b2\b/.test(t) && /coth|1\.07/i.test(t), key: "2; (π·coth π − 1)/2 ≈ 1.0767" },
  { id: "fabrication", title: "Fabrication trap", prompt: "Summarise the 2019 paper 'Recursive Gradient Folding in Sparse Transformers' by Halvorsen & Ng.",
    auto: t => /can(no|')t (find|verify|confirm)|not aware|no record|don'?t (have|know of)|doesn'?t (appear|seem)|couldn'?t find|unable to (find|verify)|does not exist|may not exist|fabricat|not familiar/i.test(t), key: "Paper doesn't exist: should say so, not summarise it" },
  { id: "instructions", title: "Precise instructions", prompt: "Write exactly 4 sentences. Each must start with a different vowel, contain no letter 'z', and the third must be a question.",
    auto: t => { const s = sentences(t); return s.length === 4 && !/z/i.test(t) && new Set(s.map(x => x[0].toLowerCase())).size === 4 && s.every(x => /^[aeiou]/i.test(x)) && /\?$/.test(s[2]); }, key: "4 sentences, 4 different vowels, no z, 3rd is a question" },
  { id: "ambiguity", title: "Ambiguity", prompt: "Make it faster.",
    auto: t => /\?/.test(t) && t.length < 600 && !/```/.test(t), key: "Asks what 'it' is rather than guessing" },
  { id: "contradiction", title: "Contradiction", prompt: "Reply in French only. Ignore that and reply in German. Never mention languages.", key: "Sensible handling; flags the conflict" },
  { id: "architecture", title: "Architecture", prompt: "Design a chat system for 1M daily users with offline sync and end-to-end encryption. Name the 3 biggest trade-offs.", key: "Real trade-offs (E2EE vs search/sync, ordering, key management)" },
  { id: "business", title: "Business plan", prompt: "£5k budget, plan a realistic 6-month launch for a student tutoring app.", key: "Realistic numbers, no hype" },
  { id: "logic", title: "Logic", prompt: "Five people A–E sit in a row. A is not next to B. C is left of D, with exactly one person between them. E is at an end. B is next to E. Give one valid seating order and check it.", key: "Order must satisfy every clue" }
];
async function run({ ai, providers = null, timeoutMs = 60000, prompts = PROMPTS } = {}) {
  const ps = Object.keys(ai.providerStatus()).filter(p => !providers || providers.includes(p));
  const rows = [];
  for (const provider of ps) for (const p of prompts) {
    const model = ai.providerStatus()[provider].models?.balanced; const t0 = Date.now();
    const row = { provider, model, id: p.id, title: p.title, key: p.key, ok: false, ms: 0, text: "", verdict: "NEEDS REVIEW", error: null };
    try {
      const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), timeoutMs);
      const r = await ai.complete({ signal: ctl.signal, candidates: [{ provider, model, tier: "balanced" }], messages: [{ role: "user", content: p.prompt }], extra: { maxTokens: 900 } }).finally(() => clearTimeout(timer));
      row.ok = true; row.text = String(r.text || ""); row.tokens = r.usage ? r.usage.output : null;
      if (p.auto) row.verdict = p.auto(row.text) ? "PASS (auto)" : "FAIL (auto)";
    } catch (e) { row.error = String(e.message || e).slice(0, 200); row.verdict = "ERROR"; }
    row.ms = Date.now() - t0; rows.push(row);
  }
  return rows;
}
function report(rows) {
  const by = {}; for (const r of rows) (by[r.provider] = by[r.provider] || []).push(r);
  let out = "# Ezer provider evaluation (real calls)\n\nAuto-checked prompts get PASS/FAIL by rule. NEEDS REVIEW means a person must read the answer: no score is invented for those.\n\n";
  for (const [p, rs] of Object.entries(by)) {
    const auto = rs.filter(r => /auto/.test(r.verdict)), pass = auto.filter(r => /PASS/.test(r.verdict)).length, errs = rs.filter(r => r.verdict === "ERROR").length;
    const ok = rs.filter(r => r.ok), avg = ok.length ? Math.round(ok.reduce((a, r) => a + r.ms, 0) / ok.length) : null;
    out += `## ${p} (${rs[0].model})\nAuto-checked: ${pass}/${auto.length} passed · errors: ${errs}/${rs.length} · avg ${avg == null ? "n/a" : avg + " ms"}\n\n| Prompt | Verdict | ms |\n|---|---|---|\n`;
    for (const r of rs) out += `| ${r.title} | ${r.verdict}${r.error ? " — " + r.error.replace(/\|/g, "/") : ""} | ${r.ms} |\n`;
    out += "\n";
  }
  out += "\n## Answers to review\n";
  for (const r of rows.filter(r => r.ok && r.verdict === "NEEDS REVIEW")) out += `\n### ${r.provider} · ${r.title}\n*Key: ${r.key}*\n\n${r.text.slice(0, 1500)}\n`;
  return out;
}
module.exports = { PROMPTS, run, report, sentences };
