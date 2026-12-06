// Unified Offline & Local Ezer v1 engine:
//   1. Instant Exact Offline Maths, Conversions & Time Solver (< 1 ms, 100% accurate, zero hallucinations).
//   2. Built-in Browser AI running in a dedicated Web Worker (public/offline-worker.js) — 60fps UI, zero freezes,
//      auto-uses WebGPU when available or universal WASM on Safari/Firefox/phones, zero Ollama install needed.
//   3. Local Ollama (localhost:11434 via Desktop zero-CORS IPC bridge or direct fetch) — larger 8B-70B models.
(function () {
  var CFG_KEY = "ezer.ollama.v1";
  var CHAT_KEY = "ezer.offlineChat.v1";
  var DEFAULT_URL = "http://localhost:11434";
  var WORKER_URL = "/offline-worker.js?v=16";
  var OFFLINE_VERSION = 16;
  var SYSTEM_PROMPT = [
    "You are Sam, Ezer's helpful AI assistant running offline on Ezer v1.",
    "Answer exactly the question the user just asked, using the same names, dates and numbers they used. Do not answer a different question.",
    "Be accurate and direct, with no filler. For facts (who, when, where, how many) give the answer only if you are confident; otherwise reply \"I'm not sure. I'm a small offline model, so please check this once you're online.\" Never guess a name or a date.",
    "Keep answers concise."
  ].join("\n");
  var DETAILED_OLLAMA_PROMPT = [
    "You are Sam, Ezer's flagship offline AI running locally on Ezer v1 via Ollama.",
    "Give thorough, well-structured, genuinely helpful answers:",
    "- Start with a clear direct answer, then expand with helpful headings, bullet points, or concrete examples.",
    "- For coding questions: provide complete, runnable code in fenced code blocks with edge cases handled and a brief explanation.",
    "- For study, science, and maths: explain step by step clearly and double-check your work.",
    "- Never invent facts, quotes, or links. If you are unsure, say so honestly."
  ].join("\n");

  // Qwen2.5-0.5B is the default: far smarter & more coherent than SmolLM2-360M while still fast offline.
  var WEBGPU_MODELS = [
    { id: "onnx-community/Qwen2.5-0.5B-Instruct", label: "Ezer v1 Smart (0.5B · ~350 MB · recommended)" },
    { id: "onnx-community/Qwen2.5-1.5B-Instruct", label: "Ezer v1 Plus (1.5B · ~1.0 GB · smartest)" },
    { id: "HuggingFaceTB/SmolLM2-360M-Instruct", label: "Ezer v1 Mini (360M · ~230 MB · lighter)" },
    { id: "HuggingFaceTB/SmolLM2-135M-Instruct", label: "Ezer v1 Nano (135M · ~95 MB · ultra-fast)" }
  ];
  var IS_SAFARI = typeof navigator !== "undefined" && /^((?!chrome|android).)*safari/i.test(navigator.userAgent || "");
  var HAS_NATIVE_WEBGPU = typeof navigator !== "undefined" && !!navigator.gpu;
  var DEFAULT_MODEL_ID = (IS_SAFARI && !HAS_NATIVE_WEBGPU) ? "HuggingFaceTB/SmolLM2-360M-Instruct" : WEBGPU_MODELS[0].id;
  var FALLBACK_ORDER = [
    "onnx-community/Qwen2.5-1.5B-Instruct",
    "onnx-community/Qwen2.5-0.5B-Instruct",
    "HuggingFaceTB/SmolLM2-360M-Instruct",
    "HuggingFaceTB/SmolLM2-135M-Instruct"
  ];

  var worker = null;
  var workerBroken = false;
  var workerPending = new Map();
  var reqSeq = 0;
  var ollamaProbeCache = { at: 0, ok: false, models: [], base: DEFAULT_URL };

  function safeUrl(raw) {
    try {
      var u = new URL(String(raw || DEFAULT_URL).trim());
      if (u.protocol !== "http:" && u.protocol !== "https:") return DEFAULT_URL;
      var h = u.hostname.toLowerCase();
      if (h !== "localhost" && h !== "127.0.0.1" && h !== "::1" && h !== "[::1]") return DEFAULT_URL;
      return u.protocol + "//" + u.host;
    } catch (e) {
      return DEFAULT_URL;
    }
  }

  function validBuiltinId(id) {
    return WEBGPU_MODELS.some(function (m) { return m.id === id; }) ? id : DEFAULT_MODEL_ID;
  }

  function loadConfig() {
    var base = {
      engine: "auto",
      enabled: false,
      autoOffline: true,
      url: DEFAULT_URL,
      model: "",
      webgpuModel: DEFAULT_MODEL_ID,
      webgpuReady: false,
      webappOfflineAllowed: false,
      autoRedownload: true,
      bundleVersion: 0
    };
    try {
      var raw = JSON.parse(localStorage.getItem(CFG_KEY) || "null");
      if (raw && typeof raw === "object") {
        if (raw.engine === "auto" || raw.engine === "hybrid" || raw.engine === "webgpu" || raw.engine === "ollama") base.engine = raw.engine;
        base.enabled = !!raw.enabled;
        base.autoOffline = raw.autoOffline !== false;
        base.url = safeUrl(raw.url || DEFAULT_URL);
        base.model = String(raw.model || "").trim();
        var prevId = String(raw.webgpuModel || "").trim();
        base.webgpuModel = validBuiltinId(prevId);
        base.webgpuReady = !!raw.webgpuReady && prevId === base.webgpuModel;
        base.webappOfflineAllowed = !!raw.webappOfflineAllowed;
        base.autoRedownload = raw.autoRedownload !== false;
        base.bundleVersion = Number(raw.bundleVersion || 0);
      }
    } catch (e) {}
    return base;
  }

  function saveConfig(patch) {
    var next = Object.assign(loadConfig(), patch || {});
    next.url = safeUrl(next.url);
    next.model = String(next.model || "").trim();
    next.webgpuModel = validBuiltinId(next.webgpuModel);
    try { localStorage.setItem(CFG_KEY, JSON.stringify(next)); } catch (e) {}
    return next;
  }

  function hasDesktopBridge() {
    return !!(window.ezerDesktop && window.ezerDesktop.ollama && typeof window.ezerDesktop.ollama.tags === "function");
  }

  function hasBuiltinAI() {
    return typeof WebAssembly === "object";
  }

  function hasWebGPU() {
    return hasBuiltinAI();
  }

  function pickBestModel(models, preferred) {
    var names = (models || []).map(function (m) { return typeof m === "string" ? m : String(m.name || ""); }).filter(Boolean);
    if (!names.length) return "";
    if (preferred && names.indexOf(preferred) >= 0) return preferred;
    var order = [/^ezer-v1/i, /^qwen3/i, /^qwen2\.5/i, /^llama3\.3/i, /^llama3\.2/i, /^gemma3/i, /^deepseek-r1/i, /^mistral/i];
    for (var i = 0; i < order.length; i++) {
      var hit = names.find(function (n) { return order[i].test(n); });
      if (hit) return hit;
    }
    return names[0];
  }

  function pickBestOllamaForTask(models, messages, preferred) {
    var names = (models || []).map(function (m) { return typeof m === "string" ? m : String(m.name || ""); }).filter(Boolean);
    if (!names.length) return preferred || "";
    var last = (messages || []).filter(function (m) { return m && m.role === "user"; }).slice(-1)[0];
    var t = String((last && last.content) || "");
    if (/```|\b(code|function|javascript|typescript|python|html|css|sql|react|debug|script|regex|algorithm)\b/i.test(t)) {
      var coder = names.find(function (n) { return /coder|codellama|starcoder|deepseek-coder/i.test(n); });
      if (coder) return coder;
    }
    if (/\b(prove|proof|logic|puzzle|riddle|step by step|derivative|integral|equation|compare|analyse|analyze|essay|in detail)\b/i.test(t)) {
      var reasoner = names.find(function (n) { return /deepseek-r1|qwq|qwen3|llama3\.3|gemma3/i.test(n); });
      if (reasoner) return reasoner;
    }
    return pickBestModel(names, preferred);
  }

  function createThinkStripper() {
    var inThink = false;
    var carry = "";
    return {
      push: function (chunk) {
        var s = carry + String(chunk || "");
        carry = "";
        var out = "";
        while (s.length) {
          if (inThink) {
            var end = s.indexOf("</think>");
            if (end < 0) { carry = s.length > 8 ? s.slice(-8) : s; break; }
            s = s.slice(end + 8);
            inThink = false;
          } else {
            var start = s.indexOf("<think>");
            if (start < 0) {
              var lt = s.lastIndexOf("<");
              if (lt >= 0 && lt >= s.length - 7) { out += s.slice(0, lt); carry = s.slice(lt); }
              else out += s;
              break;
            }
            out += s.slice(0, start);
            s = s.slice(start + 7);
            inThink = true;
          }
        }
        return out;
      },
      flush: function () {
        if (inThink) { carry = ""; return ""; }
        var rest = carry; carry = ""; return rest;
      }
    };
  }

  // ---- Instant Exact Offline Maths, Unit Conversions & Date/Time Solver (< 1 ms, zero eval!) ----
  function fmtNum(n) {
    if (!isFinite(n)) return String(n);
    if (Math.abs(n) >= 1e15 || (Math.abs(n) > 0 && Math.abs(n) < 1e-6)) return n.toPrecision(8).replace(/\.?0+e/, "e");
    var r = Math.round(n * 1e10) / 1e10;
    return Number.isInteger(r) ? r.toLocaleString("en-GB") : String(r);
  }

  function evalMathExpr(raw) {
    // Recursive-descent safe arithmetic parser: +, -, *, /, ^, %, parentheses, unary minus, sqrt/abs/sin/cos/tan/log/ln, pi/e
    var tokens = [];
    var s = String(raw || "").trim();
    var i = 0;
    while (i < s.length) {
      var ch = s[i];
      if (/\s|,/.test(ch)) { i++; continue; }
      if (/\d|\./.test(ch)) {
        var start = i;
        while (i < s.length && /[\d.]/.test(s[i])) i++;
        var num = Number(s.slice(start, i));
        if (!isFinite(num)) return null;
        tokens.push({ t: "n", v: num });
        continue;
      }
      if (/[a-z]/i.test(ch)) {
        var wStart = i;
        while (i < s.length && /[a-z]/i.test(s[i])) i++;
        var w = s.slice(wStart, i).toLowerCase();
        if (w === "pi") tokens.push({ t: "n", v: Math.PI });
        else if (w === "e") tokens.push({ t: "n", v: Math.E });
        else if (["sqrt", "abs", "sin", "cos", "tan", "log", "ln", "round", "floor", "ceil"].indexOf(w) >= 0) tokens.push({ t: "fn", v: w });
        else return null;
        continue;
      }
      if ("+-*/^()%".indexOf(ch) >= 0) {
        if (ch === "*" && s[i + 1] === "*") { tokens.push({ t: "op", v: "^" }); i += 2; continue; }
        tokens.push({ t: "op", v: ch });
        i++;
        continue;
      }
      return null;
    }
    if (!tokens.length) return null;
    var pos = 0;
    function peek() { return tokens[pos]; }
    function take() { return tokens[pos++]; }
    function parseAdd() {
      var left = parseMul();
      while (peek() && peek().t === "op" && (peek().v === "+" || peek().v === "-")) {
        var op = take().v;
        var right = parseMul();
        left = op === "+" ? left + right : left - right;
      }
      return left;
    }
    function parseMul() {
      var left = parsePow();
      while (peek() && peek().t === "op" && (peek().v === "*" || peek().v === "/" || peek().v === "%")) {
        var op = take().v;
        var right = parsePow();
        if (op === "*") left *= right;
        else if (op === "/") left /= right;
        else left %= right;
      }
      return left;
    }
    function parsePow() {
      var base = parseUnary();
      if (peek() && peek().t === "op" && peek().v === "^") {
        take();
        var exp = parsePow();
        return Math.pow(base, exp);
      }
      return base;
    }
    function parseUnary() {
      if (peek() && peek().t === "op" && (peek().v === "-" || peek().v === "+")) {
        var op = take().v;
        var v = parseUnary();
        return op === "-" ? -v : v;
      }
      return parsePrimary();
    }
    function parsePrimary() {
      var tk = peek();
      if (!tk) throw new Error("eof");
      if (tk.t === "n") { take(); return tk.v; }
      if (tk.t === "fn") {
        var fn = take().v;
        var arg = (peek() && peek().t === "op" && peek().v === "(") ? parsePrimary() : parseUnary();
        if (fn === "sqrt") return Math.sqrt(arg);
        if (fn === "abs") return Math.abs(arg);
        if (fn === "sin") return Math.sin(arg);
        if (fn === "cos") return Math.cos(arg);
        if (fn === "tan") return Math.tan(arg);
        if (fn === "log") return Math.log10(arg);
        if (fn === "ln") return Math.log(arg);
        if (fn === "round") return Math.round(arg);
        if (fn === "floor") return Math.floor(arg);
        if (fn === "ceil") return Math.ceil(arg);
      }
      if (tk.t === "op" && tk.v === "(") {
        take();
        var val = parseAdd();
        if (!peek() || peek().t !== "op" || peek().v !== ")") throw new Error("paren");
        take();
        return val;
      }
      throw new Error("unexpected");
    }
    try {
      var res = parseAdd();
      if (pos !== tokens.length || typeof res !== "number" || !isFinite(res)) return null;
      return res;
    } catch (e) {
      return null;
    }
  }

  // Small models get confused by old turns. A self-contained question is sent alone; only follow-ups
  // ("and why?", "what about him", very short messages) carry the last exchange for context.
  function trimContext(history) {
    var h = Array.isArray(history) ? history : [];
    var last = h[h.length - 1];
    if (!last) return h;
    var t = String(last.content || "").trim(), words = t.split(/\s+/).length;
    var followUp = words < 5 || /^(and|but|so|then|also|why|how come|what about|what else|how about|tell me more|more|explain that|continue|go on|can you (also|explain|expand))\b/i.test(t) || /\b(it|that|this|they|them|he|she|his|her|those|these)\b/i.test(t) && words < 9;
    return followUp ? h.slice(-4) : [last];
  }

  // ---- Exact offline facts: instant, zero hallucination (small models are unreliable at trivia) ----
  var WORLD_CUP = { 1930: ["Uruguay", "Uruguay", "Argentina"], 1934: ["Italy", "Italy", "Czechoslovakia"], 1938: ["France", "Italy", "Hungary"], 1950: ["Brazil", "Uruguay", "Brazil"], 1954: ["Switzerland", "West Germany", "Hungary"], 1958: ["Sweden", "Brazil", "Sweden"], 1962: ["Chile", "Brazil", "Czechoslovakia"], 1966: ["England", "England", "West Germany"], 1970: ["Mexico", "Brazil", "Italy"], 1974: ["West Germany", "West Germany", "Netherlands"], 1978: ["Argentina", "Argentina", "Netherlands"], 1982: ["Spain", "Italy", "West Germany"], 1986: ["Mexico", "Argentina", "West Germany"], 1990: ["Italy", "West Germany", "Argentina"], 1994: ["USA", "Brazil", "Italy"], 1998: ["France", "France", "Brazil"], 2002: ["South Korea/Japan", "Brazil", "Germany"], 2006: ["Germany", "Italy", "France"], 2010: ["South Africa", "Spain", "Netherlands"], 2014: ["Brazil", "Germany", "Argentina"], 2018: ["Russia", "France", "Croatia"], 2022: ["Qatar", "Argentina", "France"] };
  var CAPITALS = { "afghanistan": "Kabul", "argentina": "Buenos Aires", "australia": "Canberra", "austria": "Vienna", "belgium": "Brussels", "brazil": "Brasília", "canada": "Ottawa", "chile": "Santiago", "china": "Beijing", "colombia": "Bogotá", "croatia": "Zagreb", "cuba": "Havana", "czech republic": "Prague", "denmark": "Copenhagen", "egypt": "Cairo", "ethiopia": "Addis Ababa", "finland": "Helsinki", "france": "Paris", "germany": "Berlin", "ghana": "Accra", "greece": "Athens", "hungary": "Budapest", "iceland": "Reykjavík", "india": "New Delhi", "indonesia": "Jakarta", "iran": "Tehran", "iraq": "Baghdad", "ireland": "Dublin", "israel": "Jerusalem", "italy": "Rome", "jamaica": "Kingston", "japan": "Tokyo", "kenya": "Nairobi", "malaysia": "Kuala Lumpur", "mexico": "Mexico City", "morocco": "Rabat", "nepal": "Kathmandu", "netherlands": "Amsterdam", "new zealand": "Wellington", "nigeria": "Abuja", "norway": "Oslo", "pakistan": "Islamabad", "peru": "Lima", "philippines": "Manila", "poland": "Warsaw", "portugal": "Lisbon", "romania": "Bucharest", "russia": "Moscow", "saudi arabia": "Riyadh", "scotland": "Edinburgh", "singapore": "Singapore", "south africa": "Pretoria (executive), Cape Town (legislative), Bloemfontein (judicial)", "south korea": "Seoul", "spain": "Madrid", "sweden": "Stockholm", "switzerland": "Bern", "thailand": "Bangkok", "turkey": "Ankara", "ukraine": "Kyiv", "united kingdom": "London", "uk": "London", "england": "London", "wales": "Cardiff", "northern ireland": "Belfast", "united states": "Washington, D.C.", "usa": "Washington, D.C.", "us": "Washington, D.C.", "america": "Washington, D.C.", "venezuela": "Caracas", "vietnam": "Hanoi" };
  // Six Nations (men's) champions 2000-2025; "*" = Grand Slam.
  var SIX_NATIONS = { 2000: "England", 2001: "England", 2002: "France*", 2003: "England*", 2004: "France*", 2005: "Wales*", 2006: "France", 2007: "France", 2008: "Wales*", 2009: "Ireland*", 2010: "France*", 2011: "England", 2012: "Wales*", 2013: "Wales", 2014: "Ireland", 2015: "Ireland", 2016: "England*", 2017: "England", 2018: "Ireland*", 2019: "Wales*", 2020: "England", 2021: "Wales", 2022: "France*", 2023: "Ireland*", 2024: "Ireland", 2025: "France" };
  function factLookup(raw) {
    var q = String(raw || "").trim().replace(/[?!.]+$/, "");
    if (!q || q.length > 120) return null;
    if (/\b(six|6)\s*nations\b/i.test(q) && !/\b(women|womens|women's|u20|under)\b/i.test(q)) {
      var sy = q.match(/\b(20[0-2]\d)\b/);
      if (sy && SIX_NATIONS[sy[1]]) {
        var w = SIX_NATIONS[sy[1]], gs = w.slice(-1) === "*";
        return { text: "**" + w.replace("*", "") + "** won the " + sy[1] + " Six Nations" + (gs ? " (with a Grand Slam)" : "") + ".", model: "Offline Quick Facts" };
      }
    }
    var m = q.match(/\b(?:who\s+(?:won|was\s+the\s+winner\s+of)|winner\s+of|who\s+lifted)\b.*?\b(19[3-9]\d|20[0-2]\d)\b.*?\bworld\s*cup\b|\b(19[3-9]\d|20[0-2]\d)\b.*?\bworld\s*cup\b.*?\b(?:winner|champion|won)/i)
      || q.match(/\bworld\s*cup\b.*?\b(19[3-9]\d|20[0-2]\d)\b.*?\b(?:winner|champion|won)/i);
    if (m && !/\b(rugby|cricket|women|womens|women's|t20|netball|hockey)\b/i.test(q)) {
      var yr = m[1] || m[2], r = WORLD_CUP[yr];
      if (r) return { text: "**" + r[1] + "** won the " + yr + " FIFA World Cup (hosted by " + r[0] + "; runners-up or finalist: " + r[2] + ").", model: "Offline Quick Facts" };
      if (Number(yr) <= 2022) return { text: "There was no men's FIFA World Cup in " + yr + ". Tournaments were held in 1930, 1934, 1938, then every four years from 1950.", model: "Offline Quick Facts" };
    }
    var c = q.match(/\bcapital\s+(?:city\s+)?of\s+(?:the\s+)?([a-z .'-]+)$/i) || q.match(/^([a-z .'-]+?)(?:'s)?\s+capital(?:\s+city)?$/i);
    if (c) { var k = c[1].trim().toLowerCase(); if (CAPITALS[k]) return { text: "The capital of " + c[1].trim().replace(/\b\w/g, function (x) { return x.toUpperCase(); }) + " is **" + CAPITALS[k] + "**.", model: "Offline Quick Facts" }; }
    return null;
  }


  // ---- Essay builder: plan -> write each paragraph with a tightly focused prompt -> assemble ----
  var ESSAY_SYSTEM = "You are an expert academic writer. Write polished, sophisticated British English prose: precise vocabulary, varied sentence length, and logical linking words (moreover, consequently, nevertheless, by contrast). Never invent statistics, quotes, dates, names or sources; stay general where unsure. Output only the requested paragraph as plain prose with no heading, no bullet points and no preamble.";
  function planEssay(text) {
    var t = String(text || "").trim();
    if (t.length > 400) return null;
    var m = t.match(/\b(?:write|draft|compose|create|give me|make|produce)\b\s*(?:me\s*)?(?:a|an|the|some)?\s*(?:(\d{2,4})[\s-]*words?\s+)?(?:(?:detailed|long|short|good|great|sophisticated|well[- ]written|full|formal|academic|persuasive|argumentative|discursive|analytical|balanced)\s+)*(essay|report|speech|article)\s*(?:of\s+(?:about\s+)?(\d{2,4})\s*words\s+)?(?:on|about|regarding|discussing|explaining|for)\s+(.{3,200})$/i);
    if (!m) return null;
    var topic = m[4].replace(/[.?!]+$/, "").replace(/\s+(?:in|of|with)\s+(?:about\s+)?\d{2,4}\s*words?$/i, "").trim();
    var words = +(m[1] || m[3] || (t.match(/\b(\d{2,4})\s*words?\b/i) || [])[1] || 0) || 450;
    var kind = m[2].toLowerCase();
    var arguing = /\b(should|ought|whether|is it|are they|good or bad|for and against|advantages|disadvantages|pros|cons|agree|justified|worth)\b/i.test(topic) || /\b(persuasive|argumentative|discursive|balanced)\b/i.test(t);
    var body = Math.max(2, Math.min(5, Math.round(words / 130)));
    var angles = arguing
      ? ["the strongest argument in favour, with a concrete example", "a second argument in favour that adds a different dimension", "the strongest argument against, treated fairly", "a rebuttal that weighs the opposing view and reaches a balanced judgement", "the wider long-term implications"]
      : ["the background and the key causes or origins", "the main effects and why they matter", "different perspectives, with a concrete example", "the challenges, limits or counter-arguments", "how the issue is likely to develop"];
    return { topic: topic, kind: kind, words: words, body: body, angles: angles.slice(0, body), arguing: arguing };
  }
  async function streamEssay(opts, plan, target) {
    var tiny = /135M|360M/i.test(target || "");
    var perPara = Math.max(110, Math.min(tiny ? 170 : 260, Math.round(plan.words / (plan.body + 2) * 1.55)));
    var steps = [{ h: "", p: "Write the introduction of a formal " + plan.kind + " on: \"" + plan.topic + "\". Open with a thought-provoking hook, give brief context, and finish with a clear thesis sentence that previews the " + plan.body + " main points. 4 to 5 sentences." }];
    plan.angles.forEach(function (a, i) {
      steps.push({ h: "", p: "Write body paragraph " + (i + 1) + " of " + plan.body + " of a formal " + plan.kind + " on: \"" + plan.topic + "\". Focus on " + a + ". Use the structure: clear topic sentence, supporting evidence or example, analysis explaining why it matters, and a sentence linking back to the thesis. 5 to 6 sentences." });
    });
    steps.push({ h: "", p: "Write the conclusion of a formal " + plan.kind + " on: \"" + plan.topic + "\". Restate the thesis in fresh words, synthesise the main points without repeating them, and end with a memorable closing thought. 4 sentences." });
    var title = plan.topic.charAt(0).toUpperCase() + plan.topic.slice(1);
    var full = "## " + title + "\n\n", model = "", last = "";
    if (opts.onDelta) opts.onDelta("## " + title + "\n\n", full);
    for (var i = 0; i < steps.length; i++) {
      var ctx = last ? "\n\nThe previous paragraph ended: \"" + last.slice(-220) + "\" Continue smoothly from it without repeating it." : "";
      var piece = "";
      var r = await streamWebGPU(Object.assign({}, opts, {
        essayStep: true, rawMessages: true, system: ESSAY_SYSTEM, maxTokens: perPara,
        messages: [{ role: "user", content: steps[i].p + ctx }],
        onProgress: opts.onProgress,
        onDelta: function (d) { piece += d; if (opts.onDelta) opts.onDelta(d, full + piece); }
      }));
      piece = String(r.text || piece).trim().replace(/^(?:introduction|conclusion|body paragraph \d+)\s*[:\-]\s*/i, "");
      full += piece + "\n\n"; last = piece; model = r.model;
      if (opts.onDelta) opts.onDelta("\n\n", full);
    }
    full = full.trim() + "\n\n*Drafted offline by a small on-device model in " + steps.length + " focused sections. Check facts and names before submitting; tap Double-check with Ezer v1 when online for a stronger version.*";
    return { text: full, model: "Offline Essay Builder · " + model, engine: "webgpu" };
  }

  function taskSystemPrompt(lastText) {
    var t = String(lastText || "");
    if (/```|\b(code|function|javascript|python|html|css|sql|bug|error|script|regex)\b/i.test(t)) {
      return SYSTEM_PROMPT + "\nGive complete, working code inside a fenced code block and a short explanation.";
    }
    if (/\b(explain|study|revise|homework|define|what is|why does|how does)\b/i.test(t)) {
      return SYSTEM_PROMPT + "\nStart with a clear 1-sentence answer, then give a short example or 3 bullet points.";
    }
    return SYSTEM_PROMPT;
  }

  function tryInstantOfflineTool(rawText) {
    var q = String(rawText || "").trim();
    if (!q) return null;

    // Word & character count
    var wcM = q.match(/^word\s*count\s*[:\-]\s*([\s\S]+)$/i);
    if (wcM) {
      var body = wcM[1].trim();
      var words = body ? body.split(/\s+/).length : 0;
      var chars = body.length;
      var sents = body ? body.split(/[.!?]+/).filter(Boolean).length : 0;
      return { text: "**" + words.toLocaleString("en-GB") + " words** · " + chars.toLocaleString("en-GB") + " characters · " + sents + " sentence" + (sents === 1 ? "" : "s"), model: "Instant Offline Tool" };
    }

    if (q.length > 160) return null;

    var EF = typeof window !== "undefined" ? window.EzerFacts : null;
    var fixedQ = EF && EF.fix ? EF.fix(q) : q;
    var fact = factLookup(q) || (fixedQ !== q ? factLookup(fixedQ) : null) || (EF ? EF.lookup(q) : null);
    if (fact) return fact;

    // Date & time
    if (/^(what('?s| is) the )?(current )?(time|date|day)(\s+today|\s+now|\s+is it)?\??$/i.test(q)) {
      var now = new Date();
      return {
        text: "It's **" + now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) + "** on **" + now.toLocaleDateString([], { weekday: "long", year: "numeric", month: "long", day: "numeric" }) + "** (your device clock).",
        model: "Instant Offline Tool"
      };
    }

    // Days until YYYY-MM-DD
    var untilM = q.match(/^days?\s+(?:until|till|to)\s+(\d{4}-\d{2}-\d{2})\??$/i);
    if (untilM) {
      var target = new Date(untilM[1] + "T00:00:00");
      if (!isNaN(target.getTime())) {
        var today = new Date(); today.setHours(0, 0, 0, 0);
        var diff = Math.round((target - today) / 86400000);
        return { text: diff >= 0 ? ("**" + diff + " day" + (diff === 1 ? "" : "s") + "** until " + untilM[1] + ".") : (untilM[1] + " was **" + Math.abs(diff) + " day" + (diff === -1 ? "" : "s") + " ago**."), model: "Instant Offline Tool" };
      }
    }

    // Coin flip / dice roll / random number
    if (/^(flip a coin|coin flip|heads or tails)\??$/i.test(q)) {
      return { text: "🪙 **" + (Math.random() < 0.5 ? "Heads" : "Tails") + "**", model: "Instant Offline Tool" };
    }
    var diceM = q.match(/^roll\s+(\d{1,2})?d(\d{1,4})\??$/i);
    if (diceM) {
      var cnt = Math.min(20, Math.max(1, Number(diceM[1] || 1))), sides = Math.max(2, Number(diceM[2]));
      var rolls = []; for (var ri = 0; ri < cnt; ri++) rolls.push(1 + Math.floor(Math.random() * sides));
      var sum = rolls.reduce(function (a, b) { return a + b; }, 0);
      return { text: "🎲 Rolled **" + cnt + "d" + sides + "**: " + (cnt > 1 ? rolls.join(" + ") + " = **" + sum + "**" : "**" + sum + "**"), model: "Instant Offline Tool" };
    }
    var randM = q.match(/^(?:pick a |give me a )?random number(?:\s+(?:between|from))?\s+(-?\d+)\s+(?:to|and|-)\s+(-?\d+)\??$/i);
    if (randM) {
      var lo = Math.min(Number(randM[1]), Number(randM[2])), hi = Math.max(Number(randM[1]), Number(randM[2]));
      return { text: "🎲 **" + (lo + Math.floor(Math.random() * (hi - lo + 1))) + "** (between " + lo + " and " + hi + ")", model: "Instant Offline Tool" };
    }

    // Strong offline password generator
    var pwM = q.match(/^(?:generate|make|create)?\s*(?:a\s+)?(?:(\d{1,2})\s*(?:char|character)s?\s+)?(?:strong\s+)?password\??$/i);
    if (pwM) {
      var len = Math.min(48, Math.max(10, Number(pwM[1] || 16)));
      var alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*?";
      var bytes = new Uint8Array(len);
      if (typeof crypto !== "undefined" && crypto.getRandomValues) crypto.getRandomValues(bytes);
      else for (var bi = 0; bi < len; bi++) bytes[bi] = Math.floor(Math.random() * 256);
      var pw = ""; for (var pi = 0; pi < len; pi++) pw += alphabet[bytes[pi] % alphabet.length];
      return { text: "Generated locally on your device (never sent anywhere):\n\n`" + pw + "`", model: "Instant Offline Tool" };
    }

    // Binary / Hex conversions
    var binM = q.match(/^(?:convert\s+)?(\d+)\s+(?:to|in)\s+(binary|hex|hexadecimal)\??$/i);
    if (binM) {
      var bv = Number(binM[1]);
      if (Number.isSafeInteger(bv)) {
        var isHex = /^hex/i.test(binM[2]);
        return { text: bv + " in " + (isHex ? "hexadecimal" : "binary") + " = **`" + (isHex ? "0x" + bv.toString(16).toUpperCase() : bv.toString(2)) + "`**", model: "Instant Offline Converter" };
      }
    }

    // Prime checker & factors
    var primeM = q.match(/^is\s+(\d{1,9})\s+(?:a\s+)?prime(?:\s+number)?\??$/i);
    if (primeM) {
      var pn = Number(primeM[1]);
      if (pn < 2) return { text: "**" + pn + "** is not prime.", model: "Instant Offline Maths" };
      var div = 0; for (var d = 2; d * d <= pn; d++) { if (pn % d === 0) { div = d; break; } }
      return { text: div ? ("**" + pn + "** is **not prime** (" + div + " × " + (pn / div) + " = " + pn + ").") : ("Yes — **" + pn + "** is a **prime number**."), model: "Instant Offline Maths" };
    }

    // Factorial: "7!" or "factorial of 7"
    var facM = q.match(/^(?:what(?:'?s| is)\s+)?(?:factorial\s+of\s+(\d{1,2})|(\d{1,2})!)\??$/i);
    if (facM) {
      var fn = Number(facM[1] || facM[2]);
      if (fn <= 20) {
        var fRes = 1; for (var fi = 2; fi <= fn; fi++) fRes *= fi;
        return { text: fn + "! = **" + fmtNum(fRes) + "**", model: "Instant Offline Maths" };
      }
    }

    // Percentages: "25% of 480", "increase 200 by 15%", "decrease 200 by 15%"
    var pctM = q.match(/^(?:what(?:'?s| is)\s+)?(\d+(?:\.\d+)?)\s*%\s*of\s*(\d+(?:\.\d+)?)\??$/i);
    if (pctM) {
      var pVal = (Number(pctM[1]) / 100) * Number(pctM[2]);
      return { text: pctM[1] + "% of " + pctM[2] + " = **" + fmtNum(pVal) + "**", model: "Instant Offline Maths" };
    }
    var incM = q.match(/^(increase|decrease)\s+(\d+(?:\.\d+)?)\s+by\s+(\d+(?:\.\d+)?)\s*%\??$/i);
    if (incM) {
      var baseV = Number(incM[2]), pctV = Number(incM[3]), sign = /^inc/i.test(incM[1]) ? 1 : -1;
      var finalV = baseV * (1 + sign * pctV / 100);
      return { text: incM[1] + " " + baseV + " by " + pctV + "% = **" + fmtNum(finalV) + "**", model: "Instant Offline Maths" };
    }

    // Expanded unit conversions
    var uM = q.match(/^(?:convert\s+)?(-?\d+(?:\.\d+)?)\s*(mm|cm|m|meters?|metres?|km|kilomet(?:er|re)s?|in|inches?|ft|feet|mi|miles?|g|grams?|kg|kilograms?|oz|lb|lbs|pounds?|ml|l|liters?|litres?|c|celsius|f|fahrenheit|k|kelvin|mph|kmh|kph|mb|gb|tb|kb)\s+(?:to|in)\s+(mm|cm|m|meters?|metres?|km|kilomet(?:er|re)s?|in|inches?|ft|feet|mi|miles?|g|grams?|kg|kilograms?|oz|lb|lbs|pounds?|ml|l|liters?|litres?|c|celsius|f|fahrenheit|k|kelvin|mph|kmh|kph|mb|gb|tb|kb)\??$/i);
    if (uM) {
      var v = Number(uM[1]), u1 = uM[2].toLowerCase(), u2 = uM[3].toLowerCase();
      var norm = function (u) {
        if (u === "meters" || u === "meter" || u === "metres" || u === "metre") return "m";
        if (/^kilomet/.test(u)) return "km";
        if (/^inch/.test(u)) return "in";
        if (u === "feet") return "ft";
        if (/^mile/.test(u)) return "mi";
        if (/^gram/.test(u)) return "g";
        if (/^kilog/.test(u)) return "kg";
        if (u === "lbs" || /^pound/.test(u)) return "lb";
        if (/^lit/.test(u)) return "l";
        if (u === "celsius") return "c";
        if (u === "fahrenheit") return "f";
        if (u === "kelvin") return "k";
        if (u === "kph") return "kmh";
        return u;
      };
      var a1 = norm(u1), a2 = norm(u2);
      var LEN = { mm: 0.001, cm: 0.01, m: 1, km: 1000, in: 0.0254, ft: 0.3048, mi: 1609.344 };
      var MASS = { g: 1, kg: 1000, oz: 28.349523, lb: 453.59237 };
      var VOL = { ml: 1, l: 1000 };
      var DATA = { kb: 1, mb: 1024, gb: 1048576, tb: 1073741824 };
      var SPD = { mph: 1.609344, kmh: 1 };
      var out = null;
      if (LEN[a1] && LEN[a2]) out = (v * LEN[a1]) / LEN[a2];
      else if (MASS[a1] && MASS[a2]) out = (v * MASS[a1]) / MASS[a2];
      else if (VOL[a1] && VOL[a2]) out = (v * VOL[a1]) / VOL[a2];
      else if (DATA[a1] && DATA[a2]) out = (v * DATA[a1]) / DATA[a2];
      else if (SPD[a1] && SPD[a2]) out = (v * SPD[a1]) / SPD[a2];
      else if (a1 === "c" && a2 === "f") out = (v * 9) / 5 + 32;
      else if (a1 === "f" && a2 === "c") out = ((v - 32) * 5) / 9;
      else if (a1 === "c" && a2 === "k") out = v + 273.15;
      else if (a1 === "k" && a2 === "c") out = v - 273.15;
      else if (a1 === "f" && a2 === "k") out = ((v - 32) * 5) / 9 + 273.15;
      else if (a1 === "k" && a2 === "f") out = ((v - 273.15) * 9) / 5 + 32;
      if (out !== null) return { text: fmtNum(v) + " " + uM[2] + " = **" + fmtNum(Math.round(out * 10000) / 10000) + " " + uM[3] + "**", model: "Instant Offline Converter" };
    }

    // Natural-language & symbolic maths: "5 to the power of 5", "cube root of 27", "square root of 144", "what is 12 * 8 + 4"
    var expr = q
      .replace(/^(?:what(?:'?s| is)|calculate|compute|solve|evaluate)\s+/i, "")
      .replace(/\?+$/, "")
      .replace(/\bto the power of\b/gi, "^")
      .replace(/\braised to(?: the power of)?\b/gi, "^")
      .replace(/\bsquared\b/gi, "^2")
      .replace(/\bcubed\b/gi, "^3")
      .replace(/\bcube root of\s+(\d+(?:\.\d+)?)/gi, "($1^(1/3))")
      .replace(/\bsquare root of\s+/gi, "sqrt ")
      .replace(/\btimes\b|\bmultiplied by\b|×/gi, "*")
      .replace(/\bdivided by\b|\bover\b|÷/gi, "/")
      .replace(/\bplus\b/gi, "+")
      .replace(/\bminus\b/gi, "-")
      .replace(/\b(\d+(?:\.\d+)?)\s*x\s*(\d+(?:\.\d+)?)\b/gi, "$1*$2")
      .trim();

    if (/[\d]/.test(expr) && /[+\-*/^%]|sqrt|sin|cos|tan|log|ln/.test(expr)) {
      var ans = evalMathExpr(expr);
      if (ans !== null) {
        return { text: expr.replace(/\*/g, " × ").replace(/\^/g, "^") + " = **" + fmtNum(ans) + "**", model: "Instant Offline Maths" };
      }
    }
    return null;
  }

  // ---- Web Worker bridge (off-main-thread inference for 60fps UI) ----
  function getWorker() {
    if (workerBroken || typeof Worker !== "function") return null;
    if (worker) return worker;
    try {
      worker = new Worker(WORKER_URL, { type: "module" });
      worker.onmessage = function (e) {
        var d = e.data || {};
        var p = workerPending.get(d.id);
        if (!p) return;
        if (d.type === "progress") {
          if (p.onProgress) p.onProgress({ progress: d.progress, text: d.text });
        } else if (d.type === "ready") {
          if (p.mode === "load") { workerPending.delete(d.id); p.resolve({ ok: true, model: d.model, device: d.device }); }
        } else if (d.type === "delta") {
          if (p.onDelta) p.onDelta(d.delta);
        } else if (d.type === "done") {
          workerPending.delete(d.id);
          p.resolve({ text: d.text || "", aborted: !!d.aborted, device: d.device, tokPerSec: d.tokPerSec || null });
        } else if (d.type === "error") {
          workerPending.delete(d.id);
          p.reject(new Error(d.error || "Offline AI error."));
        }
      };
      worker.onerror = function () {
        workerBroken = true;
        worker = null;
        workerPending.forEach(function (p) { p.reject(new Error("Worker failed to start.")); });
        workerPending.clear();
      };
      return worker;
    } catch (e) {
      workerBroken = true;
      return null;
    }
  }

  function resetWorker() {
    if (worker) { try { worker.terminate(); } catch (e) {} worker = null; }
    workerPending.clear();
  }

  function isWasmMemoryErr(err) {
    var msg = String((err && err.message) || err || "").trim();
    return /^\d{6,12}$/.test(msg) || /WASM_OOM|Aborted\(|Out of memory|OOM|WebAssembly\.Memory|allocation failed|sASSERTIONS|bad_alloc/i.test(msg);
  }

  async function initWebGPU(modelId, onProgress) {
    if (!hasBuiltinAI()) throw new Error("This browser does not support WebAssembly.");
    var startId = validBuiltinId(modelId || loadConfig().webgpuModel);
    var startIdx = FALLBACK_ORDER.indexOf(startId);
    var candidates = startIdx >= 0 ? FALLBACK_ORDER.slice(startIdx) : [startId, "HuggingFaceTB/SmolLM2-360M-Instruct", "HuggingFaceTB/SmolLM2-135M-Instruct"];
    var lastErr = null;

    for (var i = 0; i < candidates.length; i++) {
      var target = candidates[i];
      var w = getWorker();
      if (!w) throw new Error("Web Workers are unavailable in this browser.");
      var id = "w_" + (++reqSeq);
      if (onProgress) {
        onProgress({
          progress: 0.03,
          text: i === 0 ? "Preparing offline AI in background…" : ("Switching to a lighter Safari-safe model (" + target.split("/").pop() + ")…")
        });
      }
      try {
        var res = await new Promise(function (resolve, reject) {
          workerPending.set(id, { mode: "load", onProgress: onProgress, resolve: resolve, reject: reject });
          w.postMessage({ type: "load", id: id, model: target });
        });
        saveConfig({ webgpuModel: target, webgpuReady: true, bundleVersion: OFFLINE_VERSION });
        return res;
      } catch (e) {
        lastErr = e;
        if (isWasmMemoryErr(e)) {
          // Free the aborted WASM heap and step down to a smaller model automatically.
          resetWorker();
          continue;
        }
        if (navigator.onLine === false) {
          throw new Error("Download Offline Ezer once while online (Settings → Offline Ezer), then it works with zero Wi-Fi.");
        }
        throw e;
      }
    }
    throw new Error("Your browser ran out of memory for the offline model. Try selecting Ezer v1 Nano (135M) under Advanced, or use Local Ollama.");
  }

  // Silently warm the cached model in the background worker so first reply is instant.
  function prewarm() {
    var cfg = loadConfig();
    if (cfg.webgpuReady && hasBuiltinAI()) {
      initWebGPU(cfg.webgpuModel).catch(function () {});
    }
  }

  async function isModelCached(modelId) {
    if (typeof caches === "undefined") return false;
    try {
      var c = await caches.open("transformers-cache");
      var keys = await c.keys();
      var needle = String(modelId || "").toLowerCase();
      return keys.some(function (req) {
        var u = String(req && req.url || "").toLowerCase();
        return u.indexOf(needle) >= 0 && u.indexOf(".onnx") >= 0;
      });
    } catch (e) { return false; }
  }

  // Auto-redownload / auto-update offline app shell (parallel, <1s) + AI model only if not already cached.
  async function checkAutoRedownload(onStatus) {
    var cfg = loadConfig();
    if (!cfg.webappOfflineAllowed || !cfg.autoRedownload || navigator.onLine === false) return { updated: false };
    var needsShell = Number(cfg.bundleVersion || 0) < OFFLINE_VERSION;
    var cached = cfg.webgpuReady && await isModelCached(cfg.webgpuModel);
    if (!needsShell && cached) return { updated: false };
    try {
      if (onStatus) onStatus(cached ? "Updating Offline Ezer app…" : "Auto-updating Offline Ezer in the background…");
      var tasks = [allowWebAppOffline(true)];
      if (hasBuiltinAI() && !cached) {
        tasks.push(initWebGPU(cfg.webgpuModel, function (p) {
          if (onStatus) {
            var pct = Math.max(1, Math.min(100, Math.round((Number(p.progress) || 0) * 100)));
            onStatus((p.text || "Auto-updating Offline Ezer") + " (" + pct + "%)");
          }
        }));
      }
      await Promise.all(tasks);
      saveConfig({ bundleVersion: OFFLINE_VERSION, webgpuReady: true });
      if (onStatus) onStatus("✓ Offline Ezer auto-updated and ready offline.");
      return { updated: true, version: OFFLINE_VERSION, modelDownloaded: !cached };
    } catch (e) {
      return { updated: false, error: (e && e.message) || "Auto-update skipped." };
    }
  }

  async function streamWebGPU(opts) {
    opts = opts || {};
    var cfg = loadConfig();
    var target = validBuiltinId(opts.model || cfg.webgpuModel);
    var history = Array.isArray(opts.messages) ? opts.messages : [];
    var lastUser = history.length ? history[history.length - 1] : null;

    // Essay / report / speech requests: build them section by section so a small model stays focused.
    if (!opts.essayStep && lastUser && lastUser.role === "user") {
      var essayPlan = planEssay(lastUser.content);
      if (essayPlan) return streamEssay(opts, essayPlan, target);
    }

    // Instant exact maths / conversions / date-time (< 1 ms, zero hallucinations!)
    if (lastUser && lastUser.role === "user") {
      var instant = tryInstantOfflineTool(lastUser.content);
      if (instant) {
        if (opts.onDelta) opts.onDelta(instant.text, instant.text);
        return { text: instant.text, model: instant.model, engine: "webgpu" };
      }
    }

    var w = getWorker();
    if (!w) throw new Error("Web Workers are unavailable in this browser.");
    var compact = (opts.rawMessages ? history : trimContext(history)).map(function (m) {
      return { role: m.role === "assistant" ? "assistant" : "user", content: String(m.content || "").slice(0, opts.rawMessages ? 3000 : 600) };
    });
    var fullMessages = [{ role: "system", content: opts.system || taskSystemPrompt(lastUser && lastUser.content) }].concat(compact);
    var stripper = createThinkStripper();
    var full = "";
    var id = "w_" + (++reqSeq);

    var onAbort = function () { try { w.postMessage({ type: "abort", id: id }); } catch (e) {} };
    if (opts.signal) {
      if (opts.signal.aborted) { var ae0 = new Error("Aborted"); ae0.name = "AbortError"; throw ae0; }
      opts.signal.addEventListener("abort", onAbort, { once: true });
    }

    try {
      var res;
      try {
        res = await new Promise(function (resolve, reject) {
          workerPending.set(id, {
            mode: "chat",
            onProgress: opts.onProgress,
            onDelta: function (piece) {
              var clean = stripper.push(piece);
              if (clean) { full += clean; if (opts.onDelta) opts.onDelta(clean, full); }
            },
            resolve: resolve,
            reject: reject
          });
          w.postMessage({ type: "chat", id: id, model: target, messages: fullMessages, maxTokens: opts.maxTokens || 0 });
        });
      } catch (e) {
        if (isWasmMemoryErr(e)) {
          resetWorker();
          var nextIdx = FALLBACK_ORDER.indexOf(target) + 1;
          if (nextIdx > 0 && nextIdx < FALLBACK_ORDER.length) {
            var smaller = FALLBACK_ORDER[nextIdx];
            saveConfig({ webgpuModel: smaller });
            return streamWebGPU(Object.assign({}, opts, { model: smaller }));
          }
          throw new Error("This browser ran out of memory for that model. Switch to Ezer v1 Nano (135M) in Settings → Offline Ezer → Advanced.");
        }
        throw e;
      }
      var tail = stripper.flush();
      if (tail) { full += tail; if (opts.onDelta) opts.onDelta(tail, full); }
      if (!full && res.text) { full = res.text; if (opts.onDelta) opts.onDelta(full, full); }
      if (res.aborted) { var ae = new Error("Aborted"); ae.name = "AbortError"; throw ae; }
      saveConfig({ webgpuModel: target, webgpuReady: true });
      var labelObj = WEBGPU_MODELS.find(function (m) { return m.id === target; });
      return { text: full.trim(), model: labelObj ? labelObj.label.split(" (")[0] : target, engine: "webgpu", tokPerSec: res.tokPerSec || null };
    } finally {
      if (opts.signal) opts.signal.removeEventListener("abort", onAbort);
    }
  }

  // ---- Local Ollama ----
  async function listModels(rawUrl, timeoutMs) {
    var url = safeUrl(rawUrl || loadConfig().url);
    if (hasDesktopBridge()) {
      var res = await window.ezerDesktop.ollama.tags(url);
      if (!res || !res.ok) return { ok: false, models: [], error: (res && res.error) || "Ollama not running.", desktop: true };
      ollamaProbeCache = { at: Date.now(), ok: true, models: res.models || [], base: res.base || url };
      return { ok: true, models: res.models || [], base: res.base || url, desktop: true };
    }
    try {
      var ctrl = new AbortController();
      var timer = setTimeout(function () { ctrl.abort(); }, Number(timeoutMs) || 2500);
      var r = await fetch(url + "/api/tags", { signal: ctrl.signal });
      clearTimeout(timer);
      if (!r.ok) return { ok: false, models: [], error: "Ollama returned HTTP " + r.status };
      var d = await r.json().catch(function () { return {}; });
      var models = (d.models || []).map(function (m) { return { name: String(m.name || m.model || ""), size: Number(m.size || 0) }; }).filter(function (m) { return m.name; });
      ollamaProbeCache = { at: Date.now(), ok: true, models: models, base: url };
      return { ok: true, models: models, base: url, desktop: false };
    } catch (e) {
      ollamaProbeCache = { at: Date.now(), ok: false, models: [], base: url };
      var isHttps = location.protocol === "https:";
      return {
        ok: false,
        models: [],
        corsHint: isHttps,
        error: isHttps
          ? "Ollama isn't detected. Use Built-in Offline Ezer v1 (no install needed!) or start Ollama with OLLAMA_ORIGINS=" + location.origin + "."
          : "Ollama isn't running on " + url + "."
      };
    }
  }

  async function streamChat(opts) {
    opts = opts || {};
    var cfg = loadConfig();
    var url = safeUrl(opts.url || cfg.url);
    var model = String(opts.model || cfg.model || "").trim();
    if (!model) {
      var info = await listModels(url);
      if (!info.ok || !info.models.length) throw new Error(info.error || "No local Ollama models found.");
      model = pickBestModel(info.models, cfg.model);
      saveConfig({ model: model });
    }
    var history = Array.isArray(opts.messages) ? opts.messages : [];
    var fullMessages = [{ role: "system", content: DETAILED_OLLAMA_PROMPT }].concat(history.slice(-20));
    var stripper = createThinkStripper();
    var full = "";
    var chunks = 0;
    var startedAt = Date.now();

    if (hasDesktopBridge()) {
      var reqId = "ol_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7);
      var unsub = window.ezerDesktop.ollama.onChunk(function (ev) {
        if (!ev || ev.id !== reqId) return;
        if (ev.delta) {
          var clean = stripper.push(ev.delta);
          if (clean) { chunks++; full += clean; if (opts.onDelta) opts.onDelta(clean, full); }
        }
      });
      if (opts.signal) opts.signal.addEventListener("abort", function () { window.ezerDesktop.ollama.abort(reqId); }, { once: true });
      try {
        var r = await window.ezerDesktop.ollama.chat({ id: reqId, url: url, model: model, messages: fullMessages });
        var tail = stripper.flush();
        if (tail) { full += tail; if (opts.onDelta) opts.onDelta(tail, full); }
        if (!r || !r.ok) {
          if (r && r.aborted) { var ae = new Error("Aborted"); ae.name = "AbortError"; throw ae; }
          throw new Error((r && r.error) || "Local Ollama failed to reply.");
        }
        var dt = Math.max(0.1, (Date.now() - startedAt) / 1000);
        return { text: full.trim(), model: model, engine: "ollama", tokPerSec: chunks > 2 ? Math.round((chunks / dt) * 10) / 10 : null };
      } finally {
        if (unsub) unsub();
      }
    }

    var resp = await fetch(url + "/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: model, messages: fullMessages, stream: true, options: { num_predict: 1200, temperature: 0.5 } }),
      signal: opts.signal
    });
    if (!resp.ok || !resp.body) throw new Error("Ollama returned HTTP " + resp.status);
    var reader = resp.body.getReader();
    var dec = new TextDecoder();
    var buf = "";
    while (true) {
      var part = await reader.read();
      if (part.done) break;
      buf += dec.decode(part.value, { stream: true });
      var nl;
      while ((nl = buf.indexOf("\n")) >= 0) {
        var line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line) continue;
        try {
          var j = JSON.parse(line);
          var delta = j && j.message && j.message.content ? j.message.content : "";
          if (delta) {
            var clean = stripper.push(delta);
            if (clean) { chunks++; full += clean; if (opts.onDelta) opts.onDelta(clean, full); }
          }
        } catch (e) {}
      }
    }
    var rest = stripper.flush();
    if (rest) { full += rest; if (opts.onDelta) opts.onDelta(rest, full); }
    var elapsed = Math.max(0.1, (Date.now() - startedAt) / 1000);
    return { text: full.trim(), model: model, engine: "ollama", tokPerSec: chunks > 2 ? Math.round((chunks / elapsed) * 10) / 10 : null };
  }

  // ---- Hybrid Collaborative Mode: Built-in WebGPU fast-start + Ollama deep detailed answer ----
  async function streamHybrid(opts, olInfo) {
    var cfg = loadConfig();
    var history = Array.isArray(opts.messages) ? opts.messages : [];
    var lastUser = history.length ? history[history.length - 1] : null;
    if (lastUser && lastUser.role === "user") {
      var instant = tryInstantOfflineTool(lastUser.content);
      if (instant) {
        if (opts.onDelta) opts.onDelta(instant.text, instant.text);
        return { text: instant.text, model: instant.model, engine: "hybrid" };
      }
    }
    var olModel = pickBestOllamaForTask(olInfo.models, history, cfg.model);
    var qText = String((lastUser && lastUser.content) || "");
    var wantFastPreview = cfg.webgpuReady && hasBuiltinAI() && (qText.length >= 30 || /\b(explain|detail|code|write|compare|how|why|summary|guide|plan|help)\b/i.test(qText));

    if (!wantFastPreview) {
      return streamChat(Object.assign({}, opts, { url: olInfo.base || cfg.url, model: olModel }));
    }

    var previewAbort = new AbortController();
    var ollamaStarted = false;
    var previewText = "";
    var onOuterAbort = function () { try { previewAbort.abort(); } catch (e) {} };
    if (opts.signal) opts.signal.addEventListener("abort", onOuterAbort, { once: true });

    // Launch fast Built-in WebGPU preview in parallel so the user gets immediate feedback while Ollama warms up.
    var previewPromise = streamWebGPU({
      model: cfg.webgpuModel,
      messages: history.slice(-4),
      signal: previewAbort.signal,
      onDelta: function (_, full) {
        if (ollamaStarted) return;
        previewText = full;
        if (opts.onDelta) opts.onDelta("⚡ *Quick local preview while Ollama writes the detailed answer…*\n\n" + full, "⚡ *Quick local preview while Ollama writes the detailed answer…*\n\n" + full);
      }
    }).catch(function () { return null; });

    try {
      var olRes = await streamChat(Object.assign({}, opts, {
        url: olInfo.base || cfg.url,
        model: olModel,
        onDelta: function (piece, full) {
          if (!ollamaStarted) {
            ollamaStarted = true;
            try { previewAbort.abort(); } catch (e) {}
          }
          if (opts.onDelta) opts.onDelta(piece, full);
        }
      }));
      return { text: olRes.text, model: "WebGPU + Ollama " + olRes.model, engine: "hybrid", tokPerSec: olRes.tokPerSec };
    } catch (e) {
      if (e && e.name === "AbortError") throw e;
      // Seamless failover: if Ollama failed/closed mid-way, let Built-in WebGPU finish cleanly!
      var fallback = await previewPromise;
      if (fallback && fallback.text) {
        if (opts.onDelta) opts.onDelta(fallback.text, fallback.text);
        return fallback;
      }
      if (previewText) return { text: previewText, model: "Built-in Offline AI", engine: "webgpu" };
      throw e;
    } finally {
      if (opts.signal) opts.signal.removeEventListener("abort", onOuterAbort);
      try { previewAbort.abort(); } catch (e) {}
    }
  }

  // ---- Smart zero-lag auto router ----
  async function streamBest(opts) {
    opts = opts || {};
    var cfg = loadConfig();
    var pref = opts.engine || cfg.engine || "auto";
    if (pref === "webgpu") return streamWebGPU(opts);
    if (pref === "ollama") return streamChat(opts);

    // If user already downloaded Built-in AI and hasn't configured Ollama (and not explicitly Hybrid), skip the localhost probe.
    if (pref === "auto" && cfg.webgpuReady && !cfg.model && !hasDesktopBridge()) {
      return streamWebGPU(opts);
    }

    var ol = (Date.now() - ollamaProbeCache.at < 60000) ? ollamaProbeCache : await listModels(cfg.url, 600);
    if (ol.ok && ol.models.length) {
      if (pref === "hybrid" || (pref === "auto" && cfg.webgpuReady)) {
        return streamHybrid(opts, ol);
      }
      var picked = pickBestOllamaForTask(ol.models, opts.messages, cfg.model);
      return streamChat(Object.assign({}, opts, { url: ol.base || cfg.url, model: picked }));
    }
    if (hasBuiltinAI() && (cfg.webgpuReady || navigator.onLine !== false)) {
      return streamWebGPU(opts);
    }
    throw new Error("Turn on 'Allow Offline Ezer on this device' in Settings while online once, then it works with zero Wi-Fi.");
  }

  function shouldUse(selectedModel, isOnline) {
    var cfg = loadConfig();
    if (isOnline === false) return !!(cfg.enabled || cfg.autoOffline || cfg.webappOfflineAllowed || cfg.webgpuReady);
    if (!cfg.enabled) return false;
    var m = String(selectedModel || "");
    return !m || m === "auto" || m.indexOf("fable:") === 0;
  }

  function loadOfflineThread() {
    try {
      var arr = JSON.parse(localStorage.getItem(CHAT_KEY) || "[]");
      return Array.isArray(arr) ? arr.slice(-40) : [];
    } catch (e) { return []; }
  }

  function saveOfflineThread(arr) {
    try { localStorage.setItem(CHAT_KEY, JSON.stringify((arr || []).slice(-40))); } catch (e) {}
  }

  function clearOfflineThread() {
    try { localStorage.removeItem(CHAT_KEY); } catch (e) {}
  }

  async function allowWebAppOffline(enable) {
    var on = !!enable;
    saveConfig({ webappOfflineAllowed: on });
    var persisted = false;
    if (on && navigator.storage && typeof navigator.storage.persist === "function") {
      try { persisted = !!(await navigator.storage.persist()); } catch (e) {}
    }
    var swCached = false;
    if (navigator.serviceWorker) {
      try {
        var reg = await navigator.serviceWorker.ready;
        var target = navigator.serviceWorker.controller || (reg && (reg.active || reg.waiting || reg.installing));
        if (target) {
          swCached = await new Promise(function (resolve) {
            var ch = new MessageChannel();
            var done = false;
            var timer = setTimeout(function () { if (!done) { done = true; resolve(false); } }, 6000);
            ch.port1.onmessage = function (ev) {
              if (!done) { done = true; clearTimeout(timer); resolve(!!(ev.data && ev.data.ok)); }
            };
            target.postMessage({ type: on ? "ezer-offline-allow" : "ezer-offline-revoke" }, [ch.port2]);
          });
        }
      } catch (e) {}
    }
    return { ok: true, allowed: on, persisted: persisted, swCached: swCached };
  }

  window.EzerOllama = {
    DEFAULT_URL: DEFAULT_URL,
    OFFLINE_VERSION: OFFLINE_VERSION,
    WEBGPU_MODELS: WEBGPU_MODELS,
    safeUrl: safeUrl,
    loadConfig: loadConfig,
    saveConfig: saveConfig,
    hasDesktopBridge: hasDesktopBridge,
    hasBuiltinAI: hasBuiltinAI,
    hasWebGPU: hasWebGPU,
    pickBestModel: pickBestModel,
    tryInstantOfflineTool: tryInstantOfflineTool,
    planEssay: planEssay,
    prewarm: prewarm,
    checkAutoRedownload: checkAutoRedownload,
    initWebGPU: initWebGPU,
    streamWebGPU: streamWebGPU,
    listModels: listModels,
    streamChat: streamChat,
    streamBest: streamBest,
    shouldUse: shouldUse,
    allowWebAppOffline: allowWebAppOffline,
    loadOfflineThread: loadOfflineThread,
    saveOfflineThread: saveOfflineThread,
    clearOfflineThread: clearOfflineThread
  };
})();
