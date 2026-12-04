// Unit tests for Content Security Policy hardening (lib/csp.js + HTML hygiene).
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const cheerio = require("cheerio");
const repo = process.argv[2] || path.join(__dirname, "..");
const { t, done } = require("./_env")("csp");

(async () => {
  const csp = require(repo + "/lib/csp.js");

  await t("enforced policy forbids 'unsafe-inline' in script-src and does not block framing (frame-ancestors)", () => {
    const n1 = csp.makeNonce(), n2 = csp.makeNonce();
    assert.notEqual(n1, n2);
    const p = csp.enforcedPolicy(n1);
    const scriptDirective = p.split(";").map(s => s.trim()).find(s => s.startsWith("script-src "));
    assert.ok(scriptDirective, "script-src must be present");
    assert.ok(!scriptDirective.includes("'unsafe-inline'"), "script-src must NOT contain 'unsafe-inline'");
    assert.ok(!scriptDirective.includes("'unsafe-eval'"), "script-src must NOT contain 'unsafe-eval'");
    assert.ok(scriptDirective.includes(`'nonce-${n1}'`), "script-src must contain the per-request nonce");
    assert.ok(!p.includes("frame-ancestors"), "enforced CSP must NOT block framing via frame-ancestors");
    assert.ok(csp.FRAME_REPORT_ONLY.includes("frame-ancestors 'self'"), "framing stays report-only");
  });

  await t("injectNonce adds nonce only to inline executable <script> blocks and ignores JS string literals + JSON-LD", () => {
    const sample = `<!doctype html><html><head>
      <script src="/creator-confirm.js"></script>
      <script type="application/ld+json">{"@type":"WebApplication"}</script>
    </head><body>
      <script>const s = '<script>alert(1)<\\/script>'; console.log(s);</script>
      <script>console.log(2);</script>
    </body></html>`;
    const out = csp.injectNonce(sample, "TESTNONCE123");
    assert.ok(out.includes('<script src="/creator-confirm.js"></script>'), "external script left untouched");
    assert.ok(out.includes('<script type="application/ld+json">'), "JSON-LD left untouched");
    assert.ok(out.includes('<script nonce="TESTNONCE123">const s = \'<script>alert(1)<\\/script>\';'), "JS string literal untouched, outer tag nonced");
    assert.ok(out.includes('<script nonce="TESTNONCE123">console.log(2);</script>'), "second inline script nonced");
  });

  await t("/api/admin/csp report aggregation tracks which pages cause which violations and strips secrets from URLs", () => {
    csp.clearReports();
    // Legacy csp-report payload with secret token in query string
    csp.recordReport({
      "csp-report": {
        "document-uri": "https://ezer.uk/reset?token=supersecret123",
        "violated-directive": "script-src-elem",
        "blocked-uri": "inline",
        "disposition": "enforce"
      }
    });
    // Reporting API v1 array payload
    csp.recordReport([
      {
        type: "csp-violation",
        body: {
          documentURL: "https://ezer.uk/games/fathom.html?seed=42",
          effectiveDirective: "script-src",
          blockedURL: "inline",
          disposition: "report"
        }
      },
      {
        type: "csp-violation",
        body: {
          documentURL: "https://ezer.uk/a/my-cool-app",
          effectiveDirective: "img-src",
          blockedURL: "https://evil.example/pixel.png?secret=1",
          disposition: "report"
        }
      }
    ]);

    const s = csp.summary();
    assert.ok(Array.isArray(s.byPage) && s.byPage.length === 3);
    assert.ok(!JSON.stringify(s).includes("supersecret123"), "query strings must never leak into admin CSP view");
    const resetPage = s.byPage.find(p => p.page === "/reset");
    assert.ok(resetPage && resetPage.enforced === true && resetPage.total === 1);
    const gamePage = s.byPage.find(p => p.page === "/games/fathom.html");
    assert.ok(gamePage && gamePage.enforced === false && gamePage.total === 1);
    const appPage = s.byPage.find(p => p.page === "/a/:slug");
    assert.ok(appPage && appPage.violations[0].blocked === "https://evil.example/pixel.png");
    csp.clearReports();
  });

  await t("all enforced public HTML pages have zero inline on*= handlers and zero javascript: links", () => {
    const files = [
      "public/index.html", "public/admin.html", "public/app-host.html",
      "public/connect.html", "public/download.html", "public/invite.html",
      "public/offline.html", "public/reset.html", "public/share.html",
      "public/tab-guide.html", "public/verify-email.html",
      "public/legal/privacy.html", "public/legal/terms.html"
    ];
    for (const rel of files) {
      const html = fs.readFileSync(path.join(repo, rel), "utf8");
      const $ = cheerio.load(html);
      $("*").each((_, el) => {
        for (const [attr, val] of Object.entries(el.attribs || {})) {
          assert.ok(!/^on[a-z]+$/i.test(attr), `${rel} still has inline handler ${attr} on <${el.tagName}>`);
          if (/^(href|src|action|formaction)$/i.test(attr)) {
            assert.ok(!/^\s*javascript:/i.test(String(val || "")), `${rel} has javascript: URL in ${attr}`);
          }
        }
      });
    }
  });

  await t("App Builder & Code Studio sandboxed iframes never weaken sandbox with allow-same-origin", () => {
    const idx = fs.readFileSync(path.join(repo, "public/index.html"), "utf8");
    const $ = cheerio.load(idx);
    for (const id of ["#builderPreview", "#csFrame"]) {
      const sb = $(id).attr("sandbox") || "";
      assert.ok(sb.includes("allow-scripts"), `${id} must allow-scripts`);
      assert.ok(!sb.includes("allow-same-origin"), `${id} must NEVER include allow-same-origin`);
    }
    const host = fs.readFileSync(path.join(repo, "public/app-host.html"), "utf8");
    assert.ok(host.includes('"allow-scripts allow-forms allow-modals allow-popups"'));
    assert.ok(!host.includes("allow-same-origin"), "app-host.html must NEVER include allow-same-origin");
    assert.ok(csp.SANDBOX_FRAME_CSP.includes("default-src 'none'") && csp.SANDBOX_FRAME_CSP.includes("connect-src 'none'"));
  });

  done("csp");
})();
