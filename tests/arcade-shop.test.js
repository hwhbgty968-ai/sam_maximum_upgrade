// Arcade item shop cosmetics: equip a leaderboard colour/badge, look up by name, invalid values default to none.
const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("arcade-shop");
const { db, init } = require(repo + "/lib/db.js");
const Shop = require(repo + "/lib/arcade-shop.js");
(async () => {
  await init();
  await t("equip a colour and badge, then read it back", async () => {
    const r = await Shop.equip({ name: "Ryder", color: "gold", badge: "crown" });
    assert.equal(r.color, "gold"); assert.equal(r.badge, "crown");
    const m = await Shop.forNames(["Ryder", "nobody"]);
    assert.equal(m["ryder"].color, "gold"); assert.equal(m["ryder"].badge, "crown");
    assert.ok(!m["nobody"]);
  });
  await t("re-equipping replaces the previous cosmetic", async () => {
    await Shop.equip({ name: "Ryder", color: "cyan", badge: "none" });
    const m = await Shop.forNames(["ryder"]);
    assert.equal(m["ryder"].color, "cyan"); assert.equal(m["ryder"].badge, "none");
  });
  await t("invalid colour/badge fall back to none", async () => {
    const r = await Shop.equip({ name: "Jo", color: "not-a-colour", badge: "hacker" });
    assert.equal(r.color, "none"); assert.equal(r.badge, "none");
  });
  await t("a too-short name is rejected", async () => {
    await assert.rejects(Shop.equip({ name: "x" }), /leaderboard name/);
  });
  await t("rainbow is a valid colour", async () => {
    const r = await Shop.equip({ name: "Alex", color: "rainbow", badge: "goat" });
    assert.equal(r.color, "rainbow"); assert.equal(r.badge, "goat");
  });
  done("arcade-shop");
})();
