// Ezer v1 / v2 / v3 — Ezer's own zero-credit AI model engine.
// v3 = frontier open-weight routing + deterministic scientific calculator, unit converter & calendar engine +
//      automatic JS syntax self-verification (vm.Script) on coding drafts + cross-model verification on Deep.
// v2 = newest open models + exact arithmetic + date awareness + self-check on hard maths/logic.
// v1 = stable baseline pools. All 3 versions run for 0 Ezer Credits.
const OpenAI = require("openai");
const vm = require("vm");

const MODEL_IDS = Object.freeze(["ezer-v3-fast", "ezer-v3", "ezer-v3-deep", "ezer-v2-fast", "ezer-v2", "ezer-v2-deep", "ezer-v1-fast", "ezer-v1", "ezer-v1-deep"]);
const versionOf = modelId => {
  const s = String(modelId || "");
  if (/ezer-v3/i.test(s)) return 3;
  if (/ezer-v2/i.test(s)) return 2;
  return 1;
};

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

// Ezer v3 frontier open-weights defaults (augmented by live Cloudflare discovery in PREFER_V3).
const CF_BACKENDS_V3 = Object.freeze({
  fast: ["@cf/openai/gpt-oss-20b", "@cf/meta/llama-3.1-8b-instruct-fast"],
  balanced: ["@cf/openai/gpt-oss-120b", "@cf/meta/llama-3.3-70b-instruct-fp8-fast"],
  coding: ["@cf/openai/gpt-oss-120b", "@cf/qwen/qwen2.5-coder-32b-instruct"],
  deep: ["@cf/openai/gpt-oss-120b", "@cf/deepseek-ai/deepseek-r1-distill-qwen-32b"]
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

// Ezer v3 scientific calculator, exact unit converter, calendar engine & JS syntax self-verifier.
function evalSciArith(src) {
  let s = String(src || "").trim()
    .replace(/×|x(?=\s*\d)/gi, "*").replace(/÷/g, "/").replace(/\^/g, "**")
    .replace(/,(?=\d{3}\b)/g, "")
    .replace(/(\d+(?:\.\d+)?)\s*%\s*of\s*(\d+(?:\.\d+)?)/gi, "($1/100*$2)")
    .replace(/\bpi\b|π/gi, String(Math.PI))
    .replace(/\be\b(?![a-z0-9_])/gi, String(Math.E));
  // Expand small integer factorials (0! .. 20!)
  s = s.replace(/\b(\d{1,2})!/g, (_, n) => {
    const k = Number(n); if (k > 20) return _;
    let r = 1; for (let j = 2; j <= k; j++) r *= j; return String(r);
  });
  // Evaluate supported unary math functions inside parentheses iteratively
  const fns = { sqrt: Math.sqrt, abs: Math.abs, round: Math.round, floor: Math.floor, ceil: Math.ceil, log: Math.log10, log10: Math.log10, ln: Math.log, sin: Math.sin, cos: Math.cos, tan: Math.tan };
  for (let pass = 0; pass < 4; pass++) {
    const next = s.replace(/\b(sqrt|abs|round|floor|ceil|log10|log|ln|sin|cos|tan)\s*\(([^()]+)\)/gi, (m, fn, inner) => {
      const val = evalArith(inner);
      if (val == null) return m;
      const out = fns[fn.toLowerCase()](val);
      return Number.isFinite(out) ? String(out) : m;
    });
    if (next === s) break;
    s = next;
  }
  return evalArith(s);
}

function unitNote(messages) {
  const t = lastUserText(messages);
  if (!t || t.length > 600) return "";
  const out = [];
  const tempRe = /(-?\d+(?:\.\d+)?)\s*°?\s*(c|celsius|f|fahrenheit|k|kelvin)\b(?:\s*(?:to|in|into|=)\s*°?\s*(c|celsius|f|fahrenheit|k|kelvin)\b)?/gi;
  let m;
  while ((m = tempRe.exec(t)) && out.length < 2) {
    if (!m[3]) continue;
    const v = parseFloat(m[1]), from = m[2][0].toLowerCase(), to = m[3][0].toLowerCase();
    if (from === to) continue;
    const c = from === "c" ? v : from === "f" ? (v - 32) * 5 / 9 : v - 273.15;
    const r = to === "c" ? c : to === "f" ? c * 9 / 5 + 32 : c + 273.15;
    out.push(`${v}°${from.toUpperCase()} = ${Math.round(r * 100) / 100}°${to.toUpperCase()}`);
  }
  const factors = {
    km: ["len", 1000], kilometer: ["len", 1000], kilometers: ["len", 1000], kilometre: ["len", 1000], kilometres: ["len", 1000],
    m: ["len", 1], meter: ["len", 1], meters: ["len", 1], metre: ["len", 1], metres: ["len", 1],
    cm: ["len", 0.01], mm: ["len", 0.001], mi: ["len", 1609.344], mile: ["len", 1609.344], miles: ["len", 1609.344],
    ft: ["len", 0.3048], foot: ["len", 0.3048], feet: ["len", 0.3048], in: ["len", 0.0254], inch: ["len", 0.0254], inches: ["len", 0.0254],
    kg: ["mass", 1], g: ["mass", 0.001], lb: ["mass", 0.45359237], lbs: ["mass", 0.45359237], pound: ["mass", 0.45359237], pounds: ["mass", 0.45359237], oz: ["mass", 0.0283495231],
    mph: ["spd", 1.609344], kmh: ["spd", 1], "km/h": ["spd", 1], kph: ["spd", 1],
    gb: ["data", 1024], mb: ["data", 1], tb: ["data", 1048576], kb: ["data", 1 / 1024]
  };
  const convRe = /(\d+(?:\.\d+)?)\s*(km\/h|kilomet(?:er|re)s?|met(?:er|re)s?|miles?|inches?|inch|feet|foot|pounds?|km|cm|mm|mi|ft|in|kg|lbs?|oz|mph|kmh|kph|tb|gb|mb|kb|m|g)\s+(?:to|in|into)\s+(km\/h|kilomet(?:er|re)s?|met(?:er|re)s?|miles?|inches?|inch|feet|foot|pounds?|km|cm|mm|mi|ft|in|kg|lbs?|oz|mph|kmh|kph|tb|gb|mb|kb|m|g)\b/gi;
  while ((m = convRe.exec(t)) && out.length < 3) {
    const v = parseFloat(m[1]), a = factors[m[2].toLowerCase()], b = factors[m[3].toLowerCase()];
    if (!a || !b || a[0] !== b[0] || m[2].toLowerCase() === m[3].toLowerCase()) continue;
    const r = (v * a[1]) / b[1];
    out.push(`${v} ${m[2]} = ${Math.round(r * 10000) / 10000} ${m[3]}`);
  }
  return out.length ? "Exact unit conversions (computed by Ezer v3): " + out.join("; ") + "." : "";
}

function dateNote(messages, now = new Date()) {
  const t = lastUserText(messages);
  if (!t || t.length > 600) return "";
  const dates = [...t.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)].slice(0, 2);
  if (!dates.length) return "";
  const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const parsed = dates.map(m => ({ s: m[0], d: new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) })).filter(x => !isNaN(x.d.getTime()));
  if (!parsed.length) return "";
  const notes = parsed.map(x => `${x.s} is a ${days[x.d.getUTCDay()]}`);
  if (parsed.length === 2) {
    const diff = Math.round((parsed[1].d - parsed[0].d) / 86400000);
    notes.push(`exact gap between ${parsed[0].s} and ${parsed[1].s} is ${Math.abs(diff)} day${Math.abs(diff) === 1 ? "" : "s"}`);
  } else {
    const todayUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const diff = Math.round((parsed[0].d - todayUtc) / 86400000);
    if (diff !== 0) notes.push(`${parsed[0].s} is ${Math.abs(diff)} day${Math.abs(diff) === 1 ? "" : "s"} ${diff > 0 ? "from today" : "ago"}`);
  }
  return "Exact calendar facts (computed by Ezer v3): " + notes.join("; ") + ".";
}

function calcNoteV3(messages) {
  const t = lastUserText(messages);
  if (t && t.length <= 600) {
    const m = t.match(/\b(?:sqrt|abs|round|floor|ceil|log10|log|ln|sin|cos|tan)\s*\([^()]+\)|\b\d{1,2}!/i);
    if (m) {
      const v = evalSciArith(m[0]);
      if (v != null) {
        const out = Number.isInteger(v) ? String(v) : String(Math.round(v * 1e8) / 1e8);
        return `Exact scientific calculator result (computed by Ezer v3): ${m[0]} = ${out}.`;
      }
    }
  }
  return calcNote(messages);
}

// Parses every fenced JS code block in a draft using vm.Script to catch real syntax bugs before answering.
function verifyDraftCode(draftText) {
  const issues = [];
  const re = /```(?:js|javascript)\s*\n([\s\S]*?)```/gi;
  let m, idx = 0;
  while ((m = re.exec(String(draftText || "")))) {
    idx++;
    const code = m[1];
    if (/^\s*(?:import|export)\s/m.test(code)) continue; // skip ESM snippets
    try { new vm.Script(code, { filename: "ezer-v3-block-" + idx }); }
    catch (e) { issues.push(`JavaScript block #${idx} has a SyntaxError: ${String(e.message).slice(0, 140)}`); }
  }
  return issues;
}

const V2_EXTRA = (now = new Date()) => [
  "Ezer v2 extras:",
  "- Today's date is " + now.toISOString().slice(0, 10) + " (UTC). Use it for anything about 'now', ages, deadlines and how long ago things were.",
  "- If sources or search results are provided, rely on them and say which part they support. If a question needs news or facts newer than you reliably know and no sources are given, say you may be out of date instead of guessing.",
  "- Lead with the answer, then the reasoning. Keep the answer as short as the question allows."
].join("\n");

const V3_EXTRA = (now = new Date()) => {
  const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  return [
    "Ezer v3 capabilities & quality bar:",
    `- Today is ${days[now.getUTCDay()]}, ${now.toISOString().slice(0, 10)} (UTC).`,
    "- Trust any exact calculator, unit conversion, or calendar facts computed by Ezer v3 below over mental arithmetic.",
    "- Lead with the direct answer, then clear structured reasoning. Zero filler openers ('Great question!', 'Sure!').",
    "- For code: deliver complete, runnable, edge-case-safe code with zero placeholders or syntax errors.",
    "- If sources or search results are provided, cite them accurately; if a question needs live info not provided, state that clearly instead of guessing."
  ].join("\n");
};

function injectIdentity(messages, version = 1, now = new Date()) {
  const list = Array.isArray(messages) ? messages.map(m => ({ ...m })) : [];
  const task = taskDirective(list);
  let base = FABLE_SYSTEM_DIRECTIVE;
  if (version === 3) {
    base = base.replace("Ezer v1, Ezer's own", "Ezer v3, Ezer's flagship").replace("Sam on Ezer v1", "Sam on Ezer v3") + "\n" + V3_EXTRA(now);
    const cn = calcNoteV3(list); if (cn) base += "\n" + cn;
    const un = unitNote(list); if (un) base += "\n" + un;
    const dn = dateNote(list, now); if (dn) base += "\n" + dn;
  } else if (version === 2) {
    base = base.replace("Ezer v1, Ezer's own", "Ezer v2, Ezer's own").replace("Sam on Ezer v1", "Sam on Ezer v2") + "\n" + V2_EXTRA(now);
    const cn = calcNote(list); if (cn) base += "\n" + cn;
  }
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
const PREFER_V3 = Object.freeze({
  fast: [/gemma-4/, /gpt-oss-20b/, /glm-5\.\d-flash/, /glm-4\.7-flash/, /llama-4-scout/, /llama-3\.1-8b-instruct-fast/],
  balanced: [/deepseek-v4-pro/, /gpt-oss-120b/, /llama-4-maverick/, /qwen3\.8-27b/, /glm-5\.3-flash/, /deepseek-v4\.1-flash/, /llama-4-scout/, /llama-3\.3-70b-instruct-fp8-fast/],
  coding: [/kimi-k2\.7-code/, /deepseek-v4-pro/, /glm-5\.3$/, /gpt-oss-120b/, /qwen2\.5-coder-32b/, /llama-4-maverick/],
  deep: [/deepseek-v4-pro/, /glm-5\.3$/, /kimi-k2\.6/, /gpt-oss-120b/, /llama-4-maverick/, /deepseek-r1-distill-qwen-32b/, /qwq-32b/]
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
  if (version === 3) {
    const v2 = poolFor(key, discovered, 2);
    const picked = [];
    for (const re of PREFER_V3[key] || PREFER_V3.balanced) { const hit = (discovered || []).find(id => re.test(id)); if (hit && !picked.includes(hit)) picked.push(hit); }
    const head = picked.length ? picked.slice(0, 4) : [...(CF_BACKENDS_V3[key] || CF_BACKENDS_V3.balanced)];
    return [...new Set([...head, ...v2])].slice(0, 8);
  }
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
              let finalTarget = target;
              const isCode = isCodingConversation(messages);
              const canRefine = (
                tierName === "deep"
                || (ver === 2 && tierName === "balanced" && isReasoningTask(messages))
                || (ver === 3 && tierName === "balanced" && (isReasoningTask(messages) || isCode))
              )
                && !hasVisionContent(messages)
                && !(target.source === "cloudflare" && allow.skipRefine)
                && !/^(off|0|false|no)$/i.test(String(env.EZER_V1_REFINE || ""))
                && worthRefining(messages);
              if (canRefine) {
                // draft first (not shown), then check it; on v3 also verify JS syntax via vm.Script & cross-check on Deep!
                onStatus?.(ver === 3
                  ? (tierName === "deep" ? "🧠 Ezer v3 Deep is drafting & cross-verifying…" : "🧠 Ezer v3 is drafting & verifying…")
                  : ver === 2 ? "🧠 Ezer v2 is drafting and double-checking…" : "🧠 Ezer v1 Deep is drafting and double-checking…");
                try {
                  const draft = await target.client.chat.completions.create({ ...body, stream: false, model: target.model, messages, max_tokens: Math.min(Number(body?.max_tokens) || 2500, 2500) }, cleanReqOpts);
                  const text = stripThinkTags(String(draft?.choices?.[0]?.message?.content || "")).trim();
                  if (target.source === "cloudflare") count(target.model, messages, text.length);
                  if (text) {
                    const codeIssues = ver === 3 ? verifyDraftCode(text) : [];
                    const refineMsg = codeIssues.length
                      ? `Ezer v3's static JS parser caught real syntax error(s) in your draft:\n- ${codeIssues.join("\n- ")}\nFix every syntax error and check facts, maths, logic, and edge cases. Reply with the corrected final answer only and do not mention this check.`
                      : REFINE_PROMPT;
                    sendMessages = [...messages, { role: "assistant", content: text }, { role: "user", content: refineMsg }];
                    // Ezer v3 Deep cross-model ensemble verification when a second distinct live specialist exists
                    if (ver === 3 && tierName === "deep") {
                      const peer = targets.find(t => t !== target && t.model !== target.model && !isDead(t.model));
                      if (peer) finalTarget = peer;
                    }
                  }
                } catch (e) { if (reqOpts?.signal?.aborted) throw e; }
              }
              const res = await finalTarget.client.chat.completions.create({ ...body, model: finalTarget.model, messages: sendMessages }, cleanReqOpts);
              if (body?.stream) {
                if (finalTarget.source === "cloudflare") addUsage(neuronsFor(finalTarget.model, roughTokens(sendMessages), 0));
                return wrapStream(res, n => { if (finalTarget.source === "cloudflare") addUsage(neuronsFor(finalTarget.model, 0, Math.ceil(n / 4))); });
              }
              if (res?.choices?.[0]?.message && typeof res.choices[0].message.content === "string") {
                res.choices[0].message.content = stripThinkTags(res.choices[0].message.content);
              }
              if (finalTarget.source === "cloudflare") count(finalTarget.model, sendMessages, String(res?.choices?.[0]?.message?.content || "").length);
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
                    const authErr = Object.assign(new Error(hint + (msg ? " [" + msg.slice(0, 120) + "]" : "")), { status, cloudflareAuth: true });
                    // A bare 403 on one model while others are still to try is usually that model being closed to this account (partner
                    // models such as deepseek-v4-pro): skip it and remember, instead of giving up before the model that works (gpt-oss-120b).
                    // A wrong token fails every model the same way, so if they all 403 the token message is what the user gets.
                    if (status === 403 && target !== targets[targets.length - 1]) { markDead(target.model, status); lastErr = authErr; continue; }
                    throw authErr;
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
  MODEL_IDS, versionOf, evalArith, evalSciArith, calcNote, calcNoteV3, unitNote, dateNote, verifyDraftCode, CF_BACKENDS_V2, PREFER_V2, CF_BACKENDS_V3, PREFER_V3,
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
