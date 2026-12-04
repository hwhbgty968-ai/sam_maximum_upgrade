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
    G.setFetch(async (url, o) => { if (!/generateContent/.test(url)) return ok({ models: [] }); req = { url, o, body: JSON.parse(o.body) }; return ok({ candidates: [{ content: { parts: [{ text: "here" }, { inlineData: { mimeType: "image/png", data: PNG.toString("base64") } }] } }] }); });
    const r = await G.run({ prompt: "a red fox", size: "1536x1024", listedIds: ["models/gemini-3.5-flash", "models/nano-banana-pro-preview", "models/gemini-embedding-2"] });
    assert.equal(r.model, "nano-banana-pro-preview"); assert.ok(Buffer.compare(r.data, PNG) === 0); assert.equal(r.mime, "image/png");
    assert.match(req.url, /nano-banana-pro-preview:generateContent$/); assert.equal(req.o.headers["x-goog-api-key"], "gem-test-key-123456");
    assert.equal(req.body.generationConfig.imageConfig.aspectRatio, "3:2"); assert.equal(req.body.contents[0].parts[0].text, "a red fox");
    await G.run({ prompt: "make it blue", size: "1024x1024", image: { buffer: PNG, mime: "image/png" } });
    assert.equal(req.body.contents[0].parts[1].inlineData.mimeType, "image/png");
    assert.equal(G.model(null), "gemini-nano-banana-2.1"); process.env.EZER_GEMINI_IMAGE_MODEL = "my-image"; assert.equal(G.model(["x"]), "my-image"); delete process.env.EZER_GEMINI_IMAGE_MODEL;
  });
  await t("Gemini errors are honest, free of charge wording, and never leak the key", async () => {
    G._reset(); G.setFetch(async u => /generateContent/.test(u) ? bad(429, { error: { message: "slow down" } }) : ok({ models: [] })); await assert.rejects(() => G.run({ prompt: "x" }), e => e.status === 429 && /No credits were charged/.test(e.message) && /busy/.test(e.message));
    G._reset(); G.setFetch(async u => !/generateContent/.test(u) ? ok({ models: [] }) : ok({ promptFeedback: { blockReason: "SAFETY" }, candidates: [] })); await assert.rejects(() => G.run({ prompt: "x" }), e => e.status === 422 && /safety filter/.test(e.message));
    G.setFetch(async u => !/generateContent/.test(u) ? ok({ models: [] }) : ok({ candidates: [{ content: { parts: [{ text: "sorry" }] } }] })); await assert.rejects(() => G.run({ prompt: "x" }), e => e.status === 502 && /no picture/.test(e.message));
    G.setFetch(async u => !/generateContent/.test(u) ? ok({ models: [] }) : bad(403, { error: { message: "denied for key=gem-test-key-123456 here" } }));
    await assert.rejects(() => G.run({ prompt: "x" }), e => e.status === 503 && !/gem-test-key/.test(e.message) && !/gem-test-key/.test(e.detail));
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
  await t("Gemini images: the key's REAL image models are found; a missing model moves on to the next; the real reasons are kept for admins", async () => {
    process.env.GEMINI_API_KEY = "gem-test-key-123456"; G._reset(); const calls = [];
    const list = { models: [{ name: "models/gemini-3.5-flash", supportedGenerationMethods: ["generateContent"] }, { name: "models/gemini-2.5-flash-image", supportedGenerationMethods: ["generateContent"] }, { name: "models/gemini-3-pro-image-preview", supportedGenerationMethods: ["generateContent"] }, { name: "models/imagen-4.0", supportedGenerationMethods: ["predict"] }, { name: "models/text-embedding-9", supportedGenerationMethods: ["embedContent"] }] };
    G.setFetch(async (url) => { calls.push(String(url)); if (!/generateContent/.test(url)) return ok(list); return /2\.5-flash-image/.test(url) ? bad(404, { error: { message: "model not found" } }) : ok({ candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data: PNG.toString("base64") } }] } }] }); });
    assert.deepEqual(await G.candidates(null), ["gemini-2.5-flash-image", "gemini-3-pro-image-preview"], "only real image models that can generateContent, cheapest first");
    const r = await G.run({ prompt: "a fox" }); assert.equal(r.model, "gemini-3-pro-image-preview", "404 on the first moved on to the second");
    assert.equal(calls.filter(c => /generateContent/.test(c)).length, 2);
    // quota: every model says 429 with a quota message → friendly quota text + full detail for admins, and it still moves through the models
    G.setFetch(async u => !/generateContent/.test(u) ? ok(list) : bad(429, { error: { message: "You exceeded your current quota, limit: 0, please check your plan and billing" } }));
    await assert.rejects(() => G.run({ prompt: "x" }), e => e.status === 429 && /no image quota.*billing/.test(e.message) && /gemini-3-pro-image-preview: 429/.test(e.detail) && /gemini-2.5-flash-image: 429/.test(e.detail) && /Add billing to the Google project/.test(e.hint));
    // safety stops straight away (no pointless retries on other models)
    let n = 0; G.setFetch(async u => !/generateContent/.test(u) ? ok(list) : (n++, bad(400, { error: { message: "blocked by safety policy" } })));
    await assert.rejects(() => G.run({ prompt: "x" }), e => e.status === 422); assert.equal(n, 1);
    // a pinned model goes first; with no list from Google the known names are tried
    process.env.EZER_GEMINI_IMAGE_MODEL = "my-pinned"; assert.equal((await G.candidates(null))[0], "my-pinned"); delete process.env.EZER_GEMINI_IMAGE_MODEL;
    G._reset(); G.setFetch(async () => bad(500, {})); assert.deepEqual(await G.candidates(null), G.PREFERRED.slice(0, 4));
  });

  await t("photo edit: OpenAI 403/network error falls back to Gemini, transparent bg retries cleanly, safety blocks stop, Gemini 400 imageConfig retries", async () => {
    const S = require(repo + "/lib/image-studio.js");
    const U = await db.insert("INSERT INTO users(username,password_hash) VALUES('imge','h')");
    const file = { buffer: PNG, originalname: "photo", mimetype: "image/jpeg" };
    process.env.OPENAI_API_KEY = "sk-test-bbbbbbbbbbbbbbbbbbbb";
    process.env.GEMINI_API_KEY = "gem-test-key-123456";
    delete process.env.EZER_IMAGE_API_KEY;
    delete process.env.EZER_IMAGE_PROVIDER;

    // 1. OpenAI 403 org-unverified on edit -> falls back to Gemini automatically
    S._resetCooldown();
    G._reset();
    S._setClient({ __fake: true, images: { edit: async () => { throw Object.assign(new Error("Your organization must be verified to use the model gpt-image-1"), { status: 403 }); } } });
    let gemBodies = [];
    G.setFetch(async (u, o) => {
      if (!/generateContent/.test(u)) return ok({ models: [{ name: "models/gemini-2.5-flash-image", supportedGenerationMethods: ["generateContent"] }] });
      gemBodies.push(JSON.parse(o.body));
      // Simulate older model rejecting imageConfig/systemInstruction on first call, succeeding on retry
      if (gemBodies.length === 1) return bad(400, { error: { message: "Unknown name \"systemInstruction\" at generationConfig" } });
      return ok({ candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data: PNG.toString("base64") } }] } }] });
    });
    const edited = await S.edit({ userId: U, prompt: "remove the background", size: null, file });
    assert.equal(edited.provider, "gemini");
    assert.equal(gemBodies.length, 2, "Gemini retried without systemInstruction/imageConfig after 400");
    assert.ok(gemBodies[0].systemInstruction, "edit sends systemInstruction on first attempt");
    assert.ok(!gemBodies[1].systemInstruction && !gemBodies[1].generationConfig.imageConfig, "retry uses minimal config");

    // 2. OpenAI connection error (no .status) on edit -> falls back to Gemini instead of generic 502
    S._resetCooldown();
    S._setClient({ __fake: true, images: { edit: async () => { throw new Error("Connection error."); } } });
    G.setFetch(async u => !/generateContent/.test(u) ? ok({ models: [] }) : ok({ candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data: PNG.toString("base64") } }] } }] }));
    const edited2 = await S.edit({ userId: U, prompt: "remove the background", size: "1024x1024", file });
    assert.equal(edited2.provider, "gemini");

    // 3. OpenAI "remove the background" tries background:"transparent" and retries without it if unsupported
    S._resetCooldown();
    const editCalls = [];
    S._setClient({
      __fake: true,
      images: {
        edit: async req => {
          editCalls.push(req);
          if (req.background === "transparent") throw Object.assign(new Error("Unknown parameter: 'background'"), { status: 400 });
          return { data: [{ b64_json: PNG.toString("base64") }] };
        }
      }
    });
    const edited3 = await S.edit({ userId: U, prompt: "remove the background", size: "1024x1024", file });
    assert.equal(edited3.provider, "openai");
    assert.equal(editCalls.length, 2);
    assert.equal(editCalls[0].background, "transparent");
    assert.equal(editCalls[1].background, undefined);

    // 4. OpenAI safety block returns 422 directly (never bypasses safety onto Gemini)
    S._resetCooldown();
    S._setClient({ __fake: true, images: { edit: async () => { throw Object.assign(new Error("Your request was rejected as a result of our safety system."), { status: 400 }); } } });
    await assert.rejects(() => S.edit({ userId: U, prompt: "make it unsafe", size: "1024x1024", file }), e => e.status === 422 && /safety filter/.test(e.message));

    // 5. Both OpenAI and Gemini fail -> detail combines both sanitized reasons
    S._resetCooldown();
    S._setClient({ __fake: true, images: { edit: async () => { throw Object.assign(new Error("403 org unverified for sk-secret1234567890"), { status: 403 }); } } });
    G._reset();
    G.setFetch(async u => !/generateContent/.test(u) ? ok({ models: [] }) : bad(429, { error: { message: "quota exceeded" } }));
    await assert.rejects(() => S.edit({ userId: U, prompt: "remove the background", size: "1024x1024", file }), e => /openai\(/.test(e.detail) && /quota/.test(e.detail) && !/sk-secret/.test(e.detail));
  });

  const setCf = f => require(repo + "/lib/image-cloudflare.js").setFetch(async (u, o) => /llama-guard/.test(String(u)) ? ok({ success: true, result: { response: "safe" } }) : f(u, o));
  await t("Cloudflare Workers AI: FLUX generate, Bria background removal, img2img edit, 3-provider fallback & zero secret leaks", async () => {
    const S = require(repo + "/lib/image-studio.js");
    const CF = require(repo + "/lib/image-cloudflare.js");
    const U = await db.insert("INSERT INTO users(username,password_hash) VALUES('imgcf','h')");
    const file = { buffer: PNG, originalname: "logo.jpg", mimetype: "image/jpeg" };
    process.env.CLOUDFLARE_API_TOKEN = "cf_secret_token_1234567890";
    process.env.CLOUDFLARE_ACCOUNT_ID = "acct_secret_id_1234567890";
    delete process.env.EZER_CLOUDFLARE_IMAGE_MODEL;
    delete process.env.EZER_CLOUDFLARE_EDIT_MODEL;

    assert.equal(CF.available(), true);
    assert.equal(S.providers().cloudflare, true);

    // 1. Pinned EZER_IMAGE_PROVIDER=cloudflare -> FLUX.1 Schnell JSON base64 generate
    process.env.EZER_IMAGE_PROVIDER = "cloudflare";
    let cfCalls = [];
    setCf(async (url, o) => {
      cfCalls.push({ url: String(url), body: o?.body ? JSON.parse(o.body) : null, auth: o?.headers?.Authorization });
      return { ok: true, status: 200, headers: new Headers({ "content-type": "application/json" }), text: async () => JSON.stringify({ success: true, result: { image: PNG.toString("base64") } }) };
    });
    const gen = await S.generate({ userId: U, prompt: "neon mountain", size: "1024x1024" });
    assert.equal(gen.provider, "cloudflare");
    assert.equal(gen.via_model, "@cf/black-forest-labs/flux-1-schnell");
    assert.equal(cfCalls[0].auth, "Bearer cf_secret_token_1234567890");
    assert.equal(cfCalls[0].body.steps, 4);

    // 2. Background removal -> calls bria/remove-background & downloads returned HTTPS PNG cutout
    cfCalls = [];
    setCf(async (url, o) => {
      const u = String(url);
      cfCalls.push({ url: u, body: o?.body ? JSON.parse(o.body) : null });
      if (u.endsWith("/ai/run")) {
        return { ok: true, status: 200, headers: new Headers({ "content-type": "application/json" }), text: async () => JSON.stringify({ state: "Completed", result: { image: "https://examples.aig.cloudflare.com/bria/cutout.png" } }) };
      }
      if (u === "https://examples.aig.cloudflare.com/bria/cutout.png") {
        return { ok: true, status: 200, headers: new Headers({ "content-type": "image/png" }), arrayBuffer: async () => PNG };
      }
      return bad(404, { errors: [{ message: "not found" }] });
    });
    const bgOut = await S.edit({ userId: U, prompt: "remove the background", size: null, file });
    assert.equal(bgOut.provider, "cloudflare");
    assert.equal(bgOut.via_model, "bria/remove-background");
    assert.equal(cfCalls[0].body.model, "bria/remove-background");
    assert.ok(cfCalls[0].body.input.image.startsWith("data:image/jpeg;base64,"));

    // 3. Full 3-tier auto fallback: OpenAI 403 -> Gemini 429 quota -> Cloudflare FLUX.2 multipart FormData edit
    delete process.env.EZER_IMAGE_PROVIDER;
    process.env.OPENAI_API_KEY = "sk-test-cccccccccccccccccccc";
    process.env.GEMINI_API_KEY = "gem-test-key-123456";
    S._resetCooldown();
    G._reset();
    S._setClient({ __fake: true, images: { edit: async () => { throw Object.assign(new Error("org unverified"), { status: 403 }); } } });
    G.setFetch(async u => !/generateContent/.test(u) ? ok({ models: [] }) : bad(429, { error: { message: "limit: 0 quota " + "x".repeat(400) } }));
    let flux2Req = null;
    setCf(async (url, o) => {
      if (String(url).includes("flux-2-klein-4b")) {
        flux2Req = { url: String(url), headers: o?.headers, body: o?.body };
        return { ok: true, status: 200, headers: new Headers({ "content-type": "application/json" }), text: async () => JSON.stringify({ success: true, result: { image: PNG.toString("base64") } }) };
      }
      return { ok: false, status: 404, headers: new Headers({ "content-type": "application/json" }), text: async () => JSON.stringify({ errors: [{ message: "not enabled" }] }) };
    });
    const fallbackEdit = await S.edit({ userId: U, prompt: "make it cyberpunk", size: "1024x1024", file });
    assert.equal(fallbackEdit.provider, "cloudflare");
    assert.equal(fallbackEdit.via_model, "@cf/black-forest-labs/flux-2-klein-4b");
    assert.ok(flux2Req && flux2Req.body instanceof FormData, "FLUX.2 must use multipart FormData");
    assert.ok(!flux2Req.headers["Content-Type"], "FormData must not set manual Content-Type");
    assert.ok(flux2Req.body.get("input_image_0"), "FLUX.2 edit must include input_image_0");
    assert.equal(flux2Req.body.get("steps"), "4");

    // 4. Bria unavailable on background removal -> falls through cleanly to FLUX.2 edit
    let bgFallbackCalls = [];
    setCf(async (url, o) => {
      bgFallbackCalls.push(String(url));
      if (String(url).endsWith("/ai/run")) {
        return { ok: false, status: 400, headers: new Headers({ "content-type": "application/json" }), text: async () => JSON.stringify({ errors: [{ message: "model not available" }] }) };
      }
      if (String(url).includes("flux-2-klein-4b")) {
        return { ok: true, status: 200, headers: new Headers({ "content-type": "application/json" }), text: async () => JSON.stringify({ success: true, result: { image: PNG.toString("base64") } }) };
      }
      return bad(404, {});
    });
    process.env.EZER_IMAGE_PROVIDER = "cloudflare";
    const bgFlux = await S.edit({ userId: U, prompt: "remove the background", size: "1024x1024", file });
    assert.equal(bgFlux.via_model, "@cf/black-forest-labs/flux-2-klein-4b");
    assert.equal(bgFallbackCalls.length, 2);

    // 5. Secret leak check + compact combined detail when all providers fail
    delete process.env.EZER_IMAGE_PROVIDER;
    S._resetCooldown();
    setCf(async () => ({ ok: false, status: 401, headers: new Headers({ "content-type": "application/json" }), text: async () => JSON.stringify({ errors: [{ message: "Invalid token cf_secret_token_1234567890 for acct_secret_id_1234567890" }] }) }));
    await assert.rejects(() => S.edit({ userId: U, prompt: "test edit", size: "1024x1024", file }), e => e.status === 503 && /flux-2-klein-4b/.test(e.detail) && !/cf_secret_token/.test(e.detail) && !/acct_secret_id/.test(e.detail));

    delete process.env.EZER_IMAGE_PROVIDER;
    delete process.env.CLOUDFLARE_API_TOKEN;
    delete process.env.CLOUDFLARE_ACCOUNT_ID;
  });

  await t("Cloudflare: free first for new square pictures; unsafe or unchecked descriptions never reach a picture model", async () => {
    const S = require(repo + "/lib/image-studio.js"), CF = require(repo + "/lib/image-cloudflare.js");
    const U = await db.insert("INSERT INTO users(username,password_hash) VALUES('imgsafe','h')");
    process.env.CLOUDFLARE_API_TOKEN = "cf_secret_token_1234567890"; process.env.CLOUDFLARE_ACCOUNT_ID = "acct_secret_id_1234567890";
    process.env.OPENAI_API_KEY = "sk-test-dddddddddddddddddddd"; delete process.env.EZER_IMAGE_PROVIDER; S._resetCooldown();
    let paid = 0, made = 0, verdict = "safe";
    const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]);
    S._setClient({ __fake: true, images: { generate: async () => { paid++; return { data: [{ b64_json: PNG.toString("base64") }] }; } } });
    CF.setFetch(async u => /llama-guard/.test(String(u)) ? ok({ success: true, result: { response: verdict } })
      : (made++, { ok: true, status: 200, headers: new Headers({ "content-type": "application/json" }), text: async () => JSON.stringify({ result: { image: jpg.toString("base64") } }) }));
    const a = await S.generate({ userId: U, prompt: "a laptop", size: "1024x1024" });
    assert.deepEqual([a.provider, a.mime_type, paid, made], ["cloudflare", "image/jpeg", 0, 1]);
    verdict = "unsafe\nS12"; await assert.rejects(() => S.generate({ userId: U, prompt: "something bad", size: "1024x1024" }), e => e.status === 422);
    await assert.rejects(() => S.generate({ userId: U, prompt: "a naked person", size: "1024x1024" }), e => e.status === 422);
    assert.deepEqual([paid, made], [0, 1]);
    verdict = "no idea"; assert.equal((await S.generate({ userId: U, prompt: "a laptop", size: "1024x1024" })).provider, "openai"); assert.equal(made, 1);
    delete process.env.CLOUDFLARE_API_TOKEN; delete process.env.CLOUDFLARE_ACCOUNT_ID;
  });

  await t("speed & quality upgrades: Gemini/Bria cooldowns skip dead hops, HD quality gated to Max & routes to HD models, style enrichment, smart edit prompts", async () => {
    const S = require(repo + "/lib/image-studio.js"), CF = require(repo + "/lib/image-cloudflare.js");
    const U = await db.insert("INSERT INTO users(username,password_hash) VALUES('imgspd','h')");
    const file = { buffer: PNG, originalname: "logo.png", mimetype: "image/png" };

    // 1. HD quality plan gating: Premium blocked from HD, Max & Admin allowed
    assert.equal(L.imageCheck(prem, "generate", "1024x1024", "fast"), null);
    assert.match(L.imageCheck(prem, "generate", "1024x1024", "hd").message, /HD quality.*Max/);
    assert.equal(L.imageCheck(max, "generate", "1024x1024", "hd"), null);
    assert.equal(L.imageCheck(max, "edit", "1024x1024", "hd"), null);
    assert.equal(L.imageCheck(adm, "edit", "1536x1024", "hd"), null);

    // 2. Style prompt enrichment preserves clean user prompt while enriching model prompt
    assert.equal(S.applyStyle("a neon owl", "auto"), "a neon owl");
    assert.match(S.applyStyle("a neon owl", "logo"), /vector logo/i);
    assert.match(CF.fluxEditPrompt("remove the book and replace with a banana"), /zero ghosting.*untouched/i);
    assert.match(CF.fluxEditPrompt("enhance sharpness and lighting"), /sharpness.*faithful/i);

    // 3. Gemini 429 quota cooldown skips Gemini on subsequent edits (instant Cloudflare routing)
    process.env.OPENAI_API_KEY = "sk-test-eeeeeeeeeeeeeeeeeeee";
    process.env.GEMINI_API_KEY = "gem-test-key-123456";
    process.env.CLOUDFLARE_API_TOKEN = "cf_secret_token_1234567890";
    process.env.CLOUDFLARE_ACCOUNT_ID = "acct_secret_id_1234567890";
    delete process.env.EZER_IMAGE_PROVIDER;
    S._resetCooldown(); G._reset();
    let oaiCount = 0, gemCount = 0, cfModels = [], cfPrompts = [];
    S._setClient({ __fake: true, images: { edit: async () => { oaiCount++; throw Object.assign(new Error("org unverified"), { status: 403 }); } } });
    G.setFetch(async u => { if (!/generateContent/.test(u)) return ok({ models: [{ name: "models/gemini-2.5-flash-image", supportedGenerationMethods: ["generateContent"] }] }); gemCount++; return bad(429, { error: { message: "quota exceeded limit: 0" } }); });
    setCf(async (url, o) => {
      const u = String(url);
      cfModels.push(u);
      if (o?.body instanceof FormData) cfPrompts.push(String(o.body.get("prompt") || ""));
      return { ok: true, status: 200, headers: new Headers({ "content-type": "application/json" }), text: async () => JSON.stringify({ success: true, result: { image: PNG.toString("base64") } }) };
    });

    const e1 = await S.edit({ userId: U, prompt: "make it brighter", size: "1024x1024", file, quality: "fast" });
    assert.equal(e1.provider, "cloudflare");
    assert.equal(e1.via_model, "@cf/black-forest-labs/flux-2-klein-4b");
    assert.equal(typeof e1.elapsed_ms, "number");
    assert.equal(oaiCount, 1); assert.equal(gemCount, 1);
    assert.equal(S.providers().openai, false); assert.equal(S.providers().gemini, false);

    // Second edit goes straight to Cloudflare (0 OpenAI, 0 Gemini calls!) and HD uses flux-2-klein-9b
    const e2 = await S.edit({ userId: U, prompt: "remove the book and replace with a banana", size: "1024x1024", file, quality: "hd" });
    assert.equal(e2.provider, "cloudflare");
    assert.equal(e2.via_model, "@cf/black-forest-labs/flux-2-klein-9b");
    assert.equal(e2.quality, "hd");
    assert.equal(oaiCount, 1, "OpenAI skipped during cooldown");
    assert.equal(gemCount, 1, "Gemini skipped during cooldown");
    assert.match(cfPrompts[1], /zero ghosting/i);

    // 4. HD generation routes to flux-2-dev (20 steps) and keeps user prompt clean while sending styled prompt
    let genForm = null;
    setCf(async (url, o) => {
      if (String(url).includes("flux-2-dev")) {
        genForm = o.body;
        return { ok: true, status: 200, headers: new Headers({ "content-type": "application/json" }), text: async () => JSON.stringify({ success: true, result: { image: PNG.toString("base64") } }) };
      }
      return bad(404, {});
    });
    const gHd = await S.generate({ userId: U, prompt: "Ezer crown icon", size: "1024x1024", quality: "hd", style: "logo" });
    assert.equal(gHd.via_model, "@cf/black-forest-labs/flux-2-dev");
    assert.equal(gHd.prompt, "Ezer crown icon");
    assert.equal(gHd.quality, "hd");
    assert.equal(gHd.style, "logo");
    assert.equal(genForm.get("steps"), "20");
    assert.match(genForm.get("prompt"), /vector logo/i);

    // 5. Bria cooldown skips dead Bria on repeat background-removal requests
    S._resetCooldown();
    process.env.EZER_IMAGE_PROVIDER = "cloudflare";
    let briaCalls = 0, fluxCalls = 0;
    setCf(async (url) => {
      if (String(url).endsWith("/ai/run")) { briaCalls++; return bad(400, { errors: [{ message: "not enabled" }] }); }
      fluxCalls++;
      return { ok: true, status: 200, headers: new Headers({ "content-type": "application/json" }), text: async () => JSON.stringify({ success: true, result: { image: PNG.toString("base64") } }) };
    });
    await S.edit({ userId: U, prompt: "remove the background", size: "1024x1024", file });
    await S.edit({ userId: U, prompt: "remove the background", size: "1024x1024", file });
    assert.equal(briaCalls, 1, "Bria not retried during 30-min cooldown");
    assert.equal(fluxCalls, 2);

    // 6. Chat natural-language edit detection routes edit asks (like "get rid of...") to image-edit, not vision analysis
    const fs = require("fs");
    const html = fs.readFileSync(repo + "/public/index.html", "utf8");
    const editM = html.match(/const EDIT_ASK=(\/.*\/i);/);
    const blockM = html.match(/const ANALYSE_BLOCK=(\/.*\/i);/);
    assert.ok(editM && blockM, "EDIT_ASK and ANALYSE_BLOCK present in public/index.html");
    const editRe = eval(editM[1]), blockRe = eval(blockM[1]);
    const isEdit = q => editRe.test(q) && !blockRe.test(q);
    for (const q of [
      "get rid of the e and replace the book with a banana of the same design and make the crown a laptop",
      "get rid of the background",
      "remove the text from this logo",
      "take off the glasses and add sunglasses",
      "swap the crown for a laptop",
      "make the sky sunset orange"
    ]) assert.equal(isEdit(q), true, `expected edit intent: ${q}`);
    for (const q of [
      "what does this image say?",
      "explain this diagram",
      "solve this math problem",
      "help me with this homework",
      "make flashcards from this worksheet",
      "describe this photo"
    ]) assert.equal(isEdit(q), false, `expected vision analysis, not edit: ${q}`);

    delete process.env.EZER_IMAGE_PROVIDER;
    delete process.env.CLOUDFLARE_API_TOKEN;
    delete process.env.CLOUDFLARE_ACCOUNT_ID;
  });

  await db.close();
  done("images-plan.js");
})();
