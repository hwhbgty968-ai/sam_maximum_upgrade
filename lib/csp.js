// Content Security Policy hardening (staged rollout, per-request nonces, per-page violation reporting).
// - Enforced pages run WITHOUT 'unsafe-inline' for scripts (using per-request cryptographic nonces).
// - Framing (frame-ancestors) is NEVER enforced here; it stays report-only so embedders are not broken.
// - Arcade pages (/games/*, /arcade-admin) are left untouched and remain report-only.
// - User-built App Builder / Code Studio apps run inside sandboxed iframes (without allow-same-origin)
//   loaded from /sandbox-frame with their own strict isolated CSP header.
const crypto = require("crypto");
const fs = require("fs");

const BASE_ENFORCED = "object-src 'none'; base-uri 'self'";
const FRAME_REPORT_ONLY = "frame-ancestors 'self'; report-uri /api/csp-report";
const FULL_REPORT_ONLY = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval' https://esm.run https://cdn.jsdelivr.net https://esm.sh; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; media-src 'self' data: blob: https:; font-src 'self' data: https:; connect-src 'self' https: wss: http://127.0.0.1:11434 http://localhost:11434; frame-src 'self' blob: data: https://www.youtube-nocookie.com https://www.youtube.com https://www.tiktok.com https://platform.twitter.com https://www.instagram.com; worker-src 'self' blob: https://esm.run https://cdn.jsdelivr.net https://esm.sh; form-action 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'self'; report-uri /api/csp-report";

// Isolated sandbox frame policy for user-built App Builder apps and Code Studio HTML/JS previews.
// Loaded inside <iframe sandbox="allow-scripts allow-forms allow-modals allow-popups"> (opaque null origin).
// Allows trusted CDN Three.js builds so 3D games can run real WebGL 3D inside the sandbox.
const SANDBOX_FRAME_CSP = "default-src 'none'; script-src 'unsafe-inline' https://cdn.jsdelivr.net https://unpkg.com; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:; connect-src 'none'; object-src 'none'; frame-src 'none'; worker-src 'none'; base-uri 'none'; form-action 'none'";

const SANDBOX_FRAME_HTML = `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><title>Ezer Sandbox</title></head><body><script>(function(){if(window===window.parent)return;var id=new URLSearchParams(location.search).get("r")||"";window.addEventListener("message",function onMsg(e){if(e.source!==window.parent||!e.data||e.data.ezerSandboxHtml==null)return;if(id&&String(e.data.id||"")!==id)return;window.removeEventListener("message",onMsg);document.open();document.write(String(e.data.ezerSandboxHtml));document.close();try{requestAnimationFrame(function(){window.dispatchEvent(new Event("resize"));});setTimeout(function(){window.dispatchEvent(new Event("resize"));},120);}catch(_){}});parent.postMessage({ezerSandboxReady:1,id:id},"*");})();</script></body></html>`;

const ENFORCED_PAGES = [
  "/",
  "/features",
  "/pricing",
  "/study",
  "/app-builder",
  "/research",
  "/explore",
  "/admin",
  "/privacy",
  "/terms",
  "/reset",
  "/invite",
  "/connect",
  "/download",
  "/zorple",
  "/verify-email",
  "/tab-guide.html",
  "/offline.html",
  "/s/:token",
  "/a/:slug"
];

const REPORT_ONLY_PAGES = [
  "/games/*",
  "/arcade-admin"
];

const ENFORCED_SET = new Set([
  ...ENFORCED_PAGES,
  "/index.html",
  "/admin.html",
  "/legal/privacy.html",
  "/legal/terms.html",
  "/reset.html",
  "/invite.html",
  "/connect.html",
  "/download.html",
  "/zorple.html",
  "/verify-email.html",
  "/share.html",
  "/app-host.html"
]);

function makeNonce() {
  return crypto.randomBytes(16).toString("base64");
}

// Enforced CSP for clean pages: no 'unsafe-inline' for scripts, no 'frame-ancestors' block.
function enforcedPolicy(nonce) {
  return `default-src 'self'; script-src 'self' 'nonce-${nonce}' 'wasm-unsafe-eval' https://esm.run https://cdn.jsdelivr.net https://esm.sh; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; media-src 'self' data: blob: https:; font-src 'self' data: https:; connect-src 'self' https: wss: http://127.0.0.1:11434 http://localhost:11434; frame-src 'self' blob: data: https://www.youtube-nocookie.com https://www.youtube.com https://www.tiktok.com https://platform.twitter.com https://www.instagram.com; worker-src 'self' blob: https://esm.run https://cdn.jsdelivr.net https://esm.sh; form-action 'self'; object-src 'none'; base-uri 'self'; report-uri /api/csp-report`;
}

// Injects nonce="<nonce>" into top-level executable inline <script> blocks without touching
// external scripts (src=), JSON-LD data blocks, or <script> strings inside JS code.
function injectNonce(html, nonce) {
  return String(html).replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (full, attrs, body) => {
    if (/\bsrc\s*=/i.test(attrs)) return full;
    if (/\bnonce\s*=/i.test(attrs)) return full;
    if (/\btype\s*=\s*["']?\s*application\/(?:ld\+)?json/i.test(attrs)) return full;
    return `<script nonce="${nonce}"${attrs}>${body}</script>`;
  });
}

const fileCache = new Map();
function readHtmlFile(filePath, { cache = true } = {}) {
  if (cache && fileCache.has(filePath)) return fileCache.get(filePath);
  const content = fs.readFileSync(filePath, "utf8");
  if (cache) fileCache.set(filePath, content);
  return content;
}

// frameSites: Zorple tabs show other https sites in sandboxed frames.
function sendEnforcedHtml(res, html, { status = 200, headers = {}, frameSites = false } = {}) {
  const nonce = makeNonce();
  const policy = enforcedPolicy(nonce);
  res.setHeader("Content-Security-Policy", frameSites ? policy.replace("frame-src 'self'", "frame-src 'self' https:") : policy);
  res.setHeader("Content-Security-Policy-Report-Only", FRAME_REPORT_ONLY);
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.status(status).send(injectNonce(html, nonce));
  return nonce;
}

function sendEnforcedFile(res, filePath, opts = {}) {
  const html = readHtmlFile(filePath, { cache: process.env.NODE_ENV === "production" });
  return sendEnforcedHtml(res, html, opts);
}

// ---- Violation collection & per-page reporting (/api/csp-report, /api/admin/csp) ----
const MAX_KEYS = 400;
const seen = new Map(); // key -> { page, directive, blocked, disposition, count, lastSeen }

function normalizePage(raw) {
  const s = String(raw || "").trim();
  if (!s) return "(unknown)";
  let pathname = s;
  try {
    if (/^https?:\/\//i.test(s)) pathname = new URL(s).pathname;
    else pathname = s.split(/[?#]/)[0];
  } catch {
    pathname = s.split(/[?#]/)[0];
  }
  pathname = pathname.trim() || "/";
  if (!pathname.startsWith("/")) pathname = "/" + pathname;
  if (/^\/a\/[^/]+/.test(pathname)) return "/a/:slug";
  if (/^\/s\/[^/]+/.test(pathname)) return "/s/:token";
  if (/^\/games\/.+/.test(pathname)) return pathname.slice(0, 80);
  return pathname.slice(0, 80);
}

function isEnforcedPath(pathname) {
  const p = normalizePage(pathname);
  return ENFORCED_SET.has(p);
}

function extractReports(body) {
  if (!body) return [];
  if (Array.isArray(body)) {
    return body.map(item => (item && typeof item === "object" ? (item.body || item["csp-report"] || item) : null)).filter(Boolean);
  }
  if (typeof body === "object") {
    return [body["csp-report"] || body.body || body];
  }
  return [];
}

function recordReport(body, { referer = "" } = {}) {
  const items = extractReports(body);
  const now = new Date().toISOString();
  let recorded = 0;
  for (const r of items) {
    if (!r || typeof r !== "object") continue;
    const directive = String(r["effective-directive"] || r.effectiveDirective || r["violated-directive"] || r.violatedDirective || "?")
      .trim().split(/\s+/)[0].slice(0, 48) || "?";
    const rawBlocked = String(r["blocked-uri"] || r.blockedURL || r.blockedUri || "?").trim();
    const blocked = (rawBlocked.startsWith("http://") || rawBlocked.startsWith("https://")
      ? rawBlocked.split(/[?#]/)[0]
      : rawBlocked).slice(0, 80) || "?";
    const page = normalizePage(r["document-uri"] || r.documentURL || r.documentUri || referer);
    const dispRaw = String(r.disposition || "report").toLowerCase();
    const disposition = dispRaw === "enforce" ? "enforce" : "report";
    const key = `${page}|${directive}|${blocked}|${disposition}`;
    const existing = seen.get(key);
    if (existing) {
      existing.count += 1;
      existing.lastSeen = now;
      recorded++;
    } else if (seen.size < MAX_KEYS) {
      seen.set(key, { page, directive, blocked, disposition, count: 1, lastSeen: now });
      recorded++;
    }
  }
  return recorded;
}

function summary() {
  const entries = [...seen.values()];
  const violations = entries
    .map(e => ({
      what: `${e.directive} ${e.blocked}`.slice(0, 120),
      page: e.page,
      directive: e.directive,
      blocked: e.blocked,
      disposition: e.disposition,
      count: e.count,
      lastSeen: e.lastSeen
    }))
    .sort((a, b) => b.count - a.count || a.page.localeCompare(b.page));

  const pageMap = new Map();
  for (const e of entries) {
    let bucket = pageMap.get(e.page);
    if (!bucket) {
      bucket = { page: e.page, enforced: isEnforcedPath(e.page), total: 0, violations: [] };
      pageMap.set(e.page, bucket);
    }
    bucket.total += e.count;
    bucket.violations.push({ directive: e.directive, blocked: e.blocked, disposition: e.disposition, count: e.count, lastSeen: e.lastSeen });
  }
  const byPage = [...pageMap.values()]
    .map(b => ({ ...b, violations: b.violations.sort((a, b2) => b2.count - a.count) }))
    .sort((a, b) => b.total - a.total || a.page.localeCompare(b.page));

  return {
    mode: "staged: enforced (nonce-based script-src, no 'unsafe-inline', no frame-ancestors block) on clean pages; report-only on Arcade and remaining routes",
    pages: { enforced: ENFORCED_PAGES, reportOnly: REPORT_ONLY_PAGES },
    violations,
    byPage
  };
}

function clearReports() {
  seen.clear();
}

module.exports = {
  BASE_ENFORCED, FRAME_REPORT_ONLY, FULL_REPORT_ONLY, SANDBOX_FRAME_CSP, SANDBOX_FRAME_HTML,
  ENFORCED_PAGES, REPORT_ONLY_PAGES,
  makeNonce, enforcedPolicy, injectNonce, sendEnforcedHtml, sendEnforcedFile,
  normalizePage, isEnforcedPath, recordReport, summary, clearReports
};
