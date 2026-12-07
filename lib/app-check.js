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
  const TRUSTED_3D_SCRIPT = /^https?:\/\/(?:cdn\.jsdelivr\.net\/npm\/three|unpkg\.com\/three)/i;
  const extScripts = [...html.matchAll(/<script\b[^>]*\bsrc\s*=\s*["']((?:https?:)?\/\/[^"']+)["']/gi)].map(m => m[1]);
  for (const url of new Set(extScripts)) {
    if (TRUSTED_3D_SCRIPT.test(url)) continue;
    const host = (url.match(/\/\/([^\/]+)/) || [])[1] || url;
    problems.push(`Loads code from another site (${host}). Keep everything inside the one file (only Three.js from cdn.jsdelivr.net/npm/three is allowed for 3D WebGL).`);
  }
  const extCss = [...html.matchAll(/<link\b[^>]*\bhref\s*=\s*["'](https?:)?\/\/([^"'\/]+)/gi)].map(m => m[2]);
  for (const h of new Set(extCss)) problems.push(`Loads stylesheet/asset from another site (${h}), which the sandbox blocks. Keep all CSS inline.`);
  const extImport = [...html.matchAll(/@import\s+(?:url\(\s*)?["']?(https?:)?\/\/([^"'\/\s)]+)/gi)].map(m => m[2]);
  for (const h of new Set(extImport)) problems.push(`Imports CSS from another site (${h}), which the sandbox blocks.`);
  if (/<script\b/i.test(html) && !/<\/script>/i.test(html)) problems.push("Unclosed <script> tag (output may have been cut off).");
  if (!/<meta[^>]+viewport/i.test(html)) problems.push("Missing the viewport meta tag, so it will look tiny on phones.");
  // Catch literal HTML tags passed to Canvas 2D fillText/strokeText (renders raw "<span ...>" on screen).
  const userJs = inlineScripts(html).map(s => s.code).filter(c => !/\/\*EZERKIT:START\*\//.test(c)).join("\n");
  if (/\b(?:fillText|strokeText)\s*\([^)\n]*<(?:span|div|b|i|br|strong|em)\b/i.test(userJs)) {
    problems.push("Canvas fillText/strokeText contains raw HTML tags (like <span>); use plain text or g.badge() instead.");
  }
  // Catch classic Three.js WebGL runtime crashes before saving!
  const usesThree = /\bTHREE\./.test(userJs);
  const hasThreeScript = /<script\b[^>]*\bsrc\s*=\s*["'][^"']*three[^"']*["']/i.test(html);
  if (usesThree && !hasThreeScript) {
    problems.push('Uses THREE.* without loading Three.js! Add <script src="https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.min.js"></script> in <head>.');
  }
  if (/\bfrom\s+["']three["']/.test(userJs)) {
    problems.push('Uses bare ES module import from "three" (blocked in sandbox). Use classic <script src="https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.min.js"></script> and global THREE instead.');
  }
  if (/\bnew\s+THREE\.Geometry\s*\(/.test(userJs)) {
    problems.push("Uses removed THREE.Geometry() (crashes in Three.js r125+). Use THREE.BufferGeometry() instead.");
  }
  if (/\bTHREE\.(?:OrbitControls|GLTFLoader|EffectComposer|UnrealBloomPass|FontLoader)\b/.test(userJs)) {
    problems.push("References Three.js addon (OrbitControls/GLTFLoader/EffectComposer) that is not bundled in three.min.js. Implement camera/meshes directly with core THREE.* classes.");
  }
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
  const userOnlyJs = scripts.map(s => s.code).filter(c => !/\/\*EZERKIT:START\*\//.test(c)).join("\n");
  if (/\bscaleBase\s*:\s*(?:[2-9]\d|\d{3,})\b/.test(userOnlyJs)) {
    warnings.push("g.project() scaleBase is >20 (default is 2.1); remove scaleBase so 3D perspective scales smoothly.");
  }
  if (/g\.update\s*=[\s\S]{0,2500}\bg\.trail\s*\(/.test(userOnlyJs) && !/g\.draw\s*=[\s\S]{0,3000}\bg\.trail\s*\(/.test(userOnlyJs)) {
    warnings.push("g.trail() is called inside g.update() instead of g.draw(), so the trail gets erased before rendering.");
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
