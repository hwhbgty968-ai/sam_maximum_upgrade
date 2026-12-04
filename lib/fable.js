// Ezer v1 — Ezer's own zero-credit AI model engine.
//
// Runs for $0/token using:
//   1. Your own fine-tuned Ezer v1 weights if FABLE_BASE_URL (+ FABLE_MODEL_ID & optional FABLE_API_KEY / HF_TOKEN)
//      is set — e.g. from training/ezer-v1/ (free Google Colab Unsloth LoRA -> Hugging Face / Ollama / vLLM).
//   2. Cloudflare Workers AI's OpenAI-compatible API (10,000 free neurons/day) using the existing
//      CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID, with task-aware specialist routing:
//        - ezer-v1-fast  -> Llama 3.1 8B Fast (ultra-fast & neuron-efficient)
//        - ezer-v1       -> Llama 3.3 70B FP8 Fast (flagship) / Qwen 2.5 Coder 32B (coding prompts)
//        - ezer-v1-deep  -> DeepSeek-R1 Distill Qwen 32B / QwQ-32B (deep reasoning, <think> stripped cleanly)
//
// Implements the OpenAI SDK client shape (.models.list() + .chat.completions.create()) so lib/ai.js
// gets streaming, retries, health tracking, Sam Council, App Builder, Research Agent, and Admin tests for free.
const OpenAI = require("openai");

const MODEL_IDS = Object.freeze(["ezer-v1-fast", "ezer-v1", "ezer-v1-deep"]);

// Cloudflare Workers AI open-weights specialist pools behind each Ezer v1 tier.
const CF_BACKENDS = Object.freeze({
  fast: [
    "@cf/meta/llama-3.1-8b-instruct-fast",
    "@cf/meta/llama-3.2-3b-instruct",
    "@cf/meta/llama-3.1-8b-instruct"
  ],
  balanced: [
    "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
    "@cf/meta/llama-3.1-8b-instruct-fast"
  ],
  coding: [
    "@cf/qwen/qwen2.5-coder-32b-instruct",
    "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
    "@cf/meta/llama-3.1-8b-instruct-fast"
  ],
  deep: [
    "@cf/deepseek-ai/deepseek-r1-distill-qwen-32b",
    "@cf/qwen/qwq-32b",
    "@cf/meta/llama-3.3-70b-instruct-fp8-fast"
  ]
});

const FABLE_SYSTEM_DIRECTIVE = [
  "You are Sam, running on Ezer v1, Ezer's own model setup (built on open models and tuned by Ezer).",
  "Follow these quality standards:",
  "- Be crisp, direct, accurate and genuinely helpful, with no robotic filler.",
  "- Structure medium or complex answers cleanly with short headings, bullets or fenced code blocks.",
  "- Work maths, logic and code through step by step and check it before answering; say so honestly when you are unsure instead of guessing.",
  "- Never invent facts, sources, quotes or links. If you don't know, say that.",
  "- If someone sincerely asks what you are: say you are Sam on Ezer v1, which is built on open-source models. Never claim to be Claude, ChatGPT, Gemini or any other company's named product, and never deny being an AI."
].join("\n");

// Maths and logic puzzles go to the deeper reasoning pool even on the Balanced tier (it checks its own working).
function isReasoningTask(messages) {
  const t = (messages || []).filter(m => m && m.role === "user").slice(-1).map(m => (typeof m.content === "string" ? m.content : JSON.stringify(m.content || ""))).join(" ");
  return t.length < 4000 && (/\b(prove|proof|derivative|integral|integrate|equation|solve for|simplify|factori[sz]e|probability|logic puzzle|riddle|how many ways|calculate|what is \d+\s*[-+*/x×÷^]\s*\d+)\b/i.test(t) || /\d+\s*[-+*/×÷^]\s*\d+\s*=/.test(t));
}

const cleanVal = v => {
  const s = String(v || "").trim();
  return s && !/replace_with|^YOUR_|^Sam_AI/i.test(s) && s.length >= 6 && !/\s/.test(s) ? s : null;
};

function customConfig(env = process.env) {
  const baseURL = String(env.FABLE_BASE_URL || "").trim().replace(/\/+$/, "");
  if (!baseURL || !/^https?:\/\//i.test(baseURL)) return null;
  const apiKey = cleanVal(env.FABLE_API_KEY || env.HF_TOKEN) || "fable-local";
  const shared = String(env.FABLE_MODEL_ID || "").trim();
  return {
    baseURL,
    apiKey,
    models: {
      fast: String(env.FABLE_MODEL_FAST || shared || "ezer-v1").trim(),
      balanced: String(env.FABLE_MODEL_BALANCED || shared || "ezer-v1").trim(),
      deep: String(env.FABLE_MODEL_DEEP || shared || "ezer-v1").trim()
    }
  };
}

function cloudflareConfig(env = process.env) {
  const apiKey = cleanVal(env.CLOUDFLARE_API_TOKEN || env.CLOUDFLARE_API_KEY);
  const accountId = cleanVal(env.CLOUDFLARE_ACCOUNT_ID);
  if (!apiKey || !accountId) return null;
  return {
    apiKey,
    accountId,
    baseURL: `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/v1`
  };
}

function isConfigured(env = process.env) {
  return !!(customConfig(env) || cloudflareConfig(env));
}

function tierOf(modelId) {
  const m = String(modelId || "").toLowerCase();
  if (m.includes("fast")) return "fast";
  if (m.includes("deep")) return "deep";
  return "balanced";
}

function isCodingConversation(messages) {
  const userText = (messages || [])
    .filter(m => m && m.role === "user")
    .slice(-2)
    .map(m => (typeof m.content === "string" ? m.content : JSON.stringify(m.content || "")))
    .join("\n");
  return /```|\b(function|const |let |var |class |import |def |SELECT |CREATE TABLE|stack trace|traceback|syntax error|regex|javascript|typescript|python|html|css|node\.js|react|sql|api endpoint|debug|compile)\b/i.test(userText);
}

// Appends Ezer v1's native directive cleanly without duplicating it.
function injectIdentity(messages) {
  const list = Array.isArray(messages) ? messages.map(m => ({ ...m })) : [];
  const firstSys = list.findIndex(m => m && m.role === "system" && typeof m.content === "string");
  if (firstSys >= 0) {
    if (!/running on Ezer v1/i.test(list[firstSys].content)) {
      list[firstSys].content = list[firstSys].content + "\n\n" + FABLE_SYSTEM_DIRECTIVE;
    }
    return list;
  }
  return [{ role: "system", content: FABLE_SYSTEM_DIRECTIVE }, ...list];
}

// Strips <think>...</think> reasoning scratchpads emitted by DeepSeek-R1 / QwQ models.
function stripThinkTags(text) {
  const raw = String(text || "");
  if (!/<think>/i.test(raw)) return raw;
  const cleaned = raw.replace(/<think>[\s\S]*?<\/think>\s*/gi, "").trim();
  // If a reasoning model ran out of tokens inside <think>, salvage after stripping the opening tag.
  return cleaned || raw.replace(/<\/?think>/gi, "").trim();
}

// Stateful streaming filter that removes <think>...</think> even when split across arbitrary SSE chunks.
function createThinkFilter() {
  let inThink = false;
  let pending = "";
  let startedOutput = false;
  const OPEN = "<think>";
  const CLOSE = "</think>";

  function partialSuffix(buf, tag) {
    const lower = buf.toLowerCase();
    for (let len = Math.min(buf.length, tag.length - 1); len >= 1; len--) {
      if (lower.endsWith(tag.slice(0, len))) return len;
    }
    return 0;
  }

  return {
    push(chunk) {
      if (!chunk) return "";
      pending += chunk;
      let out = "";
      while (pending.length) {
        if (inThink) {
          const idx = pending.toLowerCase().indexOf(CLOSE);
          if (idx >= 0) {
            pending = pending.slice(idx + CLOSE.length);
            inThink = false;
            continue;
          }
          const keep = partialSuffix(pending, CLOSE);
          pending = keep ? pending.slice(pending.length - keep) : "";
          break;
        } else {
          const idx = pending.toLowerCase().indexOf(OPEN);
          if (idx >= 0) {
            out += pending.slice(0, idx);
            pending = pending.slice(idx + OPEN.length);
            inThink = true;
            continue;
          }
          const keep = partialSuffix(pending, OPEN);
          out += keep ? pending.slice(0, pending.length - keep) : pending;
          pending = keep ? pending.slice(pending.length - keep) : "";
          break;
        }
      }
      if (!startedOutput) {
        out = out.replace(/^\s+/, "");
        if (out) startedOutput = true;
      }
      return out;
    },
    flush() {
      if (inThink) {
        pending = "";
        return "";
      }
      const out = startedOutput ? pending : pending.replace(/^\s+/, "");
      pending = "";
      return out;
    }
  };
}

// Wraps an OpenAI streaming iterable to filter <think>...</think> blocks cleanly.
async function* wrapStream(iterable) {
  const filter = createThinkFilter();
  let lastMeta = null;
  for await (const chunk of iterable) {
    lastMeta = chunk;
    const choice = chunk?.choices?.[0];
    const delta = choice?.delta?.content;
    if (typeof delta === "string" && delta.length > 0) {
      const clean = filter.push(delta);
      if (clean) {
        yield {
          ...chunk,
          choices: [{ ...choice, delta: { ...choice.delta, content: clean } }]
        };
      } else if (choice?.finish_reason) {
        yield {
          ...chunk,
          choices: [{ ...choice, delta: { ...choice.delta, content: "" } }]
        };
      }
    } else {
      yield chunk;
    }
  }
  const tail = filter.flush();
  if (tail) {
    yield {
      ...(lastMeta || {}),
      choices: [{ index: 0, delta: { content: tail }, finish_reason: null }]
    };
  }
}

// Resolves ordered backend targets [{ client, model, source }] for a Ezer v1 request.
function resolveTargets(modelId, messages, { custom, cf, customClient, cfClient }) {
  const tier = tierOf(modelId);
  const targets = [];

  if (custom && customClient) {
    const customModel = custom.models[tier] || custom.models.balanced;
    targets.push({ client: customClient, model: customModel, source: "custom-weights" });
  }

  if (cf && cfClient) {
    const poolKey = tier === "balanced" ? (isCodingConversation(messages) ? "coding" : isReasoningTask(messages) ? "deep" : "balanced") : tier;
    const pool = CF_BACKENDS[poolKey] || CF_BACKENDS.balanced;
    for (const m of pool) targets.push({ client: cfClient, model: m, source: "cloudflare" });
  }

  return targets;
}

// Creates an OpenAI-compatible client object for lib/ai.js.
function createClient({ env = process.env, makeClient = opts => new OpenAI(opts) } = {}) {
  const custom = customConfig(env);
  const cf = cloudflareConfig(env);
  const customClient = custom ? makeClient({ apiKey: custom.apiKey, baseURL: custom.baseURL, timeout: 120000, maxRetries: 1 }) : null;
  const cfClient = cf ? makeClient({ apiKey: cf.apiKey, baseURL: cf.baseURL, timeout: 120000, maxRetries: 1 }) : null;

  return {
    _fable: true,
    _mode: custom ? (cf ? "custom+cloudflare" : "custom") : "cloudflare",
    models: {
      async list() {
        return {
          async *[Symbol.asyncIterator]() {
            for (const id of MODEL_IDS) yield { id };
          }
        };
      }
    },
    chat: {
      completions: {
        async create(body, reqOpts) {
          const messages = injectIdentity(body?.messages);
          const targets = resolveTargets(body?.model, messages, { custom, cf, customClient, cfClient });
          if (!targets.length) {
            throw Object.assign(new Error("Ezer v1 isn't connected yet. Set CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID or FABLE_BASE_URL."), { status: 503 });
          }

          let lastErr = null;
          for (const target of targets) {
            try {
              const res = await target.client.chat.completions.create({ ...body, model: target.model, messages }, reqOpts);
              if (body?.stream) return wrapStream(res);
              if (res?.choices?.[0]?.message && typeof res.choices[0].message.content === "string") {
                res.choices[0].message.content = stripThinkTags(res.choices[0].message.content);
              }
              return res;
            } catch (e) {
              if (reqOpts?.signal?.aborted) throw e;
              lastErr = e;
              const status = Number(e?.status ?? e?.response?.status) || 0;
              // Don't retry other models on the exact same bad API key (401/403).
              if ((status === 401 || status === 403) && target.source === "cloudflare" && !customClient) throw e;
            }
          }
          throw lastErr;
        }
      }
    }
  };
}

function secrets(env = process.env) {
  return [env.CLOUDFLARE_API_TOKEN, env.CLOUDFLARE_API_KEY, env.CLOUDFLARE_ACCOUNT_ID, env.FABLE_API_KEY, env.HF_TOKEN]
    .map(v => String(v || "").trim())
    .filter(v => v.length >= 6);
}

module.exports = {
  isReasoningTask,
  MODEL_IDS,
  CF_BACKENDS,
  FABLE_SYSTEM_DIRECTIVE,
  customConfig,
  cloudflareConfig,
  isConfigured,
  tierOf,
  isCodingConversation,
  injectIdentity,
  stripThinkTags,
  createThinkFilter,
  createClient,
  secrets
};
