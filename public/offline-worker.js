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

function cleanArtifacts(text) {
  return String(text || "")
    .replace(/<\|(?:im_end|im_start|eot_id|end_of_text|endoftext)\|>/gi, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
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
  let dlStart = 0;
  let dlLastLoaded = 0;
  const onProgress = info => {
    if (!info) return;
    const pct = typeof info.progress === "number" ? info.progress / 100 : (info.status === "ready" ? 1 : 0.08);
    const file = info.file ? (" " + String(info.file).split("/").pop()) : "";
    let speed = "";
    if (info.status === "progress" && typeof info.loaded === "number" && info.loaded > 0) {
      if (!dlStart || info.loaded < dlLastLoaded) dlStart = Date.now();
      dlLastLoaded = info.loaded;
      const secs = Math.max(0.25, (Date.now() - dlStart) / 1000);
      const mbps = (info.loaded / (1024 * 1024)) / secs;
      if (mbps >= 0.1) speed = " · " + mbps.toFixed(1) + " MB/s";
    }
    const text = info.status === "progress"
      ? ("Downloading" + file + speed)
      : (info.status === "ready" ? "Ready!" : ("Loading" + file + "…"));
    self.postMessage({ type: "progress", id: reqId, progress: Math.max(0.04, Math.min(1, pct)), text });
  };

  try {
    pipe = await lib.pipeline("text-generation", modelId, { dtype: "q4", device: preferred, progress_callback: onProgress });
    loadedDevice = preferred;
  } catch (err) {
    if (preferred === "webgpu") {
      pipe = await lib.pipeline("text-generation", modelId, { dtype: "q4", device: "wasm", progress_callback: onProgress });
      loadedDevice = "wasm";
    } else {
      throw err;
    }
  }
  loadedId = modelId;
  self.postMessage({ type: "ready", id: reqId, model: modelId, device: loadedDevice });
}

async function runChat(reqId, modelId, messages, maxTokens) {
  await loadModel(reqId, modelId);
  const lib = await ensureLib();
  const stopper = lib.InterruptableStoppingCriteria ? new lib.InterruptableStoppingCriteria() : null;
  activeStopper = stopper;

  let full = "";
  let chunks = 0;
  const startedAt = Date.now();
  const isTiny = /135M|360M/i.test(modelId);

  const genOpts = {
    max_new_tokens: maxTokens > 0 ? Math.min(900, maxTokens) : (isTiny ? 240 : 384),
    do_sample: false,
    // Gentle penalty only: a strong one (or banning repeated n-grams) stops the model restating the question's own
    // words ("1966 World Cup"), which is exactly what makes tiny models answer a different question.
    repetition_penalty: isTiny ? 1.1 : 1.05,
    ...(stopper ? { stopping_criteria: [stopper] } : {})
  };

  if (lib.TextStreamer && pipe.tokenizer) {
    genOpts.streamer = new lib.TextStreamer(pipe.tokenizer, {
      skip_prompt: true,
      skip_special_tokens: true,
      callback_function: piece => {
        if (!piece) return;
        const cleanPiece = piece.replace(/<\|(?:im_end|im_start|eot_id|end_of_text|endoftext)\|>/gi, "");
        if (!cleanPiece) return;
        chunks++;
        full += cleanPiece;
        self.postMessage({ type: "delta", id: reqId, delta: cleanPiece });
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
      full = cleanArtifacts(full);
      if (full) self.postMessage({ type: "delta", id: reqId, delta: full });
    }
    const elapsedSec = Math.max(0.1, (Date.now() - startedAt) / 1000);
    const tokPerSec = chunks > 1 ? Math.round((chunks / elapsedSec) * 10) / 10 : null;
    self.postMessage({
      type: "done",
      id: reqId,
      text: cleanArtifacts(full),
      aborted: !!(stopper && stopper.interrupted),
      device: loadedDevice,
      tokPerSec
    });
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
      await runChat(d.id, d.model, d.messages || [], d.maxTokens || 0);
    }
  } catch (err) {
    const raw = (typeof err === "number" || /^\s*\d{6,12}\s*$/.test(String(err || "")))
      ? "WASM_OOM"
      : ((err && err.message) ? err.message : String(err || "Offline AI error"));
    self.postMessage({ type: "error", id: d.id, error: raw });
  }
});
