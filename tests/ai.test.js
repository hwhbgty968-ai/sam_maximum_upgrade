const assert = require("node:assert/strict");
const path = require("path");
const ai = require((process.argv[2] || require("path").join(__dirname, "..")) + "/lib/ai.js");
const FakeOpenAI = require("./_fake-openai");
const init = env => ai.init(env, o => new FakeOpenAI(o)); // never touches the network
const G = "https://generativelanguage.googleapis.com/v1beta/openai/", A = "https://api.anthropic.com/v1/", D = "https://api.deepseek.com";
let pass = 0; const t = async (name, fn) => { try { await fn(); pass++; console.log("  ✅", name); } catch (e) { console.log("  ❌", name, "\n    ", e.message); process.exitCode = 1; } };
const quiet = { warn: () => {} };

(async () => {
  await t("no keys → not configured, placeholder keys ignored", () => {
    init({ GEMINI_API_KEY: "replace_with_your_gemini_key" });
    assert.equal(ai.isConfigured(), false);
    assert.deepEqual(ai.routeCandidates({ message: "hi" }), []);
  });

  await t("only providers with keys are enabled; PROVIDER_ORDER respected", () => {
    process.env.PROVIDER_ORDER = "anthropic,gemini";
    assert.deepEqual(init({ GEMINI_API_KEY: "g", ANTHROPIC_API_KEY: "a" }), ["gemini", "anthropic"]);
    const c = ai.routeCandidates({ speed: "balanced", message: "x" });
    assert.equal(c[0].provider, "anthropic"); assert.equal(c[1].provider, "gemini");
    delete process.env.PROVIDER_ORDER;
  });

  await t("old .env vars (AI_MODEL / OPENAI_MODEL) still work", () => {
    process.env.AI_MODEL = "gemini-legacy"; process.env.OPENAI_MODEL = "gpt-4.1-mini";
    init({ GEMINI_API_KEY: "g", OPENAI_API_KEY: "o" });
    const s = ai.providerStatus();
    assert.equal(s.gemini.models.balanced, "gemini-legacy"); assert.equal(s.openai.models.balanced, "gpt-4.1-mini");
    delete process.env.AI_MODEL; delete process.env.OPENAI_MODEL;
  });

  await t("tier routing: auto picks fast/balanced/deep sensibly", () => {
    assert.equal(ai.chooseTier("auto", { message: "hey sam" }), "fast");
    assert.equal(ai.chooseTier("auto", { message: "What is photosynthesis and why does it matter?" }), "balanced");
    assert.equal(ai.chooseTier("auto", { mode: "research", message: "x" }), "deep");
    assert.equal(ai.chooseTier("auto", { mode: "coding", message: "debug ".repeat(400) }), "deep");
    assert.equal(ai.chooseTier("deep", { message: "hi" }), "deep");
  });

  await t("model discovery swaps a missing model for the closest real one", async () => {
    global.FAKE = { [G]: { models: ["models/gemini-3.5-flash", "models/gemini-3.1-flash-lite", "models/gemini-3.1-pro-preview", "models/text-embedding-004", "models/gemini-3.1-flash-tts"] } };
    process.env.GEMINI_MODEL_DEEP = "gemini-does-not-exist-pro";
    init({ GEMINI_API_KEY: "g" }); await ai.verifyModels(quiet);
    const s = ai.providerStatus().gemini;
    assert.equal(s.models.fast, "gemini-3.1-flash-lite"); assert.equal(s.verified.fast, true);
    assert.equal(s.models.balanced, "gemini-3.5-flash"); assert.equal(s.verified.balanced, true);
    assert.equal(s.models.deep, "gemini-3.1-pro-preview"); assert.equal(s.replaced.deep, "gemini-does-not-exist-pro");
    delete process.env.GEMINI_MODEL_DEEP;
  });

  await t("model list failure doesn't disable the provider", async () => {
    global.FAKE = { [G]: { listError: "403 nope" } };
    init({ GEMINI_API_KEY: "g" }); await ai.verifyModels(quiet);
    assert.equal(ai.providerStatus().gemini.reachable, false);
    assert.equal(ai.providerStatus().gemini.key, "unknown", "an unclear listing error doesn't mark the key bad");
    assert.ok(ai.routeCandidates({ message: "hi" }).length >= 1);
  });

  await t("streaming works and uses the right token param per provider", async () => {
    global.FAKE = { [G]: { reply: () => "Hello Ryder, this is Sam." }, openai: {} }; global.CALLS = [];
    init({ GEMINI_API_KEY: "g", OPENAI_API_KEY: "o" });
    let out = "";
    const r = await ai.stream({ messages: [{ role: "user", content: "hi" }], candidates: ai.routeCandidates({ speed: "fast", message: "hi" }), onDelta: d => out += d });
    assert.equal(out, "Hello Ryder, this is Sam."); assert.equal(r.provider, "gemini");
    assert.ok("max_tokens" in CALLS[0].body);
    await ai.complete({ messages: [], candidates: [{ provider: "openai", model: "gpt-x", tier: "balanced" }] });
    assert.ok("max_completion_tokens" in CALLS[1].body && !("max_tokens" in CALLS[1].body));
  });

  await t("fallback: provider down before streaming → next provider answers", async () => {
    global.FAKE = { [G]: { fail: "503 overloaded" }, [A]: { reply: () => "Claude here" } };
    init({ GEMINI_API_KEY: "g", ANTHROPIC_API_KEY: "a" });
    let out = ""; const origWarn = console.warn; console.warn = () => {};
    const r = await ai.stream({ messages: [], candidates: ai.routeCandidates({ message: "hello there friend?" }), onDelta: d => out += d });
    console.warn = origWarn;
    assert.equal(r.provider, "anthropic"); assert.equal(out, "Claude here");
  });

  await t("no fallback mid-stream (never splices two models' answers)", async () => {
    global.FAKE = { [G]: { failMidStream: true, reply: () => "abcdefghijklmnop" }, [A]: { reply: () => "other" } };
    init({ GEMINI_API_KEY: "g", ANTHROPIC_API_KEY: "a" });
    let out = "";
    await assert.rejects(ai.stream({ messages: [], candidates: ai.routeCandidates({ message: "hi?" }), onDelta: d => out += d }), /mid-stream/);
    assert.equal(out, "abcdefgh");
  });

  await t("Stop: abort keeps partial text and doesn't fall back", async () => {
    global.FAKE = { [G]: { delay: 15, reply: () => "one two three four five six seven" }, [A]: {} };
    init({ GEMINI_API_KEY: "g", ANTHROPIC_API_KEY: "a" });
    const ctl = new AbortController(); let out = "";
    setTimeout(() => ctl.abort(), 50);
    const err = await ai.stream({ messages: [], candidates: ai.routeCandidates({ message: "hi?" }), signal: ctl.signal, onDelta: d => out += d }).catch(e => e);
    assert.ok(err instanceof Error); assert.ok(out.length > 0 && out.length < 33); assert.equal(err.partialText, out);
  });

  await t("vision requests skip DeepSeek (text-only)", () => {
    init({ DEEPSEEK_API_KEY: "d", GEMINI_API_KEY: "g" });
    const c = ai.routeCandidates({ needVision: true, message: "x" });
    assert.ok(c.length && c.every(x => x.provider !== "deepseek"));
  });

  await t("explicit model choice goes first, others stay as fallback", () => {
    init({ GEMINI_API_KEY: "g", ANTHROPIC_API_KEY: "a" });
    const c = ai.routeCandidates({ model: "anthropic:claude-opus-5-5", speed: "fast", message: "x" });
    assert.equal(c[0].model, "claude-opus-5-5"); assert.ok(c.length >= 2);
  });

  await t("Sam Council: asks every provider, chair combines, one failure tolerated", async () => {
    global.FAKE = { [G]: { reply: b => b.messages[0].content.includes("chairing") ? "COMBINED" : "gemini says 4" }, [A]: { reply: () => "claude says 4" }, [D]: { fail: "down" } };
    global.CALLS = []; const origWarn = console.warn; console.warn = () => {};
    init({ GEMINI_API_KEY: "g", ANTHROPIC_API_KEY: "a", DEEPSEEK_API_KEY: "d" });
    const statuses = []; let out = "";
    const r = await ai.council({ messages: [{ role: "system", content: "You are Sam" }, { role: "user", content: "2+2?" }], question: "2+2?", onStatus: s => statuses.push(s), onDelta: d => out += d });
    console.warn = origWarn;
    assert.equal(out, "COMBINED"); assert.equal(r.members.length, 2);
    assert.match(statuses[0], /Consulting 3 models/); assert.equal(statuses[1], "Combining the answers…", "nothing says that a member failed");
    const chairCall = CALLS.find(c => c.body.stream);
    assert.match(chairCall.body.messages[1].content, /gemini says 4[\s\S]*claude says 4/);
  });

  await t("Council with a single provider uses its different tiers", () => {
    global.FAKE = {}; init({ GEMINI_API_KEY: "g" });
    const models = ai.listModels().filter(m => m.id !== "auto");
    assert.equal(models.length, 3);
  });

  // ---------------- Stage 3: provider diagnostics ----------------
  const mk = (status, message, extra = {}) => Object.assign(new Error(message), { status, ...extra });
  await t("errors are classified into plain categories", () => {
    const c = ai.classifyError;
    assert.equal(c(mk(401, "401 Incorrect API key provided: Sam_AI_GPT")), "invalid_key");
    assert.equal(c(mk(400, "400 API key not valid. Please pass a valid API key.")), "invalid_key", "Gemini's bad-key error is a 400");
    assert.equal(c(mk(403, "403 Permission denied")), "invalid_key");
    assert.equal(c(mk(403, "403 billing account disabled")), "quota");
    assert.equal(c(mk(404, "404 models/gemini-9 is not found")), "model_not_found");
    assert.equal(c(mk(400, "400 The model gpt-x does not exist")), "model_not_found");
    assert.equal(c(mk(429, "429 Quota exceeded for metric: requests per minute")), "rate_limit");
    assert.equal(c(mk(429, "429 You exceeded your current quota ... limit: 0, model: gemini-3.1-pro")), "quota", "free tier has no access to this model");
    assert.equal(c(mk(429, "429 insufficient_quota")), "quota");
    assert.equal(c(mk(402, "402 payment required")), "quota");
    assert.equal(c(mk(503, "503 status code (no body)")), "outage");
    assert.equal(c(mk(529, "529 Overloaded")), "outage");
    assert.equal(c(mk(undefined, "Connection error.", { name: "APIConnectionError" })), "network");
    assert.equal(c(mk(undefined, "Request timed out.", { name: "APIConnectionTimeoutError" })), "timeout");
    assert.equal(c(mk(undefined, "connect ETIMEDOUT 1.2.3.4:443")), "network");
    assert.equal(c(mk(400, "400 context too long")), "bad_request");
    assert.equal(c(new TypeError("x is not a function")), "unknown");
  });

  await t("your friend's case: Gemini Deep overloaded + OpenAI key bad → Sam answers with another Gemini model", async () => {
    const O = "openai";
    global.FAKE = { [G]: { failModels: { "gemini-3.1-pro-preview": { status: 503, message: "503 status code (no body)" } }, reply: b => "answer from " + b.model }, [O]: { fail: "401 Incorrect API key provided: Sam_AI_GPT", status: 401 } };
    global.CALLS = []; const w = console.warn; console.warn = () => {};
    init({ GEMINI_API_KEY: "g", OPENAI_API_KEY: "Sam_AI_GPT" });
    let out = "";
    const r = await ai.stream({ messages: [], candidates: ai.routeCandidates({ speed: "deep", message: "explain" }), onDelta: d => out += d });
    console.warn = w;
    assert.equal(r.provider, "gemini"); assert.equal(r.model, "gemini-3.5-flash", "fell back to Gemini's Balanced model");
    assert.equal(out, "answer from gemini-3.5-flash");
    assert.deepEqual(r.attempts.map(a => a.kind), ["outage", "invalid_key"]);
    assert.equal(CALLS.filter(c => c.base === O).length, 1, "after the key was rejected, no more OpenAI calls in this request");
    assert.ok(ai.routeCandidates({ speed: "deep", message: "x" }).every(c => c.provider !== "openai"), "OpenAI is skipped from now on");
    assert.equal(ai.routeCandidates({ speed: "deep", message: "x" }).at(-1).model, "gemini-3.1-pro-preview", "the overloaded model goes to the back of the queue for a while");
  });

  await t("when everything fails, the message names the real cause (not the backup's bad key)", async () => {
    global.FAKE = { [G]: { fail: "503 status code (no body)", status: 503 }, openai: { fail: "401 Incorrect API key provided: Sam_AI_GPT", status: 401 } };
    const w = console.warn; console.warn = () => {};
    init({ GEMINI_API_KEY: "g", OPENAI_API_KEY: "Sam_AI_GPT" });
    const err = await ai.stream({ messages: [], candidates: ai.routeCandidates({ speed: "deep", message: "x" }), onDelta: () => {} }).catch(e => e);
    console.warn = w;
    assert.equal(err.kind, "outage");
    const user = ai.describeFailure(err), adm = ai.describeFailure(err, { isAdmin: true });
    assert.match(user, /Gemini is overloaded or having problems right now/);
    assert.ok(!/API key/i.test(user), "ordinary users aren't told about the backup's key");
    assert.match(adm, /Admin details: .*gemini\/gemini-3\.1-pro-preview → Provider overloaded or down \(503\).*openai\/gpt-6-astra → Invalid API key \(401\)/);
    assert.ok(!/Sam_AI_GPT/.test(adm + err.message), "the key value never appears in messages or logs");
  });

  await t("only a bad key left → the message says the admin must fix that provider's key", async () => {
    global.FAKE = { openai: { fail: "401 Incorrect API key provided: sk-proj-abcdefghijklmnop", status: 401 } };
    const w = console.warn; console.warn = () => {};
    init({ OPENAI_API_KEY: "sk-proj-abcdefghijklmnop" });
    const err = await ai.complete({ messages: [], candidates: ai.routeCandidates({ message: "x" }) }).catch(e => e);
    console.warn = w;
    assert.equal(err.kind, "invalid_key"); assert.match(ai.describeFailure(err), /The site admin needs to check the OpenAI API key/);
    assert.ok(!/sk-proj-abcdefghijklmnop/.test(err.message));
    assert.deepEqual(ai.routeCandidates({ message: "x" }), [], "no usable provider left");
  });

  await t("a key rejected at startup (model list 401) keeps the provider out of routing, pickers and the council", async () => {
    global.FAKE = { [G]: { models: ["gemini-3.1-flash-lite", "gemini-3.5-flash", "gemini-3.1-pro-preview"] }, openai: { listError: "401 Incorrect API key provided: Sam_AI_GPT", listStatus: 401 } };
    init({ GEMINI_API_KEY: "g", OPENAI_API_KEY: "Sam_AI_GPT" }); await ai.verifyModels(quiet);
    assert.equal(ai.providerStatus().openai.key, "invalid"); assert.equal(ai.providerStatus().gemini.key, "ok");
    assert.ok(ai.routeCandidates({ model: "openai:gpt-6-astra", message: "x" }).every(c => c.provider === "gemini"), "even an explicit pick is skipped");
    const lm = ai.listModels(true).filter(m => m.provider === "openai"); // the Creator still sees blocked models, greyed out with the reason
    assert.ok(lm.length && lm.every(m => m.available === false && m.unavailableReason === "Invalid API key"));
    assert.ok(!ai.listModels(false).some(m => m.provider === "openai"), "everyone else doesn't see models that aren't working");
    assert.equal(ai.catalog().find(p => p.id === "openai").keyStatus, "invalid");
    assert.equal(ai.pickMembers(["openai:gpt-6-astra"]), null);
  });

  await t("Gemini Plus model lineup includes the required models and descriptions", () => {
    const modelsLib = require("../lib/models.js");
    assert.ok(modelsLib.geminiPlus.includes("gemini-4-carbon"));
    assert.ok(modelsLib.geminiPlus.includes("gemini-4-neon"));
    assert.ok(modelsLib.geminiPlus.includes("gemini-4-argon"));
    assert.ok(modelsLib.geminiPlus.includes("gemini-3.1-pro-preview"));
    assert.ok(modelsLib.geminiPlusDescriptions["gemini-4-carbon"].includes("Strongest reasoning model"));
  });

  await t("Gemini Plus is the Creator's alone: never in Auto, fallbacks, Council or anyone else's list; the Creator can pick every model on the key", async () => {
    const live = "gemini-3.5-flash, gemini-3.7-flash, gemini-3.1-pro-preview, gemini-3.1-pro-preview-customtools, gemini-4-argon, gemini-4-carbon, gemini-4-hydrogen, gemini-4-neon, gemini-9-test, nano-banana-pro-preview, gemini-embedding-2".split(", ");
    global.FAKE = { [G]: { models: live } };
    init({ GEMINI_API_KEY: "g", CREATOR_GEMINI_API_KEY: "c" }); await ai.verifyModels();
    assert.ok(ai.isOwnerOnly("gemini-pro") && !ai.isOwnerOnly("gemini"));
    const pick = "gemini-pro:gemini-4-carbon";
    // everyone else: not by choice, not by owner:false, not through Auto/Council/any tier
    for (const speed of ["auto", "fast", "balanced", "deep", "best"]) {
      assert.ok(!ai.routeCandidates({ speed, message: "debug this architecture in depth" }).some(c => c.provider === "gemini-pro"), "auto " + speed);
      assert.ok(!ai.routeCandidates({ model: pick, speed, message: "x" }).some(c => c.provider === "gemini-pro"), "picked by a non-Creator " + speed);
      assert.ok(!ai.routeCandidates({ model: pick, speed, message: "x", owner: false }).some(c => c.provider === "gemini-pro"));
      assert.ok(!ai.routeCandidates({ speed, message: "x", owner: true }).some(c => c.provider === "gemini-pro"), "Creator's Auto never uses it either");
    }
    assert.ok(!ai.councilPlan().members.some(m => m.provider === "gemini-pro") && !ai.councilPlan().chair.some(c => c.provider === "gemini-pro"));
    assert.equal(ai.pickMembers([pick]), null); assert.equal(ai.councilPlan([pick]).members.some(m => m.provider === "gemini-pro"), false);
    // the Creator, by hand
    const mine = ai.routeCandidates({ model: pick, speed: "balanced", message: "x", owner: true });
    assert.deepEqual([mine[0].provider, mine[0].model], ["gemini-pro", "gemini-4-carbon"]); assert.ok(mine.length > 1, "normal models stay as the fallback");
    assert.equal(ai.councilPlan([pick], true).members[0].provider, "gemini-pro");
    // lists
    for (const who of [false, undefined, "owner"]) assert.ok(!ai.listModels(who).some(m => /gemini-pro|Gemini Plus/.test(m.id + m.label)), "list for " + who);
    const extra = ai.listModels(true).filter(m => m.provider === "gemini-pro");
    const ids = extra.map(m => m.id.replace("gemini-pro:", ""));
    for (const m of ["gemini-4-carbon", "gemini-4-neon", "gemini-4-argon", "gemini-4-hydrogen", "gemini-3.1-pro-preview", "gemini-9-test"]) assert.ok(ids.includes(m), "lists " + m);
    assert.ok(!ids.includes("gemini-embedding-2") && !ids.includes("nano-banana-pro-preview") && !ids.includes("gemini-3.1-pro-preview-customtools"), "no embedding/image/tool-variant junk");
    assert.ok(extra.every(m => m.extra && m.label.startsWith("Gemini Plus · ")) && extra.find(m => m.id.endsWith("carbon")).note.includes("Strongest"));
    assert.equal(extra.find(m => m.id.endsWith("gemini-3.6-flash"))?.available, false, "lineup model the key doesn't have is shown as unavailable, not pretended");
  });

  await t("live test: a paid-only model (no quota) is switched to a backup that answers; a bad key stops after one call", async () => {
    global.FAKE = { [G]: { failModels: { "gemini-3.1-pro-preview": { status: 429, message: "429 You exceeded your current quota ... limit: 0" } } }, openai: { fail: "401 Incorrect API key", status: 401 } };
    global.CALLS = []; const w = console.warn; console.warn = () => {};
    init({ GEMINI_API_KEY: "g", OPENAI_API_KEY: "bad" });
    const run = await ai.testProviders({ retryDelayMs: 5, log: { warn() {} } });
    console.warn = w;
    const g = run.results.gemini.models;
    assert.deepEqual(g.map(m => [m.tier, m.model, m.ok]), [["fast", "gemini-3.1-flash-lite", true], ["balanced", "gemini-3.5-flash", true], ["deep", "gemini-2.5-pro", true]]);
    assert.equal(g[2].switchedFrom, "gemini-3.1-pro-preview"); assert.match(g[2].switchReason, /Quota or billing limit \(429\)/);
    assert.equal(run.results.openai.key, "invalid"); assert.equal(CALLS.filter(c => c.base === "openai").length, 1, "one call is enough to know the key is bad");
    assert.equal(run.results.anthropic.key, "missing");
    assert.equal(ai.routeCandidates({ speed: "deep", message: "x" })[0].model, "gemini-2.5-pro", "Deep now uses the model that works");
    assert.equal(ai.providerStatus().gemini.switched.deep.from, "gemini-3.1-pro-preview");
    assert.ok(!ai.listModels().some(m => m.id === "gemini:gemini-3.1-pro-preview"), "the unusable model is no longer offered");
    // after a restart, the switch found by the last test is restored
    init({ GEMINI_API_KEY: "g" }); ai.loadTestResults(JSON.parse(JSON.stringify(run)));
    assert.equal(ai.routeCandidates({ speed: "deep", message: "x" })[0].model, "gemini-2.5-pro");
    assert.equal(ai.providerStatus().gemini.switched.deep.to, "gemini-2.5-pro");
  });

  await t("out of credits: the model leaves routing and the pickers until a recheck finds it answering again; council never mentions failed members", async () => {
    global.FAKE = { [G]: {}, [A]: { fail: "402 credit balance is too low", status: 402 } };
    const w = console.warn; console.warn = () => {};
    init({ GEMINI_API_KEY: "g", ANTHROPIC_API_KEY: "a" });
    assert.ok(ai.listModels(false).some(m => m.provider === "anthropic"), "listed before it runs out");
    await ai.complete({ candidates: [{ provider: "anthropic", model: "claude-sonnet-5-5", tier: "balanced" }, { provider: "gemini", model: "gemini-3.5-flash", tier: "balanced" }], messages: [{ role: "user", content: "hi" }] });
    assert.ok(!ai.listModels(false).some(m => m.id === "anthropic:claude-sonnet-5-5"), "out of credits → not offered to users");
    assert.equal(ai.listModels(true).find(m => m.id === "anthropic:claude-sonnet-5-5").available, false, "the Creator still sees it, greyed out");
    assert.ok(!ai.routeCandidates({ speed: "balanced", message: "x" }).some(c => c.model === "claude-sonnet-5-5"), "and it is not tried again");
    assert.ok(!ai.councilPlan(null).members.some(m => m.provider === "anthropic") && !ai.ultraMembers().some(m => m.model === "claude-sonnet-5-5"));
    // still no credits: stays hidden
    assert.deepEqual(await ai.recheckQuotaBlocked({ timeoutMs: 1000 }), []);
    assert.ok(!ai.listModels(false).some(m => m.id === "anthropic:claude-sonnet-5-5"));
    // credits are back
    global.FAKE = { [G]: {}, [A]: { reply: () => "ok" } };
    const back = await ai.recheckQuotaBlocked({ timeoutMs: 1000 });
    console.warn = w;
    assert.ok(back.includes("anthropic:claude-sonnet-5-5"), JSON.stringify(back));
    assert.ok(ai.listModels(false).some(m => m.id === "anthropic:claude-sonnet-5-5"), "usable again as soon as it answers");
  });

  await t("Ezer Ultra: best working model of every provider answers, a Gemini Plus flagship chairs, broken ones are left out", async () => {
    global.FAKE = { [G]: { reply: b => /Ezer Ultra/.test(b.messages[0].content) ? "ULTRA-COMBINED" : "gemini says 4" }, [A]: { reply: () => "claude says 4" }, [D]: { fail: "down", status: 500 } };
    global.CALLS = []; const origWarn = console.warn; console.warn = () => {};
    init({ GEMINI_API_KEY: "g", CREATOR_GEMINI_API_KEY: "gp", ANTHROPIC_API_KEY: "a", DEEPSEEK_API_KEY: "d" });
    const mem = ai.ultraMembers();
    assert.ok(mem.length >= 3 && mem[0].provider === "gemini-pro", "Gemini Plus leads: " + JSON.stringify(mem));
    assert.equal(new Set(mem.map(m => m.model)).size, mem.length, "one voice per model");
    assert.ok(mem.some(m => m.provider === "anthropic") && mem.some(m => m.provider === "gemini"));
    assert.equal(ai.ultraChair()[0].provider, "gemini-pro"); assert.equal(ai.ultraChair()[0].model, "gemini-4-neon");
    let out = ""; const statuses = [];
    const r = await ai.council({ messages: [{ role: "system", content: "You are Sam" }, { role: "user", content: "2+2?" }], question: "2+2?", memberList: mem, chairCandidates: ai.ultraChair(), chairNote: ai.ULTRA_CHAIR_NOTE, onStatus: s => statuses.push(s), onDelta: d => out += d });
    console.warn = origWarn;
    assert.equal(out, "ULTRA-COMBINED"); assert.ok(r.members.length >= 3);
    assert.equal(r.provider, "gemini-pro", "the chair is the flagship Gemini Plus model");
    assert.match(statuses[0], /Consulting \d+ models/);
    // a model that the test found unusable is not invited
    init({ GEMINI_API_KEY: "g", CREATOR_GEMINI_API_KEY: "gp", ANTHROPIC_API_KEY: "a" });
    global.FAKE = { [G]: { failModels: { "claude-opus-5-5": { status: 402, message: "402" } } }, [A]: { fail: "402 Payment required", status: 402 } };
    await ai.testProviders({ only: "anthropic", retryDelayMs: 5, log: { warn() {} } });
    assert.ok(!ai.ultraMembers().some(m => m.provider === "anthropic"), "anthropic is out of quota, so it is not asked");
  });

  await t("a replaced API key clears the old test verdicts (402/quota no longer sticks after a restart); same key keeps them", async () => {
    global.FAKE = { "https://api.mistral.ai/v1": { fail: "402 Payment required", status: 402 } };
    init({ MISTRAL_API_KEY: "old-key" });
    const run = await ai.testProviders({ retryDelayMs: 5, log: { warn() {} } });
    assert.ok(run.results.mistral.models.some(m => m.kind === "quota"), "old key: quota failure recorded");
    assert.ok(run.results.mistral.keyFp && !JSON.stringify(run).includes("old-key"), "a fingerprint is stored, never the key");
    init({ MISTRAL_API_KEY: "old-key" }); ai.loadTestResults(JSON.parse(JSON.stringify(run)));
    assert.ok(!ai.listModels(false).some(m => m.provider === "mistral"), "same key: still blocked after restart");
    init({ MISTRAL_API_KEY: "new-key" }); ai.loadTestResults(JSON.parse(JSON.stringify(run)));
    assert.ok(ai.listModels(false).some(m => m.provider === "mistral"), "new key: the old quota verdict is dropped");
    assert.notEqual(ai.keyFingerprints().mistral, run.results.mistral.keyFp);
  });

  await t("backup discovery never picks a safety classifier / speech / OCR model as a chat model (Groq prompt-guard bug)", async () => {
    const bad = ["meta-llama/llama-prompt-guard-2-86m", "meta-llama/llama-guard-4-12b", "openai/gpt-oss-safeguard-20b", "canopylabs/orpheus-v1-english", "mistral-ocr-latest", "voxtral-small-latest", "codestral-latest"];
    global.FAKE = { [G]: { models: ["gemini-3.1-flash-lite", "gemini-3.5-flash", "gemini-3.1-pro-preview"] } };
    init({ GEMINI_API_KEY: "g" });
    // NOT_CHAT is what discovery filters on; every one of these must be excluded
    const src = require("fs").readFileSync(require("path").join(__dirname, "../lib/ai.js"), "utf8");
    const re = new RegExp(src.match(/const NOT_CHAT = \/(.*)\/i;/)[1], "i");
    for (const id of bad) assert.ok(re.test(id), id + " should not count as a chat model");
    for (const id of ["llama-3.3-70b-versatile", "mistral-small-latest", "mistral-medium-latest", "openai/gpt-oss-120b", "qwen/qwen3.8-27b"]) assert.ok(!re.test(id), id + " is a chat model");
  });

  await t("live test runs providers and tiers at the same time: same results, a fraction of the wait", async () => {
    global.FAKE = { [G]: { delay: 120 }, openai: { delay: 120 }, anthropic: { delay: 120 } };
    init({ GEMINI_API_KEY: "g", OPENAI_API_KEY: "o", ANTHROPIC_API_KEY: "a" });
    const t0 = Date.now(); const run = await ai.testProviders({ retryDelayMs: 5, log: { warn() {} } }); const took = Date.now() - t0;
    for (const n of ["gemini", "openai", "anthropic"]) assert.deepEqual(run.results[n].models.map(m => [m.tier, m.ok]), [["fast", true], ["balanced", true], ["deep", true]], n);
    // 9 models at 120ms each would be ~1080ms one after the other; first model, then the other two together, all providers side by side = ~2 steps
    assert.ok(took < 600, "took " + took + "ms");
  });

  await t("your admin page's case: Pro answers '429 (no body)' even after a retry → switched; backups are only models on the key's list", async () => {
    global.FAKE = { [G]: { models: ["gemini-3.1-flash-lite", "gemini-3.5-flash", "gemini-3.1-pro-preview"], failModels: { "gemini-3.1-pro-preview": { status: 429, message: "429 status code (no body)" } } } };
    global.CALLS = []; const w = console.warn; console.warn = () => {};
    init({ GEMINI_API_KEY: "g" }); await ai.verifyModels(quiet);
    const run = await ai.testProviders({ retryDelayMs: 5, log: { warn() {} } });
    console.warn = w;
    const deep = run.results.gemini.models.find(m => m.tier === "deep");
    assert.equal(CALLS.filter(c => c.body.model === "gemini-3.1-pro-preview").length, 2, "tried twice (one retry) before switching");
    assert.ok(!CALLS.some(c => c.body.model === "gemini-2.5-pro"), "2.5 Pro isn't on this key's list, so it isn't tried");
    assert.deepEqual([deep.model, deep.ok, deep.switchedFrom], ["gemini-3.5-flash", true, "gemini-3.1-pro-preview"]);
    assert.match(deep.switchReason, /Rate limited \(429\)/);
  });

  await t("live case: Pro 429, its backups unusable → Ezer finds a working model on the key's own list", async () => {
    global.FAKE = { [G]: { models: ["gemini-3.1-flash-lite", "gemini-3.5-flash", "gemini-3.1-pro-preview", "gemini-3.6-flash", "gemini-3-pro-preview", "gemini-3.1-flash-tts", "text-embedding-005"],
      failModels: { "gemini-3.1-pro-preview": { status: 429, message: "429 status code (no body)" }, "gemini-3-pro-preview": { status: 429, message: "429 limit: 0" }, "gemini-3.5-flash": { status: 503, message: "503 overloaded" } } } };
    global.CALLS = []; const w = console.warn; console.warn = () => {};
    init({ GEMINI_API_KEY: "g" }); await ai.verifyModels(quiet);
    const run = await ai.testProviders({ retryDelayMs: 5, log: { warn() {} } });
    console.warn = w;
    const deep = run.results.gemini.models.find(m => m.tier === "deep");
    assert.deepEqual([deep.model, deep.ok, deep.switchedFrom], ["gemini-3.6-flash", true, "gemini-3.1-pro-preview"]);
    assert.ok(!CALLS.some(c => /tts|embedding/.test(c.body.model)), "never tries non-chat models");
    assert.equal(ai.routeCandidates({ speed: "deep", message: "x" })[0].model, "gemini-3.6-flash");
  });

  await t("still rate limited after the retry and nothing else works → kept out of the way for 30 minutes", async () => {
    global.FAKE = { [G]: { models: ["gemini-3.1-flash-lite", "gemini-3.1-pro-preview"], failModels: { "gemini-3.1-pro-preview": { status: 429, message: "429 status code (no body)" } } } };
    const w = console.warn; console.warn = () => {};
    init({ GEMINI_API_KEY: "g" }); await ai.verifyModels(quiet);
    process.env.GEMINI_MODEL_BALANCED = "gemini-3.1-flash-lite";
    const run = await ai.testProviders({ retryDelayMs: 5, log: { warn() {} } });
    delete process.env.GEMINI_MODEL_BALANCED;
    console.warn = w;
    const deep = run.results.gemini.models.find(m => m.tier === "deep");
    const cool = ai.providerStatus().gemini.cooling[deep.switchedFrom || "gemini-3.1-pro-preview"];
    assert.ok(deep.ok ? deep.switchedFrom === "gemini-3.1-pro-preview" : cool && cool.secondsLeft > 1700, JSON.stringify([deep, cool]));
  });

  await t("once the original model works again (e.g. billing enabled), the next test switches back", async () => {
    global.FAKE = { [G]: { failModels: { "gemini-3.1-pro-preview": { status: 429, message: "429 limit: 0" } } } };
    const w = console.warn; console.warn = () => {};
    init({ GEMINI_API_KEY: "g" });
    await ai.testProviders({ retryDelayMs: 5, log: { warn() {} } });
    assert.equal(ai.routeCandidates({ speed: "deep", message: "x" })[0].model, "gemini-2.5-pro");
    delete global.FAKE[G].failModels;
    const again = await ai.testProviders({ retryDelayMs: 5, log: { warn() {} } });
    console.warn = w;
    const deep = again.results.gemini.models.find(m => m.tier === "deep");
    assert.deepEqual([deep.model, deep.ok, deep.switchedFrom], ["gemini-3.1-pro-preview", true, undefined]);
    assert.deepEqual(ai.providerStatus().gemini.switched, {});
  });

  await t("REAL live situation (28 Nov): Pro + 2.5 Pro 429, 3.5 Flash 503 twice → Deep and Balanced switch to newer Flash models", async () => {
    const live = "gemini-2.5-flash, gemini-2.5-pro, gemini-flash-latest, gemini-flash-lite-latest, gemini-pro-latest, gemini-2.5-flash-lite, gemini-3-flash-preview, gemini-3.1-pro-preview, gemini-3.1-pro-preview-customtools, gemini-3.1-flash-lite-preview, gemini-3.1-flash-lite, nano-banana-pro-preview, gemini-nano-banana-2.1, gemini-3.5-flash, gemini-3.5-flash-lite, gemini-3.6-flash, gemini-3.7-flash, gemini-3.8-flash, gemini-4-argon, gemini-4-carbon, gemini-4-hydrogen, gemini-4-neon, antigravity-preview-05-2026, antigravity-preview-09-2026, antigravity-preview-latest, genie-4, gemini-decision-1".split(", ");
    const q = { status: 429, message: "429 status code (no body)" };
    global.FAKE = { [G]: { models: live, failModels: { "gemini-3.1-pro-preview": q, "gemini-2.5-pro": q, "gemini-pro-latest": q, "gemini-3.5-flash": { status: 503, message: "503 status code (no body)" } } } };
    global.CALLS = []; const w = console.warn; console.warn = () => {};
    init({ GEMINI_API_KEY: "g" }); await ai.verifyModels(quiet);
    const run = await ai.testProviders({ retryDelayMs: 5, log: { warn() {} } });
    console.warn = w;
    const by = Object.fromEntries(run.results.gemini.models.map(m => [m.tier, m]));
    assert.deepEqual([by.fast.model, by.fast.ok], ["gemini-3.1-flash-lite", true]);
    assert.deepEqual([by.balanced.model, by.balanced.switchedFrom], ["gemini-3.6-flash", "gemini-3.5-flash"]);
    assert.deepEqual([by.deep.model, by.deep.switchedFrom], ["gemini-3.8-flash", "gemini-3.1-pro-preview"]);
    assert.deepEqual(by.deep.tried, ["gemini-2.5-pro: Rate limited 429"]);
    assert.ok(!CALLS.some(c => /banana|genie|antigravity|decision|customtools/.test(c.body.model)), "never tries image or special-purpose models");
  });

  await t("a one-off rate limit that clears on the retry doesn't cause a switch", async () => {
    let n = 0;
    global.FAKE = { [G]: { reply: b => { if (b.model === "gemini-3.1-pro-preview" && n++ === 0) throw Object.assign(new Error("429 status code (no body)"), { status: 429 }); return "OK"; } } };
    const w = console.warn; console.warn = () => {};
    init({ GEMINI_API_KEY: "g" });
    const run = await ai.testProviders({ retryDelayMs: 5, log: { warn() {} } });
    console.warn = w;
    const deep = run.results.gemini.models.find(m => m.tier === "deep");
    assert.deepEqual([deep.model, deep.ok, deep.switchedFrom], ["gemini-3.1-pro-preview", true, undefined]);
  });

  await t("only one model answers → every failing tier uses it (shown as a switch); nothing answers → failures reported, nothing switched", async () => {
    global.FAKE = { [G]: { models: ["gemini-3.1-flash-lite", "gemini-3.5-flash", "gemini-3.1-pro-preview"], failModels: { "gemini-3.1-pro-preview": { status: 429, message: "429 limit: 0" }, "gemini-3.5-flash": { status: 429, message: "429 limit: 0" } } } };
    const w = console.warn; console.warn = () => {};
    init({ GEMINI_API_KEY: "g" }); await ai.verifyModels(quiet);
    const run = await ai.testProviders({ retryDelayMs: 5, log: { warn() {} } });
    console.warn = w;
    const deep = run.results.gemini.models.find(m => m.tier === "deep");
    assert.deepEqual([deep.model, deep.ok, deep.switchedFrom], ["gemini-3.1-flash-lite", true, "gemini-3.1-pro-preview"], "the only model that answers is used, and the switch is shown");
    assert.equal(ai.routeCandidates({ speed: "deep", message: "x" })[0].model, "gemini-3.1-flash-lite");
    global.FAKE[G].fail = "503 down"; global.FAKE[G].status = 503;
    const w2 = console.warn; console.warn = () => {};
    init({ GEMINI_API_KEY: "g" }); await ai.verifyModels(quiet);
    const none = await ai.testProviders({ retryDelayMs: 5, log: { warn() {} } });
    console.warn = w2;
    assert.ok(none.results.gemini.models.every(m => m.sameAs || (!m.ok && !m.switchedFrom)), "when nothing answers, nothing is switched and every failure is reported");
  });

  await t("a model that doesn't exist is skipped; an outage only cools down briefly", async () => {
    global.FAKE = { [G]: { failModels: { "gemini-3.5-flash": { status: 404, message: "404 model not found" } } } };
    const w = console.warn; console.warn = () => {};
    init({ GEMINI_API_KEY: "g" });
    const r = await ai.complete({ messages: [], candidates: ai.routeCandidates({ speed: "balanced", message: "x" }) });
    console.warn = w;
    assert.equal(r.model, "gemini-3.1-flash-lite");
    assert.ok(!ai.routeCandidates({ speed: "balanced", message: "x" }).some(c => c.model === "gemini-3.5-flash"));
    const st = ai.providerStatus().gemini;
    assert.equal(st.failures.model_not_found, 1); assert.equal(st.lastError.kind, "model_not_found");
  });

  await t("a model that hangs is abandoned after the wait limit, Sam answers with the next one, and the hung model cools down", async () => {
    process.env.AI_FIRST_TOKEN_TIMEOUT_MS = "150"; process.env.AI_REQUEST_TIMEOUT_MS = "150";
    global.FAKE = { [G]: { hangModels: { "gemini-3.1-flash-lite": true }, reply: b => "answer from " + b.model } };
    const w = console.warn; console.warn = () => {};
    init({ GEMINI_API_KEY: "g" });
    const t0 = Date.now(); let out = "";
    const r = await ai.stream({ messages: [], candidates: ai.routeCandidates({ speed: "fast", message: "x" }), onDelta: d => out += d });
    assert.ok(Date.now() - t0 < 1500, "didn't wait for the client's 2-minute timeout");
    assert.equal(r.model, "gemini-3.5-flash"); assert.equal(r.attempts[0].kind, "timeout");
    assert.match(r.attempts[0].message, /no answer within/);
    assert.equal(ai.routeCandidates({ speed: "fast", message: "x" })[0].model, "gemini-3.5-flash", "the hung model is tried last for a while");
    const c2 = await ai.complete({ messages: [], candidates: [{ provider: "gemini", model: "gemini-3.1-flash-lite", tier: "fast" }, { provider: "gemini", model: "gemini-3.5-flash", tier: "balanced" }] });
    assert.equal(c2.model, "gemini-3.5-flash", "non-streaming calls have a deadline too");
    const run = await ai.testProviders({ timeoutMs: 150, retryDelayMs: 5, log: { warn() {} } });
    const fast = run.results.gemini.models[0];
    assert.equal(fast.failed?.kind, "timeout", "the live test reports 'No answer in time', not 'Network problem'");
    assert.deepEqual([fast.switchedFrom, fast.ok], ["gemini-3.1-flash-lite", true], "…and switches Fast to a backup that answers");
    // a slow-but-working stream isn't cut off once words are flowing
    global.FAKE = { [G]: { delay: 60, reply: () => "a fairly long answer that takes a while to stream" } };
    init({ GEMINI_API_KEY: "g" }); let o2 = "";
    const r2 = await ai.stream({ messages: [], candidates: ai.routeCandidates({ speed: "fast", message: "x" }), onDelta: d => o2 += d });
    console.warn = w; delete process.env.AI_FIRST_TOKEN_TIMEOUT_MS; delete process.env.AI_REQUEST_TIMEOUT_MS;
    assert.equal(o2, "a fairly long answer that takes a while to stream"); assert.equal(r2.attempts.length, 0);
    const err = ai.describeFailure(Object.assign(new Error("x"), { primary: { kind: "timeout", provider: "gemini" } }));
    assert.equal(err, "Gemini took too long to answer. Please try again in a minute.");
  });

  await t("task routing: coding → Claude first, maths → DeepSeek first, chat keeps the normal order; Best available = deep", () => {
    init({ GEMINI_API_KEY: "g", ANTHROPIC_API_KEY: "a", DEEPSEEK_API_KEY: "d" });
    ai.setRouting({});
    assert.equal(ai.detectTask({ message: "fix this ```js\nfoo()```" }), "coding");
    assert.equal(ai.detectTask({ message: "solve for x: 2x+3=7" }), "reasoning");
    assert.equal(ai.detectTask({ message: "write a cover letter for a café job" }), "writing");
    assert.equal(ai.detectTask({ message: "hi" }), "chat");
    assert.equal(ai.detectTask({ message: "x".repeat(9000) }), "longdoc");
    let c = ai.routeCandidates({ speed: "balanced", message: "debug this python traceback" });
    assert.equal(c.task, "coding"); assert.equal(c[0].provider, "anthropic");
    c = ai.routeCandidates({ speed: "balanced", message: "solve for x: 2x+3=7" });
    assert.equal(c[0].provider, "deepseek");
    c = ai.routeCandidates({ speed: "balanced", message: "hello there" });
    assert.equal(c[0].provider, "gemini");
    c = ai.routeCandidates({ speed: "best", message: "write me a poem" });
    assert.deepEqual([c[0].provider, c[0].tier], ["anthropic", "deep"]);
    assert.ok(c.some(x => x.provider === "gemini"), "other providers stay as backups");
    c = ai.routeCandidates({ model: "gemini:gemini-3.5-flash", speed: "balanced", message: "debug this python traceback" });
    assert.equal(c[0].model, "gemini-3.5-flash", "the user's own pick always comes first");
  });

  await t("admin can switch a provider off (keys kept) and reorder tasks; bad settings rejected", () => {
    init({ GEMINI_API_KEY: "g", ANTHROPIC_API_KEY: "a" });
    ai.setRouting({ disabled: ["anthropic"] });
    assert.ok(ai.routeCandidates({ message: "debug this python traceback" }).every(c => c.provider === "gemini"));
    assert.equal(ai.listModels(true).find(m => m.provider === "anthropic").unavailableReason, "Switched off by the admin");
    assert.ok(!ai.listModels(false).some(m => m.provider === "anthropic"), "a switched-off provider is hidden from the picker");
    ai.setRouting({ tasks: { chat: ["anthropic", "gemini"] } });
    assert.equal(ai.routeCandidates({ speed: "fast", message: "hello" })[0].provider, "anthropic");
    assert.throws(() => ai.setRouting({ disabled: ["evilcorp"] }), /Unknown provider/);
    assert.throws(() => ai.setRouting({ tasks: { coding: ["skynet"] } }), /unknown provider/);
    ai.setRouting({});
  });

  await t("Claude workspace header is sent only to Anthropic; failure rate + Retry-After cool-down", async () => {
    const seen = {};
    ai.init({ ANTHROPIC_API_KEY: "sk-ant-aaaaaaaaaaaaaaaa", OPENAI_API_KEY: "sk-bbbbbbbbbbbbbbbbbbbb", ANTHROPIC_WORKSPACE_ID: "wrkspc_123" }, o => { seen[o.baseURL || "openai"] = o; return { chat: { completions: { create: async () => { throw Object.assign(new Error("slow down"), { status: 429, headers: { "retry-after": "120" } }); } } } }; });
    assert.equal(seen["https://api.anthropic.com/v1/"].defaultHeaders["anthropic-workspace-id"], "wrkspc_123");
    assert.equal(seen.openai.defaultHeaders, undefined);
    await assert.rejects(() => ai.complete({ messages: [{ role: "user", content: "hi" }], candidates: [{ provider: "anthropic", model: "claude-haiku-5-5", tier: "fast" }] }));
    const st = ai.providerStatus().anthropic;
    assert.equal(st.failureRate, 100); assert.equal(st.successes, 0);
    const cool = Object.values(st.cooling)[0]; assert.ok(cool && cool.secondsLeft > 60, "honours Retry-After (120s) not the 30s default");
    ai.init({ ANTHROPIC_API_KEY: "sk-ant-aaaaaaaaaaaaaaaa" }, o => ({ __o: o })); assert.equal(ai.providerStatus().anthropic.failureRate, null);
  });

  await t("routing v2: a provider that mostly fails (10+ tries in 24h) goes last; recovery and 'everyone bad' keep normal order; kill switch", async () => {
    ai.init({ GEMINI_API_KEY: "aaaaaaaaaaaaaaaa", ANTHROPIC_API_KEY: "sk-ant-aaaaaaaaaaaaaaaa", OPENAI_API_KEY: "sk-bbbbbbbbbbbbbbbbbbbb" }, () => ({}));
    ai.setRouting({}); ai.setLearned([]);
    const first = () => ai.routeCandidates({ speed: "fast", message: "hello", model: "auto" }).map(c => c.provider);
    const normal = first();
    ai.setLearned([{ provider: normal[0], n: 12, f: 9 }]);
    const after = first(); assert.notEqual(after[0], normal[0], "failing provider is demoted"); assert.equal(after[after.length - 1], normal[0]);
    assert.equal(ai.providerStatus()[normal[0]].learned.demoted, true);
    ai.setLearned([{ provider: normal[0], n: 5, f: 5 }]); assert.deepEqual(first(), normal, "too few attempts: no judgement");
    ai.setLearned([{ provider: normal[0], n: 40, f: 10 }]); assert.deepEqual(first(), normal, "25% failures is fine");
    ai.setLearned(normal.map(p => ({ provider: p, n: 20, f: 20 }))); assert.deepEqual(first(), normal, "everyone failing: order unchanged");
    ai.setLearned([{ provider: normal[0], n: 12, f: 9 }]); process.env.ROUTING_LEARN = "off"; assert.deepEqual(first(), normal, "kill switch"); delete process.env.ROUTING_LEARN;
    ai.setLearned([]);
  });

  console.log(`\nai.js: ${pass} passed`);
})();
