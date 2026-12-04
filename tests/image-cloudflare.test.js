// Free pictures (Cloudflare Workers AI): safety check first, square new pictures only, falls back to paid providers.
const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done, dir } = require("./_env")("imagecf");
process.env.EZER_IMAGE_STORAGE_DIR = dir;
for (const k of ["OPENAI_API_KEY", "EZER_IMAGE_API_KEY", "EZER_IMAGE_PROVIDER", "GEMINI_API_KEY"]) delete process.env[k];
process.env.CLOUDFLARE_ACCOUNT_ID = "a".repeat(32); process.env.CLOUDFLARE_API_TOKEN = "cf-test-token-1234567890";
const { db, init } = require(repo + "/lib/db.js");
const cf = require(repo + "/lib/image-cloudflare.js"), gem = require(repo + "/lib/image-gemini.js"), S = require(repo + "/lib/image-studio.js");
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const reply = (status, body) => ({ ok: status < 300, status, text: async () => JSON.stringify(body) });
let calls = [], verdict = "safe", imageStatus = 200;
cf.setFetch(async (url, o) => { calls.push(url); assert.equal(o.headers.Authorization, "Bearer cf-test-token-1234567890");
  if (/llama-guard/.test(url)) return reply(200, { success: true, result: { response: verdict } });
  return imageStatus === 200 ? reply(200, { success: true, result: { image: JPG.toString("base64") } }) : reply(imageStatus, { success: false, errors: [{ message: "daily free allocation used" }] }); });
(async () => {
  await init();
  const u = await db.insert("INSERT INTO users(username,password_hash) VALUES('cfu','h')");
  const make = (prompt, size = "1024x1024") => { S._resetCooldown(); calls = []; return S.generate({ userId: u, prompt, size }); };
  await t("a square picture is checked, made free, and stored as a JPEG", async () => {
    assert.ok(S.configured()); const a = await make("a laptop on a desk");
    assert.deepEqual([a.provider, a.via_model, a.mime_type], ["cloudflare", "flux-1-schnell", "image/jpeg"]);
    assert.match(calls[0], /llama-guard/); assert.match(calls[1], /flux-1-schnell/);
  });
  await t("unsafe descriptions never reach the picture model, and nothing else is tried", async () => {
    verdict = "unsafe\nS12"; await assert.rejects(make("something unpleasant"), e => e.status === 422); assert.equal(calls.length, 1);
    verdict = "safe"; await assert.rejects(make("a naked person"), e => e.status === 422); assert.equal(calls.length, 0);
  });
  await t("an unreadable safety answer means no free picture", async () => {
    verdict = "maybe"; await assert.rejects(make("a laptop"), e => e.status === 502); assert.equal(calls.length, 1); verdict = "safe";
  });
  await t("used-up allowance: clear message, or the paid provider takes over", async () => {
    imageStatus = 429; await assert.rejects(make("a laptop"), e => e.status === 429 && /used up/.test(e.message) && !/cf-test-token/.test(e.detail));
    process.env.GEMINI_API_KEY = "gem-test-key-123456"; gem._reset();
    gem.setFetch(async url => /generateContent/.test(url) ? reply(200, { candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data: JPG.toString("base64") } }] } }] }) : reply(200, { models: [] }));
    assert.equal((await make("a laptop")).provider, "gemini"); imageStatus = 200;
  });
  await t("other sizes skip the free option", async () => { assert.equal((await make("a wide hill", "1536x1024")).provider, "gemini"); assert.equal(calls.length, 0); });
  await t("a missing or malformed account ID leaves it switched off", () => { process.env.CLOUDFLARE_ACCOUNT_ID = "nope"; assert.equal(cf.available(), false); });
  done("image-cloudflare.js");
  process.exit(process.exitCode || 0);
})();
