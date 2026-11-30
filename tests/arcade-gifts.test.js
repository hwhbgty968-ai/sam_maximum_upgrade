// Arcade coin gifts: staff-only granting, claiming on game load, 'me', bad input, recent list.
const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("arcade-gifts");
const { db, init } = require(repo + "/lib/db.js");
const G = require(repo + "/lib/arcade-gifts.js");
(async () => {
  await init();
  const mkUser = async (name, role) => { const id = await db.insert("INSERT INTO users(username,password_hash,role) VALUES(?,?,?)", name, "h", role || "user"); return { id, username: name, role: role || "user" }; };
  const ryder = await mkUser("rydergx20", "owner");
  const adminU = await mkUser("adminbob", "admin");
  const alex = await mkUser("alex");
  const jo = await mkUser("jo");
  await t("owner can grant coins to a username", async () => {
    const r = await G.grant(ryder, "alex", 500, "nice run");
    assert.equal(r.to, "alex"); assert.equal(r.amount, 500);
  });
  await t("admin can grant too, and 'me' targets the granter", async () => {
    await G.grant(adminU, "me", 250);
    const mine = await G.claim(adminU);
    assert.equal(mine.amount, 250);
  });
  await t("a normal player cannot grant", async () => {
    await assert.rejects(G.grant(alex, "jo", 100), /Admins only/);
  });
  await t("claiming adds up pending gifts then they're gone", async () => {
    await G.grant(ryder, "jo", 100); await G.grant(ryder, "jo", 50, "bonus");
    const c = await G.claim(jo);
    assert.equal(c.amount, 150); assert.equal(c.gifts.length, 2);
    const again = await G.claim(jo);
    assert.equal(again.amount, 0); // nothing left
  });
  await t("alex still has the 500 pending until claimed", async () => {
    const c = await G.claim(alex); assert.equal(c.amount, 500);
  });
  await t("bad input is rejected", async () => {
    await assert.rejects(G.grant(ryder, "alex", 0), /positive amount/);
    await assert.rejects(G.grant(ryder, "alex", -5), /positive amount/);
    const big = await G.grant(ryder, "jo", 5000000000); assert.equal(big.amount, 5000000000); // no upper cap
    await assert.rejects(G.grant(ryder, "nobodyhere", 10), /No player/);
    await assert.rejects(G.grant(ryder, "", 10), /Who should/);
  });
  await t("recent list shows grants, staff-only", async () => {
    const list = await G.recent(ryder, 10);
    assert.ok(list.length >= 3);
    assert.ok(list.every(r => typeof r.to === "string" && typeof r.amount === "number"));
    await assert.rejects(G.recent(alex), /Admins only/);
  });
  await t("a guest (no user) claims nothing", async () => {
    const c = await G.claim(null); assert.equal(c.amount, 0);
  });
  done("arcade-gifts");
})();
