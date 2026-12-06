// Local & Offline Ezer v1 client powered by Ollama (localhost:11434).
// Works in two modes:
//   1. Ezer Desktop App (window.ezerDesktop.ollama IPC bridge) — zero CORS setup needed.
//   2. Any browser / installed PWA (direct fetch to http://localhost:11434 or http://127.0.0.1:11434).
(function () {
  var CFG_KEY = "ezer.ollama.v1";
  var CHAT_KEY = "ezer.offlineChat.v1";
  var DEFAULT_URL = "http://localhost:11434";
  var SYSTEM_PROMPT = [
    "You are Sam, running offline on Ezer v1 (local Ollama on the user's own device).",
    "Be crisp, direct, accurate, and genuinely helpful with no filler.",
    "Structure medium or complex answers cleanly with short headings, bullets, or fenced code blocks.",
    "Work maths, logic, and code through step by step. Never invent facts or links."
  ].join("\n");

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
    var base = { enabled: false, autoOffline: true, url: DEFAULT_URL, model: "" };
    try {
      var raw = JSON.parse(localStorage.getItem(CFG_KEY) || "null");
      if (raw && typeof raw === "object") {
        base.enabled = !!raw.enabled;
        base.autoOffline = raw.autoOffline !== false;
        base.url = safeUrl(raw.url || DEFAULT_URL);
        base.model = String(raw.model || "").trim();
      }
    } catch (e) {}
    return base;
  }

  function saveConfig(patch) {
    var next = Object.assign(loadConfig(), patch || {});
    next.url = safeUrl(next.url);
    next.model = String(next.model || "").trim();
    try { localStorage.setItem(CFG_KEY, JSON.stringify(next)); } catch (e) {}
    return next;
  }

  function hasDesktopBridge() {
    return !!(window.ezerDesktop && window.ezerDesktop.ollama && typeof window.ezerDesktop.ollama.tags === "function");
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
              if (s.length > 8) carry = s.slice(-8); else carry = s;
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

  async function listModels(rawUrl) {
    var url = safeUrl(rawUrl || loadConfig().url);
    if (hasDesktopBridge()) {
      var res = await window.ezerDesktop.ollama.tags(url);
      if (!res || !res.ok) return { ok: false, models: [], error: (res && res.error) || "Ollama not running.", desktop: true };
      return { ok: true, models: res.models || [], base: res.base || url, desktop: true };
    }
    try {
      var ctrl = new AbortController();
      var timer = setTimeout(function () { ctrl.abort(); }, 3500);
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
          ? "Couldn't reach local Ollama. Start Ollama with OLLAMA_ORIGINS=" + location.origin + " (or use the Ezer Desktop app for zero setup)."
          : "Ollama isn't running on " + url + ". Start Ollama and pull a model (e.g. ollama pull llama3.2)."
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
        return { text: full.trim(), model: model };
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
        ? "Couldn't reach local Ollama. Start Ollama with OLLAMA_ORIGINS=" + location.origin + " (or use the Ezer Desktop app)."
        : "Couldn't reach local Ollama at " + url + ". Make sure Ollama is running.");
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
    return { text: full.trim(), model: model };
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
    safeUrl: safeUrl,
    loadConfig: loadConfig,
    saveConfig: saveConfig,
    hasDesktopBridge: hasDesktopBridge,
    pickBestModel: pickBestModel,
    listModels: listModels,
    streamChat: streamChat,
    shouldUse: shouldUse,
    loadOfflineThread: loadOfflineThread,
    saveOfflineThread: saveOfflineThread,
    clearOfflineThread: clearOfflineThread
  };
})();
