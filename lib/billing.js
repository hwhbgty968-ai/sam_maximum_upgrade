// Stripe subscriptions for Ezer: Premium and Max, with a 7-day free trial.
//
// How it fits together:
//   - A member clicks a plan on the Plans page → createCheckout() returns a Stripe-hosted Checkout URL.
//   - Stripe tells us what happened through webhooks → handleEvent() moves users.plan between free/premium/max.
//     The webhook is the ONLY thing that changes a plan, so a plan can never be gained by calling an API.
//   - "Manage billing" opens Stripe's Customer Portal (change card, cancel, invoices) → createPortal().
//
// Billing stays OFF (the Plans page keeps saying "coming soon") until BOTH STRIPE_SECRET_KEY and
// STRIPE_WEBHOOK_SECRET are set, so nobody can ever pay without Ezer being able to upgrade them.
const { db } = require("./db");
const funnel = require("./funnel");

const PLANS = { premium: "ezer_premium_monthly", max: "ezer_max_monthly" }; // Stripe price lookup keys (see scripts/stripe-setup.js)
const ACTIVE = new Set(["trialing", "active", "past_due"]); // past_due keeps the plan while Stripe retries the card
const TRIAL_DAYS = 7;

const secretKey = () => (process.env.STRIPE_SECRET_KEY || "").trim();
const webhookSecret = () => (process.env.STRIPE_WEBHOOK_SECRET || "").trim();
// Default matches the Plans page copy ("no payment needed"). Set STRIPE_TRIAL_REQUIRE_CARD=1 to ask for a card up front.
const trialNeedsCard = () => /^(1|true|yes)$/i.test((process.env.STRIPE_TRIAL_REQUIRE_CARD || "").trim());
const enabled = () => /^sk_(test|live)_/.test(secretKey()) && webhookSecret().length > 0;

let client = null, clientKey = "";
function stripe() {
  const key = secretKey();
  if (!client || clientKey !== key) { client = new (require("stripe"))(key); clientKey = key; }
  return client;
}
const fail = (status, message) => Object.assign(new Error(message), { status });
const idOf = x => (x && typeof x === "object" ? x.id : x) || null;

// Which Ezer plan does this Stripe subscription buy? Price lookup key first, then price id from the environment, then metadata.
function planFromSubscription(sub) {
  const ids = {
    premium: [process.env.STRIPE_PRICE_PREMIUM, process.env.STRIPE_PRICE_PREMIUM_YEARLY],
    max: [process.env.STRIPE_PRICE_MAX, process.env.STRIPE_PRICE_MAX_YEARLY],
  };
  for (const item of sub?.items?.data || []) {
    const price = item.price || {};
    for (const [plan, key] of Object.entries(PLANS)) {
      if (price.lookup_key === key || ids[plan].some(x => x && price.id === x.trim())) return plan;
    }
  }
  const m = sub?.metadata?.plan;
  return PLANS[m] ? m : null;
}

async function priceId(plan, interval) {
  if (interval === "year") {
    const y = (process.env[plan === "max" ? "STRIPE_PRICE_MAX_YEARLY" : "STRIPE_PRICE_PREMIUM_YEARLY"] || "").trim();
    if (!y) throw fail(503, "Yearly isn't set up yet.");
    return y;
  }
  const fromEnv = (process.env[plan === "max" ? "STRIPE_PRICE_MAX" : "STRIPE_PRICE_PREMIUM"] || "").trim();
  if (fromEnv) return fromEnv;
  const list = await stripe().prices.list({ lookup_keys: [PLANS[plan]], active: true, limit: 1 });
  if (!list.data.length) throw fail(503, "This plan isn't set up in Stripe yet.");
  return list.data[0].id;
}

// ---------------------------------------------------------------- What the Plans page needs
async function status(userId) {
  const row = await db.get("SELECT plan, stripe_customer_id, stripe_subscription_id, stripe_status FROM users WHERE id=?", userId);
  return {
    enabled: enabled(),
    subscribed: !!row && ACTIVE.has(row.stripe_status),
    status: row?.stripe_status || null,
    canManage: !!row?.stripe_customer_id,
    trialAvailable: !!row && !row.stripe_subscription_id, // one free trial per member
    trialDays: TRIAL_DAYS,
    yearly: !!(process.env.STRIPE_PRICE_PREMIUM_YEARLY || "").trim() && !!(process.env.STRIPE_PRICE_MAX_YEARLY || "").trim(),
    trialNeedsCard: trialNeedsCard(),
  };
}

// ---------------------------------------------------------------- Checkout and portal
// A customer saved while Ezer used a Stripe TEST key doesn't exist for the live key. Forget just that stale link
// (the member's plan isn't touched) so a real one can be made. Only this exact test-vs-live answer counts, so a
// wrong or broken key can never wipe real customers.
const testLeftover = e => /No such customer/i.test(e?.message || "") && /exists in test mode, but a live mode key/i.test(e.message);
const forgetCustomer = (userId, customer) => db.run("UPDATE users SET stripe_customer_id=NULL, stripe_subscription_id=NULL, stripe_status=NULL WHERE id=? AND stripe_customer_id=?", userId, customer);

async function createCheckout(userId, plan, baseUrl, interval)) {
  if (!enabled()) throw fail(503, "Paid plans aren't open yet.");
  if (!PLANS[plan]) throw fail(400, "Choose Premium or Max.");
  const row = await db.get("SELECT id, email, stripe_customer_id, stripe_subscription_id, stripe_status FROM users WHERE id=?", userId);
  if (!row) throw fail(404, "Account not found.");
  if (ACTIVE.has(row.stripe_status)) throw fail(409, "You already have a plan. Use Manage billing to change or cancel it.");

  let customer = row.stripe_customer_id;
  if (!customer) {
    const created = await stripe().customers.create({ ...(row.email ? { email: row.email } : {}), metadata: { ezerUserId: String(row.id) } });
    // Only the first writer wins if two tabs click at once; everyone then reads back the same customer.
    await db.run("UPDATE users SET stripe_customer_id=? WHERE id=? AND stripe_customer_id IS NULL", created.id, row.id);
    customer = (await db.get("SELECT stripe_customer_id FROM users WHERE id=?", row.id)).stripe_customer_id;
  }

  const trial = !row.stripe_subscription_id; // never had a subscription before
  const needCard = trialNeedsCard();
  let session;
  try { session = await stripe().checkout.sessions.create({
    mode: "subscription",
    customer,
    client_reference_id: String(row.id),
    line_items: [{ price: await priceId(plan, interval), quantity: 1 }],
    allow_promotion_codes: true,
    payment_method_collection: trial && !needCard ? "if_required" : "always",
    subscription_data: {
      metadata: { ezerUserId: String(row.id), plan },
      ...(trial ? {
        trial_period_days: TRIAL_DAYS,
        // No card at the start? Then the trial simply ends (back to Free) instead of charging anyone.
        trial_settings: { end_behavior: { missing_payment_method: needCard ? "create_invoice" : "cancel" } },
      } : {}),
    },
    success_url: `${baseUrl}/?tab=plans&billing=success`,
    cancel_url: `${baseUrl}/?tab=plans&billing=cancelled`,
  }); } catch (e) {
    if (!testLeftover(e)) throw e;
    await forgetCustomer(row.id, customer);
    return createCheckout(userId, plan, baseUrl, interval); // once: the stale link is gone, so a new customer is made
  }
  return session.url;
}

async function createPortal(userId, baseUrl) {
  if (!enabled()) throw fail(503, "Paid plans aren't open yet.");
  const row = await db.get("SELECT stripe_customer_id FROM users WHERE id=?", userId);
  if (!row?.stripe_customer_id) throw fail(400, "You don't have a subscription to manage yet.");
  try {
    return (await stripe().billingPortal.sessions.create({ customer: row.stripe_customer_id, return_url: `${baseUrl}/?tab=plans` })).url;
  } catch (e) {
    if (testLeftover(e)) {
      await forgetCustomer(userId, row.stripe_customer_id);
      throw fail(400, "You don't have a subscription to manage yet. Choose a plan to start one.");
    }
    if (/configuration/i.test(e.message || "")) throw fail(503, "The billing portal isn't switched on in Stripe yet.");
    throw e;
  }
}

// ---------------------------------------------------------------- Webhooks
function verifyWebhook(rawBody, signature) {
  if (!enabled()) throw fail(503, "Billing isn't switched on.");
  return stripe().webhooks.constructEvent(rawBody, signature, webhookSecret()); // throws on a bad signature
}

async function applySubscription(t, sub) {
  const customer = idOf(sub.customer);
  let user = customer ? await t.get("SELECT id, plan, stripe_subscription_id, stripe_status FROM users WHERE stripe_customer_id=?", customer) : null;
  if (!user && /^\d+$/.test(String(sub.metadata?.ezerUserId || ""))) {
    user = await t.get("SELECT id, plan, stripe_subscription_id, stripe_status FROM users WHERE id=?", Number(sub.metadata.ezerUserId));
    if (user && customer) await t.run("UPDATE users SET stripe_customer_id=? WHERE id=? AND stripe_customer_id IS NULL", customer, user.id);
  }
  if (!user) return "no matching member";

  const live = ACTIVE.has(sub.status);
  // A late "ended" message about an OLD subscription must not cancel the one they have now.
  if (!live && user.stripe_subscription_id && user.stripe_subscription_id !== sub.id && ACTIVE.has(user.stripe_status)) return "old subscription ignored";

  const plan = live ? planFromSubscription(sub) || user.plan || "free" : "free";
  await t.run("UPDATE users SET plan=?, stripe_subscription_id=?, stripe_status=? WHERE id=?", plan, sub.id, sub.status, user.id);
  if (plan !== user.plan) {
    await t.run("INSERT INTO audit_log(actor_id, action, target_id, detail) VALUES(?,?,?,?)", null, "billing plan change", user.id, `${user.plan || "free"} → ${plan} (Stripe: ${sub.status})`);
  }
  if (live && (plan === "premium" || plan === "max")) {
    await funnel.recordStage(user.id, "paid_upgrade", `${plan}:${sub.status}`, t);
  }
  return `plan ${plan}`;
}

// Returns { duplicate:true } when Stripe re-sends an event we've already applied.
async function handleEvent(event) {
  return db.tx(async t => {
    const fresh = await t.run("INSERT INTO stripe_events(id, type) VALUES(?, ?) ON CONFLICT (id) DO NOTHING", event.id, event.type);
    if (!fresh) return { duplicate: true };
    switch (event.type) {
      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted":
        return { handled: event.type, result: await applySubscription(t, event.data.object) };
      default:
        return { handled: null }; // we only subscribe to the events above; anything else is acknowledged and ignored
    }
  });
}

module.exports = { enabled, status, createCheckout, createPortal, verifyWebhook, handleEvent, planFromSubscription, PLANS, ACTIVE, TRIAL_DAYS };
