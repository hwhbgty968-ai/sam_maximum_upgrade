const assert = require("node:assert/strict");
const path = require("path"), Module = require("module");
const repo = process.argv[2] || path.join(__dirname, "..");
const ai = require(path.join(repo, "lib/ai.js"));
const env = { GEMINI_API_KEY: "g-key-123456", ANTHROPIC_API_KEY: "a-key-123456", CLOUDFLARE_API_TOKEN: "cf-token-123456", CLOUDFLARE_ACCOUNT_ID: "0123456789abcdef0123456789abcdef" };
const made = [];
const wsError = Object.assign(new Error("400 This API key is not scoped to a workspace, so this request must include the anthropic-workspace-id header"), { status: 400 });
const client = opts => { made.push(opts); return { models: { list: async () => { throw new Error("should not list"); } }, chat: { completions: { create: async body => {
  if (String(opts.baseURL).includes("cloudflare.com")) return { choices: [{ message: { content: "from backup" }, finish_reason: "stop" }] };
  if (String(opts.baseURL).includes("anthropic")) throw wsError;
  throw Object.assign(new Error("429 status code (no body)"), { status: 429 });
} } } }; };

(async () => {
  ai.init(env, client);
  assert.ok(made.some(o => o.baseURL === `https://api.cloudflare.com/client/v4/accounts/${env.CLOUDFLARE_ACCOUNT_ID}/ai/v1`));
  // always last, even when learning has pushed every other provider back
  ai.setLearned([{ provider: "gemini", n: 50, f: 49 }, { provider: "anthropic", n: 50, f: 49 }]);
  const route = ai.routeCandidates({ speed: "balanced", message: "check the weather forecast" });
  const first = route.findIndex(c => c.provider === "cloudflare");
  assert.ok(first > 0 && route.slice(first).every(c => c.provider === "cloudflare"));
  ai.setLearned([]);
  assert.ok(ai.councilPlan().members.every(m => m.provider !== "cloudflare"));
  assert.equal(ai.classifyError(wsError), "invalid_key");
  const warn = console.warn; console.warn = () => {};
  const out = await ai.complete({ candidates: ai.routeCandidates({ speed: "balanced", message: "hello there, what is up?" }), messages: [{ role: "user", content: "hi" }] });
  console.warn = warn;
  assert.equal(out.text, "from backup");
  assert.equal(out.provider, "cloudflare");
  assert.equal(out.attempts.filter(a => a.provider === "anthropic").length, 1, "a setup error skips the rest of that provider");
  // needs both values, and can be switched off; pictures never go to it as chat vision
  assert.ok(!ai.routeCandidates({ needVision: true }).some(c => c.provider === "cloudflare"));
  for (const off of [{ ...env, CLOUDFLARE_CHAT: "off" }, { ...env, CLOUDFLARE_ACCOUNT_ID: "" }]) assert.ok(!ai.init(off, client).includes("cloudflare"));
  console.log("ai-backup: all checks passed");
})().catch(e => { console.error(e); process.exit(1); });
