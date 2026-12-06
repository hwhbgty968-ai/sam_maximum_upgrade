// Dedicated module Web Worker for Built-in Offline Ezer v1 (@huggingface/transformers).
// Keeps the main UI thread 100% responsive (60fps scrolling, typing, Stop button) while loading and generating.
const TFJS_CDN = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.4.0/dist/transformers.min.js";

let T = null;
let pipe = null;
let loadedId = "";
let loadedDevice = "";
let activeStopper = null;

async function ensureLib() {
  if (T) return T;
  T = await import(TFJS_CDN);
  if (T.env) {
    T.env.allowLocalModels = false;
    T.env.useBrowserCache = true;
    if (T.env.backends && T.env.backends.onnx && T.env.backends.onnx.wasm) {
      // Single-threaded WASM without nested proxy workers keeps Safari Web App memory usage low and stable.
      T.env.backends.onnx.wasm.numThreads = 1;
      T.env.backends.onnx.wasm.proxy = false;
    }
  }
  return T;
}

async function detectDevice() {
  try {
    if (typeof navigator !== "undefined" && navigator.gpu) {
      const adapter = await navigator.gpu.requestAdapter();
      if (adapter) return "webgpu";
    }
  } catch {}
  return "wasm";
}

async function loadModel(reqId, modelId) {
  if (pipe && loadedId === modelId) {
    self.postMessage({ type: "ready", id: reqId, model: modelId, device: loadedDevice });
    return;
  }
  if (pipe) {
    try { if (typeof pipe.dispose === "function") await pipe.dispose(); } catch {}
    pipe = null;
    loadedId = "";
  }
  const lib = await ensureLib();
  const preferred = await detectDevice();
  const onProgress = info => {
    if (!info) return;
    const pct = typeof info.progress === "number" ? info.progress / 100 : (info.status === "ready" ? 1 : 0.08);
    const file = info.file ? (" " + String(info.file).split("/").pop()) : "";
    const text = info.status === "progress"
      ? ("Downloading" + file + "…")
      : (info.status === "ready" ? "Ready!" : ("Loading" + file + "…"));
    self.postMessage({ type: "progress", id: reqId, progress: Math.max(0.04, Math.min(1, pct)), text });
  };

  try {
    pipe = await lib.pipeline("text-generation", modelId, { dtype: "q4", device: preferred, progress_callback: onProgress });
    loadedDevice = preferred;
  } catch (err) {
    if (preferred === "webgpu") {
      // Automatic fallback to universal WASM if WebGPU shader compilation fails on this GPU/driver.
      pipe = await lib.pipeline("text-generation", modelId, { dtype: "q4", device: "wasm", progress_callback: onProgress });
      loadedDevice = "wasm";
    } else {
      throw err;
    }
  }
  loadedId = modelId;
  self.postMessage({ type: "ready", id: reqId, model: modelId, device: loadedDevice });
}

async function runChat(reqId, modelId, messages) {
  await loadModel(reqId, modelId);
  const lib = await ensureLib();
  const stopper = lib.InterruptableStoppingCriteria ? new lib.InterruptableStoppingCriteria() : null;
  activeStopper = stopper;

  let full = "";
  const genOpts = {
    max_new_tokens: 384,
    do_sample: false,
    repetition_penalty: 1.12,
    ...(stopper ? { stopping_criteria: [stopper] } : {})
  };

  if (lib.TextStreamer && pipe.tokenizer) {
    genOpts.streamer = new lib.TextStreamer(pipe.tokenizer, {
      skip_prompt: true,
      skip_special_tokens: true,
      callback_function: piece => {
        if (!piece) return;
        full += piece;
        self.postMessage({ type: "delta", id: reqId, delta: piece });
      }
    });
  }

  try {
    const out = await pipe(messages, genOpts);
    if (!full && Array.isArray(out) && out[0] && out[0].generated_text) {
      const gt = out[0].generated_text;
      if (Array.isArray(gt)) {
        const last = gt[gt.length - 1];
        full = String((last && last.content) || "");
      } else {
        full = String(gt || "");
      }
      if (full) self.postMessage({ type: "delta", id: reqId, delta: full });
    }
    self.postMessage({ type: "done", id: reqId, text: full, aborted: !!(stopper && stopper.interrupted), device: loadedDevice });
  } finally {
    if (activeStopper === stopper) activeStopper = null;
  }
}

self.addEventListener("message", async e => {
  const d = e.data || {};
  if (d.type === "abort") {
    if (activeStopper && typeof activeStopper.interrupt === "function") activeStopper.interrupt();
    return;
  }
  try {
    if (d.type === "load") {
      await loadModel(d.id, d.model);
    } else if (d.type === "chat") {
      await runChat(d.id, d.model, d.messages || []);
    }
  } catch (err) {
    const raw = (typeof err === "number" || /^\s*\d{6,12}\s*$/.test(String(err || "")))
      ? "WASM_OOM"
      : ((err && err.message) ? err.message : String(err || "Offline AI error"));
    self.postMessage({ type: "error", id: d.id, error: raw });
  }
});
