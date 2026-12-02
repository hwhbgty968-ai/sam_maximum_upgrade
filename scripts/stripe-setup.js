// One-time Stripe setup for Ezer's paid plans. Safe to run again: it skips anything that already exists.
//
//   node scripts/stripe-setup.js                                   creates the Premium and Max products + monthly prices
//   node scripts/stripe-setup.js --webhook https://ezer.uk/api/stripe/webhook
//                                                                   ...and also the webhook endpoint (prints its signing secret once)
//
// Run it with STRIPE_SECRET_KEY in your .env. Use a TEST key (sk_test_...) first; the same script works with a live key later.
require("dotenv").config();
const Stripe = require("stripe");

const key = (process.env.STRIPE_SECRET_KEY || "").trim();
if (!/^sk_(test|live)_/.test(key)) { console.error("Set STRIPE_SECRET_KEY (sk_test_... or sk_live_...) in .env first."); process.exit(1); }
const stripe = new Stripe(key);
console.log(key.startsWith("sk_live_") ? "⚠️  LIVE mode: this creates real products." : "Test mode.");

// Planned prices, in pence (these match the Plans page).
const PLANS = [
  { id: "premium", name: "Ezer Premium", pence: 799, lookup: "ezer_premium_monthly" },
  { id: "max", name: "Ezer Max", pence: 1499, lookup: "ezer_max_monthly" },
];

(async () => {
  for (const p of PLANS) {
    const existing = await stripe.prices.list({ lookup_keys: [p.lookup], active: true, limit: 1 });
    if (existing.data.length) { console.log(`${p.name}: already set up (${existing.data[0].id}), skipping`); continue; }
    const product = await stripe.products.create({ name: p.name, metadata: { ezerPlan: p.id } });
    const price = await stripe.prices.create({
      product: product.id, currency: "gbp", unit_amount: p.pence, recurring: { interval: "month" }, lookup_key: p.lookup,
    });
    console.log(`${p.name}: created product ${product.id} and price ${price.id} (£${(p.pence / 100).toFixed(2)} a month)`);
  }

  const i = process.argv.indexOf("--webhook");
  if (i > -1) {
    const url = process.argv[i + 1];
    if (!/^https:\/\//.test(url || "")) { console.error("Give the full https:// webhook URL after --webhook."); process.exit(1); }
    const have = (await stripe.webhookEndpoints.list({ limit: 100 })).data.find(w => w.url === url);
    if (have) console.log(`Webhook endpoint already exists (${have.id}). Its signing secret is in the Stripe Dashboard (Developers → Webhooks).`);
    else {
      const w = await stripe.webhookEndpoints.create({
        url, enabled_events: ["customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted"],
      });
      console.log(`Webhook endpoint created (${w.id}).\nSTRIPE_WEBHOOK_SECRET=${w.secret}\n(Shown once. Put it in your server's environment variables.)`);
    }
  }
})().catch(e => { console.error("Stripe said:", e.message); process.exit(1); });
