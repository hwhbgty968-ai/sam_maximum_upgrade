// Unified Offline & Local Ezer v1 engine:
//   1. Built-in In-Browser WebGPU (@mlc-ai/web-llm) — ZERO installs required (works on web, PWA, Chromebook, Desktop).
//   2. Local Ollama (localhost:11434 via Desktop zero-CORS IPC bridge or direct fetch) — larger 8B-70B models.
// Both work 100% offline with 0 credits once downloaded/installed.
(function () {
  var CFG_KEY = "ezer.ollama.v1";
  var CHAT_KEY = "ezer.offlineChat.v1";
  var DEFAULT_URL = "http://localhost:11434";
  var WEBLLM_CDN = "https://esm.run/@mlc-ai/web-llm@0.2.79";
  var SYSTEM_PROMPT = [
    "You are Sam, running offline on Ezer v1 (locally on the user's own device).",
    "Be crisp, direct, accurate, and genuinely helpful with no filler.",
    "Structure medium or complex answers cleanly with short headings, bullets, or fenced code blocks.",
    "Work maths, logic, and code through step by step. Never invent facts or links."
  ].join("\n");

  var WEBGPU_MODELS = [
    { id: "Qwen2.5-0.5B-Instruct-q4f16_1-MLC", label: "Ezer v1 Nano (0.5B · ~350 MB · fastest)" },
    { id: "Llama-3.2-1B-Instruct-q4f16_1-MLC", label: "Ezer v1 Mini (1B · ~850 MB · balanced)" },
    { id: "Qwen2.5-Coder-1.5B-Instruct-q4f16_1-MLC", label: "Ezer v1 Coder (1.5B · ~1.1 GB · coding)" },
    { id: "Llama-3.2-3B-Instruct-q4f16_1-MLC", label: "Ezer v1 Plus (3B · ~1.9 GB · smartest)" }
  ];

  var webgpuEngine = null;
  var webgpuLoadedId = "";
  var webgpuLoading = null;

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

  function loadConfig() {
    var base = {
      engine: "auto",
      enabled: false,
      autoOffline: true,
      url: DEFAULT_URL,
      model: "",
      webgpuModel: WEBGPU_MODELS[1].id,
      webgpuReady: false
    };
    try {
      var raw = JSON.parse(localStorage.getItem(CFG_KEY) || "null");
      if (raw && typeof raw === "object") {
        if (raw.engine === "auto" || raw.engine === "webgpu" || raw.engine === "ollama") base.engine = raw.engine;
        base.enabled = !!raw.enabled;
        base.autoOffline = raw.autoOffline !== false;
        base.url = safeUrl(raw.url || DEFAULT_URL);
        base.model = String(raw.model || "").trim();
        if (raw.webgpuModel) base.webgpuModel = String(raw.webgpuModel).trim();
        base.webgpuReady = !!raw.webgpuReady;
      }
    } catch (e) {}
    return base;
  }

  function saveConfig(patch) {
    var next = Object.assign(loadConfig(), patch || {});
    next.url = safeUrl(next.url);
    next.model = String(next.model || "").trim();
    next.webgpuModel = String(next.webgpuModel || WEBGPU_MODELS[1].id).trim();
    try { localStorage.setItem(CFG_KEY, JSON.stringify(next)); } catch (e) {}
    return next;
  }

  function hasDesktopBridge() {
    return !!(window.ezerDesktop && window.ezerDesktop.ollama && typeof window.ezerDesktop.ollama.tags === "function");
  }

  function hasWebGPU() {
    return typeof navigator !== "undefined" && !!navigator.gpu;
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
            if (end < 0) {
              carry = s.length > 8 ? s.slice(-8) : s;
              break;
            }
            s = s.slice(end + 8);
            inThink = false;
          } else {
            var start = s.indexOf("<think>");
            if (start < 0) {
              var lt = s.lastIndexOf("<");
              if (lt >= 0 && lt >= s.length - 7) {
                out += s.slice(0, lt);
                carry = s.slice(lt);
              } else {
                out += s;
              }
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
        var rest = carry;
        carry = "";
        return rest;
      }
    };
  }

  // ---- Engine 1: Built-in In-Browser WebGPU (zero installs) ----
  async function initWebGPU(modelId, onProgress) {
    if (!hasWebGPU()) {
      throw new Error("WebGPU isn't available in this browser yet. Use Chrome, Edge, or Safari 18+, or use local Ollama.");
    }
    var target = String(modelId || loadConfig().webgpuModel || WEBGPU_MODELS[1].id).trim();
    if (webgpuEngine && webgpuLoadedId === target) {
      saveConfig({ webgpuModel: target, webgpuReady: true });
      return { ok: true, model: target };
    }
    if (webgpuLoading) return webgpuLoading;
    webgpuLoading = (async function () {
      try {
        if (onProgress) onProgress({ progress: 0.02, text: "Loading built-in WebGPU AI engine…" });
        var webllm = await import(WEBLLM_CDN);
        var engine = await webllm.CreateMLCEngine(target, {
          initProgressCallback: function (report) {
            if (onProgress) {
              onProgress({
                progress: Number(report && report.progress) || 0,
                text: String((report && report.text) || "Preparing offline model…")
              });
            }
          }
        });
        webgpuEngine = engine;
        webgpuLoadedId = target;
        saveConfig({ webgpuModel: target, webgpuReady: true });
        return { ok: true, model: target };
      } catch (e) {
        var msg = (e && e.message) ? e.message : "Failed to load built-in WebGPU model.";
        if (navigator.onLine === false) {
          throw new Error("Download Offline Ezer v1 once while online first (Settings → Offline & Local Ezer v1), then it works with no Wi-Fi.");
        }
        throw new Error(msg);
      } finally {
        webgpuLoading = null;
      }
    })();
    return webgpuLoading;
  }

  async function streamWebGPU(opts) {
    opts = opts || {};
    var cfg = loadConfig();
    var target = String(opts.model || cfg.webgpuModel || WEBGPU_MODELS[1].id).trim();
    await initWebGPU(target, opts.onProgress);
    var history = Array.isArray(opts.messages) ? opts.messages : [];
    var fullMessages = [{ role: "system", content: SYSTEM_PROMPT }].concat(history.slice(-16));
    var stripper = createThinkStripper();
    var full = "";
    var aborted = false;
    var onAbort = function () {
      aborted = true;
      try { if (webgpuEngine && typeof webgpuEngine.interruptGenerate === "function") webgpuEngine.interruptGenerate(); } catch (e) {}
    };
    if (opts.signal) opts.signal.addEventListener("abort", onAbort, { once: true });
    try {
      var chunks = await webgpuEngine.chat.completions.create({
        messages: fullMessages,
        stream: true,
        temperature: 0.7
      });
      for await (var chunk of chunks) {
        if (aborted) break;
        var delta = chunk && chunk.choices && chunk.choices[0] && chunk.choices[0].delta && chunk.choices[0].delta.content ? chunk.choices[0].delta.content : "";
        if (delta) {
          var clean = stripper.push(delta);
          if (clean) { full += clean; if (opts.onDelta) opts.onDelta(clean, full); }
        }
      }
      var tail = stripper.flush();
      if (tail) { full += tail; if (opts.onDelta) opts.onDelta(tail, full); }
      if (aborted) {
        var ae = new Error("Aborted"); ae.name = "AbortError"; throw ae;
      }
      var labelObj = WEBGPU_MODELS.find(function (m) { return m.id === target; });
      return { text: full.trim(), model: labelObj ? labelObj.label.split(" (")[0] : target, engine: "webgpu" };
    } finally {
      if (opts.signal) opts.signal.removeEventListener("abort", onAbort);
    }
  }

  // ---- Engine 2: Local Ollama ----
  async function listModels(rawUrl, timeoutMs) {
    var url = safeUrl(rawUrl || loadConfig().url);
    if (hasDesktopBridge()) {
      var res = await window.ezerDesktop.ollama.tags(url);
      if (!res || !res.ok) return { ok: false, models: [], error: (res && res.error) || "Ollama not running.", desktop: true };
      return { ok: true, models: res.models || [], base: res.base || url, desktop: true };
    }
    try {
      var ctrl = new AbortController();
      var timer = setTimeout(function () { ctrl.abort(); }, Number(timeoutMs) || 3500);
      var r = await fetch(url + "/api/tags", { signal: ctrl.signal });
      clearTimeout(timer);
      if (!r.ok) return { ok: false, models: [], error: "Ollama returned HTTP " + r.status };
      var d = await r.json().catch(function () { return {}; });
      var models = (d.models || []).map(function (m) { return { name: String(m.name || m.model || ""), size: Number(m.size || 0) }; }).filter(function (m) { return m.name; });
      return { ok: true, models: models, base: url, desktop: false };
    } catch (e) {
      var isHttps = location.protocol === "https:";
      return {
        ok: false,
        models: [],
        corsHint: isHttps,
        error: isHttps
          ? "Couldn't reach local Ollama. Use Built-in WebGPU (zero installs!) or start Ollama with OLLAMA_ORIGINS=" + location.origin + "."
          : "Ollama isn't running on " + url + ". Use Built-in WebGPU (zero installs!) or start Ollama."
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
      if (!info.ok || !info.models.length) throw new Error(info.error || "No local Ollama models found. Run: ollama pull llama3.2");
      model = pickBestModel(info.models, cfg.model);
      saveConfig({ model: model });
    }
    var history = Array.isArray(opts.messages) ? opts.messages : [];
    var fullMessages = [{ role: "system", content: SYSTEM_PROMPT }].concat(history.slice(-20));
    var stripper = createThinkStripper();
    var full = "";

    if (hasDesktopBridge()) {
      var reqId = "ol_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7);
      var unsub = window.ezerDesktop.ollama.onChunk(function (ev) {
        if (!ev || ev.id !== reqId) return;
        if (ev.delta) {
          var clean = stripper.push(ev.delta);
          if (clean) { full += clean; if (opts.onDelta) opts.onDelta(clean, full); }
        }
      });
      if (opts.signal) {
        opts.signal.addEventListener("abort", function () { window.ezerDesktop.ollama.abort(reqId); }, { once: true });
      }
      try {
        var r = await window.ezerDesktop.ollama.chat({ id: reqId, url: url, model: model, messages: fullMessages });
        var tail = stripper.flush();
        if (tail) { full += tail; if (opts.onDelta) opts.onDelta(tail, full); }
        if (!r || !r.ok) {
          if (r && r.aborted) {
            var ae = new Error("Aborted"); ae.name = "AbortError"; throw ae;
          }
          throw new Error((r && r.error) || "Local Ollama failed to reply.");
        }
        return { text: full.trim(), model: model, engine: "ollama" };
      } finally {
        if (unsub) unsub();
      }
    }

    var resp;
    try {
      resp = await fetch(url + "/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: model, messages: fullMessages, stream: true }),
        signal: opts.signal
      });
    } catch (e) {
      if (e && e.name === "AbortError") throw e;
      throw new Error(location.protocol === "https:"
        ? "Couldn't reach local Ollama. Start Ollama with OLLAMA_ORIGINS=" + location.origin + ", or use Built-in WebGPU."
        : "Couldn't reach local Ollama at " + url + ". Make sure Ollama is running, or switch to Built-in WebGPU.");
    }
    if (!resp.ok || !resp.body) {
      var errTxt = await resp.text().catch(function () { return ""; });
      throw new Error(errTxt.slice(0, 180) || ("Ollama returned HTTP " + resp.status));
    }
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
            if (clean) { full += clean; if (opts.onDelta) opts.onDelta(clean, full); }
          }
        } catch (e) {}
      }
    }
    var rest = stripper.flush();
    if (rest) { full += rest; if (opts.onDelta) opts.onDelta(rest, full); }
    return { text: full.trim(), model: model, engine: "ollama" };
  }

  // ---- Smart unified offline/local runner: tries Ollama if running, else Built-in WebGPU ----
  async function streamBest(opts) {
    opts = opts || {};
    var cfg = loadConfig();
    var pref = opts.engine || cfg.engine || "auto";
    if (pref === "webgpu") return streamWebGPU(opts);
    if (pref === "ollama") return streamChat(opts);

    // Auto: prefer Ollama if running on this device, otherwise fall back to Built-in WebGPU.
    var ol = await listModels(cfg.url, 1400);
    if (ol.ok && ol.models.length) {
      var picked = pickBestModel(ol.models, cfg.model);
      return streamChat(Object.assign({}, opts, { url: ol.base || cfg.url, model: picked }));
    }
    if (hasWebGPU() && (cfg.webgpuReady || navigator.onLine !== false)) {
      return streamWebGPU(opts);
    }
    throw new Error("No offline engine is ready yet. Download Built-in WebGPU Ezer v1 once while online (no install needed), or start Ollama on your computer.");
  }

  function shouldUse(selectedModel, isOnline) {
    var cfg = loadConfig();
    if (isOnline === false) return !!(cfg.enabled || cfg.autoOffline);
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

  window.EzerOllama = {
    DEFAULT_URL: DEFAULT_URL,
    WEBGPU_MODELS: WEBGPU_MODELS,
    safeUrl: safeUrl,
    loadConfig: loadConfig,
    saveConfig: saveConfig,
    hasDesktopBridge: hasDesktopBridge,
    hasWebGPU: hasWebGPU,
    pickBestModel: pickBestModel,
    initWebGPU: initWebGPU,
    streamWebGPU: streamWebGPU,
    listModels: listModels,
    streamChat: streamChat,
    streamBest: streamBest,
    shouldUse: shouldUse,
    loadOfflineThread: loadOfflineThread,
    saveOfflineThread: saveOfflineThread,
    clearOfflineThread: clearOfflineThread
  };
})();
