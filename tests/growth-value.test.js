// Unit tests for unit economics & retention dashboard, viral referral attribution,
// high-intent SEO pages (/study, /app-builder, /research), and Sam context refinements.
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const cheerio = require("cheerio");
const repo = process.argv[2] || path.join(__dirname, "..");
const { t, done } = require("./_env")("growth-value");
const { db, init } = require(repo + "/lib/db.js");
const admin = require(repo + "/lib/admin.js");
const credits = require(repo + "/lib/credits.js");
const shares = require(repo + "/lib/shares.js");
const referrals = require(repo + "/lib/referrals.js");
const publicPages = require(repo + "/lib/public-pages.js");
const csp = require(repo + "/lib/csp.js");
const context = require(repo + "/lib/context.js");

function assertCleanSeoHtml(html, label) {
  const $ = cheerio.load(html);
  $("*").each((_, el) => {
    for (const [attr, val] of Object.entries(el.attribs || {})) {
      assert.ok(!/^on[a-z]+$/i.test(attr), `${label} must not contain inline handler ${attr}`);
      if (/^(href|src|action)$/i.test(attr)) {
        assert.ok(!/^\s*javascript:/i.test(String(val || "")), `${label} must not contain javascript: URL`);
      }
    }
  });
  $("script").each((_, el) => {
    assert.equal(String(el.attribs?.type || "").toLowerCase(), "application/ld+json", `${label} must only have JSON-LD scripts`);
  });
  return $;
}

(async () => {
  await init();

  await t("unitEconomics computes real Stripe MRR/ARR, AI cost margin, D1/D7/D30 cohorts, referrals & viral counts", async () => {
    const now = Date.UTC(2026, 11, 4, 12, 0, 0); // 2026-12-04T12:00:00Z
    const dayAgo = n => new Date(now - n * 86400000).toISOString().slice(0, 10);
    const tsAgo = n => `${dayAgo(n)} 10:00:00`;

    // Create users across plans & cohorts
    const uFreeD1 = await db.insert(
      "INSERT INTO users(username,password_hash,role,plan,created_at) VALUES(?,?,?,?,?)",
      "econ_free_d1", "h", "user", "free", tsAgo(3)
    );
    const uPremStripe = await db.insert(
      "INSERT INTO users(username,password_hash,role,plan,stripe_status,created_at) VALUES(?,?,?,?,?,?)",
      "econ_prem_paid", "h", "user", "premium", "active", tsAgo(10)
    );
    const uMaxTrial = await db.insert(
      "INSERT INTO users(username,password_hash,role,plan,stripe_status,created_at) VALUES(?,?,?,?,?,?)",
      "econ_max_trial", "h", "user", "max", "trialing", tsAgo(40)
    );
    const uMaxManual = await db.insert(
      "INSERT INTO users(username,password_hash,role,plan,created_at) VALUES(?,?,?,?,?)",
      "econ_max_manual", "h", "user", "max", tsAgo(45)
    );
    await db.insert(
      "INSERT INTO users(username,password_hash,role,plan,created_at) VALUES(?,?,?,?,?)",
      "econ_investor", "h", "investor", "free", tsAgo(5)
    );
    await db.insert(
      "INSERT INTO users(username,password_hash,role,plan,created_at) VALUES(?,?,?,?,?)",
      "econ_owner", "h", "owner", "max", tsAgo(60)
    );

    // Retention activity:
    // uFreeD1 (signed up 3d ago): active 2d ago -> D1 retained
    await db.run("INSERT INTO daily_usage(user_id,day,tool,n) VALUES(?,?,'time_s',120)", uFreeD1, dayAgo(2));
    // uPremStripe (signed up 10d ago): active 2d ago (diff=8d) -> D7 retained (not D1)
    const cid = await db.insert("INSERT INTO conversations(user_id,title,mode) VALUES(?,?,?)", uPremStripe, "Chat", "chat");
    await db.insert("INSERT INTO messages(user_id,conversation_id,role,content,created_at) VALUES(?,?,?,?,?)", uPremStripe, cid, "user", "hi", tsAgo(2));
    // uMaxTrial (signed up 40d ago): active 5d ago (diff=35d) -> D30 retained
    await db.run("INSERT INTO daily_usage(user_id,day,tool,n) VALUES(?,?,'time_s',300)", uMaxTrial, dayAgo(5));

    // AI usage + pricing
    process.env.MODEL_PRICES = JSON.stringify({ "test-model-fast": [1.0, 2.0] });
    await db.insert(
      "INSERT INTO usage_log(user_id,provider,model,mode,input_tokens,output_tokens,ok,created_at) VALUES(?,?,?,?,?,?,1,?)",
      uPremStripe, "test", "test-model-fast", "chat", 500000, 250000, tsAgo(1)
    ); // cost = (0.5*1 + 0.25*2) = $1.00 = £0.79

    // Published app + chat share
    await db.insert(
      "INSERT INTO workspace_apps(user_id,title,description,html,slug,published) VALUES(?,?,?,?,?,1)",
      uPremStripe, "Revision Timer", "Timer", "<html><body>hi</body></html>", "rev-timer"
    );
    await shares.create(uPremStripe, cid);

    const econ = await admin.unitEconomics({ now });
    assert.equal(econ.plans.payingStripeTotal, 1);
    assert.equal(econ.plans.trialingStripeTotal, 1);
    assert.equal(econ.plans.counts.investor, 1);
    assert.equal(econ.plans.counts.staff, 1);
    assert.equal(econ.revenue.activeMrrGbp, 5.99);
    assert.equal(econ.revenue.activeArrGbp, +(5.99 * 12).toFixed(2));
    assert.equal(econ.revenue.trialingMrrGbp, 11.99);
    assert.equal(econ.revenue.totalPlanMrrGbp, +(5.99 + 11.99 * 2).toFixed(2));
    assert.equal(econ.costs30d.totalCostUsd, 1);
    assert.equal(econ.costs30d.unpricedRequests, 0);
    assert.ok(econ.costs30d.grossMarginPct > 80 && econ.costs30d.grossMarginPct < 90);
    assert.ok(econ.retention.d1.eligible >= 4 && econ.retention.d1.retained >= 1);
    assert.ok(econ.retention.d7.eligible >= 3 && econ.retention.d7.retained >= 1);
    assert.ok(econ.retention.d30.eligible >= 2 && econ.retention.d30.retained >= 1);
    assert.equal(econ.viral.activeShareLinks, 1);
    assert.equal(econ.viral.publishedApps, 1);
    delete process.env.MODEL_PRICES;
  });

  await t("shared chats automatically include owner referral code and viral templates stay CSP-clean", async () => {
    const u = await db.insert("INSERT INTO users(username,password_hash,role,plan) VALUES('viral_owner','h','user','free')");
    const cid = await db.insert("INSERT INTO conversations(user_id,title,mode) VALUES(?,?,?)", u, "Physics help", "chat");
    await db.insert("INSERT INTO messages(user_id,conversation_id,role,content) VALUES(?,?,?,?)", u, cid, "user", "Explain gravity");
    const created = await shares.create(u, cid);
    const viewed = await shares.view(created.token);
    const expectedCode = await referrals.getOrCreateCode(u);
    assert.equal(viewed.refCode, expectedCode);

    const shareHtml = fs.readFileSync(path.join(repo, "public", "share.html"), "utf8");
    assert.ok(shareHtml.includes('href="{{REF_URL}}"'));
    assert.ok(shareHtml.includes('name="twitter:card"'));
    assert.ok(shareHtml.includes('property="og:url"'));

    const hostHtml = fs.readFileSync(path.join(repo, "public", "app-host.html"), "utf8");
    assert.ok(hostHtml.includes('href="{{REF_URL}}"'));
    assert.ok(hostHtml.includes('property="og:title"'));
    assert.ok(hostHtml.includes('sandbox", "allow-scripts allow-forms allow-modals allow-popups"'));
    assert.ok(!hostHtml.includes("allow-same-origin"));
  });

  await t("new SEO landing pages (/study, /app-builder, /research) render clean SEO/JSON-LD and are CSP-enforced", async () => {
    const cfg = await credits.config();
    const cases = [
      ["/study", publicPages.renderStudyPage({ baseUrl: "https://ezer.uk", creditsConfig: cfg, dailyLimits: cfg.dailyLimits }), "Study"],
      ["/app-builder", publicPages.renderAppBuilderPage({ baseUrl: "https://ezer.uk", creditsConfig: cfg, dailyLimits: cfg.dailyLimits }), "App Builder"],
      ["/research", publicPages.renderResearchPage({ baseUrl: "https://ezer.uk", creditsConfig: cfg, dailyLimits: cfg.dailyLimits }), "Research"]
    ];
    for (const [route, html, keyword] of cases) {
      const $ = assertCleanSeoHtml(html, route);
      assert.ok($("title").text().includes(keyword), `${route} title should include ${keyword}`);
      assert.equal($('link[rel="canonical"]').attr("href"), `https://ezer.uk${route}`);
      assert.equal($('meta[property="og:url"]').attr("content"), `https://ezer.uk${route}`);
      assert.equal($('meta[name="twitter:card"]').attr("content"), "summary_large_image");
      const ld = JSON.parse($('script[type="application/ld+json"]').text());
      assert.ok(Array.isArray(ld["@graph"]) && ld["@graph"].length === 2);
      assert.equal(ld["@graph"][0]["@type"], "SoftwareApplication");
      assert.equal(ld["@graph"][1]["@type"], "FAQPage");
      assert.ok(!/\/games\//i.test(html), `${route} must not touch Arcade`);
      assert.ok(csp.ENFORCED_PAGES.includes(route), `${route} must be in ENFORCED_PAGES`);
      assert.equal(csp.isEnforcedPath(route), true);
    }
  });

  await t("context.js keeps short technical terms (SQL, API, C++, C#, AI) and avoids substring false matches", () => {
    const t1 = context.terms("Help me debug my C++ and SQL API for an AI app in the UK");
    for (const tok of ["c++", "sql", "api", "ai", "uk"]) {
      assert.ok(t1.includes(tok), `expected "${tok}" in ${JSON.stringify(t1)}`);
    }
    const rows = [
      ...Array.from({ length: 25 }, (_, i) => ({ content: `He said it might rain on day ${i}` })),
      { content: "Working on a personal AI tutor project" },
      { content: "Prefers C++ for competitive programming" }
    ];
    const pickedAi = context.rankMemories(rows, "tips for my AI project", 5).map(r => r.content);
    assert.ok(pickedAi.includes("Working on a personal AI tutor project"), "AI memory must be picked over 'said/rain' filler");
    const pickedCpp = context.rankMemories(rows, "how do vectors work in C++?", 5).map(r => r.content);
    assert.ok(pickedCpp.includes("Prefers C++ for competitive programming"), "C++ memory must be picked");
    // Ensure 'ai' alone does not false-match 'said' or 'rain'
    const onlyFiller = Array.from({ length: 10 }, (_, i) => ({ content: `He said it might rain ${i}` }));
    onlyFiller.push({ content: "Uses AI daily" });
    const pickedStrict = context.rankMemories(onlyFiller, "AI", 3).map(r => r.content);
    assert.ok(pickedStrict.includes("Uses AI daily"), "whole-word AI match beats 'said/rain' rows");
  });

  await db.close();
  done("growth-value");
})();
