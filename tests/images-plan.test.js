// Image Studio by plan (Free none, Premium restricted, Max full) and the Gemini fallback when OpenAI has no credits.
const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("imgplan");
process.env.SESSION_SECRET = "x".repeat(40);
const { db, init } = require(repo + "/lib/db.js");
const L = require(repo + "/lib/limits.js"), G = require(repo + "/lib/image-gemini.js");
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const ok = body => ({ ok: true, status: 200, text: async () => JSON.stringify(body) });
const patch = (S, fn) => S._setClient({ __fake: true, images: { generate: fn } });
const bad = (status, body) => ({ ok: false, status, text: async () => JSON.stringify(body) });
(async () => {
  await init();
  const free = { id: "free", label: "Free" }, prem = { id: "premium", label: "Premium" }, max = { id: "max", label: "Max" }, adm = { id: "admin", label: "Admin" };
  await t("plan rules: Free can't make pictures; Premium square only, no edits; Max everything; admin unlimited", () => {
    assert.equal(L.imageCheck(free, "generate", "1024x1024").code, "IMAGE_PLAN"); assert.equal(L.imageCheck(free, "edit", null).code, "IMAGE_PLAN");
    assert.equal(L.imageCheck(prem, "generate", "1024x1024"), null); assert.equal(L.imageCheck(prem, "generate", null), null);
    assert.match(L.imageCheck(prem, "generate", "1536x1024").message, /Landscape.*Max/); assert.match(L.imageCheck(prem, "generate", "1024x1536").message, /Portrait.*Max/);
    assert.match(L.imageCheck(prem, "edit", null).message, /Max feature/);
    for (const s of L.IMAGE_SIZES) assert.equal(L.imageCheck(max, "generate", s), null); assert.equal(L.imageCheck(max, "edit", null), null);
    assert.equal(L.imageCheck(adm, "edit", "1536x1024"), null);
  });
  await t("daily numbers by plan: Free 0, Premium 5, Max 30", () => {
    assert.deepEqual([L.DEFAULT_LIMITS.free.images, L.DEFAULT_LIMITS.premium.images, L.DEFAULT_LIMITS.max.images], [0, 5, 30]);
    assert.equal(L.limitFor(null, adm, "images"), null);
  });
  await t("Gemini: finds the key's own image model; sends the picture + ratio; returns real bytes", async () => {
    process.env.GEMINI_API_KEY = "gem-test-key-123456"; let req;
    G.setFetch(async (url, o) => { req = { url, o, body: JSON.parse(o.body) }; return ok({ candidates: [{ content: { parts: [{ text: "here" }, { inlineData: { mimeType: "image/png", data: PNG.toString("base64") } }] } }] }); });
    const r = await G.run({ prompt: "a red fox", size: "1536x1024", listedIds: ["models/gemini-3.5-flash", "models/nano-banana-pro-preview", "models/gemini-embedding-2"] });
    assert.equal(r.model, "nano-banana-pro-preview"); assert.ok(Buffer.compare(r.data, PNG) === 0); assert.equal(r.mime, "image/png");
    assert.match(req.url, /nano-banana-pro-preview:generateContent$/); assert.equal(req.o.headers["x-goog-api-key"], "gem-test-key-123456");
    assert.equal(req.body.generationConfig.imageConfig.aspectRatio, "3:2"); assert.equal(req.body.contents[0].parts[0].text, "a red fox");
    await G.run({ prompt: "make it blue", size: "1024x1024", image: { buffer: PNG, mime: "image/png" } });
    assert.equal(req.body.contents[0].parts[1].inlineData.mimeType, "image/png");
    assert.equal(G.model(null), "gemini-3-pro-image"); process.env.EZER_GEMINI_IMAGE_MODEL = "my-image"; assert.equal(G.model(["x"]), "my-image"); delete process.env.EZER_GEMINI_IMAGE_MODEL;
  });
  await t("Gemini errors are honest, free of charge wording, and never leak the key", async () => {
    G.setFetch(async () => bad(429, { error: { message: "quota" } })); await assert.rejects(() => G.run({ prompt: "x" }), e => e.status === 429 && /No credits were charged/.test(e.message));
    G.setFetch(async () => ok({ promptFeedback: { blockReason: "SAFETY" }, candidates: [] })); await assert.rejects(() => G.run({ prompt: "x" }), e => e.status === 422 && /safety filter/.test(e.message));
    G.setFetch(async () => ok({ candidates: [{ content: { parts: [{ text: "sorry" }] } }] })); await assert.rejects(() => G.run({ prompt: "x" }), e => e.status === 502 && /no picture/.test(e.message));
    G.setFetch(async () => bad(403, { error: { message: "denied for key=gem-test-key-123456 here" } }));
    await assert.rejects(() => G.run({ prompt: "x" }), e => e.status === 503 && !/gem-test-key/.test(e.message));
  });
  await t("studio: OpenAI out of credits → Gemini makes the picture, remembered for 30 min; EZER_IMAGE_PROVIDER pins a provider", async () => {
    const S = require(repo + "/lib/image-studio.js"), U = await db.insert("INSERT INTO users(username,password_hash) VALUES('imgu','h')");
    process.env.OPENAI_API_KEY = "sk-test-aaaaaaaaaaaaaaaaaaaa"; delete process.env.EZER_IMAGE_API_KEY; delete process.env.EZER_IMAGE_PROVIDER;
    let oaiCalls = 0, gemCalls = 0;
    patch(S, async () => { oaiCalls++; throw Object.assign(new Error("429 You have no credits remaining."), { status: 429 }); });
    G.setFetch(async () => { gemCalls++; return ok({ candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data: PNG.toString("base64") } }] } }] }); });
    S._resetCooldown();
    const a = await S.generate({ userId: U, prompt: "a lighthouse", size: "1024x1024" });
    assert.equal(a.provider, "gemini"); assert.equal(oaiCalls, 1); assert.equal(gemCalls, 1); assert.ok(a.id);
    const b = await S.generate({ userId: U, prompt: "a second one", size: "1024x1024" });
    assert.equal(b.provider, "gemini"); assert.equal(oaiCalls, 1, "OpenAI isn't retried during the cool-down");
    assert.equal(S.providers().openai, false); assert.ok(S.configured());
    // success path on OpenAI when it works
    S._resetCooldown(); patch(S, async () => ({ data: [{ b64_json: PNG.toString("base64") }] }));
    assert.equal((await S.generate({ userId: U, prompt: "ok", size: "1024x1024" })).provider, "openai");
    // pinned to OpenAI: its error is shown, no silent switch
    process.env.EZER_IMAGE_PROVIDER = "openai"; patch(S, async () => { throw Object.assign(new Error("429 no credits"), { status: 429 }); });
    await assert.rejects(() => S.generate({ userId: U, prompt: "x", size: "1024x1024" }), /credits/);
    // pinned to Gemini
    process.env.EZER_IMAGE_PROVIDER = "gemini"; assert.equal((await S.generate({ userId: U, prompt: "x", size: "1024x1024" })).provider, "gemini");
    delete process.env.EZER_IMAGE_PROVIDER;
    // nothing connected → honest 503
    process.env.OPENAI_API_KEY = ""; delete process.env.GEMINI_API_KEY; S._resetCooldown();
    await assert.rejects(() => S.generate({ userId: U, prompt: "x", size: "1024x1024" }), e => e.status === 503);
  });
  await db.close();
  done("images-plan.js");
})();
