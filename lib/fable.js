// Ezer v1 / v2 — Ezer's own zero-credit AI model engine.
// v2 = the newest/strongest open models first (with today's date, a sharper method prompt and a self-check on hard maths/logic),
// and it falls back to the v1 pools if a v2 model is busy or missing. v1 stays available as the stable option.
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

const MODEL_IDS = Object.freeze(["ezer-v2-fast", "ezer-v2", "ezer-v2-deep", "ezer-v1-fast", "ezer-v1", "ezer-v1-deep"]);
const versionOf = modelId => (/ezer-v2/i.test(String(modelId || "")) ? 2 : 1);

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
  ],
  vision: [
    "@cf/meta/llama-3.2-11b-vision-instruct",
    "@cf/llava-hf/llava-1.5-7b-hf"
  ]
});

// Ezer v2 starts from these (known Workers AI ids); live discovery below adds whatever newer models the account really has.
// A model that isn't on the account is simply skipped and remembered, then the v1 pool answers.
const CF_BACKENDS_V2 = Object.freeze({
  fast: ["@cf/openai/gpt-oss-20b"],
  balanced: ["@cf/openai/gpt-oss-120b"],
  coding: ["@cf/openai/gpt-oss-120b"],
  deep: ["@cf/openai/gpt-oss-120b"]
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
  let baseURL = String(env.FABLE_BASE_URL || env.OLLAMA_BASE_URL || "").trim().replace(/\/+$/, "");
  if (!baseURL || !/^https?:\/\//i.test(baseURL)) return null;
  if (!env.FABLE_BASE_URL && env.OLLAMA_BASE_URL && !/\/v1$/i.test(baseURL)) baseURL += "/v1";
  const apiKey = cleanVal(env.FABLE_API_KEY || env.OLLAMA_API_KEY || env.HF_TOKEN) || "fable-local";
  const shared = String(env.FABLE_MODEL_ID || env.OLLAMA_MODEL || "").trim();
  return {
    baseURL,
    apiKey,
    models: {
      fast: String(env.FABLE_MODEL_FAST || env.OLLAMA_MODEL_FAST || shared || "ezer-v1").trim(),
      balanced: String(env.FABLE_MODEL_BALANCED || env.OLLAMA_MODEL_BALANCED || shared || "ezer-v1").trim(),
      deep: String(env.FABLE_MODEL_DEEP || env.OLLAMA_MODEL_DEEP || shared || "ezer-v1").trim()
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

// Small open models do much better with a short, task-shaped method than with a generic "be good" prompt.
const lastUserText = messages => (messages || []).filter(m => m && m.role === "user").slice(-1).map(m => (typeof m.content === "string" ? m.content : JSON.stringify(m.content || ""))).join(" ");
function taskDirective(messages) {
  const t = lastUserText(messages);
  if (isCodingConversation(messages)) return "For code: give complete, working code (no placeholders or '...'), state assumptions in one line, handle edge cases and errors, and show how to run or test it. Keep explanations short and put the code first.";
  if (isReasoningTask(messages)) return "For maths and logic: work step by step, keep units, then verify the result by substituting back or re-deriving it a second way. End with the final answer on its own line.";
  if (/\b(essay|write (a|an|me)|draft|email|letter|story|poem|speech|cover letter|rewrite|rephrase|proofread|summar[iy][sz]e)\b/i.test(t)) return "For writing: match the tone and length asked for, be specific rather than generic, avoid cliches and filler openings, and give the finished piece without explaining what you did.";
  if (/\b(explain|homework|revise|revision|study|exam|quiz|teach|what is|what are|why does|how does)\b/i.test(t)) return "For explaining and studying: start with the answer in one or two plain sentences, then build up with a simple example. Define any term you introduce. Don't pad.";
  return "";
}

// Appends Ezer v1's native directive cleanly without duplicating it.
// Exact arithmetic for Ezer v2: small models slip on long sums, so a tiny safe parser (no eval) works out any plain
// expression in the last message and hands the model the exact result to use.
function evalArith(src) {
  const t = String(src).replace(/×|x(?=\s*\d)/gi, "*").replace(/÷/g, "/").replace(/\^/g, "**").replace(/,(?=\d{3}\b)/g, "").replace(/(\d+(?:\.\d+)?)\s*%\s*of\s*(\d+(?:\.\d+)?)/gi, "($1/100*$2)");
  if (!/^[\d\s.+\-*/()%]+$/.test(t)) return null;
  let i = 0;
  const ws = () => { while (t[i] === " ") i++; };
  const num = () => { ws(); const m = /^\d+(?:\.\d+)?|^\.\d+/.exec(t.slice(i)); if (!m) throw 0; i += m[0].length; return parseFloat(m[0]); };
  const atom = () => { ws(); if (t[i] === "(") { i++; const v = add(); ws(); if (t[i++] !== ")") throw 0; return v; } if (t[i] === "-") { i++; return -atom(); } if (t[i] === "+") { i++; return atom(); } return num(); };
  const pow = () => { const b = atom(); ws(); if (t[i] === "*" && t[i + 1] === "*") { i += 2; return Math.pow(b, pow()); } return b; };
  const mul = () => { let v = pow(); for (;;) { ws(); if (t[i] === "*" && t[i + 1] !== "*") { i++; v *= pow(); } else if (t[i] === "/") { i++; v /= pow(); } else if (t[i] === "%") { i++; v %= pow(); } else return v; } };
  const add = () => { let v = mul(); for (;;) { ws(); if (t[i] === "+") { i++; v += mul(); } else if (t[i] === "-") { i++; v -= mul(); } else return v; } };
  try { const v = add(); ws(); return i === t.length && Number.isFinite(v) ? v : null; } catch { return null; }
}
function calcNote(messages) {
  const t = lastUserText(messages);
  if (!t || t.length > 600) return "";
  const found = [];
  const re = /(?:\d[\d,]*(?:\.\d+)?|\.\d+|\()[\d\s.,+\-*/^()×÷%x]*(?:\d|\))(?:\s*%?\s*of\s*\d[\d,.]*)?/gi;
  let m;
  while ((m = re.exec(t)) && found.length < 3) {
    const expr = m[0].trim();
    if (!/\d\s*(?:[-+*/^×÷%]|\*\*|x|%?\s*of)\s*\(?\s*\d/i.test(expr) && !/\(.*\d.*\)/.test(expr)) continue;
    if (/^\d{1,4}\s*-\s*\d{1,2}\s*-\s*\d{1,4}$/.test(expr) || /^\d+\s*\/\s*\d+\s*\/\s*\d+$/.test(expr)) continue; // dates
    const v = evalArith(expr);
    if (v == null) continue;
    const out = Number.isInteger(v) ? String(v) : String(Math.round(v * 1e10) / 1e10);
    found.push(expr.replace(/\s+/g, " ") + " = " + out);
  }
  return found.length ? "Exact calculator results (computed by Ezer, trust these over mental arithmetic): " + found.join("; ") + "." : "";
}

const V2_EXTRA = (now = new Date()) => [
  "Ezer v2 extras:",
  "- Today's date is " + now.toISOString().slice(0, 10) + " (UTC). Use it for anything about 'now', ages, deadlines and how long ago things were.",
  "- If sources or search results are provided, rely on them and say which part they support. If a question needs news or facts newer than you reliably know and no sources are given, say you may be out of date instead of guessing.",
  "- Lead with the answer, then the reasoning. Keep the answer as short as the question allows."
].join("\n");
function injectIdentity(messages, version = 1, now = new Date()) {
  const list = Array.isArray(messages) ? messages.map(m => ({ ...m })) : [];
  const task = taskDirective(list);
  let base = FABLE_SYSTEM_DIRECTIVE;
  if (version === 2) base = base.replace("Ezer v1, Ezer's own", "Ezer v2, Ezer's own").replace("Sam on Ezer v1", "Sam on Ezer v2") + "\n" + V2_EXTRA(now);
  if (version === 2) { const cn = calcNote(list); if (cn) base += "\n" + cn; }
  const directive = task ? base + "\n" + task : base;
  const firstSys = list.findIndex(m => m && m.role === "system" && typeof m.content === "string");
  if (firstSys >= 0) {
    if (!/running on Ezer v\d/i.test(list[firstSys].content)) {
      list[firstSys].content = list[firstSys].content + "\n\n" + directive;
    }
    return list;
  }
  return [{ role: "system", content: directive }, ...list];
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
async function* wrapStream(iterable, onChars) {
  const filter = createThinkFilter();
  let lastMeta = null;
  for await (const chunk of iterable) {
    lastMeta = chunk;
    const choice = chunk?.choices?.[0];
    const delta = choice?.delta?.content;
    if (onChars && typeof delta === "string") onChars(delta.length);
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
// ---- Which models are currently dead for this account, and how much of today's free allowance is used. (In memory, per server.) ----
// A model the account can't run (needs a paid plan, doesn't exist) is skipped for an hour instead of being retried on every message;
// a busy or erroring one for two minutes. Without this, Deep would waste seconds on three unavailable big models before every answer.
const dead = new Map();
const markDead = (model, status) => { const long = [400, 401, 402, 403, 404].includes(Number(status)); dead.set(model, Date.now() + (long ? 60 : 2) * 60 * 1000); };
const isDead = model => { const t = dead.get(model); if (!t) return false; if (Date.now() > t) { dead.delete(model); return false; } return true; };
const _resetHealth = () => { dead.clear(); usage = { day: "", n: 0 }; };

// Rough neurons per million tokens [input, output] from Cloudflare's price list; unknown models use a cautious default.
const RATES = [
  [/gpt-oss-120b/, 31818, 68182], [/gpt-oss-20b/, 10000, 40000], [/glm-5\.\d-flash/, 13636, 45455], [/glm-4\.7-flash/, 5500, 36400], [/glm-5/, 127273, 400000],
  [/kimi-k2/, 86364, 363636], [/deepseek-v4-pro/, 120000, 360000], [/deepseek-v4/, 30000, 115000], [/deepseek-r1/, 45170, 443756], [/llama-3\.1-8b/, 4119, 34868]
];
const neuronsFor = (model, inTok, outTok) => { const r = RATES.find(([re]) => re.test(model)) || [null, 30000, 200000]; return (inTok * r[1] + outTok * r[2]) / 1e6; };
let usage = { day: "", n: 0 };
const NEURON_SETTING_KEY = "ezer_v1_neurons";
const today = () => new Date().toISOString().slice(0, 10);
let saveTimer = null;
function schedulePersist() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    persistUsage().catch(() => {});
  }, 1500);
  if (typeof saveTimer.unref === "function") saveTimer.unref();
}
async function persistUsage() {
  try {
    const { db } = require("./db");
    if (!db || typeof db.run !== "function") return;
    await db.run(
      "INSERT INTO app_settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
      NEURON_SETTING_KEY,
      JSON.stringify({ day: usage.day || today(), n: Math.round(usage.n * 100) / 100 })
    );
  } catch {}
}
async function loadUsage() {
  try {
    const { db } = require("./db");
    if (!db || typeof db.get !== "function") return usage;
    const row = await db.get("SELECT value FROM app_settings WHERE key=?", NEURON_SETTING_KEY);
    if (row && row.value) {
      const parsed = JSON.parse(row.value);
      const d = today();
      if (parsed && parsed.day === d && Number.isFinite(Number(parsed.n))) {
        usage = { day: d, n: Math.max(usage.n, Number(parsed.n)) };
      }
    }
  } catch {}
  return usage;
}
const addUsage = n => {
  const d = today();
  if (usage.day !== d) usage = { day: d, n: 0 };
  usage.n += n;
  schedulePersist();
};
// EZER_V1_NEURON_BUDGET: neurons a day Ezer v1 may use on the shared free allowance (default 7000 of 10,000, leaving room for pictures).
// Set it to 0 once you're on a paid Cloudflare plan and want no guard.
const budget = (env = process.env) => { const v = env.EZER_V1_NEURON_BUDGET; return v === undefined || v === "" ? 7000 : Math.max(0, Number(v) || 0); };
function allowance(env = process.env) {
  const d = today();
  if (usage.day !== d) usage = { day: d, n: 0 };
  const b = budget(env);
  const pct = b ? Math.min(100, Math.round((usage.n / b) * 100)) : 0;
  return {
    day: d,
    used: Math.round(usage.n),
    budget: b,
    left: b ? Math.max(0, Math.round(b - usage.n)) : null,
    pct,
    skipRefine: !!b && usage.n >= b * 0.65,
    downshifted: !!b && usage.n >= b * 0.80 && usage.n < b,
    exhausted: !!b && usage.n >= b
  };
}
const roughTokens = v => Math.ceil(String(typeof v === "string" ? v : JSON.stringify(v || "")).length / 4);
function hasVisionContent(messages) {
  return (messages || []).some(m => Array.isArray(m?.content) && m.content.some(p => p && (p.type === "image_url" || p.image_url)));
}

// ---- Ask Cloudflare which text models this account really has, and prefer the strongest ones. ----
// Cloudflare's catalog moves fast (and I can't see your account), so the pools below are patterns matched against the real list.
// If the lookup fails we fall back to the fixed CF_BACKENDS above, so nothing breaks.
const PREFER = Object.freeze({
  fast: [/llama-3\.1-8b-instruct-fast/, /glm-4\.7-flash/, /gpt-oss-20b/, /llama-3\.2-3b/],
  balanced: [/gpt-oss-120b/, /glm-5\.3-flash/, /qwen3\.8-27b/, /llama-3\.3-70b-instruct-fp8-fast/, /mistral-small-3\.1/],
  coding: [/kimi-k2\.7-code/, /qwen2\.5-coder-32b/, /gpt-oss-120b/, /llama-3\.3-70b-instruct-fp8-fast/],
  deep: [/glm-5\.3$/, /deepseek-v4-pro/, /inkling-2-small/, /kimi-k2\.6/, /gpt-oss-120b/, /deepseek-r1-distill-qwen-32b/, /qwq-32b/]
});
const PREFER_V2 = Object.freeze({
  fast: [/gemma-4/, /gpt-oss-20b/, /glm-4\.7-flash/, /llama-3\.1-8b-instruct-fast/],
  balanced: [/gpt-oss-120b/, /qwen3\.8-27b/, /glm-5\.3-flash/, /deepseek-v4\.1-flash/, /deepseek-v4-flash/, /gemma-4/, /llama-4-scout/, /llama-3\.3-70b-instruct-fp8-fast/],
  coding: [/kimi-k2\.7-code/, /glm-5\.3$/, /qwen2\.5-coder-32b/, /gpt-oss-120b/],
  deep: [/deepseek-v4-pro/, /glm-5\.3$/, /kimi-k2\.6/, /inkling-2-small/, /gpt-oss-120b/, /deepseek-r1-distill-qwen-32b/, /qwq-32b/]
});
const SKIP = /lora|guard|vision|embed|whisper|tts|image|-it-lora|reranker/i;
let seen = { at: 0, key: "", ids: [] };
async function discover(cf, fetchImpl) {
  if (!cf) return [];
  if (!fetchImpl) { if (/^(off|0|false|no)$/i.test(String(process.env.EZER_V1_DISCOVER || ""))) return []; fetchImpl = globalThis.fetch; }
  if (typeof fetchImpl !== "function") return [];
  const key = cf.accountId + ":" + cf.apiKey.slice(-6);
  if (seen.key === key && Date.now() - seen.at < 60 * 60 * 1000) return seen.ids;
  try {
    const r = await fetchImpl(`https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cf.accountId)}/ai/models/search?task=${encodeURIComponent("Text Generation")}&per_page=100`, { headers: { Authorization: `Bearer ${cf.apiKey}` }, signal: AbortSignal.timeout(10000) });
    const j = r.ok ? await r.json() : null;
    const ids = (j?.result || []).map(m => String(m.name || m.id || "")).filter(n => n.startsWith("@cf/") && !SKIP.test(n));
    seen = { at: Date.now(), key, ids };
    return ids;
  } catch { seen = { at: Date.now(), key, ids: [] }; return []; }
}
function poolFor(key, discovered, version = 1) {
  if (version === 2) {
    const v1 = poolFor(key, discovered, 1);
    const picked = [];
    for (const re of PREFER_V2[key] || PREFER_V2.balanced) { const hit = (discovered || []).find(id => re.test(id)); if (hit && !picked.includes(hit)) picked.push(hit); }
    const head = picked.length ? picked.slice(0, 4) : [...(CF_BACKENDS_V2[key] || CF_BACKENDS_V2.balanced)];
    return [...new Set([...head, ...v1])].slice(0, 7);
  }
  const fixed = CF_BACKENDS[key] || CF_BACKENDS.balanced;
  if (!discovered?.length) return [...fixed];
  const picked = [];
  for (const re of PREFER[key] || PREFER.balanced) { const hit = discovered.find(id => re.test(id)); if (hit && !picked.includes(hit)) picked.push(hit); }
  return [...new Set([...picked.slice(0, 3), ...fixed])].slice(0, 5);
}
const _resetDiscovery = () => { seen = { at: 0, key: "", ids: [] }; };

// Deep answers get a second look: draft, check it, then give the corrected answer. Costs about twice the free allowance,
// so it's only for questions that benefit (maths, logic, code, long or detailed asks). EZER_V1_REFINE=off disables it.
function worthRefining(messages) {
  const t = (messages || []).filter(m => m && m.role === "user").slice(-1).map(m => (typeof m.content === "string" ? m.content : JSON.stringify(m.content || ""))).join(" ");
  return t.length > 160 || isReasoningTask(messages) || isCodingConversation(messages);
}
const REFINE_PROMPT = "Check your draft answer above for mistakes in facts, maths, logic and code, and for anything missing. If it is already right, reply with the same answer. If not, reply with the corrected final answer. Reply with the final answer only and do not mention this check.";

function resolveTargets(modelId, messages, { custom, cf, customClient, cfClient, discovered, downshifted = false }) {
  const tier = tierOf(modelId), ver = versionOf(modelId);
  const targets = [];

  if (custom && customClient) {
    const customModel = custom.models[tier] || custom.models.balanced;
    targets.push({ client: customClient, model: customModel, source: "custom-weights" });
  }

  if (cf && cfClient) {
    if (hasVisionContent(messages)) {
      for (const m of CF_BACKENDS.vision) targets.push({ client: cfClient, model: m, source: "cloudflare" });
    } else {
      const poolKey = downshifted
        ? "fast"
        : (tier === "balanced" ? (isCodingConversation(messages) ? "coding" : isReasoningTask(messages) ? "deep" : "balanced") : tier);
      const pool = poolFor(poolKey, discovered, ver);
      for (const m of pool) targets.push({ client: cfClient, model: m, source: "cloudflare" });
    }
  }

  return targets;
}

// Creates an OpenAI-compatible client object for lib/ai.js.
function createClient({ env = process.env, makeClient = opts => new OpenAI(opts), fetchImpl } = {}) {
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
          const ver = versionOf(body?.model);
          const messages = injectIdentity(body?.messages, ver);
          const allow = allowance(env);
          let targets = resolveTargets(body?.model, messages, { custom, cf, customClient, cfClient, discovered: await discover(cf, fetchImpl), downshifted: allow.downshifted });
          if (!targets.length) {
            throw Object.assign(new Error("Ezer isn't connected yet. Set CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID or FABLE_BASE_URL."), { status: 503 });
          }
          // today's shared free allowance: once Ezer v1's share is used up, only your own weights (if any) keep answering
          if (allow.exhausted) {
            targets = targets.filter(t => t.source !== "cloudflare");
            if (!targets.length) throw Object.assign(new Error("Ezer v1's free daily allowance is used up (it resets at 00:00 UTC). Pick another model, or try again later."), { status: 429 });
          }
          // skip models known to be unavailable right now; if that leaves nothing, try them all again
          const live = targets.filter(t => !isDead(t.model));
          if (live.length) targets = live;
          const tierName = tierOf(body?.model);
          const count = (model, inMsgs, outChars) => addUsage(neuronsFor(model, roughTokens(inMsgs), Math.ceil(outChars / 4)));
          const onStatus = reqOpts?.onStatus;
          const cleanReqOpts = reqOpts ? { ...reqOpts } : undefined;
          if (cleanReqOpts) delete cleanReqOpts.onStatus;

          let lastErr = null;
          for (const target of targets) {
            try {
              let sendMessages = messages;
              const canRefine = (tierName === "deep" || (ver === 2 && tierName === "balanced" && isReasoningTask(messages)))
                && !hasVisionContent(messages)
                && !(target.source === "cloudflare" && allow.skipRefine)
                && !/^(off|0|false|no)$/i.test(String(env.EZER_V1_REFINE || ""))
                && worthRefining(messages);
              if (canRefine) {
                // draft first (not shown), then check it; if the draft step fails we just answer normally
                onStatus?.(ver === 2 ? "🧠 Ezer v2 is drafting and double-checking…" : "🧠 Ezer v1 Deep is drafting and double-checking…");
                try {
                  const draft = await target.client.chat.completions.create({ ...body, stream: false, model: target.model, messages, max_tokens: Math.min(Number(body?.max_tokens) || 2500, 2500) }, cleanReqOpts);
                  const text = stripThinkTags(String(draft?.choices?.[0]?.message?.content || "")).trim();
                  if (target.source === "cloudflare") count(target.model, messages, text.length);
                  if (text) sendMessages = [...messages, { role: "assistant", content: text }, { role: "user", content: REFINE_PROMPT }];
                } catch (e) { if (reqOpts?.signal?.aborted) throw e; }
              }
              const res = await target.client.chat.completions.create({ ...body, model: target.model, messages: sendMessages }, cleanReqOpts);
              if (body?.stream) {
                if (target.source === "cloudflare") addUsage(neuronsFor(target.model, roughTokens(sendMessages), 0));
                return wrapStream(res, n => { if (target.source === "cloudflare") addUsage(neuronsFor(target.model, 0, Math.ceil(n / 4))); });
              }
              if (res?.choices?.[0]?.message && typeof res.choices[0].message.content === "string") {
                res.choices[0].message.content = stripThinkTags(res.choices[0].message.content);
              }
              if (target.source === "cloudflare") count(target.model, sendMessages, String(res?.choices?.[0]?.message?.content || "").length);
              return res;
            } catch (e) {
              if (reqOpts?.signal?.aborted) throw e;
              lastErr = e;
              const status = Number(e?.status ?? e?.response?.status) || 0;
              const msg = String(e?.message || "");
              if (target.source === "cloudflare") {
                // A wrong key stops everything. A model that needs a paid plan, or isn't on this account, is just skipped (and remembered).
                const planIssue = /paid|plan|credit|billing|not available|no access|entitle|subscription|not found|unknown model|does not exist/i.test(msg);
                if (status === 401 || (status === 403 && !planIssue)) {
                  if (!customClient) {
                    const hint = status === 401
                      ? "Cloudflare rejected the API token (401). Create a new token and set CLOUDFLARE_API_TOKEN."
                      : "Cloudflare refused to run the model (403). The API token needs the 'Workers AI' permission with Edit access (Cloudflare → My Profile → API Tokens → use the 'Workers AI' template), and CLOUDFLARE_ACCOUNT_ID must be the same account.";
                    throw Object.assign(new Error(hint + (msg ? " [" + msg.slice(0, 120) + "]" : "")), { status, cloudflareAuth: true });
                  }
                }
                else markDead(target.model, status);
              }
            }
          }
          throw lastErr;
        }
      }
    }
  };
}

function secrets(env = process.env) {
  return [env.CLOUDFLARE_API_TOKEN, env.CLOUDFLARE_API_KEY, env.CLOUDFLARE_ACCOUNT_ID, env.FABLE_API_KEY, env.OLLAMA_API_KEY, env.HF_TOKEN]
    .map(v => String(v || "").trim())
    .filter(v => v.length >= 6);
}

module.exports = {
  taskDirective, allowance, loadUsage, persistUsage, hasVisionContent, markDead, isDead, neuronsFor, budget, _resetHealth,
  isReasoningTask, discover, poolFor, worthRefining, PREFER, _resetDiscovery,
  MODEL_IDS, versionOf, evalArith, calcNote, CF_BACKENDS_V2, PREFER_V2,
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
