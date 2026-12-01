const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("billing");
process.env.SESSION_SECRET = "x".repeat(40);
delete process.env.STRIPE_SECRET_KEY; delete process.env.STRIPE_WEBHOOK_SECRET;
const { db, init } = require(repo + "/lib/db.js");
const billing = require(repo + "/lib/billing.js");

let n = 0;
const sub = (over = {}) => ({
  id: "sub_1", customer: "cus_1", status: "trialing", metadata: { ezerUserId: "", plan: "premium" },
  items: { data: [{ price: { id: "price_x", lookup_key: "ezer_premium_monthly" } }] }, ...over,
});
const event = (type, object, id = "evt_" + ++n) => ({ id, type, data: { object } });

(async () => {
  await init();
  const user = (name, plan = "free", customer = null) => db.insert("INSERT INTO users(username,password_hash,plan,stripe_customer_id) VALUES(?,?,?,?)", name, "h", plan, customer);
  const planOf = async id => (await db.get("SELECT plan, stripe_status, stripe_subscription_id FROM users WHERE id=?", id));

  await t("billing is OFF unless BOTH the secret key and the webhook secret are set", () => {
    assert.equal(billing.enabled(), false);
    process.env.STRIPE_SECRET_KEY = "sk_test_abc";
    assert.equal(billing.enabled(), false, "a key alone must not open sales: nobody could be upgraded");
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_test";
    assert.equal(billing.enabled(), true);
    process.env.STRIPE_SECRET_KEY = "not-a-key";
    assert.equal(billing.enabled(), false);
    process.env.STRIPE_SECRET_KEY = "sk_test_abc";
  });

  await t("checkout and portal refuse to run while billing is off", async () => {
    const saved = process.env.STRIPE_WEBHOOK_SECRET; delete process.env.STRIPE_WEBHOOK_SECRET;
    const id = await user("off");
    await assert.rejects(billing.createCheckout(id, "premium", "https://x"), e => e.status === 503);
    await assert.rejects(billing.createPortal(id, "https://x"), e => e.status === 503);
    process.env.STRIPE_WEBHOOK_SECRET = saved;
  });

  await t("only Premium and Max can be bought", async () => {
    const id = await user("pickplan");
    await assert.rejects(billing.createCheckout(id, "free", "https://x"), e => e.status === 400);
    await assert.rejects(billing.createCheckout(id, "admin", "https://x"), e => e.status === 400);
  });

  await t("webhook signatures: a genuine one passes, forged or missing ones are rejected", () => {
    const stripe = new (require(repo + "/node_modules/stripe"))("sk_test_abc");
    const payload = JSON.stringify(event("customer.subscription.created", sub()));
    const header = stripe.webhooks.generateTestHeaderString({ payload, secret: "whsec_test" });
    assert.equal(billing.verifyWebhook(Buffer.from(payload), header).type, "customer.subscription.created");
    const forged = stripe.webhooks.generateTestHeaderString({ payload, secret: "whsec_WRONG" });
    assert.throws(() => billing.verifyWebhook(Buffer.from(payload), forged));
    assert.throws(() => billing.verifyWebhook(Buffer.from(payload), undefined));
    assert.throws(() => billing.verifyWebhook(Buffer.from(payload + " "), header), "a changed body must fail");
  });

  await t("a trial starting moves the member to the plan they chose", async () => {
    const id = await user("trial", "free", "cus_1");
    const r = await billing.handleEvent(event("customer.subscription.created", sub()));
    assert.equal(r.result, "plan premium");
    assert.deepEqual(await planOf(id), { plan: "premium", stripe_status: "trialing", stripe_subscription_id: "sub_1" });
  });

  await t("Max is recognised from its price, and the change is written to the audit log", async () => {
    const id = await user("maxer", "free", "cus_max");
    await billing.handleEvent(event("customer.subscription.created", sub({ id: "sub_max", customer: "cus_max", status: "active", items: { data: [{ price: { lookup_key: "ezer_max_monthly" } }] }, metadata: {} })));
    assert.equal((await planOf(id)).plan, "max");
    const log = await db.get("SELECT action, detail FROM audit_log WHERE target_id=?", id);
    assert.equal(log.action, "billing plan change"); assert.match(log.detail, /free → max/);
  });

  await t("cancelled or unpaid subscriptions drop back to Free; past_due keeps the plan while Stripe retries the card", async () => {
    const id = await user("lapse", "free", "cus_lapse");
    const s = (status, e = {}) => sub({ id: "sub_lapse", customer: "cus_lapse", status, ...e });
    await billing.handleEvent(event("customer.subscription.created", s("active")));
    await billing.handleEvent(event("customer.subscription.updated", s("past_due")));
    assert.equal((await planOf(id)).plan, "premium");
    await billing.handleEvent(event("customer.subscription.updated", s("unpaid")));
    assert.equal((await planOf(id)).plan, "free");
    await billing.handleEvent(event("customer.subscription.created", s("active", { id: "sub_lapse2" })));
    await billing.handleEvent(event("customer.subscription.deleted", s("canceled", { id: "sub_lapse2" })));
    assert.equal((await planOf(id)).plan, "free");
    assert.equal((await planOf(id)).stripe_status, "canceled");
  });

  await t("Stripe re-sending the same event is applied once", async () => {
    await user("replay", "free", "cus_replay");
    const e = event("customer.subscription.created", sub({ id: "sub_replay", customer: "cus_replay" }), "evt_same");
    assert.equal((await billing.handleEvent(e)).duplicate, undefined);
    assert.equal((await billing.handleEvent(e)).duplicate, true);
  });

  await t("a late 'ended' message about an OLD subscription does not cancel the current one", async () => {
    const id = await user("resub", "free", "cus_resub");
    await billing.handleEvent(event("customer.subscription.created", sub({ id: "sub_new", customer: "cus_resub", status: "active" })));
    await billing.handleEvent(event("customer.subscription.deleted", sub({ id: "sub_old", customer: "cus_resub", status: "canceled" })));
    assert.deepEqual(await planOf(id), { plan: "premium", stripe_status: "active", stripe_subscription_id: "sub_new" });
  });

  await t("the member is found from the Ezer id in the subscription if the customer isn't linked yet", async () => {
    const id = await user("unlinked");
    await billing.handleEvent(event("customer.subscription.created", sub({ id: "sub_u", customer: "cus_u", metadata: { ezerUserId: String(id), plan: "max" }, items: { data: [{ price: { id: "p" } }] } })));
    const row = await db.get("SELECT plan, stripe_customer_id FROM users WHERE id=?", id);
    assert.deepEqual(row, { plan: "max", stripe_customer_id: "cus_u" });
  });

  await t("events for people we don't know, and event types we don't use, change nothing", async () => {
    const ghost = await billing.handleEvent(event("customer.subscription.created", sub({ customer: "cus_nobody" })));
    assert.equal(ghost.result, "no matching member");
    assert.equal((await billing.handleEvent(event("invoice.paid", {}))).handled, null);
  });

  await t("an admin-gifted plan is untouched by Stripe events for other people", async () => {
    const gift = await user("gifted", "max");
    await billing.handleEvent(event("customer.subscription.deleted", sub({ id: "sub_other", customer: "cus_other_person", status: "canceled" })));
    assert.equal((await planOf(gift)).plan, "max");
  });

  await t("status(): trial offered once, subscription state reported", async () => {
    const id = await user("status", "free", "cus_status");
    let st = await billing.status(id);
    assert.equal(st.enabled, true); assert.equal(st.trialAvailable, true); assert.equal(st.subscribed, false); assert.equal(st.canManage, true);
    await billing.handleEvent(event("customer.subscription.created", sub({ id: "sub_status", customer: "cus_status", status: "trialing" })));
    st = await billing.status(id);
    assert.equal(st.subscribed, true); assert.equal(st.trialAvailable, false);
    await assert.rejects(billing.createCheckout(id, "max", "https://x"), e => e.status === 409, "can't start a second subscription");
  });

  done("billing");
})();
