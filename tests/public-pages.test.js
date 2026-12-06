// Unit tests for public logged-out /features and /pricing pages + SEO + CSP compliance.
const assert = require("node:assert/strict");
const cheerio = require("cheerio");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("public-pages");
const { init } = require(repo + "/lib/db.js");
const credits = require(repo + "/lib/credits.js");
const limits = require(repo + "/lib/limits.js");
const csp = require(repo + "/lib/csp.js");
const publicPages = require(repo + "/lib/public-pages.js");

function assertCleanHtml(html, label) {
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
    const type = String(el.attribs?.type || "").toLowerCase();
    assert.ok(type === "application/ld+json", `${label} must not include third-party or inline executable scripts`);
  });
  return $;
}

(async () => {
  await init();

  await t("/features page renders strong SEO tags, JSON-LD, zero inline handlers, and does not touch Arcade", () => {
    const html = publicPages.renderFeaturesPage({ baseUrl: "https://ezer.uk" });
    const $ = assertCleanHtml(html, "/features");
    assert.ok($("title").text().includes("Features") && $("title").text().includes("Ezer"));
    assert.ok(($('meta[name="description"]').attr("content") || "").length > 60);
    assert.equal($('link[rel="canonical"]').attr("href"), "https://ezer.uk/features");
    assert.equal($('meta[property="og:url"]').attr("content"), "https://ezer.uk/features");
    const ld = JSON.parse($('script[type="application/ld+json"]').text());
    assert.equal(ld["@type"], "SoftwareApplication");
    assert.ok(!/\/games\//i.test(html), "/features must not link to or modify Arcade");
  });

  await t("/pricing page pulls plans, limits, and prices strictly from existing code config", async () => {
    const cfg = await credits.config();
    const htmlOff = publicPages.renderPricingPage({
      baseUrl: "https://ezer.uk",
      creditsConfig: cfg,
      dailyLimits: cfg.dailyLimits,
      billingEnabled: false,
      trialDays: 7
    });
    const $ = assertCleanHtml(htmlOff, "/pricing");
    assert.ok($("title").text().includes("£4.99") && $("title").text().includes("£9.99"));
    assert.equal($('link[rel="canonical"]').attr("href"), "https://ezer.uk/pricing");
    assert.ok(htmlOff.includes("500 Ezer Credits"));
    assert.ok(htmlOff.includes("2,500 Ezer Credits"));
    assert.ok(htmlOff.includes("£0") && htmlOff.includes("£4.99") && htmlOff.includes("£9.99"));
    assert.ok(htmlOff.includes("Planned pricing"));
    const pricingText = $("body").text();
    for (const meta of Object.values(limits.TOOLS)) {
      assert.ok(pricingText.includes(meta.label), `/pricing comparison table should list ${meta.label}`);
    }
    const ld = JSON.parse($('script[type="application/ld+json"]').text());
    assert.equal(ld.offers.length, 3);
    assert.deepEqual(ld.offers.map(o => o.price), ["0", "4.99", "9.99"]);
    assert.ok(!/\/games\//i.test(htmlOff), "/pricing must not link to or modify Arcade");

    const htmlOn = publicPages.renderPricingPage({
      baseUrl: "https://ezer.uk",
      creditsConfig: cfg,
      dailyLimits: cfg.dailyLimits,
      billingEnabled: true,
      trialDays: 7
    });
    assert.ok(htmlOn.includes("7-day free trial available"));
    assert.ok(!htmlOn.includes("Planned pricing"));
  });

  await t("/features and /pricing are registered as enforced CSP pages", () => {
    assert.ok(csp.ENFORCED_PAGES.includes("/features"));
    assert.ok(csp.ENFORCED_PAGES.includes("/pricing"));
    assert.equal(csp.isEnforcedPath("/features"), true);
    assert.equal(csp.isEnforcedPath("/pricing"), true);
  });

  done("public-pages");
})();
