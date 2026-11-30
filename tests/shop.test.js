// 🎨 Shop: buying takes credits (a visible ledger row), you keep it, can't apply what you don't own,
// not enough credits is refused cleanly, Max and admins get everything included.
const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("shop");
const { db, init } = require(repo + "/lib/db.js");
const S = require(repo + "/lib/shop.js"), C = require(repo + "/lib/credits.js"), L = require(repo + "/lib/library.js");
(async () => {
  await init();
  const u = async (n, plan = "free", role = "user") => db.insert("INSERT INTO users(username,password_hash,plan,role) VALUES(?,?,?,?)", n, "h", plan, role);
  const free = await u("shopfree"), max = await u("shopmax", "max"), adm = await u("shopadm", "free", "admin");
  const bal = async id => (await C.summary(id)).balance;
  await t("catalog: free items owned by everyone; priced items not yet", async () => {
    const c = await S.catalog(free); assert.ok(c.themes.find(x => x.id === "midnight").owned); assert.ok(!c.themes.find(x => x.id === "ocean").owned); assert.ok(c.avatars.length >= 8);
  });
  await t("buy: takes the price once (ledger row), owned for good; buying again is free", async () => {
    const b0 = await bal(free), r = await S.buy(free, "theme:ocean"); assert.equal(r.charged, 150); assert.equal(await bal(free), b0 - 150);
    assert.ok((await C.history(free)).some(h => /Shop: theme "Ocean"/.test(h.description) && h.delta === -150));
    assert.equal((await S.buy(free, "theme:ocean")).already, true); assert.equal(await bal(free), b0 - 150);
    assert.ok((await S.catalog(free)).themes.find(x => x.id === "ocean").owned);
  });
  await t("you can only use themes and looks you own", async () => {
    assert.equal((await L.saveSettings(free, { skin: "ocean" })).skin, "ocean");
    await assert.rejects(L.saveSettings(free, { skin: "galaxy" }), /shop first/); await assert.rejects(L.saveSettings(free, { samLook: "dragon" }), /shop first/);
    assert.equal((await L.saveSettings(free, { samLook: "classic" })).samLook, "classic");
  });
  await t("not enough credits: refused, nothing taken, nothing owned", async () => {
    await db.run("INSERT INTO credit_ledger(user_id, month, delta, kind, description) VALUES(?,?,?,?,?)", free, C.month(), -(await bal(free)) + 50, "use", "test");
    await assert.rejects(S.buy(free, "avatar:dragon"), /costs 200/); assert.equal(await bal(free), 50); assert.ok(!(await S.has(free, "avatar:dragon")));
  });
  await t("Max members and admins: everything included, no credits taken", async () => {
    assert.ok((await S.catalog(max)).included); assert.ok(await S.has(max, "theme:galaxy")); assert.equal((await L.saveSettings(max, { skin: "galaxy", samLook: "dragon" })).samLook, "dragon");
    assert.equal((await S.buy(adm, "theme:neon")).already, true);
  });
  await t("unknown items are refused", async () => { await assert.rejects(S.buy(free, "theme:nope"), /isn't in the shop/); await assert.rejects(S.buy(free, "hat:x"), /isn't in the shop/); });
  done("shop");
  await db.close();
})();
