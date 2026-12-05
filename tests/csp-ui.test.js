// Playwright-style CSP UI verification test against a real spawned Ezer server.
// - Always boots the real Express server and checks every main page's live HTTP CSP headers,
//   unique per-request nonces, zero inline event handlers, matching script nonces, sandbox frame
//   isolation, Arcade report-only preservation, and /api/csp-report -> /api/admin/csp per-page view.
// - When Playwright (`playwright` or `playwright-core`) is installed, also opens every main page
//   in headless Chromium and fails on ANY CSP console error or securitypolicyviolation event.
const assert = require("node:assert/strict");
const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const cheerio = require("cheerio");

const repo = path.join(__dirname, "..");
const PORT = 4046 + Math.floor(Math.random() * 40); // not 4045: fetch refuses that port
const BASE = `http://127.0.0.1:${PORT}`;

const MAIN_PAGES = [
  "/",
  "/features",
  "/pricing",
  "/study",
  "/app-builder",
  "/research",
  "/admin",
  "/privacy",
  "/terms",
  "/reset",
  "/invite",
  "/connect",
  "/download",
  "/verify-email",
  "/tab-guide.html",
  "/offline.html",
  "/a/demo-nonexistent",
  "/s/demo-nonexistent"
];

function extractNonce(cspHeader) {
  const m = String(cspHeader || "").match(/'nonce-([^']+)'/);
  return m ? m[1] : null;
}

function tryLoadPlaywright() {
  for (const mod of ["playwright", "playwright-core"]) {
    try { return require(mod); } catch {}
  }
  return null;
}

(async () => {
  const env = {
    ...process.env,
    PORT: String(PORT),
    DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), "ezer-csp-")),
    PROVIDER_STARTUP_TEST: "0",
    PLUGIN_STARTUP_TEST: "0",
    NODE_ENV: "test",
    ADMIN_SETUP_CODE: "CSP-TEST-CODE",
    AUTH_FAILS_PER_15MIN: "1000"
  };
  for (const k of ["DATABASE_URL", "SESSION_SECRET", "GEMINI_API_KEY", "ANTHROPIC_API_KEY", "OPENAI_API_KEY"]) delete env[k];

  const srv = spawn(process.execPath, ["server.js"], { cwd: repo, env });
  let log = "";
  srv.stdout.on("data", d => { log += d; });
  srv.stderr.on("data", d => { log += d; });

  let pass = 0, fail = 0;
  const check = (name, ok, detail = "") => {
    if (ok) { pass++; console.log("  ✅ " + name); }
    else { fail++; console.log("  ❌ " + name + (detail ? " → " + String(detail).slice(0, 300) : "")); }
  };

  try {
    for (let i = 0; i < 300 && !/Sam is ready/.test(log); i++) await new Promise(r => setTimeout(r, 100));
    assert.ok(/Sam is ready/.test(log), "Server failed to start: " + log.slice(-600));

    // 1. Live HTTP + DOM CSP verification across all main pages
    for (const p of MAIN_PAGES) {
      const r1 = await fetch(BASE + p);
      const html = await r1.text();
      const hdr = r1.headers.get("content-security-policy") || "";
      const ro = r1.headers.get("content-security-policy-report-only") || "";
      const nonce1 = extractNonce(hdr);
      const scriptDir = hdr.split(";").map(s => s.trim()).find(s => s.startsWith("script-src ")) || "";

      const r2 = await fetch(BASE + p);
      const nonce2 = extractNonce(r2.headers.get("content-security-policy") || "");

      const $ = cheerio.load(html);
      const badHandlers = [];
      $("*").each((_, el) => {
        for (const [k, v] of Object.entries(el.attribs || {})) {
          if (/^on[a-z]+$/i.test(k)) badHandlers.push(`<${el.tagName} ${k}>`);
          if (/^(href|src|action)$/i.test(k) && /^\s*javascript:/i.test(String(v || ""))) badHandlers.push(`<${el.tagName} ${k}=javascript:>`);
        }
      });
      const badScripts = [];
      $("script").each((_, el) => {
        const type = String(el.attribs?.type || "").toLowerCase();
        if (type.includes("json")) return;
        if (el.attribs?.src) {
          if (!el.attribs.src.startsWith("/")) badScripts.push(`external src=${el.attribs.src}`);
          return;
        }
        if (el.attribs?.nonce !== nonce1) badScripts.push(`inline script nonce mismatch (${el.attribs?.nonce || "missing"})`);
      });

      const ok =
        !!nonce1 && !!nonce2 && nonce1 !== nonce2 &&
        !scriptDir.includes("'unsafe-inline'") &&
        !scriptDir.includes("'unsafe-eval'") &&
        !hdr.includes("frame-ancestors") &&
        ro.includes("frame-ancestors 'self'") &&
        badHandlers.length === 0 &&
        badScripts.length === 0;

      check(
        `CSP enforced cleanly on ${p} (unique nonce, no unsafe-inline, no frame-ancestors block, 0 bad scripts/handlers)`,
        ok,
        JSON.stringify({ status: r1.status, nonce1, nonce2, hdr: hdr.slice(0, 140), badHandlers, badScripts })
      );
    }

    // 2. Sandbox frame endpoint has strict isolated CSP
    {
      const r = await fetch(BASE + "/sandbox-frame?r=1");
      const hdr = r.headers.get("content-security-policy") || "";
      check(
        "/sandbox-frame serves isolated sandbox CSP (default-src 'none', connect-src 'none')",
        r.status === 200 && hdr.includes("default-src 'none'") && hdr.includes("connect-src 'none'") && hdr.includes("script-src 'unsafe-inline'"),
        hdr
      );
    }

    // 3. Arcade page stays report-only (untouched)
    {
      const r = await fetch(BASE + "/arcade-admin");
      const hdr = r.headers.get("content-security-policy") || "";
      const ro = r.headers.get("content-security-policy-report-only") || "";
      check(
        "/arcade-admin stays report-only (staged rollout leaves Arcade untouched)",
        r.status === 200 && hdr === "object-src 'none'; base-uri 'self'" && ro.includes("script-src 'self'"),
        `enforced=${hdr} ro=${ro.slice(0, 80)}`
      );
    }

    // 4. Violation reporting endpoint -> /api/admin/csp per-page breakdown
    {
      const rep = await fetch(BASE + "/api/csp-report", {
        method: "POST",
        headers: { "Content-Type": "application/csp-report" },
        body: JSON.stringify({
          "csp-report": {
            "document-uri": `${BASE}/admin?secret=hide`,
            "effective-directive": "script-src",
            "blocked-uri": "inline",
            "disposition": "enforce"
          }
        })
      });
      check("POST /api/csp-report accepts violation report (204)", rep.status === 204, rep.status);

      let cookie = "";
      const apiReq = async (m, u, b) => {
        const res = await fetch(BASE + u, { method: m, headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) }, body: b ? JSON.stringify(b) : undefined });
        const sc = res.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0];
        return { status: res.status, data: await res.json().catch(() => ({})) };
      };
      await apiReq("POST", "/api/register", { username: "cspadmin", password: "csp-password-123", age: 25 });
      await apiReq("POST", "/api/admin/claim", { code: "CSP-TEST-CODE" });
      const adminCsp = await apiReq("GET", "/api/admin/csp");
      const hasAdminPage = (adminCsp.data?.byPage || []).some(p => p.page === "/admin" && p.enforced === true && p.total >= 1);
      const noLeak = !JSON.stringify(adminCsp.data).includes("hide");
      check("GET /api/admin/csp shows per-page violations without leaking query strings", adminCsp.status === 200 && hasAdminPage && noLeak, JSON.stringify(adminCsp.data).slice(0, 260));
    }

    // 5. Real headless browser pass when Playwright is installed
    const pw = tryLoadPlaywright();
    if (pw) {
      const browser = await pw.chromium.launch();
      try {
        const page = await browser.newPage();
        for (const p of MAIN_PAGES) {
          const cspErrors = [];
          const onConsole = msg => {
            if (msg.type() === "error" && /Content Security Policy|Refused to (execute|load|apply)/i.test(msg.text())) {
              cspErrors.push(msg.text());
            }
          };
          page.on("console", onConsole);
          await page.addInitScript(() => {
            window.__cspViolations = [];
            document.addEventListener("securitypolicyviolation", e => {
              window.__cspViolations.push(`${e.effectiveDirective} ${e.blockedURI}`);
            });
          });
          await page.goto(BASE + p, { waitUntil: "domcontentloaded", timeout: 15000 });
          await page.waitForTimeout(250);
          const domViolations = await page.evaluate(() => window.__cspViolations || []);
          page.off("console", onConsole);
          check(`Playwright Chromium zero CSP errors on ${p}`, cspErrors.length === 0 && domViolations.length === 0, JSON.stringify({ cspErrors, domViolations }));
        }
      } finally {
        await browser.close();
      }
    } else {
      console.log("  ℹ️ Playwright package not installed here — real-browser Chromium pass skipped (live HTTP + DOM + nonce checks all ran).");
    }

    console.log(`\nCSP UI check: ${pass} passed, ${fail} failed`);
    process.exitCode = fail ? 1 : 0;
  } finally {
    srv.kill();
  }
})().catch(e => {
  console.error(e);
  process.exit(1);
});
