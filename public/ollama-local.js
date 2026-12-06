// Unified Offline & Local Ezer v1 engine:
//   1. Built-in Browser AI (Transformers.js / ONNX WebAssembly) — ZERO installs, works on Safari, Chrome,
//      Firefox, Edge, Chromebooks, Desktop, and phones (no WebGPU or Ollama required!).
//   2. Local Ollama (localhost:11434 via Desktop zero-CORS IPC bridge or direct fetch) — larger 8B-70B models.
// Both work 100% offline with 0 credits once downloaded/installed.
(function () {
  var CFG_KEY = "ezer.ollama.v1";
  var CHAT_KEY = "ezer.offlineChat.v1";
  var DEFAULT_URL = "http://localhost:11434";
  var TFJS_CDN = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.4.0/dist/transformers.min.js";
  var SYSTEM_PROMPT = [
    "You are Sam, running offline on Ezer v1 locally on the user's device.",
    "Be crisp, direct, accurate, and genuinely helpful with no filler.",
    "Work maths, logic, and code through step by step. Never invent facts or links."
  ].join("\n");

  // Universal ONNX q4 models that run in Safari, Chrome, Firefox, and phones via WebAssembly (no WebGPU needed).
  var WEBGPU_MODELS = [
    { id: "HuggingFaceTB/SmolLM2-135M-Instruct", label: "Ezer v1 Nano (135M · ~95 MB · ultra-fast)" },
    { id: "HuggingFaceTB/SmolLM2-360M-Instruct", label: "Ezer v1 Mini (360M · ~230 MB · balanced)" },
    { id: "onnx-community/Qwen2.5-0.5B-Instruct", label: "Ezer v1 Smart (0.5B · ~350 MB · best quality)" }
  ];

  var builtinPipe = null;
  var builtinLib = null;
  var builtinLoadedId = "";
  var builtinLoading = null;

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
    return WEBGPU_MODELS.some(function (m) { return m.id === id; }) ? id : WEBGPU_MODELS[1].id;
  }

  function loadConfig() {
    var base = {
      engine: "auto",
      enabled: false,
      autoOffline: true,
      url: DEFAULT_URL,
      model: "",
      webgpuModel: WEBGPU_MODELS[1].id,
      webgpuReady: false,
      webappOfflineAllowed: false
    };
    try {
      var raw = JSON.parse(localStorage.getItem(CFG_KEY) || "null");
      if (raw && typeof raw === "object") {
        if (raw.engine === "auto" || raw.engine === "webgpu" || raw.engine === "ollama") base.engine = raw.engine;
        base.enabled = !!raw.enabled;
        base.autoOffline = raw.autoOffline !== false;
        base.url = safeUrl(raw.url || DEFAULT_URL);
        base.model = String(raw.model || "").trim();
        var prevId = String(raw.webgpuModel || "").trim();
        base.webgpuModel = validBuiltinId(prevId);
        // If migrating from an old MLC WebGPU ID, require fresh download of the universal WASM model.
        base.webgpuReady = !!raw.webgpuReady && prevId === base.webgpuModel;
        base.webappOfflineAllowed = !!raw.webappOfflineAllowed;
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
    // True whenever the browser can run Built-in Offline Ezer v1 (WASM works in Safari, Chrome, Firefox, phones).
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

  // ---- Engine 1: Built-in Universal Browser AI (Transformers.js ONNX WASM — works in Safari, Chrome, Firefox, phones) ----
  async function initWebGPU(modelId, onProgress) {
    if (!hasBuiltinAI()) {
      throw new Error("This browser does not support WebAssembly.");
    }
    var target = validBuiltinId(modelId || loadConfig().webgpuModel);
    if (builtinPipe && builtinLoadedId === target) {
      saveConfig({ webgpuModel: target, webgpuReady: true });
      return { ok: true, model: target };
    }
    if (builtinLoading) return builtinLoading;
    builtinLoading = (async function () {
      try {
        if (onProgress) onProgress({ progress: 0.03, text: "Loading built-in offline AI runtime…" });
        var T = await import(TFJS_CDN);
        builtinLib = T;
        if (T.env) {
          T.env.allowLocalModels = false;
          T.env.useBrowserCache = true;
          if (T.env.backends && T.env.backends.onnx && T.env.backends.onnx.wasm) {
            // Single-threaded WASM works reliably in Safari Web Apps without COOP/COEP headers.
            T.env.backends.onnx.wasm.numThreads = 1;
          }
        }
        var pipe = await T.pipeline("text-generation", target, {
          dtype: "q4",
          device: "wasm",
          progress_callback: function (info) {
            if (!onProgress || !info) return;
            var pct = typeof info.progress === "number" ? info.progress / 100 : (info.status === "ready" ? 1 : 0.1);
            var file = info.file ? (" " + String(info.file).split("/").pop()) : "";
            var label = info.status === "progress" ? ("Downloading" + file + "…") : (info.status === "ready" ? "Ready!" : ("Loading" + file + "…"));
            onProgress({ progress: Math.max(0.04, Math.min(1, pct)), text: label });
          }
        });
        builtinPipe = pipe;
        builtinLoadedId = target;
        saveConfig({ webgpuModel: target, webgpuReady: true });
        return { ok: true, model: target };
      } catch (e) {
        var msg = (e && e.message) ? e.message : "Failed to load built-in offline AI.";
        if (navigator.onLine === false) {
          throw new Error("Download Built-in Offline Ezer v1 once while online (Settings → Offline Ezer v1), then it works with zero Wi-Fi.");
        }
        throw new Error(msg);
      } finally {
        builtinLoading = null;
      }
    })();
    return builtinLoading;
  }

  async function streamWebGPU(opts) {
    opts = opts || {};
    var cfg = loadConfig();
    var target = validBuiltinId(opts.model || cfg.webgpuModel);
    await initWebGPU(target, opts.onProgress);
    var history = Array.isArray(opts.messages) ? opts.messages : [];
    var fullMessages = [{ role: "system", content: SYSTEM_PROMPT }].concat(history.slice(-10));
    var stripper = createThinkStripper();
    var full = "";
    var aborted = false;

    if (opts.signal && opts.signal.aborted) {
      var ae0 = new Error("Aborted"); ae0.name = "AbortError"; throw ae0;
    }
    var onAbort = function () { aborted = true; };
    if (opts.signal) opts.signal.addEventListener("abort", onAbort, { once: true });

    try {
      var genOpts = {
        max_new_tokens: 320,
        do_sample: true,
        temperature: 0.7,
        top_p: 0.9
      };
      if (builtinLib && builtinLib.TextStreamer && builtinPipe.tokenizer) {
        genOpts.streamer = new builtinLib.TextStreamer(builtinPipe.tokenizer, {
          skip_prompt: true,
          skip_special_tokens: true,
          callback_function: function (piece) {
            if (aborted || !piece) return;
            var clean = stripper.push(piece);
            if (clean) {
              full += clean;
              if (opts.onDelta) opts.onDelta(clean, full);
            }
          }
        });
      }
      var out = await builtinPipe(fullMessages, genOpts);
      var tail = stripper.flush();
      if (tail) { full += tail; if (opts.onDelta) opts.onDelta(tail, full); }
      if (!full && Array.isArray(out) && out[0] && out[0].generated_text) {
        var gt = out[0].generated_text;
        if (Array.isArray(gt)) {
          var last = gt[gt.length - 1];
          full = String((last && last.content) || "");
        } else {
          full = String(gt || "");
        }
        if (full && opts.onDelta) opts.onDelta(full, full);
      }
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
      var timer = setTimeout(function () { ctrl.abort(); }, Number(timeoutMs) || 3000);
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
          ? "Ollama isn't detected. Use Built-in Offline Ezer v1 (works in Safari/Chrome with zero installs!) or start Ollama with OLLAMA_ORIGINS=" + location.origin + "."
          : "Ollama isn't running on " + url + ". Use Built-in Offline Ezer v1 (zero installs!) or start Ollama."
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
        ? "Couldn't reach local Ollama. Start Ollama with OLLAMA_ORIGINS=" + location.origin + ", or use Built-in Offline Ezer v1."
        : "Couldn't reach local Ollama at " + url + ". Make sure Ollama is running, or switch to Built-in Offline Ezer v1.");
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

  // ---- Smart unified offline/local runner: uses Ollama if running, else Built-in Browser AI ----
  async function streamBest(opts) {
    opts = opts || {};
    var cfg = loadConfig();
    var pref = opts.engine || cfg.engine || "auto";
    if (pref === "webgpu") return streamWebGPU(opts);
    if (pref === "ollama") return streamChat(opts);

    var ol = await listModels(cfg.url, 1200);
    if (ol.ok && ol.models.length) {
      var picked = pickBestModel(ol.models, cfg.model);
      return streamChat(Object.assign({}, opts, { url: ol.base || cfg.url, model: picked }));
    }
    if (hasBuiltinAI() && (cfg.webgpuReady || navigator.onLine !== false)) {
      return streamWebGPU(opts);
    }
    throw new Error("Download Built-in Offline Ezer v1 once while online (Settings → Offline Ezer v1), or start Ollama on your computer.");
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
    WEBGPU_MODELS: WEBGPU_MODELS,
    safeUrl: safeUrl,
    loadConfig: loadConfig,
    saveConfig: saveConfig,
    hasDesktopBridge: hasDesktopBridge,
    hasBuiltinAI: hasBuiltinAI,
    hasWebGPU: hasWebGPU,
    pickBestModel: pickBestModel,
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
