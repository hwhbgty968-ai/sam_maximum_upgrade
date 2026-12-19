// Unit tests for Ezer v1 (zero-credit native AI model engine + custom weights plug-in + dataset builder).
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const repo = process.argv[2] || path.join(__dirname, "..");
const { t, done } = require("./_env")("fable");
process.env.SESSION_SECRET = "x".repeat(40);
const { db, init } = require(repo + "/lib/db.js");
const ai = require(repo + "/lib/ai.js");
const fable = require(repo + "/lib/fable.js");
const credits = require(repo + "/lib/credits.js");
const plans = require(repo + "/lib/plans.js");
const dataset = require(repo + "/training/ezer-v1/build_dataset.js");

function mkFakeFactory(handler) {
  const calls = [];
  const makeClient = opts => ({
    baseURL: opts.baseURL,
    apiKey: opts.apiKey,
    chat: {
      completions: {
        async create(body, reqOpts) {
          calls.push({ opts, body });
          return handler(opts, body, reqOpts);
        }
      }
    }
  });
  makeClient.calls = calls;
  return makeClient;
}

process.env.EZER_V1_DISCOVER = "off"; // unit tests never call Cloudflare for real
(async () => {
  await init();

  await t("activation: off when unconfigured; activates on Cloudflare OR custom FABLE_BASE_URL / OLLAMA_BASE_URL", () => {
    assert.equal(fable.isConfigured({}), false);
    assert.equal(fable.isConfigured({ CLOUDFLARE_API_TOKEN: "cf_tok_1234567890" }), false);
    assert.equal(fable.isConfigured({ CLOUDFLARE_API_TOKEN: "cf_tok_1234567890", CLOUDFLARE_ACCOUNT_ID: "acct_1234567890" }), true);
    assert.equal(fable.isConfigured({ FABLE_BASE_URL: "https://router.huggingface.co/v1" }), true);
    assert.equal(fable.isConfigured({ OLLAMA_BASE_URL: "http://localhost:11434", OLLAMA_MODEL: "llama3.2" }), true);
    const ol = fable.customConfig({ OLLAMA_BASE_URL: "http://localhost:11434", OLLAMA_MODEL: "llama3.2", OLLAMA_API_KEY: "ol_secret_12345" });
    assert.equal(ol.baseURL, "http://localhost:11434/v1");
    assert.equal(ol.models.balanced, "llama3.2");
    assert.ok(fable.secrets({ OLLAMA_API_KEY: "ol_secret_12345" }).includes("ol_secret_12345"));
  });

  await t("specialist routing: fast -> Llama 8B, balanced -> Llama 70B (or Qwen Coder for code), deep -> DeepSeek-R1 + fallback", async () => {
    const factory = mkFakeFactory((opts, body) => {
      if (body.model === "@cf/deepseek-ai/deepseek-r1-distill-qwen-32b") {
        throw Object.assign(new Error("model busy"), { status: 503 });
      }
      if (body.model === "@cf/qwen/qwq-32b") {
        return { choices: [{ message: { content: "<think>hidden chain of thought</think>\nFinal reasoned answer: 42." }, finish_reason: "stop" }] };
      }
      return { choices: [{ message: { content: "ok from " + body.model }, finish_reason: "stop" }] };
    });

    const enabled = ai.init({ CLOUDFLARE_API_TOKEN: "cf_secret_tok_9999", CLOUDFLARE_ACCOUNT_ID: "acct_secret_9999" }, factory);
    assert.deepEqual(enabled, ["fable"]);
    const listed = ai.listModels();
    assert.ok(listed.some(m => m.id === "fable:ezer-v1" && m.free === true && /^Ezer v1 · ezer-v1 \(0 credits\)$/.test(m.label)));

    // 1. Fast tier
    const rFast = await ai.complete({
      messages: [{ role: "user", content: "hey" }],
      candidates: ai.routeCandidates({ model: "fable:ezer-v1-fast", speed: "auto", message: "hey" })
    });
    assert.equal(rFast.provider, "fable");
    assert.equal(rFast.model, "ezer-v1-fast");
    assert.equal(rFast.tier, "fast");
    assert.equal(factory.calls[0].body.model, "@cf/meta/llama-3.1-8b-instruct-fast");
    assert.match(factory.calls[0].body.messages[0].content, /running on Ezer v1/);

    // 2. Balanced general -> Llama 3.3 70B
    await ai.complete({
      messages: [{ role: "user", content: "Explain photosynthesis clearly." }],
      candidates: ai.routeCandidates({ model: "fable:ezer-v1", speed: "balanced", message: "Explain photosynthesis clearly." })
    });
    assert.equal(factory.calls[1].body.model, "@cf/meta/llama-3.3-70b-instruct-fp8-fast");

    // 3. Balanced coding -> Qwen 2.5 Coder 32B
    await ai.complete({
      messages: [{ role: "user", content: "Fix this JavaScript function: ```js\nfunction add(a,b){return a-b}\n```" }],
      candidates: ai.routeCandidates({ model: "fable:ezer-v1", speed: "balanced", message: "Fix this JavaScript function" })
    });
    assert.equal(factory.calls[2].body.model, "@cf/qwen/qwen2.5-coder-32b-instruct");

    // 4. Deep reasoning -> tries DeepSeek-R1, falls back to QwQ-32B, strips <think> tags cleanly
    const rDeep = await ai.complete({
      messages: [{ role: "user", content: "Prove that sqrt(2) is irrational." }],
      candidates: ai.routeCandidates({ model: "fable:ezer-v1-deep", speed: "deep", message: "Prove that sqrt(2) is irrational." })
    });
    assert.equal(rDeep.tier, "deep");
    assert.equal(rDeep.text, "Final reasoned answer: 42.");
  });

  await t("streaming <think> filter strips tags cleanly even when split across chunks", async () => {
    const chunks = ["<thi", "nk>secret ", "reasoning ", "here</th", "ink>\n\nHello ", "from ", "Ezer v1!"];
    const factory = mkFakeFactory(async () => ({
      async *[Symbol.asyncIterator]() {
        for (const c of chunks) yield { choices: [{ delta: { content: c }, finish_reason: null }] };
        yield { choices: [{ delta: {}, finish_reason: "stop" }] };
      }
    }));
    ai.init({ CLOUDFLARE_API_TOKEN: "cf_secret_tok_9999", CLOUDFLARE_ACCOUNT_ID: "acct_secret_9999" }, factory);
    let streamed = "";
    const r = await ai.stream({
      messages: [{ role: "user", content: "hi" }],
      candidates: ai.routeCandidates({ model: "fable:ezer-v1-deep", speed: "deep", message: "hi" }),
      onDelta: d => { streamed += d; }
    });
    assert.equal(streamed, "Hello from Ezer v1!");
    assert.equal(r.text, "Hello from Ezer v1!");
  });

  await t("custom fine-tuned weights (FABLE_BASE_URL) run first with Cloudflare automatic fallback", async () => {
    let customFail = false;
    const factory = mkFakeFactory((opts, body) => {
      if (opts.baseURL === "https://router.huggingface.co/v1") {
        if (customFail) throw Object.assign(new Error("endpoint cold"), { status: 503 });
        return { choices: [{ message: { content: "custom weights: " + body.model }, finish_reason: "stop" }] };
      }
      return { choices: [{ message: { content: "cf fallback: " + body.model }, finish_reason: "stop" }] };
    });
    ai.init({
      FABLE_BASE_URL: "https://router.huggingface.co/v1",
      FABLE_MODEL_ID: "ezer-ai/ezer-v1",
      FABLE_API_KEY: "hf_secret_1234567890",
      CLOUDFLARE_API_TOKEN: "cf_secret_tok_9999",
      CLOUDFLARE_ACCOUNT_ID: "acct_secret_9999"
    }, factory);

    const r1 = await ai.complete({
      messages: [{ role: "user", content: "Who are you?" }],
      candidates: ai.routeCandidates({ model: "fable:ezer-v1", speed: "balanced", message: "Who are you?" })
    });
    assert.equal(r1.text, "custom weights: ezer-ai/ezer-v1");

    customFail = true;
    const r2 = await ai.complete({
      messages: [{ role: "user", content: "Who are you?" }],
      candidates: ai.routeCandidates({ model: "fable:ezer-v1", speed: "balanced", message: "Who are you?" })
    });
    assert.equal(r2.text, "cf fallback: @cf/meta/llama-3.3-70b-instruct-fp8-fast");
  });

  await t("0 Ezer Credits billing: even a Free user with 0 credits left can chat unlimited on Ezer v1", async () => {
    const cfg = await credits.config();
    assert.equal(credits.quote(cfg, { feature: "chat", candidates: [{ provider: "fable", model: "ezer-v1-fast", tier: "fast" }] }), 0);
    assert.equal(credits.quote(cfg, { feature: "chat", candidates: [{ provider: "fable", model: "ezer-v1", tier: "balanced" }] }), 0);
    assert.equal(credits.quote(cfg, { feature: "chat", candidates: [{ provider: "fable", model: "ezer-v1-deep", tier: "deep" }] }), 0);

    const u = await db.insert("INSERT INTO users(username,password_hash,plan) VALUES('fablezero','h','free')");
    await credits.grant(u, -500, "drain monthly allowance");
    assert.equal((await credits.summary(u)).balance, 0);

    const charge = await credits.begin(u, { feature: "chat", quoteCredits: 0, description: "Chat · ezer-v1" });
    assert.equal(charge.ok, true, "0-credit Ezer v1 allowed even at 0 balance");
    const bill = await charge.finish({ charged: 0, model: "ezer-v1", tier: "balanced" });
    assert.equal(bill.charged, 0);
    assert.equal(bill.balance, 0);
  });

  await t("plan registry grades fable_model and Colab fine-tuning dataset builder outputs valid ChatML JSONL", () => {
    assert.ok(plans.FEATURE_BY_ID.fable_model, "fable_model must be registered in lib/plans.js");
    assert.equal(plans.FEATURE_BY_ID.fable_model.minPlan, "free");

    const tmp = path.join(os.tmpdir(), `fable-ds-${Date.now()}.jsonl`);
    const { count } = dataset.writeDataset(tmp);
    assert.ok(count >= 12, "dataset has starter examples");
    const lines = fs.readFileSync(tmp, "utf8").trim().split("\n");
    assert.equal(lines.length, count);
    for (const line of lines) {
      const obj = JSON.parse(line);
      assert.equal(obj.messages.length, 3);
      assert.deepEqual(obj.messages.map(m => m.role), ["system", "user", "assistant"]);
      assert.ok(obj.messages[2].content.length > 10);
    }
    fs.unlinkSync(tmp);

    // Verify Colab notebook is valid JSON with code cells
    const nb = JSON.parse(fs.readFileSync(repo + "/training/ezer-v1/train_ezer_v1_colab.ipynb", "utf8"));
    assert.ok(Array.isArray(nb.cells) && nb.cells.length >= 6);
  });

  await t("Ezer v1: honest identity (never denies being open-model based or an AI), maths goes to the reasoning pool", async () => {
    const d = fable.FABLE_SYSTEM_DIRECTIVE || null;
    const msgs = [{ role: "user", content: "hi" }];
    const injected = JSON.stringify(require(repo + "/lib/fable.js").isReasoningTask ? "ok" : "no");
    assert.equal(injected, '"ok"');
    assert.equal(fable.isReasoningTask([{ role: "user", content: "Solve for x: 3x + 4 = 19" }]), true);
    assert.equal(fable.isReasoningTask([{ role: "user", content: "Prove that the square root of 2 is irrational" }]), true);
    assert.equal(fable.isReasoningTask([{ role: "user", content: "what is 12 * 13" }]), true);
    assert.equal(fable.isReasoningTask([{ role: "user", content: "write me a poem about autumn" }]), false);
    assert.equal(fable.isReasoningTask([{ role: "user", content: "x".repeat(5000) + " solve for x" }]), false, "long pasted text isn't a maths question");
    const src = require("fs").readFileSync(repo + "/lib/fable.js", "utf8");
    assert.match(src, /built on open-source models/); assert.doesNotMatch(src, /Never claim to be made by Meta/);
    assert.match(src, /never deny being an AI/);
  });

  await t("Ezer v1 has a daily message count per plan (protects the shared free Cloudflare allowance)", async () => {
    const L = require(repo + "/lib/limits.js");
    assert.equal(L.DEFAULT_LIMITS.free.ezerv1, 40); assert.equal(L.DEFAULT_LIMITS.premium.ezerv1, 200); assert.equal(L.DEFAULT_LIMITS.max.ezerv1, 500);
    assert.ok(L.TOOLS.ezerv1.label.includes("v1"));
    const reg = plans.catalog({ creditsConfig: await credits.config(), dailyLimits: L.DEFAULT_LIMITS, includeArcade: false });
    const row = reg.categories.flatMap(c => c.features).find(f => /Ezer v[1-3].*messages/.test(f.label));
    assert.match(row.free[0], /0 credits, 40 messages a day/); assert.doesNotMatch(JSON.stringify(row), /Unlimited/);
  });

  await t("Ezer v1 is pick-only: never part of Auto, fallbacks or the Council; used when picked by hand", async () => {
    ai.init({ CLOUDFLARE_API_TOKEN: "cf-token-123456", CLOUDFLARE_ACCOUNT_ID: "a".repeat(32), GEMINI_API_KEY: "g-test-key-123456" }, () => ({ models: { list: async () => ({ data: [] }) }, chat: { completions: { create: async () => ({}) } } }));
    const auto = ai.routeCandidates({ speed: "balanced", message: "hello there" });
    assert.ok(!auto.some(c => c.provider === "fable"), "Auto must not route to Ezer v1");
    assert.ok(ai.councilPlan().members.every(m => m.provider !== "fable"));
    const picked = ai.routeCandidates({ model: "fable:ezer-v1", message: "hello there" });
    assert.equal(picked[0].provider, "fable"); assert.ok(picked.slice(1).every(c => c.provider !== "fable"), "only the picked model, fallbacks are normal models");
  });

  await t("Ezer v1 upgrade: finds the account's real strongest Cloudflare models, falls back to the fixed list if the lookup fails", async () => {
    const cf = { apiKey: "cf-token-123456", accountId: "a".repeat(32) };
    const listing = { result: [{ name: "@cf/openai/gpt-oss-120b" }, { name: "@cf/zai-org/glm-5.3" }, { name: "@cf/zai-org/glm-5.3-flash" }, { name: "@cf/meta/llama-3.1-8b-instruct-fast" }, { name: "@cf/meta/llama-3.2-11b-vision-instruct" }, { name: "@cf/qwen/qwen2.5-coder-32b-instruct" }, { name: "@cf/mistral/mistral-7b-instruct-v0.2-lora" }, { name: "@cf/moonshotai/kimi-k2.7-code" }, { name: "@cf/deepseek-ai/deepseek-v4-pro-0813" }] };
    let url = null;
    fable._resetDiscovery();
    const ids = await fable.discover(cf, async (u, o) => { url = String(u); assert.match(o.headers.Authorization, /^Bearer cf-token/); return { ok: true, json: async () => listing }; });
    assert.match(url, /ai\/models\/search\?task=Text%20Generation/);
    assert.ok(!ids.some(i => /vision|lora/.test(i)), "vision and lora models are left out");
    assert.deepEqual(fable.poolFor("balanced", ids).slice(0, 2), ["@cf/openai/gpt-oss-120b", "@cf/zai-org/glm-5.3-flash"]);
    assert.equal(fable.poolFor("deep", ids)[0], "@cf/zai-org/glm-5.3"); assert.equal(fable.poolFor("coding", ids)[0], "@cf/moonshotai/kimi-k2.7-code");
    assert.equal(fable.poolFor("fast", ids)[0], "@cf/meta/llama-3.1-8b-instruct-fast");
    assert.ok(fable.poolFor("deep", ids).length <= 5);
    fable._resetDiscovery();
    assert.deepEqual(await fable.discover(cf, async () => { throw new Error("offline"); }), []);
    assert.deepEqual(fable.poolFor("deep", []), [...fable.CF_BACKENDS.deep]);
    fable._resetDiscovery();
  });

  await t("Ezer v1 Deep drafts then checks the answer (only when it's worth it); casual chat and the off switch use one call", async () => {
    const mk = () => mkFakeFactory(async (o, body) => ({ choices: [{ message: { content: body.messages.some(m => m.role === "assistant") ? "FINAL" : "DRAFT" } }] }));
    const hard = [{ role: "user", content: "Solve for x: 3x + 4 = 19" }];
    let f = mk(); let c = fable.createClient({ env: { CLOUDFLARE_API_TOKEN: "cf-token-123456", CLOUDFLARE_ACCOUNT_ID: "a".repeat(32) }, makeClient: f });
    let r = await c.chat.completions.create({ model: "ezer-v1-deep", messages: hard });
    assert.equal(f.calls.length, 2); assert.equal(r.choices[0].message.content, "FINAL");
    assert.equal(f.calls[1].body.messages.at(-2).content, "DRAFT"); assert.match(f.calls[1].body.messages.at(-1).content, /Check your draft/);
    assert.equal(f.calls[0].body.stream, false);
    f = mk(); c = fable.createClient({ env: { CLOUDFLARE_API_TOKEN: "cf-token-123456", CLOUDFLARE_ACCOUNT_ID: "a".repeat(32) }, makeClient: f });
    r = await c.chat.completions.create({ model: "ezer-v1-deep", messages: [{ role: "user", content: "hi there" }] });
    assert.equal(f.calls.length, 1, "small talk isn't refined"); assert.equal(r.choices[0].message.content, "DRAFT");
    f = mk(); c = fable.createClient({ env: { CLOUDFLARE_API_TOKEN: "cf-token-123456", CLOUDFLARE_ACCOUNT_ID: "a".repeat(32), EZER_V1_REFINE: "off" }, makeClient: f });
    await c.chat.completions.create({ model: "ezer-v1-deep", messages: hard }); assert.equal(f.calls.length, 1);
    f = mk(); c = fable.createClient({ env: { CLOUDFLARE_API_TOKEN: "cf-token-123456", CLOUDFLARE_ACCOUNT_ID: "a".repeat(32) }, makeClient: f });
    await c.chat.completions.create({ model: "ezer-v1", messages: hard }); assert.equal(f.calls.length, 1, "only Deep is refined");
    // a failing draft step doesn't break the answer
    let n = 0; f = mkFakeFactory(async (o, body) => { if (n++ === 0) throw Object.assign(new Error("boom"), { status: 500 }); return { choices: [{ message: { content: "OK" } }] }; });
    c = fable.createClient({ env: { CLOUDFLARE_API_TOKEN: "cf-token-123456", CLOUDFLARE_ACCOUNT_ID: "a".repeat(32) }, makeClient: f });
    r = await c.chat.completions.create({ model: "ezer-v1-deep", messages: hard }); assert.equal(r.choices[0].message.content, "OK");
  });

  await t("Ezer v2: newest models first with v1 as fallback, today's date, self-check on maths, 0 credits, v1 still pickable", async () => {
    fable._resetHealth(); fable._resetDiscovery();
    const ids = ["@cf/openai/gpt-oss-120b", "@cf/deepseek-ai/deepseek-v4-pro-0813", "@cf/moonshotai/kimi-k2.7-code", "@cf/google/gemma-4-26b-a4b-it", "@cf/meta/llama-3.3-70b-instruct-fp8-fast", "@cf/meta/llama-3.1-8b-instruct-fast"];
    assert.equal(fable.versionOf("ezer-v2-deep"), 2); assert.equal(fable.versionOf("ezer-v1"), 1);
    assert.equal(fable.poolFor("deep", ids, 2)[0], "@cf/deepseek-ai/deepseek-v4-pro-0813");
    assert.equal(fable.poolFor("coding", ids, 2)[0], "@cf/moonshotai/kimi-k2.7-code");
    const bal = fable.poolFor("balanced", ids, 2); assert.equal(bal[0], "@cf/openai/gpt-oss-120b"); assert.ok(bal.includes("@cf/meta/llama-3.3-70b-instruct-fp8-fast"), "v1 pool is the fallback"); assert.ok(bal.length <= 7);
    assert.deepEqual(fable.poolFor("balanced", [], 2).slice(0, 1), ["@cf/openai/gpt-oss-120b"], "no discovery -> known v2 id, then v1 pool");
    assert.ok(fable.poolFor("balanced", [], 2).includes("@cf/meta/llama-3.3-70b-instruct-fp8-fast"));
    // identity + date
    const sys = fable.injectIdentity([{ role: "user", content: "hi" }], 2, new Date("2026-12-06T10:00:00Z"))[0].content;
    assert.match(sys, /Ezer v2/); assert.match(sys, /2026-12-06/); assert.doesNotMatch(sys, /Sam on Ezer v1/);
    assert.match(fable.injectIdentity([{ role: "user", content: "hi" }], 1)[0].content, /Ezer v1/);
    // requests: v2 balanced maths is drafted + checked, plain chat is not; falls back to a v1 model when the v2 one is missing
    const env = { CLOUDFLARE_API_TOKEN: "cf-token-123456", CLOUDFLARE_ACCOUNT_ID: "a".repeat(32) };
    const tried = [];
    const f = mkFakeFactory(async (o, body) => { tried.push(body.model); if (/gpt-oss/.test(body.model)) throw Object.assign(new Error("model not found"), { status: 404 }); return { choices: [{ message: { content: body.messages.some(m => m.role === "assistant") ? "FINAL" : "DRAFT" } }] }; });
    const c = fable.createClient({ env, makeClient: f, fetchImpl: async () => ({ ok: true, json: async () => ({ result: ids.map(name => ({ name })) }) }) });
    fable._resetDiscovery();
    const r = await c.chat.completions.create({ model: "ezer-v2", messages: [{ role: "user", content: "Solve for x: 3x + 4 = 19" }] });
    assert.ok(tried.length >= 2); assert.ok(!/gpt-oss/.test(tried.at(-1)), "answered by a fallback model"); assert.equal(r.choices[0].message.content, "FINAL");
    fable._resetHealth(); fable._resetDiscovery();
    const f2 = mkFakeFactory(async (o, body) => ({ choices: [{ message: { content: body.messages.some(m => m.role === "assistant") ? "FINAL" : "DRAFT" } }] }));
    const c2 = fable.createClient({ env, makeClient: f2, fetchImpl: async () => ({ ok: true, json: async () => ({ result: ids.map(name => ({ name })) }) }) });
    const r2 = await c2.chat.completions.create({ model: "ezer-v2", messages: [{ role: "user", content: "Solve for x: 3x + 4 = 19" }] });
    assert.equal(f2.calls.length, 2); assert.equal(r2.choices[0].message.content, "FINAL");
    fable._resetHealth(); fable._resetDiscovery();
    const f3 = mkFakeFactory(async () => ({ choices: [{ message: { content: "DRAFT" } }] }));
    const c3 = fable.createClient({ env, makeClient: f3, fetchImpl: async () => ({ ok: true, json: async () => ({ result: [] }) }) });
    await c3.chat.completions.create({ model: "ezer-v2", messages: [{ role: "user", content: "Tell me a fun fact about otters." }] }); assert.equal(f3.calls.length, 1);
    fable._resetHealth(); fable._resetDiscovery();
    // picker: v2 tiers are the defaults, v1 stays pickable; both cost 0
    ai.init(env, mkFakeFactory(async () => ({ choices: [{ message: { content: "x" } }] })));
    const listed = ai.listModels(false);
    assert.ok(listed.some(m => m.id === "fable:ezer-v2" && m.free === true && /^Ezer v2 · ezer-v2 \(0 credits\)$/.test(m.label)));
    assert.ok(listed.some(m => m.id === "fable:ezer-v2-deep") && listed.some(m => m.id === "fable:ezer-v1-deep"));
    const cfg2 = await credits.config();
    for (const id of ["ezer-v2-fast", "ezer-v2", "ezer-v2-deep"]) assert.equal(credits.quote(cfg2, { feature: "chat", candidates: [{ provider: "fable", model: id, tier: "balanced" }] }), 0);
  });

  await t("Ezer v2 calculator: exact arithmetic is handed to the model; dates, words and v1 are untouched; benchmark file is well-formed", async () => {
    const q = x => fable.calcNote([{ role: "user", content: x }]);
    assert.match(q("what is 1234 * 5678"), /= 7006652/); assert.match(q("calculate (12+8)/4 - 3"), /= 2\b/);
    assert.match(q("what is 15% of 240"), /= 36\b/); assert.match(q("2^10 + 1"), /= 1025/); assert.match(q("12,345 + 678"), /= 13023/);
    assert.equal(q("hello there"), ""); assert.equal(q("I was born 1990-05-12"), ""); assert.equal(q("7/0"), "");
    assert.equal(fable.evalArith("process.exit()"), null); assert.equal(fable.evalArith("2**3"), 8);
    assert.match(fable.injectIdentity([{ role: "user", content: "what is 99 * 99" }], 2)[0].content, /Exact calculator results.*9801/);
    assert.doesNotMatch(fable.injectIdentity([{ role: "user", content: "what is 99 * 99" }], 1)[0].content, /Exact calculator/);
    const bench = require("../tools/ezer-bench.js");
    assert.ok(bench.QUESTIONS.length >= 20 && bench.QUESTIONS.every(x => x.length === 3 && (x[2] instanceof RegExp || typeof x[2] === "function")));
  });

  await t("Ezer v1 hardening: unavailable models are skipped and remembered; plan-gated 403 moves on, a wrong key stops", async () => {
    fable._resetHealth(); fable._resetDiscovery();
    const env = { CLOUDFLARE_API_TOKEN: "cf-token-123456", CLOUDFLARE_ACCOUNT_ID: "a".repeat(32), EZER_V1_REFINE: "off" };
    const tried = [];
    let f = mkFakeFactory(async (o, body) => { tried.push(body.model); if (/glm-5\.3$/.test(body.model)) throw Object.assign(new Error("This model requires a paid Workers plan"), { status: 403 }); return { choices: [{ message: { content: "ok" } }] }; });
    const d = fable.createClient({ env, makeClient: f, fetchImpl: async () => ({ ok: true, json: async () => ({ result: [{ name: "@cf/zai-org/glm-5.3" }, { name: "@cf/openai/gpt-oss-120b" }] }) }) });
    const r1 = await d.chat.completions.create({ model: "ezer-v1-deep", messages: [{ role: "user", content: "hello" }] });
    assert.equal(r1.choices[0].message.content, "ok"); assert.equal(tried[0], "@cf/zai-org/glm-5.3"); assert.ok(fable.isDead("@cf/zai-org/glm-5.3"), "remembered as unavailable");
    tried.length = 0; await d.chat.completions.create({ model: "ezer-v1-deep", messages: [{ role: "user", content: "hello again" }] });
    assert.ok(!tried.includes("@cf/zai-org/glm-5.3"), "not retried on the next message");
    // a genuinely bad key (401) stops at once instead of trying every model
    fable._resetHealth(); let n = 0;
    f = mkFakeFactory(async () => { n++; throw Object.assign(new Error("Authentication error"), { status: 401 }); });
    const bad = fable.createClient({ env, makeClient: f });
    await assert.rejects(() => bad.chat.completions.create({ model: "ezer-v1", messages: [{ role: "user", content: "hi" }] }), e => e.status === 401); assert.equal(n, 1);
    // when every model is marked dead they are all tried again rather than failing for an hour
    fable._resetHealth(); for (const m of fable.CF_BACKENDS.balanced) fable.markDead(m, 404);
    f = mkFakeFactory(async () => ({ choices: [{ message: { content: "back" } }] }));
    const again = fable.createClient({ env, makeClient: f });
    assert.equal((await again.chat.completions.create({ model: "ezer-v1", messages: [{ role: "user", content: "hi" }] })).choices[0].message.content, "back");
    fable._resetHealth();
  });

  await t("Ezer v3 Deep: a bare 403 on a partner model (deepseek-v4-pro) skips it and answers with gpt-oss-120b; a token that 403s everywhere still gets the token message", async () => {
    fable._resetHealth(); fable._resetDiscovery();
    const env = { CLOUDFLARE_API_TOKEN: "cf-token-123456", CLOUDFLARE_ACCOUNT_ID: "a".repeat(32), EZER_V1_REFINE: "off" };
    const list = { ok: true, json: async () => ({ result: [{ name: "@cf/deepseek-ai/deepseek-v4-pro" }, { name: "@cf/openai/gpt-oss-120b" }] }) };
    const tried = [];
    let f = mkFakeFactory(async (o, body) => { tried.push(body.model); if (/deepseek-v4-pro/.test(body.model)) throw Object.assign(new Error("Forbidden"), { status: 403 }); return { choices: [{ message: { content: "deep ok" } }] }; });
    const d = fable.createClient({ env, makeClient: f, fetchImpl: async () => list });
    const r = await d.chat.completions.create({ model: "ezer-v3-deep", messages: [{ role: "user", content: "think hard about this" }] });
    assert.equal(r.choices[0].message.content, "deep ok"); assert.ok(tried.some(m => /gpt-oss-120b/.test(m)), tried.join());
    assert.ok(fable.isDead("@cf/deepseek-ai/deepseek-v4-pro"), "remembered, not retried every message");
    fable._resetHealth(); fable._resetDiscovery();
    const bad = fable.createClient({ env, makeClient: mkFakeFactory(async () => { throw Object.assign(new Error("Forbidden"), { status: 403 }); }), fetchImpl: async () => list });
    await assert.rejects(() => bad.chat.completions.create({ model: "ezer-v3-deep", messages: [{ role: "user", content: "hi" }] }), e => e.status === 403 && /Workers AI/.test(e.message));
    fable._resetHealth(); fable._resetDiscovery();
  });

  await t("Ezer v1 hardening: daily free-allowance guard (default 7000 of 10,000 neurons) stops it before it starves pictures; 0 turns it off", async () => {
    fable._resetHealth();
    const env = { CLOUDFLARE_API_TOKEN: "cf-token-123456", CLOUDFLARE_ACCOUNT_ID: "a".repeat(32), EZER_V1_REFINE: "off", EZER_V1_NEURON_BUDGET: "100" };
    const big = "x".repeat(40000); // ~10k tokens of output
    const f = mkFakeFactory(async () => ({ choices: [{ message: { content: big } }] }));
    const c = fable.createClient({ env, makeClient: f });
    assert.equal(fable.allowance(env).exhausted, false);
    await c.chat.completions.create({ model: "ezer-v1", messages: [{ role: "user", content: "hi" }] });
    assert.ok(fable.allowance(env).used > 100 && fable.allowance(env).exhausted, "one big answer uses the tiny test budget");
    await assert.rejects(() => c.chat.completions.create({ model: "ezer-v1", messages: [{ role: "user", content: "hi" }] }), e => e.status === 429 && /00:00 UTC/.test(e.message) && /Pick another model/.test(e.message));
    assert.equal(f.calls.length, 1, "no request is sent once the allowance is used up");
    const off = { ...env, EZER_V1_NEURON_BUDGET: "0" };
    assert.equal(fable.allowance(off).exhausted, false); assert.equal(fable.budget({}), 7000);
    // your own fine-tuned weights are not limited by the Cloudflare allowance
    const own = mkFakeFactory(async () => ({ choices: [{ message: { content: "mine" } }] }));
    const cc = fable.createClient({ env: { ...env, FABLE_BASE_URL: "https://example.com/v1", FABLE_MODEL_ID: "my-model" }, makeClient: own });
    assert.equal((await cc.chat.completions.create({ model: "ezer-v1", messages: [{ role: "user", content: "hi" }] })).choices[0].message.content, "mine");
    assert.ok(fable.neuronsFor("@cf/openai/gpt-oss-120b", 1e6, 1e6) > 99000 && fable.neuronsFor("@cf/openai/gpt-oss-120b", 1e6, 1e6) < 100100);
    fable._resetHealth();
  });

  await t("Ezer v1 hardening: task-shaped prompts (code, maths, writing, study) and nothing extra for small talk", async () => {
    const dir = m => fable.injectIdentity([{ role: "user", content: m }])[0].content;
    assert.match(dir("Write a python function to reverse a list"), /complete, working code/);
    assert.match(dir("Solve for x: 2x + 3 = 11"), /verify the result/);
    assert.match(dir("write me a cover letter for a barista job"), /For writing/);
    assert.match(dir("explain how photosynthesis works"), /For explaining and studying/);
    assert.equal(dir("hey"), fable.FABLE_SYSTEM_DIRECTIVE);
    const existing = fable.injectIdentity([{ role: "system", content: "You are Sam. running on Ezer v1" }, { role: "user", content: "x" }]);
    assert.equal(existing[0].content, "You are Sam. running on Ezer v1", "never added twice");
  });

  await t("neuron persistence, graceful 80% Fast-8B downshift, vision routing, and Deep live status callback", async () => {
    fable._resetHealth();
    // 1. Vision routing: image_url parts route to Cloudflare Llama 3.2 Vision model
    const visionModels = [];
    const vf = mkFakeFactory((opts, body) => {
      visionModels.push(body.model);
      return { choices: [{ message: { content: "I see a red apple." }, finish_reason: "stop" }] };
    });
    ai.init({ CLOUDFLARE_API_TOKEN: "cf_secret_tok_9999", CLOUDFLARE_ACCOUNT_ID: "acct_secret_9999" }, vf);
    const vRes = await ai.complete({
      messages: [{ role: "user", content: [{ type: "text", text: "What is this?" }, { type: "image_url", image_url: { url: "data:image/png;base64,AAAA" } }] }],
      candidates: ai.routeCandidates({ model: "fable:ezer-v1", needVision: true, message: "What is this?" })
    });
    assert.equal(vRes.text, "I see a red apple.");
    assert.equal(visionModels[0], "@cf/meta/llama-3.2-11b-vision-instruct");

    // 2. Live onStatus callback during Deep draft-and-check pass
    const statuses = [];
    let deepCalls = 0;
    const df = mkFakeFactory(async (opts, body) => {
      deepCalls++;
      if (!body.stream) return { choices: [{ message: { content: "draft working " + "x".repeat(2000) }, finish_reason: "stop" }] };
      return {
        async *[Symbol.asyncIterator]() {
          yield { choices: [{ delta: { content: "Verified final answer." }, finish_reason: "stop" }] };
        }
      };
    });
    ai.init({ CLOUDFLARE_API_TOKEN: "cf_secret_tok_9999", CLOUDFLARE_ACCOUNT_ID: "acct_secret_9999" }, df);
    let out = "";
    await ai.stream({
      messages: [{ role: "user", content: "Solve 3x + 7 = 22 and prove the solution step by step." }],
      candidates: ai.routeCandidates({ model: "fable:ezer-v1-deep", speed: "deep", message: "Solve 3x + 7 = 22" }),
      onStatus: s => statuses.push(s),
      onDelta: d => { out += d; }
    });
    assert.equal(out, "Verified final answer.");
    assert.ok(deepCalls >= 2, "Deep ran draft + final");
    assert.ok(statuses.some(s => /drafting and double-checking/i.test(s)), "live status emitted during draft pass");

    // 3. Persistence across restart + graceful downshift at >=80% budget
    await fable.persistUsage();
    const before = fable.allowance().used;
    assert.ok(before > 0);
    fable._resetHealth();
    assert.equal(fable.allowance().used, 0);
    await fable.loadUsage();
    assert.equal(fable.allowance().used, before, "neuron usage restored from DB after restart");

    // Simulate >=80% budget -> downshifts Balanced to Fast 8B instead of hard-failing
    const tightBudget = String(Math.ceil(before / 0.85));
    const al = fable.allowance({ EZER_V1_NEURON_BUDGET: tightBudget });
    assert.equal(al.downshifted, true);
    assert.equal(al.exhausted, false);
    const downModels = [];
    const dsf = mkFakeFactory((opts, body) => {
      downModels.push(body.model);
      return { choices: [{ message: { content: "fast saver reply" }, finish_reason: "stop" }] };
    });
    ai.init({ CLOUDFLARE_API_TOKEN: "cf_secret_tok_9999", CLOUDFLARE_ACCOUNT_ID: "acct_secret_9999", EZER_V1_NEURON_BUDGET: tightBudget }, dsf);
    await ai.complete({
      messages: [{ role: "user", content: "Explain gravity simply." }],
      candidates: ai.routeCandidates({ model: "fable:ezer-v1", speed: "balanced", message: "Explain gravity simply." })
    });
    assert.equal(downModels[0], "@cf/meta/llama-3.1-8b-instruct-fast");
    fable._resetHealth();
  });

  await t("Ezer v3: scientific calc, unit converter, calendar engine, JS syntax self-verifier, cross-model Deep check, 0 credits", async () => {
    assert.equal(fable.versionOf("ezer-v3"), 3);
    assert.equal(fable.versionOf("ezer-v3-deep"), 3);
    assert.equal(fable.versionOf("ezer-v2"), 2);
    assert.equal(fable.versionOf("ezer-v1"), 1);

    // Scientific calculator
    assert.equal(fable.evalSciArith("sqrt(144) + 5!"), 132);
    assert.ok(fable.calcNoteV3([{ role: "user", content: "What is sqrt(256)?" }]).includes("16"));

    // Unit converter
    const u1 = fable.unitNote([{ role: "user", content: "Convert 100 km to miles and 20 C to F" }]);
    assert.ok(u1.includes("62.1371") && u1.includes("68°F"), "got: " + u1);

    // Calendar engine
    const d1 = fable.dateNote([{ role: "user", content: "What day is 2026-12-25?" }], new Date("2026-12-08T00:00:00Z"));
    assert.ok(d1.includes("Friday") && d1.includes("17 days from today"), "got: " + d1);

    // JS syntax self-verifier catches broken draft code & passes clean code
    const badCode = "Here you go:\n```js\nfunction broken( { return 1; }\n```";
    const goodCode = "Fixed:\n```js\nfunction ok() { return 1; }\n```";
    assert.equal(fable.verifyDraftCode(badCode).length, 1);
    assert.equal(fable.verifyDraftCode(goodCode).length, 0);

    // Identity injection for v3 includes exact facts + Ezer v3 identity
    const sys = fable.injectIdentity([{ role: "user", content: "Convert 10 kg to lbs on 2026-12-25" }], 3, new Date("2026-12-08T00:00:00Z"))[0].content;
    assert.ok(sys.includes("Ezer v3") && sys.includes("22.0462") && sys.includes("Friday"));

    // Cross-model verification + automatic JS syntax feedback on Ezer v3 Deep
    fable._resetHealth();
    const seenModels = [];
    const seenPrompts = [];
    const cli = fable.createClient({
      env: { CLOUDFLARE_API_TOKEN: "cf_secret_tok_9999", CLOUDFLARE_ACCOUNT_ID: "acct_secret_9999", EZER_V1_DISCOVER: "off" },
      makeClient: () => ({
        chat: {
          completions: {
            async create(body) {
              seenModels.push(body.model);
              seenPrompts.push(body.messages[body.messages.length - 1].content);
              if (seenModels.length === 1) return { choices: [{ message: { content: badCode }, finish_reason: "stop" }] };
              return { choices: [{ message: { content: goodCode }, finish_reason: "stop" }] };
            }
          }
        }
      })
    });
    const out = await cli.chat.completions.create({
      model: "ezer-v3-deep",
      messages: [{ role: "user", content: "Write a JavaScript function to parse CSV rows cleanly with edge cases." }]
    });
    assert.equal(out.choices[0].message.content, goodCode);
    assert.equal(seenModels.length, 2, "draft + cross-model verify");
    assert.notEqual(seenModels[0], seenModels[1], "Deep v3 uses second specialist model to verify draft");
    assert.ok(/static JS parser caught real syntax error/i.test(seenPrompts[1]), "exact vm.Script error fed into verifier");

    // 0 Ezer Credits for all v3 tiers
    const cfg = await credits.config();
    assert.equal(credits.quote(cfg, { feature: "chat", candidates: [{ provider: "fable", model: "ezer-v3-fast", tier: "fast" }] }), 0);
    assert.equal(credits.quote(cfg, { feature: "chat", candidates: [{ provider: "fable", model: "ezer-v3", tier: "balanced" }] }), 0);
    assert.equal(credits.quote(cfg, { feature: "chat", candidates: [{ provider: "fable", model: "ezer-v3-deep", tier: "deep" }] }), 0);
  });

  await db.close();
  done("fable");
})();
