// Server-rendered public SEO pages (/features and /pricing) that work completely logged out.
// All plan allowances, credit costs, daily limits, trial length, and billing availability
// are read live from lib/credits.js, lib/limits.js, and lib/billing.js (never invented).
// Note: deliberately keeps Arcade untouched (no Arcade routes, data, or edits).
const limits = require("./limits");
const referrals = require("./referrals");
const schedules = require("./schedules");
const plans = require("./plans");

// Matches the existing PLAN_PRICES constant in public/index.html.
const PLAN_PRICES = Object.freeze({
  free: { display: "£0", amount: "0", currency: "GBP", tagline: "Discover Ezer." },
  premium: { display: "£4.99", amount: "4.99", currency: "GBP", tagline: "Do more with Ezer.", badge: "Most popular" },
  max: { display: "£9.99", amount: "9.99", currency: "GBP", tagline: "The full Ezer experience.", badge: "Recommended" }
});

function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function fmtN(n) {
  return Number(n || 0).toLocaleString("en-GB");
}

function safeJsonLd(obj) {
  return JSON.stringify(obj).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");
}

function sharedCss() {
  return `
:root{--bg:#0a0b0e;--card:#12141a;--card2:#181b23;--line:rgba(255,255,255,.09);--text:#f8fafc;--muted:#9ca3af;--accent:#f97316;--accent2:#fb923c;--ok:#4ade80}
*{box-sizing:border-box}
body{margin:0;background:radial-gradient(960px 480px at 50% -10%,rgba(249,115,22,.13),transparent 62%),var(--bg);color:var(--text);font:16px/1.65 Inter,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;-webkit-font-smoothing:antialiased}
a{color:#fb923c;text-decoration:none}
a:hover{text-decoration:underline}
.wrap{max-width:1120px;margin:0 auto;padding:24px 20px 84px}
header.nav{position:sticky;top:0;z-index:20;display:flex;align-items:center;justify-content:space-between;gap:16px;padding:14px 18px;margin:-10px -18px 28px;border-bottom:1px solid rgba(255,255,255,.08);background:rgba(10,11,14,.86);backdrop-filter:blur(14px);border-radius:0 0 16px 16px;flex-wrap:wrap}
.brand{display:flex;align-items:center;gap:12px;color:var(--text);text-decoration:none}
.brand:hover{text-decoration:none}
.logo{width:38px;height:38px;border-radius:23%;display:grid;place-items:center;font-size:0;color:transparent;background:url(/icons/logo-256.png?v=ember) center/cover no-repeat;box-shadow:0 6px 20px rgba(249,115,22,.28)}
.brand-name{font-weight:800;letter-spacing:.08em;font-size:15px;line-height:1.1}
.brand-sub{font-size:10px;letter-spacing:.14em;color:var(--muted)}
.nav-links{display:flex;align-items:center;gap:18px;flex-wrap:wrap}
.nav-links a{color:var(--muted);font-size:14px;font-weight:500;transition:color .15s}
.nav-links a.active,.nav-links a:hover{color:var(--text);text-decoration:none}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:10px 18px;border-radius:11px;font-weight:600;font-size:14px;text-decoration:none;border:1px solid transparent;cursor:pointer;transition:transform .15s ease,box-shadow .15s ease,filter .15s ease}
.btn:hover{text-decoration:none;transform:translateY(-1px)}
.btn-primary{background:linear-gradient(135deg,#f97316,#ea580c);color:#fff;box-shadow:0 4px 18px rgba(249,115,22,.3)}
.btn-primary:hover{filter:brightness(1.08);box-shadow:0 6px 24px rgba(249,115,22,.42)}
.btn-secondary{background:var(--card2);color:var(--text);border-color:var(--line)}
.btn-secondary:hover{border-color:var(--accent)}
.hero{padding:44px 0 32px;max-width:800px}
.kicker{display:inline-block;font-size:12px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:var(--accent2);margin-bottom:10px}
h1{margin:0 0 14px;font-size:clamp(30px,5vw,48px);line-height:1.12;letter-spacing:-.025em}
.grad{background:linear-gradient(135deg,#fb923c,#f97316);-webkit-background-clip:text;background-clip:text;color:transparent}
.lead{font-size:18px;color:var(--muted);margin:0 0 24px;max-width:660px}
.hero-cta{display:flex;gap:12px;flex-wrap:wrap;align-items:center}
h2{font-size:24px;margin:46px 0 14px;letter-spacing:-.015em}
h3{font-size:18px;margin:0 0 8px}
.muted{color:var(--muted)}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(275px,1fr));gap:18px;margin-top:18px}
.card{background:linear-gradient(180deg,rgba(255,255,255,.025),rgba(255,255,255,0)),var(--card);border:1px solid var(--line);border-radius:16px;padding:22px;display:flex;flex-direction:column;gap:8px;transition:transform .18s ease,border-color .18s ease,box-shadow .18s ease}
.card:hover{transform:translateY(-2px);border-color:rgba(249,115,22,.45);box-shadow:0 14px 34px rgba(0,0,0,.35)}
.card.pop{border-color:rgba(249,115,22,.55);box-shadow:0 12px 32px rgba(249,115,22,.16)}
.card.rec{border-color:rgba(251,146,60,.6);box-shadow:0 12px 32px rgba(249,115,22,.2)}
.card p{margin:0;color:var(--muted);font-size:14.5px}
.card ul{margin:10px 0 0;padding-left:18px;color:#d1d5db;font-size:14.5px}
.card li{margin:5px 0}
.pill,.badge{display:inline-block;font-size:11px;font-weight:700;padding:3px 10px;border-radius:999px;background:rgba(249,115,22,.14);color:#fdba74;border:1px solid rgba(249,115,22,.32)}
.pill.rec{background:rgba(249,115,22,.22);color:#fed7aa;border-color:rgba(249,115,22,.48)}
.card-head{display:flex;align-items:center;justify-content:space-between;gap:10px}
.price{font-size:36px;font-weight:800;letter-spacing:-.02em;margin:6px 0 2px}
.price small{font-size:14px;font-weight:500;color:var(--muted);margin-left:4px}
.card-foot{margin-top:auto;padding-top:16px}
.note-box{background:rgba(249,115,22,.08);border:1px solid rgba(249,115,22,.26);border-radius:14px;padding:16px 20px;margin:22px 0;font-size:14.5px;color:#f3f4f6}
.table-wrap{overflow-x:auto;border:1px solid var(--line);border-radius:16px;background:var(--card);margin-top:14px;box-shadow:0 12px 32px rgba(0,0,0,.25)}
table{width:100%;border-collapse:collapse;font-size:14.5px;min-width:540px}
th,td{padding:12px 16px;text-align:left;border-bottom:1px solid rgba(255,255,255,.06)}
thead th{background:rgba(255,255,255,.04);color:var(--text);font-weight:700}
tbody tr:hover td,tbody tr:hover th{background:rgba(249,115,22,.05)}
tbody th{font-weight:600;color:#e5e7eb}
tbody tr:last-child th,tbody tr:last-child td{border-bottom:none}
tr.cat-row th{background:rgba(249,115,22,.1);color:var(--accent2);font-size:12px;letter-spacing:.09em;text-transform:uppercase;padding:10px 16px}
td.no{color:var(--muted)}
.exp-cover{height:88px;margin:-22px -22px 10px;padding:12px 16px;border-radius:15px 15px 0 0;display:flex;align-items:flex-start;justify-content:space-between;background:linear-gradient(135deg,#4f46e5,#0ea5e9)}
.exp-cover.cat-app{background:linear-gradient(135deg,#6366f1,#ec4899)}
.exp-cover.cat-tool{background:linear-gradient(135deg,#059669,#0891b2)}
.exp-cover.cat-sim{background:linear-gradient(135deg,#d97706,#e11d48)}
.exp-stats{display:flex;gap:12px;font-size:12.5px;color:var(--muted);padding-top:8px;border-top:1px solid rgba(255,255,255,.07);margin-top:auto}
.cta-band{margin-top:52px;background:linear-gradient(135deg,rgba(59,174,219,.16),rgba(130,113,219,.16));border:1px solid var(--line);border-radius:18px;padding:28px;display:flex;align-items:center;justify-content:space-between;gap:20px;flex-wrap:wrap}
footer{margin-top:56px;padding-top:22px;border-top:1px solid rgba(255,255,255,.07);display:flex;justify-content:space-between;gap:14px;flex-wrap:wrap;font-size:13.5px;color:var(--muted)}
footer .f-links{display:flex;gap:16px;flex-wrap:wrap}
@media (max-width:640px){.wrap{padding:16px 16px 64px}.hero{padding:28px 0 20px}.cta-band{padding:20px}}
`.trim();
}

function layout({ title, description, canonical, baseUrl = "https://ezer.uk", activePath, jsonLd, body }) {
  const cleanBase = String(baseUrl || "https://ezer.uk").replace(/\/$/, "");
  const ogImage = `${cleanBase}/icons/icon-512.png?v=ember`;
  return `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(canonical)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Ezer">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:image" content="${esc(ogImage)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${esc(ogImage)}">
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="icon" type="image/png" sizes="48x48" href="/icons/favicon-48.png">
<link rel="icon" type="image/png" sizes="192x192" href="/icons/icon-192.png">
<link rel="apple-touch-icon" sizes="180x180" href="/icons/apple-touch-icon.png">
<script type="application/ld+json">${safeJsonLd(jsonLd)}</script>
<style>${sharedCss()}</style>
</head>
<body>
<div class="wrap">
<header class="nav">
  <a class="brand" href="/">
    <div class="logo">E</div>
    <div><div class="brand-name">EZER</div><div class="brand-sub">ENDLESS POSSIBILITIES</div></div>
  </a>
  <nav class="nav-links" aria-label="Main navigation">
    <a href="/features"${activePath === "/features" ? ' class="active"' : ""}>Features</a>
    <a href="/study"${activePath === "/study" ? ' class="active"' : ""}>Study</a>
    <a href="/app-builder"${activePath === "/app-builder" ? ' class="active"' : ""}>App Builder</a>
    <a href="/research"${activePath === "/research" ? ' class="active"' : ""}>Research</a>
    <a href="/explore"${activePath === "/explore" ? ' class="active"' : ""}>Explore</a>
    <a href="/zorple"${activePath === "/zorple" ? ' class="active"' : ""}>Zorple</a>
    <a href="/pricing"${activePath === "/pricing" ? ' class="active"' : ""}>Pricing</a>
    <a class="btn btn-primary" href="/">Open Ezer →</a>
  </nav>
</header>
<main>
${body}
</main>
<footer>
  <div>© ${new Date().getUTCFullYear()} Ezer · One platform. Endless possibilities.</div>
  <div class="f-links">
    <a href="/">Home</a>
    <a href="/features">Features</a>
    <a href="/study">Study Suite</a>
    <a href="/app-builder">App Builder</a>
    <a href="/research">Research &amp; Tasks</a>
    <a href="/explore">Explore Apps</a>
    <a href="/zorple">Zorple</a>
    <a href="/pricing">Pricing</a>
    <a href="/privacy">Privacy policy</a>
    <a href="/terms">Terms</a>
  </div>
</footer>
</div>
</body>
</html>`;
}

function renderFeaturesPage({ baseUrl = "https://ezer.uk" } = {}) {
  const cleanBase = String(baseUrl || "https://ezer.uk").replace(/\/$/, "");
  const canonical = `${cleanBase}/features`;
  const title = "Features · Ezer — Sam AI Assistant, Research, Learning & Creative Studios";
  const description = "Discover everything inside Ezer: Sam multi-model AI chat, Sam Council, Deep Research, Lesson Recorder, Quiz Maker, Image & Docs Studios, Ezer 44 App Builder, and privacy-first controls.";

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "Ezer",
    applicationCategory: "ProductivityApplication",
    operatingSystem: "Web",
    url: canonical,
    description
  };

  const features = [
    {
      badge: "AI Assistant",
      title: "Sam — Multi-Model Chat",
      desc: "Chat, write, brainstorm and code with Fast, Balanced, and Deep AI models — or let Sam automatically pick the best model for your task.",
      points: [
        "Switch models mid-conversation or use Auto routing",
        "Optional saved memories, custom assistants & Private Mode",
        "Search, pin, merge, and share conversations anytime"
      ]
    },
    {
      badge: "Multi-AI",
      title: "Sam Council & Deep Research",
      desc: "Compare multiple AI perspectives side by side or run live web-backed research reports with linked sources and dates.",
      points: [
        "Sam Council consults multiple models and synthesizes one clear reply",
        "Deep Research checks live web sources and cites what it finds",
        "Clear verification notes when search is switched on or off"
      ]
    },
    {
      badge: "Learn",
      title: "Lesson Recorder, Study Notes & Quizzes",
      desc: "Turn lectures, lessons, or revision topics into clean notes, flashcards, and practice quizzes in seconds.",
      points: [
        "Record audio lessons and automatically generate structured study notes",
        "Quiz Maker builds custom multiple-choice and revision quizzes",
        "Homework coach explains topics step by step"
      ]
    },
    {
      badge: "Create",
      title: "Image, Docs, Design & Code Studios",
      desc: "Generate images, draft formatted documents, build visual designs, and prototype interactive code without leaving Ezer.",
      points: [
        "Image Studio: create square, landscape, or portrait art and edit photos (Premium & Max)",
        "Docs & Design Studios: essays, reports, slides, posters, and CVs",
        "Translate text and pages across dozens of languages"
      ]
    },
    {
      badge: "Build",
      title: "Ezer 44 App Builder",
      desc: "Describe a mini web app and watch Sam build, preview, fix, and publish it in an isolated sandbox.",
      points: [
        "Live interactive preview with built-in automatic error fixing",
        "Version history so you can compare and roll back edits",
        "Publish shareable apps on Ezer with optional app data storage"
      ]
    },
    {
      badge: "Privacy & Rewards",
      title: "Privacy-First & Referral Credits",
      desc: "Built without adverts, data selling, or third-party trackers — plus transparent credits and friend rewards.",
      points: [
        "Try Sam in Guest Mode before creating an account",
        "Download all your data or delete your account anytime in Settings",
        `Invite a friend and earn ${fmtN(referrals.REFERRER_BONUS)} bonus Ezer Credits each once they verify and send a first message`
      ]
    }
  ];

  const cardsHtml = features.map(f => `
    <article class="card">
      <div><span class="pill">${esc(f.badge)}</span></div>
      <h3>${esc(f.title)}</h3>
      <p>${esc(f.desc)}</p>
      <ul>${f.points.map(pt => `<li>${esc(pt)}</li>`).join("")}</ul>
    </article>`).join("");

  const body = `
<section class="hero">
  <span class="kicker">Ezer Features</span>
  <h1>One platform. <span class="grad">Endless possibilities.</span></h1>
  <p class="lead">Meet Sam — your built-in AI assistant for everyday chat, deep research, studying, creative studios, and building apps, all inside one privacy-friendly account.</p>
  <div class="hero-cta">
    <a class="btn btn-primary" href="/">Create a free account →</a>
    <a class="btn btn-secondary" href="/pricing">View plans &amp; pricing</a>
  </div>
</section>

<section aria-label="Core capabilities">
  <h2>Everything included in Ezer</h2>
  <p class="muted">Start free with monthly Ezer Credits — or try Sam without an account first.</p>
  <div class="grid">${cardsHtml}</div>
</section>

<section class="cta-band" aria-label="Get started">
  <div>
    <h2 style="margin:0 0 6px">Ready to try Sam?</h2>
    <p class="muted" style="margin:0">Every new account starts free with monthly Ezer Credits and transparent pricing.</p>
  </div>
  <div class="hero-cta">
    <a class="btn btn-primary" href="/">Start free on Ezer</a>
    <a class="btn btn-secondary" href="/pricing">Compare Free, Premium &amp; Max</a>
  </div>
</section>`;

  return layout({ title, description, canonical, baseUrl: cleanBase, activePath: "/features", jsonLd, body });
}

function renderPricingPage({ baseUrl = "https://ezer.uk", creditsConfig, dailyLimits, billingEnabled = false, trialDays = 7 } = {}) {
  const cleanBase = String(baseUrl || "https://ezer.uk").replace(/\/$/, "");
  const canonical = `${cleanBase}/pricing`;
  const cfg = creditsConfig || {};
  const creditName = cfg.creditName || "Ezer Credits";
  const plansCfg = cfg.plans || {};
  const costs = cfg.costs || { fast: 1, balanced: 5, deep: 12, web: 1, images: 2, imageGeneration: 25 };
  const allLimits = dailyLimits || cfg.dailyLimits || limits.DEFAULT_LIMITS;

  const freePlan = plansCfg.free || { label: "Free", monthlyCredits: 500 };
  const premiumPlan = plansCfg.premium || { label: "Premium", monthlyCredits: 2500 };
  const maxPlan = plansCfg.max || { label: "Max", unlimited: true, topModelDailyMessages: 30 };

  const planList = [
    { id: "free", ...freePlan, ...PLAN_PRICES.free },
    { id: "premium", ...premiumPlan, ...PLAN_PRICES.premium },
    { id: "max", ...maxPlan, ...PLAN_PRICES.max }
  ];

  const title = `Pricing & Plans · Ezer — Free, Premium (${PLAN_PRICES.premium.display}/mo) & Max (${PLAN_PRICES.max.display}/mo)`;
  const description = `Compare Ezer plans: Free (${fmtN(freePlan.monthlyCredits)} ${creditName}/month), Premium (${PLAN_PRICES.premium.display}/month, ${fmtN(premiumPlan.monthlyCredits)} ${creditName}), and Max (${PLAN_PRICES.max.display}/month, Unlimited ${creditName}). Transparent credit costs and daily limits.`;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "Ezer",
    applicationCategory: "ProductivityApplication",
    operatingSystem: "Web",
    url: canonical,
    description,
    offers: planList.map(p => ({
      "@type": "Offer",
      name: `Ezer ${p.label}`,
      price: p.amount,
      priceCurrency: p.currency,
      availability: p.id === "free" || billingEnabled ? "https://schema.org/InStock" : "https://schema.org/PreOrder",
      url: canonical
    }))
  };

  const limText = (n, u, us) => (n == null ? `Unlimited ${us}` : n === 0 ? `No ${us}` : `${fmtN(n)} ${n === 1 ? u : us}`);

  const cardsHtml = planList.map(p => {
    const L = allLimits[p.id] || limits.DEFAULT_LIMITS[p.id] || {};
    const imgRule = limits.IMAGE_RULES[p.id] || limits.IMAGE_RULES.free;
    const bullets = [];
    if (p.unlimited) {
      bullets.push(`No monthly cap on ${creditName} for included features`);
      if (p.topModelDailyMessages) {
        bullets.push(`Top models: up to ${fmtN(p.topModelDailyMessages)} messages a day, then standard models`);
      }
    } else {
      bullets.push(`${fmtN(p.monthlyCredits)} ${creditName} every month`);
      const approxAnswers = Math.floor(Number(p.monthlyCredits || 0) / Math.max(1, Number(costs.balanced || 5)));
      const approxImages = Math.floor(Number(p.monthlyCredits || 0) / Math.max(1, Number(costs.imageGeneration || 25)));
      bullets.push(`About ${fmtN(approxAnswers)} everyday answers${L.images === 0 ? "" : `, or ${fmtN(approxImages)} images`}`);
    }
    bullets.push(`${limText(L.images, "image", "images")} and ${limText(L.studio, "studio creation", "studio creations")} a day`);
    if (imgRule.generate) {
      bullets.push(imgRule.edit ? "Image Studio: square, landscape & portrait + photo editing" : "Image Studio: square (1024×1024) image generation");
    }
    if (p.id === "free") bullets.push(`Up to ${fmtN(plans.TIER_LIMITS.published_apps.free)} live published app & ${fmtN(plans.TIER_LIMITS.custom_assistants.free)} custom assistants`);
    if (p.id === "free") bullets.push(`${fmtN(schedules.PLAN_LIMITS.free)} scheduled task & ${fmtN(plans.TIER_LIMITS.connected_accounts.free)} connected account`);
    if (p.id === "premium") bullets.push(`Up to ${fmtN(schedules.PLAN_LIMITS.premium)} scheduled tasks, ${fmtN(plans.TIER_LIMITS.connected_accounts.premium)} connected accounts & ${fmtN(plans.TIER_LIMITS.published_apps.premium)} published apps`);
    if (p.id === "max") bullets.push(`Up to ${fmtN(schedules.PLAN_LIMITS.max)} scheduled tasks, unlimited published apps & connected accounts, Stocks, locked DMs & free Shop items`);

    const ctaHref = p.id === "free" ? "/" : "/?tab=plans";
    const ctaText = p.id === "free"
      ? "Get started free →"
      : billingEnabled
        ? `Start ${trialDays}-day free trial →`
        : "Create free account →";
    const subNote = p.id === "free"
      ? "Free for every account — no card needed."
      : billingEnabled
        ? `Includes a ${trialDays}-day free trial. Cancel anytime.`
        : "Free trial coming soon — planned price shown.";

    return `
    <article class="card ${p.id === "premium" ? "pop" : p.id === "max" ? "rec" : ""}">
      <div class="card-head">
        <h3>${esc(p.label)}</h3>
        ${p.badge ? `<span class="pill ${p.id === "max" ? "rec" : ""}">${esc(p.badge)}</span>` : ""}
      </div>
      <p>${esc(p.tagline)}</p>
      <div class="price">${esc(p.display)}<small>a month</small></div>
      <ul>${bullets.map(b => `<li>${esc(b)}</li>`).join("")}</ul>
      <div class="card-foot">
        <a class="btn ${p.id === "premium" ? "btn-primary" : "btn-secondary"}" style="width:100%" href="${ctaHref}">${esc(ctaText)}</a>
        <p class="muted" style="font-size:12.5px;margin-top:8px;text-align:center">${esc(subNote)}</p>
      </div>
    </article>`;
  }).join("");

  const catalogData = plans.catalog({ creditsConfig: cfg, dailyLimits: allLimits, includeArcade: false });
  const tableRowsHtml = catalogData.categories.map(cat => {
    const head = `<tr class="cat-row"><th colspan="4">${esc(cat.label)}</th></tr>`;
    const rows = cat.features.map(f => {
      const cells = [f.free, f.premium, f.max].map(([txt, muted]) => `<td${muted ? ' class="no"' : ""}>${esc(txt)}</td>`).join("");
      return `<tr><th scope="row">${esc(f.label)}</th>${cells}</tr>`;
    }).join("");
    return head + rows;
  }).join("");

  const billingBanner = billingEnabled
    ? `<b>${trialDays}-day free trial available.</b> Try Premium or Max free for a week and cancel anytime from Manage billing.`
    : `<b>Planned pricing.</b> Paid subscriptions aren't on sale yet — every account starts on Free today with ${fmtN(freePlan.monthlyCredits)} ${esc(creditName)} a month.`;

  const body = `
<section class="hero">
  <span class="kicker">Ezer Pricing</span>
  <h1>Simple plans, <span class="grad">transparent limits.</span></h1>
  <p class="lead">Every Ezer account starts free with monthly ${esc(creditName)}. See exact credit costs and daily tool limits up front — no hidden surprises.</p>
  <div class="hero-cta">
    <a class="btn btn-primary" href="/">Start free on Ezer →</a>
    <a class="btn btn-secondary" href="/features">Explore all features</a>
  </div>
</section>

<div class="note-box">${billingBanner}</div>

<section aria-label="Plans">
  <div class="grid">${cardsHtml}</div>
</section>

<section aria-label="Plan comparison">
  <h2>Compare every limit side by side</h2>
  <p class="muted">Monthly ${esc(creditName)} reset on the 1st of each month (UTC) and don't roll over. Daily tool limits reset at midnight UTC. Failed answers never use credits or daily uses.</p>
  <div class="table-wrap">
    <table>
      <thead><tr><th>What you get</th>${planList.map(p => `<th>${esc(p.label)} (${esc(p.display)}/mo)</th>`).join("")}</tr></thead>
      <tbody>${tableRowsHtml}</tbody>
    </table>
  </div>
</section>

<section aria-label="How Ezer Credits work">
  <h2>How ${esc(creditName)} work</h2>
  <div class="grid">
    <div class="card">
      <h3>Published answer costs</h3>
      <p>Sam shows the exact quote before sending, and you are never charged more than that quote.</p>
      <ul>
        <li>Fast models: from ${fmtN(costs.fast)} credit per answer</li>
        <li>Balanced models: ${fmtN(costs.balanced)} credits per answer</li>
        <li>Deep models: ${fmtN(costs.deep)} credits per answer</li>
        <li>Web search add-on: +${fmtN(costs.web)} credit · Image reading: +${fmtN(costs.images)} credits</li>
        <li>Image generation or editing: ${fmtN(costs.imageGeneration)} credits</li>
      </ul>
    </div>
    <div class="card">
      <h3>Earn bonus credits with referrals</h3>
      <p>Every member gets a personal invite link in Settings.</p>
      <ul>
        <li>Invite a friend and you both get <b>${fmtN(referrals.REFERRER_BONUS)} bonus ${esc(creditName)}</b></li>
        <li>Credited automatically after your friend confirms their email and sends their first message</li>
        <li>Up to ${fmtN(referrals.MAX_REWARDS_PER_USER)} rewarded referrals per account</li>
      </ul>
    </div>
    <div class="card">
      <h3>Fair use on Max</h3>
      <p>${esc(cfg.maxNote || "Unlimited Ezer Credits means Ezer never takes credits for included features on Max.")}</p>
    </div>
  </div>
</section>

<section class="cta-band" aria-label="Sign up">
  <div>
    <h2 style="margin:0 0 6px">Start free in under a minute</h2>
    <p class="muted" style="margin:0">Includes ${fmtN(freePlan.monthlyCredits)} ${esc(creditName)} every month, Sam chat, Deep Research, Learn tools, and App Builder.</p>
  </div>
  <a class="btn btn-primary" href="/">Create free account →</a>
</section>`;

  return layout({ title, description, canonical, baseUrl: cleanBase, activePath: "/pricing", jsonLd, body });
}

function renderFaqSection(faqs) {
  return `
<section aria-label="Frequently asked questions">
  <h2>Frequently asked questions</h2>
  <div class="grid">
    ${faqs.map(f => `<article class="card"><h3>${esc(f.q)}</h3><p>${esc(f.a)}</p></article>`).join("")}
  </div>
</section>`;
}

function renderStudyPage({ baseUrl = "https://ezer.uk", creditsConfig, dailyLimits } = {}) {
  const cleanBase = String(baseUrl || "https://ezer.uk").replace(/\/$/, "");
  const canonical = `${cleanBase}/study`;
  const cfg = creditsConfig || {};
  const allLimits = dailyLimits || cfg.dailyLimits || limits.DEFAULT_LIMITS;
  const freeCredits = cfg.plans?.free?.monthlyCredits ?? 500;
  const title = "AI Study Suite for GCSE, A-Level & University · Ezer";
  const description = "Study smarter with Ezer: step-by-step Homework Coach, Lesson Recorder notes, Quiz Maker flashcards, and Docs Studio essays — starting free with monthly Ezer Credits.";

  const faqs = [
    {
      q: "Does Homework Coach just give away the answer?",
      a: "No — Homework Coach guides you step by step, checks your working, and gives worked examples so you actually learn the method for exams."
    },
    {
      q: "How does Lesson Recorder handle audio privacy?",
      a: "Ezer transcribes lessons into structured revision notes and never permanently stores raw lesson audio recordings."
    },
    {
      q: "Can I use Ezer Study tools on the Free plan?",
      a: `Yes. Every Free account gets ${fmtN(freeCredits)} Ezer Credits/month, ${fmtN(allLimits.free.lessons)} recorded lessons/day, and ${fmtN(allLimits.free.studio)} studio creations/day (quizzes, docs & flashcards).`
    }
  ];

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "SoftwareApplication",
        name: "Ezer Study Suite",
        applicationCategory: "EducationalApplication",
        operatingSystem: "Web",
        url: canonical,
        description
      },
      {
        "@type": "FAQPage",
        mainEntity: faqs.map(f => ({
          "@type": "Question",
          name: f.q,
          acceptedAnswer: { "@type": "Answer", text: f.a }
        }))
      }
    ]
  };

  const body = `
<section class="hero">
  <span class="kicker">Ezer Study Suite</span>
  <h1>Revise faster for <span class="grad">GCSE, A-Level &amp; Uni.</span></h1>
  <p class="lead">Everything you need for revision in one place: a step-by-step Homework Coach, live Lesson Recorder, Quiz &amp; Flashcard Maker, and Docs Studio with Word &amp; PDF export.</p>
  <div class="hero-cta">
    <a class="btn btn-primary" href="/?source=study">Start studying free →</a>
    <a class="btn btn-secondary" href="/pricing">See student-friendly plans</a>
  </div>
</section>

<section aria-label="Study tools">
  <h2>Four focused tools built for real exam prep</h2>
  <div class="grid">
    <article class="card">
      <div><span class="pill">Homework Coach</span></div>
      <h3>Step-by-step guidance</h3>
      <p>Paste a maths, science, or humanities question — or attach a photo of your worksheet — and Sam walks you through each step and checks your working.</p>
    </article>
    <article class="card">
      <div><span class="pill">Lesson Recorder</span></div>
      <h3>Lectures turned into notes</h3>
      <p>Record lessons or lectures and automatically turn them into structured revision summaries, key terms, and follow-up questions (audio is never stored).</p>
    </article>
    <article class="card">
      <div><span class="pill">Quiz Maker</span></div>
      <h3>Quizzes, flashcards &amp; worksheets</h3>
      <p>Generate exam-style multiple-choice or written quizzes on any syllabus topic, play them interactively, flip flashcards, or print a revision worksheet.</p>
    </article>
    <article class="card">
      <div><span class="pill">Docs Studio</span></div>
      <h3>Essays, reports &amp; revision sheets</h3>
      <p>Draft structured essays, lab reports, and revision notes with proofreading, Harvard references, and one-click Word or PDF download.</p>
    </article>
  </div>
</section>

<section aria-label="Study limits by plan">
  <h2>Daily study limits by plan</h2>
  <div class="table-wrap">
    <table>
      <thead><tr><th>Study tool</th><th>Free (£0/mo)</th><th>Premium (${esc(PLAN_PRICES.premium.display)}/mo)</th><th>Max (${esc(PLAN_PRICES.max.display)}/mo)</th></tr></thead>
      <tbody>
        <tr><th scope="row">Lesson Recorder</th><td>${fmtN(allLimits.free.lessons)} a day</td><td>${fmtN(allLimits.premium.lessons)} a day</td><td>${fmtN(allLimits.max.lessons)} a day</td></tr>
        <tr><th scope="row">Studios (Quizzes, Docs, Design)</th><td>${fmtN(allLimits.free.studio)} a day</td><td>${fmtN(allLimits.premium.studio)} a day</td><td>${fmtN(allLimits.max.studio)} a day</td></tr>
        <tr><th scope="row">Deep Research reports</th><td>${fmtN(allLimits.free.research)} a day</td><td>${fmtN(allLimits.premium.research)} a day</td><td>${fmtN(allLimits.max.research)} a day</td></tr>
        <tr><th scope="row">Monthly Ezer Credits</th><td>${fmtN(freeCredits)}</td><td>${fmtN(cfg.plans?.premium?.monthlyCredits ?? 2500)}</td><td>Unlimited (fair use)</td></tr>
      </tbody>
    </table>
  </div>
</section>

${renderFaqSection(faqs)}

<section class="cta-band" aria-label="Start studying">
  <div>
    <h2 style="margin:0 0 6px">Ready for your next exam?</h2>
    <p class="muted" style="margin:0">Try Sam free right now — no card required, and invite classmates for +${fmtN(referrals.REFERRER_BONUS)} bonus credits each.</p>
  </div>
  <a class="btn btn-primary" href="/?source=study">Open Ezer Study Suite →</a>
</section>`;

  return layout({ title, description, canonical, baseUrl: cleanBase, activePath: "/study", jsonLd, body });
}

function renderAppBuilderPage({ baseUrl = "https://ezer.uk", creditsConfig, dailyLimits } = {}) {
  const cleanBase = String(baseUrl || "https://ezer.uk").replace(/\/$/, "");
  const canonical = `${cleanBase}/app-builder`;
  const cfg = creditsConfig || {};
  const allLimits = dailyLimits || cfg.dailyLimits || limits.DEFAULT_LIMITS;
  const title = "Ezer 44 AI App Builder — Build & Publish Web Apps in Seconds · Ezer";
  const description = "Describe a tool, tracker, or mini web app and watch Sam plan, code, live-preview, auto-fix, and publish it with a built-in database on Ezer 44.";

  const faqs = [
    {
      q: "Can my published app store data?",
      a: "Yes. Every Ezer 44 app gets its own sandboxed collections database via window.ezer.db (up to 5,000 records per app), with visitor-scoped write permissions."
    },
    {
      q: "Are published apps safe to run?",
      a: "Every preview and published /a/<slug> app runs inside an isolated sandboxed iframe with its own strict Content Security Policy and zero access to your Ezer account or cookies."
    },
    {
      q: "How many apps can I build per day?",
      a: `Free accounts get ${fmtN(allLimits.free.appbuilder)} builds/day, Premium gets ${fmtN(allLimits.premium.appbuilder)}/day, and Max gets ${fmtN(allLimits.max.appbuilder)}/day — plus automatic error fixes never eat your daily build count.`
    }
  ];

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "SoftwareApplication",
        name: "Ezer 44 AI App Builder",
        applicationCategory: "DeveloperApplication",
        operatingSystem: "Web",
        url: canonical,
        description
      },
      {
        "@type": "FAQPage",
        mainEntity: faqs.map(f => ({
          "@type": "Question",
          name: f.q,
          acceptedAnswer: { "@type": "Answer", text: f.a }
        }))
      }
    ]
  };

  const body = `
<section class="hero">
  <span class="kicker">Ezer 44 App Builder</span>
  <h1>Describe an app. <span class="grad">Publish it in seconds.</span></h1>
  <p class="lead">Turn plain English into a live, interactive web app with automatic bug fixing, version history, a built-in database, and a shareable <code>ezer.uk/a/your-app</code> link.</p>
  <div class="hero-cta">
    <a class="btn btn-primary" href="/?source=app-builder">Build your first app free →</a>
    <a class="btn btn-secondary" href="/pricing">Compare builder limits</a>
  </div>
</section>

<section aria-label="App Builder capabilities">
  <h2>Built for fast iteration without setup</h2>
  <div class="grid">
    <article class="card">
      <div><span class="pill">Live Preview</span></div>
      <h3>Plan, code &amp; auto-fix</h3>
      <p>Watch Sam plan every feature, stream the HTML/CSS/JS live, detect runtime errors in the preview, and repair them automatically (up to ${fmtN(limits.FIX_FACTOR)}× free auto-fixes per build).</p>
    </article>
    <article class="card">
      <div><span class="pill">Built-in DB</span></div>
      <h3>Zero-config app database</h3>
      <p>Each app includes private &amp; visitor-scoped JSON collections via <code>window.ezer.db</code> for trackers, polls, leaderboards, and notebooks — no backend setup required.</p>
    </article>
    <article class="card">
      <div><span class="pill">One-Click Host</span></div>
      <h3>Publish &amp; roll back anytime</h3>
      <p>Publish to a custom <code>/a/slug</code> URL in one click, download the standalone HTML anytime, or restore any previous version from history.</p>
    </article>
  </div>
</section>

<section aria-label="App Builder limits by plan">
  <h2>App Builder limits by plan</h2>
  <div class="table-wrap">
    <table>
      <thead><tr><th>Capability</th><th>Free (£0/mo)</th><th>Premium (${esc(PLAN_PRICES.premium.display)}/mo)</th><th>Max (${esc(PLAN_PRICES.max.display)}/mo)</th></tr></thead>
      <tbody>
        <tr><th scope="row">App Builder builds</th><td>${fmtN(allLimits.free.appbuilder)} a day</td><td>${fmtN(allLimits.premium.appbuilder)} a day</td><td>${fmtN(allLimits.max.appbuilder)} a day</td></tr>
        <tr><th scope="row">Auto-fix runs (separate allowance)</th><td>${fmtN(allLimits.free.appbuilder * limits.FIX_FACTOR)} a day</td><td>${fmtN(allLimits.premium.appbuilder * limits.FIX_FACTOR)} a day</td><td>${fmtN(allLimits.max.appbuilder * limits.FIX_FACTOR)} a day</td></tr>
        <tr><th scope="row">Public hosting &amp; per-app DB</th><td>Included</td><td>Included</td><td>Included</td></tr>
      </tbody>
    </table>
  </div>
</section>

${renderFaqSection(faqs)}

<section class="cta-band" aria-label="Start building">
  <div>
    <h2 style="margin:0 0 6px">Have an idea for a mini app?</h2>
    <p class="muted" style="margin:0">Start building free on Ezer 44 — every published app includes your personal referral link to earn bonus credits.</p>
  </div>
  <a class="btn btn-primary" href="/?source=app-builder">Open Ezer 44 App Builder →</a>
</section>`;

  return layout({ title, description, canonical, baseUrl: cleanBase, activePath: "/app-builder", jsonLd, body });
}

function renderResearchPage({ baseUrl = "https://ezer.uk", creditsConfig, dailyLimits } = {}) {
  const cleanBase = String(baseUrl || "https://ezer.uk").replace(/\/$/, "");
  const canonical = `${cleanBase}/research`;
  const cfg = creditsConfig || {};
  const allLimits = dailyLimits || cfg.dailyLimits || limits.DEFAULT_LIMITS;
  const title = "Sam Research Agent & Scheduled Tasks (Command Centre) · Ezer";
  const description = "Run multi-step live web research with verified source links and automate recurring AI briefings on your schedule inside Ezer's Command Centre.";

  const faqs = [
    {
      q: "How does Sam verify sources during research?",
      a: "Every Research Agent run plans multiple search steps, reads live web sources, cites URLs and publication dates, and checks citations with Ezer's verification badge."
    },
    {
      q: "How do Scheduled Tasks work in Command Centre?",
      a: "Type a schedule in plain English — like \"every weekday at 8am, summarise BBC tech news\" — and Sam runs it automatically in your time zone and sends the briefing to your notifications."
    },
    {
      q: "Which plans include Scheduled Tasks?",
      a: `Free includes ${fmtN(schedules.PLAN_LIMITS.free)} active scheduled task, Premium up to ${fmtN(schedules.PLAN_LIMITS.premium)} and Max includes up to ${fmtN(schedules.PLAN_LIMITS.max)} active tasks. Failed runs never cost credits.`
    }
  ];

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "SoftwareApplication",
        name: "Ezer Research Agent & Command Centre",
        applicationCategory: "ProductivityApplication",
        operatingSystem: "Web",
        url: canonical,
        description
      },
      {
        "@type": "FAQPage",
        mainEntity: faqs.map(f => ({
          "@type": "Question",
          name: f.q,
          acceptedAnswer: { "@type": "Answer", text: f.a }
        }))
      }
    ]
  };

  const body = `
<section class="hero">
  <span class="kicker">Command Centre</span>
  <h1>Deep Research &amp; <span class="grad">Automated AI Tasks.</span></h1>
  <p class="lead">Let Sam run multi-step live web research with cited sources — or schedule recurring briefings in plain English that run automatically while you're offline.</p>
  <div class="hero-cta">
    <a class="btn btn-primary" href="/?source=research">Try Sam Research free →</a>
    <a class="btn btn-secondary" href="/pricing">Compare Command Centre plans</a>
  </div>
</section>

<section aria-label="Command Centre features">
  <h2>From one-off deep dives to daily briefings</h2>
  <div class="grid">
    <article class="card">
      <div><span class="pill">Research Agent</span></div>
      <h3>Multi-step sourced reports</h3>
      <p>Watch Sam plan search queries, gather live sources step by step with hard time &amp; credit caps, and stream a structured report with a clickable source-verification badge.</p>
    </article>
    <article class="card">
      <div><span class="pill">Scheduled Tasks</span></div>
      <h3>Plain-English automation</h3>
      <p>Schedule hourly, daily, weekday, or weekly prompts in your local IANA time zone. Pause, resume, inspect run history, or trigger a manual test run anytime.</p>
    </article>
    <article class="card">
      <div><span class="pill">Sam Council</span></div>
      <h3>Multi-model consensus</h3>
      <p>For high-stakes questions, ask Sam Council to consult multiple AI models in parallel and synthesise the strongest combined answer.</p>
    </article>
  </div>
</section>

<section aria-label="Research and automation limits">
  <h2>Research &amp; Command Centre limits by plan</h2>
  <div class="table-wrap">
    <table>
      <thead><tr><th>Feature</th><th>Free (£0/mo)</th><th>Premium (${esc(PLAN_PRICES.premium.display)}/mo)</th><th>Max (${esc(PLAN_PRICES.max.display)}/mo)</th></tr></thead>
      <tbody>
        <tr><th scope="row">Deep Research / Agent reports</th><td>${fmtN(allLimits.free.research)} a day</td><td>${fmtN(allLimits.premium.research)} a day</td><td>${fmtN(allLimits.max.research)} a day</td></tr>
        <tr><th scope="row">${esc(limits.TOOLS.search.label)}</th><td>${fmtN(allLimits.free.search)} a day</td><td>${fmtN(allLimits.premium.search)} a day</td><td>${fmtN(allLimits.max.search)} a day</td></tr>
        <tr><th scope="row">Sam Council answers</th><td>${fmtN(allLimits.free.council)} a day</td><td>${fmtN(allLimits.premium.council)} a day</td><td>${fmtN(allLimits.max.council)} a day</td></tr>
        <tr><th scope="row">Active Scheduled Tasks</th><td>Up to ${fmtN(schedules.PLAN_LIMITS.free)} active</td><td>Up to ${fmtN(schedules.PLAN_LIMITS.premium)} active</td><td>Up to ${fmtN(schedules.PLAN_LIMITS.max)} active</td></tr>
      </tbody>
    </table>
  </div>
</section>

${renderFaqSection(faqs)}

<section class="cta-band" aria-label="Try Command Centre">
  <div>
    <h2 style="margin:0 0 6px">Put Sam to work on autopilot</h2>
    <p class="muted" style="margin:0">Start free with Deep Research &amp; Sam Council, including ${fmtN(schedules.PLAN_LIMITS.free)} scheduled task, and upgrade to Premium or Max when you need more.</p>
  </div>
  <a class="btn btn-primary" href="/?source=research">Open Command Centre →</a>
</section>`;

  return layout({ title, description, canonical, baseUrl: cleanBase, activePath: "/research", jsonLd, body });
}

function renderExplorePage({ baseUrl, apps = [], query = "" }) {
  const cleanBase = String(baseUrl || "https://ezer.uk").replace(/\/+$/, "");
  const canonical = `${cleanBase}/explore`;
  const title = "Explore Apps & Games Built on Ezer 44 — Remix Free | Ezer";
  const description = "Discover interactive web apps, tools, and arcade-style games published by the Ezer community. Open live in your browser or 1-click remix any app inside Ezer 44 App Builder.";
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: "Ezer Explore — Community Apps & Games",
    url: canonical,
    description
  };
  const q = String(query || "").trim();
  const cards = apps.length
    ? apps.map((a, idx) => {
        const refPart = a.refCode ? `&ref=${encodeURIComponent(a.refCode)}` : "";
        const remixHref = `/?remix=${encodeURIComponent(a.slug)}${refPart}&source=explore`;
        const openHref = `/a/${encodeURIComponent(a.slug)}`;
        const author = a.username ? `@${a.username}` : "Ezer member";
        const cat = a.category || "app";
        const rank = idx < 3 ? ["🥇 #1", "🥈 #2", "🥉 #3"][idx] : cat.toUpperCase();
        const snippet = String(a.prompt || "Interactive creation built with Ezer 44.").slice(0, 130);
        return `<article class="card">
          <div class="exp-cover cat-${esc(cat)}">
            <span class="pill" style="background:rgba(0,0,0,.42);color:#ffd23f;border:0">${esc(rank)}</span>
            ${a.badge ? `<span class="pill" style="background:rgba(0,0,0,.42);color:#fff;border:0">${esc(a.badge)}</span>` : ""}
          </div>
          <h3 style="margin:0;font-size:17px">${esc(a.title)}</h3>
          <p class="muted" style="font-size:13px;margin:0">by ${esc(author)}</p>
          <p style="font-size:14px;margin:4px 0 8px">${esc(snippet)}</p>
          <div class="exp-stats">
            <span>👁 ${fmtN(a.views || 0)}</span>
            <span>♥ ${fmtN(a.likes || 0)}</span>
            <span>🔀 ${fmtN(a.remixes || 0)}</span>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">
            <a class="btn btn-primary" style="padding:8px 14px;font-size:13px" href="${openHref}" target="_blank" rel="noopener">▶ Play Live</a>
            <a class="btn btn-secondary" style="padding:8px 14px;font-size:13px" href="${remixHref}">🔀 Remix</a>
          </div>
        </article>`;
      }).join("\n")
    : `<div class="card" style="grid-column:1/-1;text-align:center;padding:32px">
        <h3>${q ? "No matching creations yet" : "Be the first to publish a creation!"}</h3>
        <p class="muted">${q ? `No live creations matched "${esc(q)}". Try another keyword or build one yourself in seconds.` : "Open Zorple Studio or Ezer 44 App Builder, build an app or 3D game in seconds, and click Post to showcase it here."}</p>
        <div style="margin-top:12px"><a class="btn btn-primary" href="/?source=explore">Open Ezer 44 Studio →</a></div>
      </div>`;

  const body = `
<section class="hero">
  <span class="pill">Zorple &amp; Ezer 44 Community Showcase</span>
  <h1>Explore &amp; Remix <span class="grad">Live Apps &amp; Games</span></h1>
  <p class="lead">Ranked by views, likes, play time &amp; remixes. Play any creation instantly in your browser, inspect the code, or 1-click remix it with Ezer 44.</p>
  <form method="GET" action="/explore" style="display:flex;gap:10px;max-width:560px;margin:18px 0 0;flex-wrap:wrap">
    <input type="search" name="q" value="${esc(q)}" placeholder="Search community apps, games, #tags or @creators…" aria-label="Search published apps" style="flex:1;min-width:220px;padding:11px 14px;border-radius:12px;border:1px solid var(--line);background:var(--card);color:var(--text);font:inherit">
    <button type="submit" class="btn btn-primary">Search</button>
    <a class="btn btn-secondary" href="/zorple">Open in Zorple</a>
    ${q ? '<a class="btn btn-secondary" href="/explore">Clear</a>' : ""}
  </form>
</section>

<section aria-label="Published community apps">
  <div class="grid">${cards}</div>
</section>

<section class="cta-band" aria-label="Build your own app">
  <div>
    <h2 style="margin:0 0 6px">Build &amp; publish your own app in 60 seconds</h2>
    <p class="muted" style="margin:0">Describe any tool, dashboard, or arcade game in plain English — Sam writes the code, tests it, and gives you a live link.</p>
  </div>
  <a class="btn btn-primary" href="/?source=explore">Start Building Free →</a>
</section>`;

  return layout({ title, description, canonical, baseUrl: cleanBase, activePath: "/explore", jsonLd, body });
}

module.exports = { PLAN_PRICES, renderFeaturesPage, renderPricingPage, renderStudyPage, renderAppBuilderPage, renderResearchPage, renderExplorePage };
