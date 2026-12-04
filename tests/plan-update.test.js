// The December 2026 plan update: new limits, saved settings updated once, Max gets pictures, High effort off on Free.
const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("planupdate");
const { db, init } = require(repo + "/lib/db.js");
const C = require(repo + "/lib/credits.js"), L = require(repo + "/lib/limits.js"), ai = require(repo + "/lib/ai.js");
(async () => {
  await init();
  await t("settings saved before the update get the new numbers, and Max can make pictures", async () => {
    // The shape that was saved on the live site: old numbers, and no picture feature in Max.
    const old = { creditName: "Ezer Credits", plans: { free: { label: "Free", monthlyCredits: 1000 }, max: { label: "Max", unlimited: true, eligible: ["chat", "coding", "web", "research", "council", "images"], topModelDailyMessages: 100 } }, costs: { balanced: 5 } };
    await db.run("INSERT INTO app_settings(key,value) VALUES('credits_config',?)", JSON.stringify(old));
    C.resetCache();
    const max = await db.insert("INSERT INTO users(username,password_hash,plan) VALUES('m','h','max')");
    assert.equal((await C.begin(max, { feature: "image_generation", quoteCredits: 25 })).code, "NOT_INCLUDED", "the bug");
    assert.equal(await C.applyPlanUpdate(), true);
    const cfg = await C.config();
    assert.deepEqual([cfg.plans.free.monthlyCredits, cfg.plans.premium.monthlyCredits, cfg.plans.max.topModelDailyMessages], [500, 2500, 30]);
    assert.equal((await C.begin(max, { feature: "image_generation", quoteCredits: 25 })).ok, true);
    assert.deepEqual([cfg.dailyLimits.free.council, cfg.dailyLimits.free.research, cfg.dailyLimits.premium.council, cfg.dailyLimits.max.council], [1, 1, 5, 20]);
  });
  await t("it runs once: later changes in Admin are kept", async () => {
    await C.saveConfig({ ...(await C.config()), plans: { ...(await C.config()).plans, free: { label: "Free", monthlyCredits: 800 } } });
    assert.equal(await C.applyPlanUpdate(), false);
    assert.equal((await C.config()).plans.free.monthlyCredits, 800);
  });
  await t("default daily numbers", () => {
    const d = L.DEFAULT_LIMITS;
    assert.deepEqual([d.free.council, d.free.research, d.premium.council, d.premium.research, d.max.council], [1, 1, 5, 10, 20]);
  });
  await t("High effort: swapped for Medium on Free only; deep research keeps its level", () => {
    assert.deepEqual(ai.effortForPlan("free", "deep"), { speed: "balanced", capped: true });
    assert.deepEqual(ai.effortForPlan("free", "best"), { speed: "balanced", capped: true });
    assert.deepEqual(ai.effortForPlan("free", "fast"), { speed: "fast", capped: false });
    assert.deepEqual(ai.effortForPlan("free", "auto", { mode: "coding", message: "debug this " + "x".repeat(1600) }), { speed: "balanced", capped: false });
    assert.deepEqual(ai.effortForPlan("free", "auto", { mode: "research", message: "tides" }), { speed: "auto", capped: false });
    for (const p of ["premium", "max", "admin"]) assert.deepEqual(ai.effortForPlan(p, "deep"), { speed: "deep", capped: false });
  });
  done("plan-update.js");
  process.exit(process.exitCode || 0);
})();
