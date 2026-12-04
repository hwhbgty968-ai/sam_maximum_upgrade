// Server-rendered public SEO pages (/features and /pricing) that work completely logged out.
// All plan allowances, credit costs, daily limits, trial length, and billing availability
// are read live from lib/credits.js, lib/limits.js, and lib/billing.js (never invented).
// Note: deliberately keeps Arcade untouched (no Arcade routes, data, or edits).
const limits = require("./limits");
const referrals = require("./referrals");

// Matches the existing PLAN_PRICES constant in public/index.html.
const PLAN_PRICES = Object.freeze({
  free: { display: "£0", amount: "0", currency: "GBP", tagline: "Discover Ezer." },
  premium: { display: "£5.99", amount: "5.99", currency: "GBP", tagline: "Do more with Ezer.", badge: "Most popular" },
  max: { display: "£11.99", amount: "11.99", currency: "GBP", tagline: "The full Ezer experience.", badge: "Recommended" }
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
:root{--bg:#0a0e16;--card:#111827;--card2:#151f33;--line:#22304b;--text:#e8edf5;--muted:#9aa6bc;--accent:#4cc3e6;--accent2:#8271db;--ok:#4ade80}
*{box-sizing:border-box}
body{margin:0;background:radial-gradient(1100px 520px at 15% -10%,rgba(76,195,230,.14),transparent 60%),radial-gradient(900px 460px at 85% 0%,rgba(130,113,219,.14),transparent 60%),var(--bg);color:var(--text);font:16px/1.65 Inter,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;-webkit-font-smoothing:antialiased}
a{color:#7ad3f5;text-decoration:none}
a:hover{text-decoration:underline}
.wrap{max-width:1080px;margin:0 auto;padding:24px 20px 84px}
header.nav{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:8px 0 28px;border-bottom:1px solid rgba(255,255,255,.07);flex-wrap:wrap}
.brand{display:flex;align-items:center;gap:12px;color:var(--text);text-decoration:none}
.brand:hover{text-decoration:none}
.logo{width:38px;height:38px;border-radius:11px;display:grid;place-items:center;font-weight:800;font-size:18px;color:#fff;background:linear-gradient(135deg,#3baedb,#8271db);box-shadow:0 6px 18px rgba(76,195,230,.22)}
.brand-name{font-weight:800;letter-spacing:.08em;font-size:15px;line-height:1.1}
.brand-sub{font-size:10px;letter-spacing:.14em;color:var(--muted)}
.nav-links{display:flex;align-items:center;gap:18px;flex-wrap:wrap}
.nav-links a{color:var(--muted);font-size:14px;font-weight:500}
.nav-links a.active,.nav-links a:hover{color:var(--text);text-decoration:none}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:10px 18px;border-radius:10px;font-weight:600;font-size:14px;text-decoration:none;border:1px solid transparent;transition:transform .12s ease,opacity .12s ease}
.btn:hover{text-decoration:none;transform:translateY(-1px)}
.btn-primary{background:linear-gradient(135deg,#3baedb,#7c6ae6);color:#fff}
.btn-secondary{background:var(--card2);color:var(--text);border-color:var(--line)}
.hero{padding:44px 0 32px;max-width:780px}
.kicker{display:inline-block;font-size:12px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:var(--accent);margin-bottom:10px}
h1{margin:0 0 14px;font-size:clamp(30px,5vw,48px);line-height:1.12;letter-spacing:-.02em}
.grad{background:linear-gradient(135deg,#5ad3f5,#a393ff);-webkit-background-clip:text;background-clip:text;color:transparent}
.lead{font-size:18px;color:var(--muted);margin:0 0 24px;max-width:650px}
.hero-cta{display:flex;gap:12px;flex-wrap:wrap;align-items:center}
h2{font-size:24px;margin:46px 0 14px;letter-spacing:-.01em}
h3{font-size:18px;margin:0 0 8px}
.muted{color:var(--muted)}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(270px,1fr));gap:18px;margin-top:18px}
.card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:22px;display:flex;flex-direction:column;gap:8px}
.card.pop{border-color:rgba(76,195,230,.55);box-shadow:0 12px 32px rgba(59,174,219,.12)}
.card.rec{border-color:rgba(130,113,219,.55);box-shadow:0 12px 32px rgba(130,113,219,.12)}
.card p{margin:0;color:var(--muted);font-size:14.5px}
.card ul{margin:10px 0 0;padding-left:18px;color:#d6deec;font-size:14.5px}
.card li{margin:5px 0}
.pill{display:inline-block;font-size:11px;font-weight:700;padding:3px 9px;border-radius:999px;background:rgba(76,195,230,.15);color:#8be4ff;border:1px solid rgba(76,195,230,.3)}
.pill.rec{background:rgba(130,113,219,.18);color:#c8beff;border-color:rgba(130,113,219,.38)}
.card-head{display:flex;align-items:center;justify-content:space-between;gap:10px}
.price{font-size:36px;font-weight:800;letter-spacing:-.02em;margin:6px 0 2px}
.price small{font-size:14px;font-weight:500;color:var(--muted);margin-left:4px}
.card-foot{margin-top:auto;padding-top:16px}
.note-box{background:rgba(76,195,230,.08);border:1px solid rgba(76,195,230,.24);border-radius:14px;padding:16px 20px;margin:22px 0;font-size:14.5px;color:#d8e6f7}
.table-wrap{overflow-x:auto;border:1px solid var(--line);border-radius:14px;background:var(--card);margin-top:14px}
table{width:100%;border-collapse:collapse;font-size:14.5px;min-width:540px}
th,td{padding:12px 16px;text-align:left;border-bottom:1px solid rgba(255,255,255,.06)}
thead th{background:rgba(255,255,255,.03);color:var(--text);font-weight:700}
tbody th{font-weight:600;color:#dce5f4}
tbody tr:last-child th,tbody tr:last-child td{border-bottom:none}
td.no{color:var(--muted)}
.cta-band{margin-top:52px;background:linear-gradient(135deg,rgba(59,174,219,.16),rgba(130,113,219,.16));border:1px solid var(--line);border-radius:18px;padding:28px;display:flex;align-items:center;justify-content:space-between;gap:20px;flex-wrap:wrap}
footer{margin-top:56px;padding-top:22px;border-top:1px solid rgba(255,255,255,.07);display:flex;justify-content:space-between;gap:14px;flex-wrap:wrap;font-size:13.5px;color:var(--muted)}
footer .f-links{display:flex;gap:16px;flex-wrap:wrap}
@media (max-width:640px){.wrap{padding:16px 16px 64px}.hero{padding:28px 0 20px}.cta-band{padding:20px}}
`.trim();
}

function layout({ title, description, canonical, activePath, jsonLd, body }) {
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
<meta name="twitter:card" content="summary">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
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
    <a href="/pricing"${activePath === "/pricing" ? ' class="active"' : ""}>Pricing</a>
    <a href="/privacy">Privacy</a>
    <a href="/terms">Terms</a>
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

  return layout({ title, description, canonical, activePath: "/features", jsonLd, body });
}

function renderPricingPage({ baseUrl = "https://ezer.uk", creditsConfig, dailyLimits, billingEnabled = false, trialDays = 7 } = {}) {
  const cleanBase = String(baseUrl || "https://ezer.uk").replace(/\/$/, "");
  const canonical = `${cleanBase}/pricing`;
  const cfg = creditsConfig || {};
  const creditName = cfg.creditName || "Ezer Credits";
  const plansCfg = cfg.plans || {};
  const costs = cfg.costs || { fast: 1, balanced: 5, deep: 12, web: 1, images: 2, imageGeneration: 25 };
  const allLimits = dailyLimits || cfg.dailyLimits || limits.DEFAULT_LIMITS;

  const freePlan = plansCfg.free || { label: "Free", monthlyCredits: 1000 };
  const premiumPlan = plansCfg.premium || { label: "Premium", monthlyCredits: 5000 };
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
    if (p.id === "max") bullets.push("Stocks workspace included");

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

  const compareRows = [];
  compareRows.push([
    `${creditName} each month`,
    ...planList.map(p => (p.unlimited ? ["No monthly cap", false] : [fmtN(p.monthlyCredits), false]))
  ]);
  for (const [toolId, meta] of Object.entries(limits.TOOLS)) {
    compareRows.push([
      meta.label,
      ...planList.map(p => {
        const n = (allLimits[p.id] || limits.DEFAULT_LIMITS[p.id] || {})[toolId];
        if (n == null) return ["Unlimited", false];
        if (n === 0) return ["Not included", true];
        return [`${fmtN(n)} a day`, false];
      })
    ]);
  }
  compareRows.push([
    "Image sizes & photo edits",
    ["Not included", true],
    ["Square (1024×1024)", false],
    ["All sizes + photo editing", false]
  ]);
  compareRows.push([
    "Top-model (Deep) messages",
    [`Paid with ${creditName}`, false],
    [`Paid with ${creditName}`, false],
    [maxPlan.topModelDailyMessages ? `${fmtN(maxPlan.topModelDailyMessages)} a day, then standard models` : "Included", false]
  ]);
  compareRows.push([
    "Stocks",
    ["Not included", true],
    ["Not included", true],
    ["Included", false]
  ]);

  const tableRowsHtml = compareRows.map(([label, ...cells]) =>
    `<tr><th scope="row">${esc(label)}</th>${cells.map(([txt, muted]) => `<td${muted ? ' class="no"' : ""}>${esc(txt)}</td>`).join("")}</tr>`
  ).join("");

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

  return layout({ title, description, canonical, activePath: "/pricing", jsonLd, body });
}

module.exports = { PLAN_PRICES, renderFeaturesPage, renderPricingPage };
