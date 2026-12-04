// Unit tests for privacy-friendly signup-to-paid funnel tracking (lib/funnel.js + admin.insights + billing webhook).
const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("funnel");
const { db, init } = require(repo + "/lib/db.js");
const funnel = require(repo + "/lib/funnel.js");
const admin = require(repo + "/lib/admin.js");
const billing = require(repo + "/lib/billing.js");

(async () => {
  await init();
  funnel.setSalt("test-funnel-secret");

  await t("visitorHash is one-way, rotates daily, and never stores raw IP addresses", async () => {
    const h1 = funnel.visitorHash("203.0.113.42", "2026-12-01", "Mozilla/5.0");
    const h2 = funnel.visitorHash("203.0.113.42", "2026-12-01", "Mozilla/5.0");
    const hNextDay = funnel.visitorHash("203.0.113.42", "2026-12-02", "Mozilla/5.0");
    assert.equal(h1, h2);
    assert.notEqual(h1, hNextDay);
    assert.ok(!h1.includes("203.0.113.42"));
  });

  await t("recordVisit deduplicates same-day visitors, skips bots/prefetch/HEAD, and counts distinct visitors", async () => {
    const reqA = { method: "GET", ip: "198.51.100.1", headers: { "user-agent": "Mozilla/5.0 Chrome/130" } };
    const reqB = { method: "GET", ip: "198.51.100.2", headers: { "user-agent": "Mozilla/5.0 Safari/18" } };
    const reqBot = { method: "GET", ip: "198.51.100.3", headers: { "user-agent": "Googlebot/2.1" } };
    const reqPrefetch = { method: "GET", ip: "198.51.100.4", headers: { "user-agent": "Mozilla/5.0", "sec-purpose": "prefetch" } };
    const reqHead = { method: "HEAD", ip: "198.51.100.5", headers: { "user-agent": "Mozilla/5.0" } };

    const r1 = await funnel.recordVisit(reqA, "/");
    const r2 = await funnel.recordVisit(reqA, "/pricing"); // same visitor same day -> deduped
    const r3 = await funnel.recordVisit(reqB, "/features");
    const rBot = await funnel.recordVisit(reqBot, "/");
    const rPre = await funnel.recordVisit(reqPrefetch, "/");
    const rHead = await funnel.recordVisit(reqHead, "/");

    assert.equal(r1.recorded, true);
    assert.equal(r2.recorded, false);
    assert.equal(r3.recorded, true);
    assert.equal(rBot.recorded, false);
    assert.equal(rPre.recorded, false);
    assert.equal(rHead.recorded, false);

    const rows = await db.all("SELECT visitor_hash, page FROM funnel_visits");
    assert.equal(rows.length, 2);
    assert.ok(rows.every(r => !r.visitor_hash.includes("198.51.100")));
  });

  await t("recordStage records each user milestone at most once and rejects invalid stages", async () => {
    const u1 = await db.insert("INSERT INTO users(username,password_hash,role,plan) VALUES(?,?,?,?)", "fun_u1", "h", "user", "free");
    const u2 = await db.insert("INSERT INTO users(username,password_hash,role,plan) VALUES(?,?,?,?)", "fun_u2", "h", "user", "free");

    assert.equal((await funnel.recordStage(u1, "signup")).recorded, true);
    assert.equal((await funnel.recordStage(u1, "signup")).recorded, false); // idempotent
    assert.equal((await funnel.recordStage(u1, "first_message", "chat")).recorded, true);
    assert.equal((await funnel.recordStage(u2, "signup")).recorded, true);
    assert.equal((await funnel.recordStage(u1, "unknown_stage")).recorded, false);
  });

  await t("Stripe subscription activation records paid_upgrade in the funnel", async () => {
    const u1 = await db.get("SELECT id FROM users WHERE username=?", "fun_u1");
    await db.run("UPDATE users SET stripe_customer_id=? WHERE id=?", "cus_funnel_1", u1.id);
    const res = await billing.handleEvent({
      id: "evt_funnel_paid_1",
      type: "customer.subscription.created",
      data: {
        object: {
          id: "sub_funnel_1",
          customer: "cus_funnel_1",
          status: "active",
          metadata: { plan: "premium", ezerUserId: String(u1.id) },
          items: { data: [{ price: { lookup_key: billing.PLANS.premium } }] }
        }
      }
    });
    assert.equal(res.result, "plan premium");
    const ev = await db.get("SELECT stage, detail FROM funnel_events WHERE user_id=? AND stage='paid_upgrade'", u1.id);
    assert.ok(ev, "paid_upgrade event should be recorded");
    assert.ok(ev.detail.startsWith("premium:"));
  });

  await t("admin.insights() exposes funnel counts, conversion rates, and top entry pages", async () => {
    const i = await admin.insights();
    assert.ok(i.funnel, "insights must include funnel");
    assert.equal(i.funnel.last30d.visits, 2);
    assert.equal(i.funnel.last30d.signups, 2);
    assert.equal(i.funnel.last30d.firstMessages, 1);
    assert.equal(i.funnel.last30d.paidUpgrades, 1);
    assert.equal(i.funnel.last30d.conversion.visitToSignupPct, 100);
    assert.equal(i.funnel.last30d.conversion.signupToFirstMessagePct, 50);
    assert.equal(i.funnel.last30d.conversion.firstMessageToPaidPct, 100);
    assert.equal(i.funnel.last30d.conversion.visitToPaidPct, 50);
    assert.ok(Array.isArray(i.funnel.byPage30d) && i.funnel.byPage30d.length === 2);
  });

  done("funnel");
})();
