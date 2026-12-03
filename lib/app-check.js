// Quick, offline checks on a generated app before it is saved: every inline <script> must parse, and the page
// must not pull code from other sites (apps run sandboxed, and outside code can't be trusted or relied on).
const vm = require("vm");
function inlineScripts(html) {
  const out = []; const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi; let m;
  while ((m = re.exec(html))) { if (/\bsrc\s*=/i.test(m[1])) continue; if (/type\s*=\s*["']?(?!text\/javascript|module|application\/javascript)/i.test(m[1]) && /type\s*=/i.test(m[1])) continue; out.push({ code: m[2], module: /type\s*=\s*["']?module/i.test(m[1]) }); }
  return out;
}
function check(html) {
  const problems = []; html = String(html || "");
  inlineScripts(html).forEach((s, i) => {
    if (s.module) return; // modules may use import/export: skip syntax check rather than guess
    try { new vm.Script(s.code, { filename: "app-script-" + (i + 1) }); }
    catch (e) { problems.push(`Script ${i + 1} has a syntax error: ${String(e.message).slice(0, 160)}`); }
  });
  const ext = [...html.matchAll(/<script\b[^>]*\bsrc\s*=\s*["'](https?:)?\/\/([^"'\/]+)/gi)].map(m => m[2]);
  for (const h of new Set(ext)) problems.push(`Loads code from another site (${h}). Keep everything inside the one file.`);
  if (!/<meta[^>]+viewport/i.test(html)) problems.push("Missing the viewport meta tag, so it will look tiny on phones.");
  return { ok: problems.length === 0, problems };
}
module.exports = { check, inlineScripts };
