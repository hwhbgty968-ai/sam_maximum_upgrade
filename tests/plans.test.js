// Unit tests for the centralized Subscription Tier Registry & Feature Grading Engine (lib/plans.js).
const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("plans");
const { db, init } = require(repo + "/lib/db.js");
const credits = require(repo + "/lib/credits.js");
const limits = require(repo + "/lib/limits.js");
const schedules = require(repo + "/lib/schedules.js");
const lessons = require(repo + "/lib/lessons.js");
const plans = require(repo + "/lib/plans.js");

async function mkUser(username, { plan = "free", role = "user" } = {}) {
  const id = await db.insert(
    "INSERT INTO users(username,password_hash,role,plan) VALUES(?,?,?,?)",
    username, "h", role, plan
  );
  return { id, username, role, plan, disabled: 0 };
}

(async () => {
  await init();

  await t("registry integrity: every feature has a unique id, valid category, minPlan, enforcedBy, and live tier labels", async () => {
    const cfg = await credits.config();
    const seenIds = new Set();
    for (const f of plans.FEATURES) {
      assert.ok(f.id && !seenIds.has(f.id), `duplicate or missing feature id: ${f.id}`);
      seenIds.add(f.id);
      assert.ok(plans.CATEGORY_IDS.has(f.category), `invalid category for ${f.id}: ${f.category}`);
      assert.ok(["free", "premium", "max", "owner"].includes(f.minPlan), `invalid minPlan for ${f.id}: ${f.minPlan}`);
      assert.ok(typeof f.enforcedBy === "string" && f.enforcedBy.length > 0, `missing enforcedBy for ${f.id}`);
    }

    const cat = plans.catalog({ creditsConfig: cfg, dailyLimits: cfg.dailyLimits, includeArcade: true });
    assert.equal(cat.categories.length, plans.CATEGORIES.length);
    const flat = cat.categories.flatMap(c => c.features);
    assert.equal(flat.length, plans.FEATURES.length);
    for (const item of flat) {
      assert.ok(item.free[0] && item.premium[0] && item.max[0], `all 3 tiers must have text for ${item.id}`);
    }

    // Verify live sync with limits.js, schedules.js, lessons.js
    const byId = Object.fromEntries(flat.map(f => [f.id, f]));
    assert.ok(byId.scheduled_tasks.premium[0].includes(String(schedules.PLAN_LIMITS.premium)));
    assert.ok(byId.scheduled_tasks.max[0].includes(String(schedules.PLAN_LIMITS.max)));
    assert.ok(byId.lesson_recorder.free[0].includes(String(lessons.MAX_MINUTES.free)));
    assert.ok(byId.lesson_recorder.max[0].includes(String(lessons.MAX_MINUTES.max)));
    assert.ok(byId.app_builder.free[0].includes(String(limits.DEFAULT_LIMITS.free.appbuilder)));
    assert.ok(byId.app_builder.max[0].includes(String(limits.DEFAULT_LIMITS.max.appbuilder)));
    assert.ok(byId.video_studio.free[0].includes(String(limits.DEFAULT_LIMITS.free.videos)));
    assert.ok(byId.video_studio.max[0].includes(String(limits.DEFAULT_LIMITS.max.videos)));
    assert.equal(byId.custom_connections.free[0], "Not included");
    assert.ok(byId.custom_connections.premium[0].includes("3"));
    assert.ok(byId.custom_connections.max[0].includes("25"));

    // includeArcade: false omits Arcade category cleanly for public /pricing
    const noArc = plans.catalog({ creditsConfig: cfg, dailyLimits: cfg.dailyLimits, includeArcade: false });
    assert.ok(!noArc.categories.some(c => c.id === "arcade"));
  });

  await t("graded caps enforce exact Free, Premium, Max, Investor, and Creator rules", async () => {
    const uFree = await mkUser("pl_free", { plan: "free" });
    const uPrem = await mkUser("pl_prem", { plan: "premium" });
    const uMax = await mkUser("pl_max", { plan: "max" });
    const uInv = await mkUser("pl_inv", { plan: "free", role: "investor" });
    const uAdmin = await mkUser("pl_admin", { plan: "free", role: "admin" });
    const uOwner = await mkUser("pl_owner", { plan: "free", role: "owner" });

    // Custom assistants: Free=2, Premium=10, Max/Investor/Owner=unlimited
    assert.equal((await plans.checkCap(uFree, "custom_assistants", 1)).ok, true);
    const freeA = await plans.checkCap(uFree, "custom_assistants", 2);
    assert.equal(freeA.ok, false);
    assert.equal(freeA.code, "PLAN_REQUIRED");
    assert.equal(freeA.requiredPlan, "premium");
    assert.equal((await plans.checkCap(uPrem, "custom_assistants", 9)).ok, true);
    const premA = await plans.checkCap(uPrem, "custom_assistants", 10);
    assert.equal(premA.ok, false);
    assert.equal(premA.requiredPlan, "max");
    assert.equal((await plans.checkCap(uMax, "custom_assistants", 500)).ok, true);
    assert.equal((await plans.checkCap(uInv, "custom_assistants", 500)).ok, true);
    assert.equal((await plans.checkCap(uOwner, "custom_assistants", 500)).ok, true);

    // Published apps: Free=1, Premium=5, Max/Investor/Owner=unlimited
    assert.equal((await plans.checkCap(uFree, "published_apps", 0)).ok, true);
    assert.equal((await plans.checkCap(uFree, "published_apps", 1)).ok, false);
    assert.equal((await plans.checkCap(uPrem, "published_apps", 4)).ok, true);
    assert.equal((await plans.checkCap(uPrem, "published_apps", 5)).ok, false);
    assert.equal((await plans.checkCap(uMax, "published_apps", 100)).ok, true);

    // Connected external accounts: Free=1, Premium=5, Max/Investor/Owner=unlimited
    assert.equal((await plans.checkCap(uFree, "connected_accounts", 0)).ok, true);
    const freeConn = await plans.checkCap(uFree, "connected_accounts", 1);
    assert.equal(freeConn.ok, false);
    assert.equal(freeConn.code, "PLAN_REQUIRED");
    assert.equal(freeConn.requiredPlan, "premium");
    assert.equal((await plans.checkCap(uPrem, "connected_accounts", 4)).ok, true);
    const premConn = await plans.checkCap(uPrem, "connected_accounts", 5);
    assert.equal(premConn.ok, false);
    assert.equal(premConn.requiredPlan, "max");
    assert.equal((await plans.checkCap(uMax, "connected_accounts", 20)).ok, true);
    assert.equal((await plans.checkCap(uInv, "connected_accounts", 20)).ok, true);

    // Custom connections (webhooks/APIs/MCP): Free=0, Premium=3, Max/Investor=25, Owner=unlimited
    const freeCC = await plans.checkCap(uFree, "custom_connections", 0);
    assert.equal(freeCC.ok, false);
    assert.equal(freeCC.code, "PLAN_REQUIRED");
    assert.equal(freeCC.requiredPlan, "premium");
    assert.equal((await plans.checkCap(uPrem, "custom_connections", 2)).ok, true);
    const premCC = await plans.checkCap(uPrem, "custom_connections", 3);
    assert.equal(premCC.ok, false);
    assert.equal(premCC.requiredPlan, "max");
    assert.equal((await plans.checkCap(uMax, "custom_connections", 24)).ok, true);
    assert.equal((await plans.checkCap(uMax, "custom_connections", 25)).ok, false);
    assert.equal((await plans.checkCap(uInv, "custom_connections", 24)).ok, true);
    assert.equal((await plans.checkCap(uOwner, "custom_connections", 100)).ok, true);

    // Research Agent search steps: Free=3, Premium=5, Max=5
    assert.equal(plans.tierLimit("free", "research_steps"), 3);
    assert.equal(plans.tierLimit("premium", "research_steps"), 5);
    assert.equal(plans.tierLimit("max", "research_steps"), 5);
    assert.equal(plans.tierLimit("owner", "research_steps"), null);

    // Saved apps: Free=5, Premium=30, Max/Investor/Owner=unlimited
    assert.equal((await plans.checkCap(uFree, "saved_apps", 4)).ok, true);
    assert.equal((await plans.checkCap(uFree, "saved_apps", 5)).ok, false);
    assert.equal((await plans.checkCap(uPrem, "saved_apps", 29)).ok, true);
    assert.equal((await plans.checkCap(uPrem, "saved_apps", 30)).ok, false);
    assert.equal((await plans.checkCap(uMax, "saved_apps", 500)).ok, true);

    // Creator follows: Free=15, Premium=100, Max/Investor/Owner=unlimited
    assert.equal((await plans.checkCap(uFree, "creator_follows", 14)).ok, true);
    assert.equal((await plans.checkCap(uFree, "creator_follows", 15)).ok, false);
    assert.equal((await plans.checkCap(uPrem, "creator_follows", 99)).ok, true);
    assert.equal((await plans.checkCap(uPrem, "creator_follows", 100)).ok, false);
    assert.equal((await plans.checkCap(uMax, "creator_follows", 500)).ok, true);

    // Binary tier access helper (including Hybrid & Native AI Video)
    assert.equal((await plans.checkAccess(uFree, "premium", "scheduled_tasks")).ok, false);
    assert.equal((await plans.checkAccess(uPrem, "premium", "scheduled_tasks")).ok, true);
    assert.equal((await plans.checkAccess(uFree, "premium", "video_hybrid_ai")).ok, false);
    assert.equal((await plans.checkAccess(uPrem, "premium", "video_hybrid_ai")).ok, true);
    assert.equal((await plans.checkAccess(uPrem, "max", "video_native_ai")).ok, false);
    assert.equal((await plans.checkAccess(uMax, "max", "video_native_ai")).ok, true);
    assert.equal((await plans.checkAccess(uPrem, "max", "stocks")).ok, false);
    assert.equal((await plans.checkAccess(uMax, "max", "stocks")).ok, true);
    assert.equal((await plans.checkAccess(uInv, "max", "stocks")).ok, true);

    // Admins & Creator (owner) have ZERO restrictions across caps, access, daily limits, images & schedules
    for (const staff of [uAdmin, uOwner]) {
      const sp = await plans.resolveUserPlan(staff);
      for (const capKey of Object.keys(plans.TIER_LIMITS)) {
        assert.equal((await plans.checkCap(staff, capKey, 99999)).ok, true, `${staff.role} unrestricted on ${capKey}`);
      }
      assert.equal((await plans.checkAccess(staff, "max", "video_native_ai")).ok, true);
      assert.equal((await plans.checkAccess(staff, "max", "stocks")).ok, true);
      for (const tool of Object.keys(limits.TOOLS)) {
        assert.equal(limits.limitFor(null, sp, tool), null, `${staff.role} has no daily limit on ${tool}`);
      }
      assert.equal(limits.imageRules(sp).all, true);
      assert.equal(limits.imageBurst(staff, true).skip, true);
      assert.equal(schedules.maxActiveFor(staff, sp), null);
    }
  });

  await db.close();
  done("plans");
})();
