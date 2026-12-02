const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("arcade-save");
const { db, init } = require(repo + "/lib/db.js");
const Save = require(repo + "/lib/arcade-save.js");
(async () => {
  await init();
  const id = await db.insert("INSERT INTO users(username,password_hash,role) VALUES(?,?,?)", "ryder", "h", "owner");
  const user = { id, username: "ryder" };
  await t("load with no save returns null", async () => {
    const r = await Save.load(user); assert.equal(r.save, null);
  });
  await t("save then load round-trips", async () => {
    await Save.save(user, { wallet: { coins: 500 }, shop: { owned: { type_robot: 1 } } });
    const r = await Save.load(user);
    assert.equal(r.save.wallet.coins, 500); assert.equal(r.save.shop.owned.type_robot, 1);
  });
  await t("merge keeps the higher coin count and unions owned", () => {
    const m = Save.merge({ wallet: { coins: 500 }, shop: { owned: { a: 1 } } }, { wallet: { coins: 300 }, shop: { owned: { b: 1 } } });
    assert.equal(m.wallet.coins, 500); assert.equal(m.shop.owned.a, 1); assert.equal(m.shop.owned.b, 1);
  });
  await t("save with merge combines with stored data", async () => {
    // stored has 500 + robot; incoming has 200 + alien → result 500 + both
    await Save.save(user, { wallet: { coins: 200 }, shop: { owned: { type_alien: 1 } } }, true);
    const r = await Save.load(user);
    assert.equal(r.save.wallet.coins, 500); // kept the higher
    assert.equal(r.save.shop.owned.type_robot, 1); assert.equal(r.save.shop.owned.type_alien, 1); // unioned
  });
  await t("per-game owned skins union in games map", () => {
    const m = Save.merge({ games: { "top-bins": { owned: ["a", "b"], coins: 3 } } }, { games: { "top-bins": { owned: ["b", "c"], coins: 7 } } });
    assert.deepEqual(m.games["top-bins"].owned.sort(), ["a", "b", "c"]); assert.equal(m.games["top-bins"].coins, 7);
  });
  await t("a guest cannot save", async () => {
    await assert.rejects(Save.save(null, { coins: 1 }), /Log in/);
  });
  await t("oversized save is rejected", async () => {
    const big = { blob: "x".repeat(300000) };
    await assert.rejects(Save.save(user, big), /too large/);
  });
  await t("a stale save can never remove what you already own, even without the merge flag", async () => {
    const user = { id: await db.insert("INSERT INTO users(username,password_hash,role) VALUES(?,?,?)", "stale", "h", "user"), username: "stale" };
    await Save.save(user, { wallet: { coins: 900 }, shop: { owned: { type_robot: 1, color_gold: 1 } }, games: { "top-bins.v1": { owned: ["a", "b", "c"], coins: 900 } } });
    await Save.save(user, { wallet: { coins: 40 }, shop: { owned: {} }, games: { "top-bins.v1": { owned: ["a"], coins: 40 } } });   // an old device with nothing
    const r = (await Save.load(user)).save;
    assert.deepEqual(Object.keys(r.shop.owned).sort(), ["color_gold", "type_robot"]); assert.deepEqual(r.games["top-bins.v1"].owned.sort(), ["a", "b", "c"]);
    assert.equal(r.wallet.coins, 40);   // spending is allowed to lower coins
    await Save.save(user, { wallet: { coins: 40 } });                                // a save with no shop or games at all
    const r2 = (await Save.load(user)).save; assert.equal(r2.shop.owned.type_robot, 1); assert.deepEqual(r2.games["top-bins.v1"].owned.sort(), ["a", "b", "c"]);
  });
  await t("a save carrying huge ghost replays is accepted, and the ghosts are not stored", async () => {
    const ghosts = { 0: { t: 70.1, s: Array.from({ length: 40000 }, (_, i) => i * 1.2345678901) } };
    const big = { wallet: { coins: 777 }, shop: { owned: { a: 1 } }, games: { "apex-gp.v1": { coins: 5, ghosts, best: { tt: 70.1 } } } };
    assert.ok(JSON.stringify(big).length > 300000);
    const r = await Save.save(user, big);
    assert.equal(r.ok, true);
    const back = await Save.load(user);
    assert.equal(back.save.wallet.coins, 777); assert.equal(back.save.games["apex-gp.v1"].ghosts, undefined);
    assert.equal(back.save.games["apex-gp.v1"].best.tt, 70.1);
  });
  await t("ghosts already stored by an older version are stripped when loaded", async () => {
    await db.run("UPDATE arcade_saves SET data=? WHERE user_id=?", JSON.stringify({ wallet: { coins: 9 }, games: { "x.v1": { ghosts: { a: [1, 2, 3] }, n: 1 } } }), id);
    const back = await Save.load(user); assert.equal(back.save.games["x.v1"].ghosts, undefined); assert.equal(back.save.games["x.v1"].n, 1);
  });
  await t("a genuinely oversized save without ghosts is still refused", async () => {
    await assert.rejects(Save.save(user, { blob: "x".repeat(300000) }), /too large/);
  });
  done("arcade-save");
})();
