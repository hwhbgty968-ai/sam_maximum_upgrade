// Daily limits per plan: Free < Premium < Max, admins unlimited, atomic, refunds on failure, admin-editable.
const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("limits");
const { db, init } = require(repo + "/lib/db.js");
const C = require(repo + "/lib/credits.js"), L = require(repo + "/lib/limits.js");
(async () => {
  await init();
  const mk = (n, plan, role = "user") => db.insert("INSERT INTO users(username,password_hash,plan,role) VALUES(?,?,?,?)", n, "h", plan, role);
  const free = await mk("lfree", "free"), prem = await mk("lprem", "premium"), max = await mk("lmax", "max"), adm = await mk("ladmin", "free", "admin");
  const ctx = async id => { const cfg = await C.config(); return { cfg, plan: await C.planOf(id, cfg) }; };
  await t("better plans get more a day; admins unlimited", async () => {
    const lim = async id => { const c = await ctx(id); return L.limitFor(c.cfg, c.plan, "appbuilder"); };
    assert.equal(await lim(free), 2); assert.equal(await lim(prem), 10); assert.equal(await lim(max), 40); assert.equal(await lim(adm), null);
  });
  await t("Free: 2 App Builder builds, then blocked with a clear message naming bigger plans", async () => {
    const c = await ctx(free);
    assert.ok((await L.take(free, "appbuilder", c)).ok); assert.ok((await L.take(free, "appbuilder", c)).ok);
    const no = await L.take(free, "appbuilder", c);
    assert.equal(no.ok, false); assert.equal(no.code, "DAILY_LIMIT"); assert.equal(no.status, 429);
    assert.match(no.message, /used today's 2 builds/); assert.match(no.message, /Premium: 10 a day/); assert.match(no.message, /Max: 40 a day/);
  });
  await t("a failed answer hands the go back", async () => {
    const c = await ctx(prem); const u = await L.take(prem, "images", c); assert.equal(u.used, 1);
    await u.release(); await u.release(); assert.equal(await L.usedToday(prem, "images"), 0);
  });
  await t("fixes use their own allowance (3x), not the user's builds", async () => {
    const c = await ctx(free);
    for (let i = 0; i < 6; i++) assert.ok((await L.take(free, "appbuilder", { ...c, fix: true })).ok);
    assert.equal((await L.take(free, "appbuilder", { ...c, fix: true })).ok, false);
    assert.equal(await L.usedToday(free, "appbuilder"), 2);
  });
  await t("parallel requests can't sneak past the limit", async () => {
    const c = await ctx(free); const r = await Promise.all(Array.from({ length: 8 }, () => L.take(free, "appbuilder", c)));
    assert.equal(r.filter(x => x.ok).length, 0, "the day's builds are already used");
    const p = await ctx(max); const m = await Promise.all(Array.from({ length: 25 }, () => L.take(max, "council", p)));
    assert.equal(m.filter(x => x.ok).length, 20);
  });
  await t("admin can change limits (blank = unlimited, 0 = not included); bad values rejected", async () => {
    const cfg = await C.config();
    await C.saveConfig({ ...cfg, dailyLimits: { ...cfg.dailyLimits, free: { ...cfg.dailyLimits.free, council: 0, studio: null } } });
    const c = await ctx(free);
    const no = await L.take(free, "council", c); assert.equal(no.ok, false); assert.match(no.message, /isn't included in Free/);
    for (let i = 0; i < 20; i++) assert.ok((await L.take(free, "studio", c)).ok);
    assert.throws(() => C.validate({ dailyLimits: { free: { images: -1 } } }), /0 to 100000/);
    assert.throws(() => C.validate({ dailyLimits: { free: { images: 2.5 } } }), /whole number/);
  });
  await t("summary shows left today and every plan's limits", async () => {
    const s = await L.summary(free, await ctx(free));
    const ab = s.tools.find(x => x.id === "appbuilder"); assert.equal(ab.left, 0); assert.equal(ab.limit, 2);
    assert.equal(s.plans.max.limits.appbuilder, 40); assert.equal(s.plan, "free");
    assert.equal((await L.summary(adm, await ctx(adm))).unlimited, true);
  });
  await t("picture request cap: Creator and admins none, everyone else 10", async () => {
    assert.deepEqual(L.imageBurst({ role: "owner" }, true), { skip: true, limit: null });
    assert.deepEqual(L.imageBurst({ role: "admin" }, true), { skip: true, limit: null });
    for (const u of [{ role: "user" }, { role: "investor" }, {}, null, { role: "owner", disabled: 1 }, { role: "admin", disabled: true }]) assert.deepEqual(L.imageBurst(u, true), { skip: false, limit: 10 });
    for (const role of ["owner", "admin"]) assert.deepEqual(L.imageBurst({ role }, false), { skip: false, limit: 10 });
  });
  done("limits");
  await db.close();
})();
