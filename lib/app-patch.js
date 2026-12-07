// Surgical search-and-replace patching & virtual multi-file splitting/bundling for Ezer 44 App Builder.
// - Allows Sam to send compact <<<SEARCH ... === ... >>>REPLACE blocks when editing an existing app,
//   making follow-up edits dramatically faster and preventing accidental regressions.
// - Splits single-file HTML apps into editable virtual files (index.html, styles.css, app.js) and
//   re-bundles them cleanly back into one self-contained HTML document.

function extractPlan(raw) {
  const m = String(raw || "").match(/<!--\s*PLAN:([\s\S]*?)-->/i);
  if (!m) return [];
  return m[1].split(/\n/).map(l => l.replace(/^\s*[-*•\d.]+\s*/, "").trim()).filter(Boolean).slice(0, 30);
}

function parsePatches(raw) {
  const text = String(raw || "").replace(/\r\n/g, "\n");
  const patches = [];
  const re = /<{3,7}\s*SEARCH[^\n]*\n([\s\S]*?)\n={3,7}[^\n]*\n([\s\S]*?)\n>{3,7}(?:\s*REPLACE)?/g;
  let m;
  while ((m = re.exec(text))) {
    if (m[1].length) patches.push({ search: m[1], replace: m[2] });
  }
  return patches;
}

function hasIncompletePatch(raw) {
  const text = String(raw || "").replace(/\r\n/g, "\n");
  const opens = (text.match(/<{3,7}\s*SEARCH\b/g) || []).length;
  if (!opens) return false;
  return parsePatches(text).length < opens;
}

function lineDiffStats(before, after) {
  const a = String(before || "").split("\n");
  const b = String(after || "").split("\n");
  const counts = new Map();
  for (const l of a) counts.set(l, (counts.get(l) || 0) + 1);
  let shared = 0;
  for (const l of b) {
    const n = counts.get(l) || 0;
    if (n > 0) { shared++; counts.set(l, n - 1); }
  }
  return { added: Math.max(0, b.length - shared), removed: Math.max(0, a.length - shared) };
}

function findTrimmedLineRange(haystackLines, needleLines) {
  const nLen = needleLines.length;
  if (!nLen || nLen > haystackLines.length) return -1;
  const trimmedNeedle = needleLines.map(l => l.trim());
  for (let i = 0; i <= haystackLines.length - nLen; i++) {
    let match = true;
    for (let j = 0; j < nLen; j++) {
      if (haystackLines[i + j].trim() !== trimmedNeedle[j]) { match = false; break; }
    }
    if (match) return i;
  }
  return -1;
}

function applyPatches(originalHtml, rawOrPatches) {
  const patches = Array.isArray(rawOrPatches) ? rawOrPatches : parsePatches(rawOrPatches);
  const plan = Array.isArray(rawOrPatches) ? [] : extractPlan(rawOrPatches);
  if (!patches.length) {
    return { ok: false, html: String(originalHtml || ""), applied: 0, failed: 0, stats: { added: 0, removed: 0 }, plan };
  }

  let current = String(originalHtml || "").replace(/\r\n/g, "\n");
  const start = current;
  let applied = 0;
  const failed = [];

  for (let idx = 0; idx < patches.length; idx++) {
    const search = String(patches[idx].search || "").replace(/\r\n/g, "\n");
    const replace = String(patches[idx].replace || "").replace(/\r\n/g, "\n");
    if (!search) { failed.push(idx + 1); continue; }

    const pos = current.indexOf(search);
    if (pos !== -1) {
      current = current.slice(0, pos) + replace + current.slice(pos + search.length);
      applied++;
      continue;
    }

    // Fallback: line-trimmed match (handles minor indentation drift cleanly).
    const hLines = current.split("\n");
    const nLines = search.split("\n");
    const at = findTrimmedLineRange(hLines, nLines);
    if (at !== -1) {
      hLines.splice(at, nLines.length, ...replace.split("\n"));
      current = hLines.join("\n");
      applied++;
    } else {
      failed.push(idx + 1);
    }
  }

  const ok = applied > 0 && failed.length === 0 && current.length <= 200000;
  return {
    ok,
    html: current,
    applied,
    failed: failed.length,
    failedIndices: failed,
    stats: lineDiffStats(start, current),
    plan
  };
}

// Splits a single-file HTML document into virtual index.html, styles.css, and app.js views.
function splitVirtualFiles(fullHtml) {
  const raw = String(fullHtml || "");
  const cssParts = [];
  const jsParts = [];

  let stripped = raw.replace(/<style\b([^>]*)>([\s\S]*?)<\/style>/gi, (m, attrs, body) => {
    cssParts.push(body.replace(/^\n|\n$/g, ""));
    return cssParts.length === 1 ? "<!-- EZER_CSS -->" : "";
  });

  stripped = stripped.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (m, attrs, body) => {
    if (/\bsrc\s*=/i.test(attrs)) return m;
    if (/type\s*=\s*["']?application\/(?:ld\+)?json/i.test(attrs)) return m;
    jsParts.push(body.replace(/^\n|\n$/g, ""));
    return jsParts.length === 1 ? "<!-- EZER_JS -->" : "";
  });

  return {
    html: stripped.trim(),
    css: cssParts.join("\n\n/* --- */\n\n").trim(),
    js: jsParts.join("\n\n// ---\n\n").trim(),
    full: raw
  };
}

// Re-bundles edited virtual files (index.html, styles.css, app.js) back into one HTML file.
function bundleVirtualFiles({ html = "", css = "", js = "" } = {}) {
  let out = String(html || "").trim();
  const cleanCss = String(css || "").trim();
  const cleanJs = String(js || "").trim();
  const styleTag = cleanCss ? `<style>\n${cleanCss}\n</style>` : "";
  const scriptTag = cleanJs ? `<script>\n${cleanJs}\n</script>` : "";

  if (out.includes("<!-- EZER_CSS -->")) {
    out = out.replace("<!-- EZER_CSS -->", styleTag);
  } else if (styleTag) {
    if (/<\/head>/i.test(out)) out = out.replace(/<\/head>/i, styleTag + "\n</head>");
    else out = styleTag + "\n" + out;
  }

  if (out.includes("<!-- EZER_JS -->")) {
    out = out.replace("<!-- EZER_JS -->", scriptTag);
  } else if (scriptTag) {
    if (/<\/body>/i.test(out)) out = out.replace(/<\/body>/i, scriptTag + "\n</body>");
    else if (/<\/html>/i.test(out)) out = out.replace(/<\/html>/i, scriptTag + "\n</html>");
    else out = out + "\n" + scriptTag;
  }

  return out;
}

module.exports = { parsePatches, hasIncompletePatch, applyPatches, lineDiffStats, splitVirtualFiles, bundleVirtualFiles };
