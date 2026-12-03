// Pictures must survive the server's disk being wiped.
const assert = require("node:assert/strict");
const fs = require("fs"), path = require("path");
const repo = process.argv[2] || path.join(__dirname, "..");
const { t, done } = require("./_env")("imgstore");
process.env.SESSION_SECRET = "x".repeat(40);
const { db, init } = require(repo + "/lib/db.js");
const G = require(repo + "/lib/image-gemini.js"), studio = require(repo + "/lib/image-studio.js"), store = require(repo + "/lib/image-store.js");
const accounts = require(repo + "/lib/accounts.js");
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

(async () => {
  await init();
  process.env.GEMINI_API_KEY = "gem-test-key-123456"; process.env.EZER_IMAGE_PROVIDER = "gemini";
  G.setFetch(async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data: PNG.toString("base64") } }] } }] }) }));
  const mkUser = name => db.insert("INSERT INTO users(username, password_hash) VALUES(?, 'x')", name);
  const alice = await mkUser("pic_alice"), bob = await mkUser("pic_bob");
  const wipeDisk = () => fs.rmSync(studio.storageDir(), { recursive: true, force: true });
  let id;

  await t("a picture is still readable, by its owner only, after the disk is wiped", async () => {
    const made = await studio.generate({ userId: alice, prompt: "a red fox", size: "1024x1024" });
    assert.equal(made.kept, true); id = made.id;
    wipeDisk();
    assert.deepEqual(await studio.read(await studio.get(alice, id)), PNG);
    assert.ok(!(await studio.get(bob, id)));
  });

  await t("deleting a picture removes the database copy too", async () => {
    const row = await studio.get(alice, id);
    assert.equal(await studio.remove(bob, id), false);
    assert.equal(await studio.remove(alice, id), true);
    assert.equal(await store.load(row.filename), null);
    assert.equal(await store.used(alice), 0);
  });

  await t("when storage is full the picture is still made, but marked as not kept", async () => {
    process.env.EZER_IMAGE_DB_USER_MAX_MB = "0.00001";
    const made = await studio.generate({ userId: alice, prompt: "a blue fox", size: "1024x1024" });
    assert.equal(made.kept, false);
    assert.deepEqual(await studio.read(await studio.get(alice, made.id)), PNG);
    delete process.env.EZER_IMAGE_DB_USER_MAX_MB;
  });

  await t("deleting an account removes its pictures and nobody else's", async () => {
    await studio.generate({ userId: alice, prompt: "one fox", size: "1024x1024" });
    await studio.generate({ userId: bob, prompt: "two fox", size: "1024x1024" });
    await accounts.deleteUserData(alice);
    assert.equal(await store.used(alice), 0);
    assert.equal(await store.used(bob), PNG.length);
  });

  done("imgstore");
  await db.close();
})().catch(e => { console.error(e); process.exit(1); });
