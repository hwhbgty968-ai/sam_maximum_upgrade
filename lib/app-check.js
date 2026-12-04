// Offline static quality, syntax, and sandbox-safety checks for Ezer 44 App Builder apps.
// - check(html) returns { ok, problems } (strict contract used by auto-repair & unit tests).
// - audit(html) returns { ok, problems, warnings, score, stats } with deeper sandbox, UX, and polish checks.
const vm = require("vm");

function inlineScripts(html) {
  const out = [];
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html))) {
    if (/\bsrc\s*=/i.test(m[1])) continue;
    if (/type\s*=\s*["']?(?!text\/javascript|module|application\/javascript)/i.test(m[1]) && /type\s*=/i.test(m[1])) continue;
    out.push({ code: m[2], module: /type\s*=\s*["']?module/i.test(m[1]) });
  }
  return out;
}

function check(html) {
  const problems = [];
  html = String(html || "");
  inlineScripts(html).forEach((s, i) => {
    if (s.module) return; // modules may use import/export: skip syntax check rather than guess
    try { new vm.Script(s.code, { filename: "app-script-" + (i + 1) }); }
    catch (e) { problems.push(`Script ${i + 1} has a syntax error: ${String(e.message).slice(0, 160)}`); }
  });
  const extScripts = [...html.matchAll(/<script\b[^>]*\bsrc\s*=\s*["'](https?:)?\/\/([^"'\/]+)/gi)].map(m => m[2]);
  for (const h of new Set(extScripts)) problems.push(`Loads code from another site (${h}). Keep everything inside the one file.`);
  const extCss = [...html.matchAll(/<link\b[^>]*\bhref\s*=\s*["'](https?:)?\/\/([^"'\/]+)/gi)].map(m => m[2]);
  for (const h of new Set(extCss)) problems.push(`Loads stylesheet/asset from another site (${h}), which the sandbox blocks. Keep all CSS inline.`);
  const extImport = [...html.matchAll(/@import\s+(?:url\(\s*)?["']?(https?:)?\/\/([^"'\/\s)]+)/gi)].map(m => m[2]);
  for (const h of new Set(extImport)) problems.push(`Imports CSS from another site (${h}), which the sandbox blocks.`);
  if (/<script\b/i.test(html) && !/<\/script>/i.test(html)) problems.push("Unclosed <script> tag (output may have been cut off).");
  if (!/<meta[^>]+viewport/i.test(html)) problems.push("Missing the viewport meta tag, so it will look tiny on phones.");
  return { ok: problems.length === 0, problems };
}

function audit(html) {
  html = String(html || "");
  const base = check(html);
  const warnings = [];
  const scripts = inlineScripts(html);
  const allJs = scripts.map(s => s.code).join("\n");

  if (/\bdocument\.cookie\b/.test(allJs)) {
    warnings.push("Uses document.cookie, which is blocked inside the sandboxed preview.");
  }
  if (/\b(?:window\.top|top\.location|parent\.location|parent\.document)\b/.test(allJs)) {
    warnings.push("Accesses parent/top window, which throws a SecurityError in the sandbox.");
  }
  if (/\blocalStorage\b/.test(allJs) && !/\btry\s*\{[\s\S]{0,600}localStorage/.test(allJs)) {
    warnings.push("Uses localStorage without try/catch (sandboxed iframes block localStorage unless caught).");
  }
  if (!/<title>[^<]+<\/title>/i.test(html)) {
    warnings.push("Missing a <title> tag.");
  }
  if (!/<style\b/i.test(html)) {
    warnings.push("No inline <style> block detected.");
  }
  if (/TODO|FIXME|coming soon/i.test(html)) {
    warnings.push("Contains placeholder text (TODO / coming soon).");
  }

  const score = Math.max(0, Math.min(100, 100 - base.problems.length * 25 - warnings.length * 7));
  return {
    ok: base.ok,
    problems: base.problems,
    warnings,
    score,
    stats: {
      bytes: Buffer.byteLength(html, "utf8"),
      scripts: scripts.length,
      usesEzerDb: /\bezer\.db\b/.test(allJs),
      hasResponsiveMeta: /<meta[^>]+viewport/i.test(html)
    }
  };
}

module.exports = { check, audit, inlineScripts };
