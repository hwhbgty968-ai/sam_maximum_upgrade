// Multi-provider native frame-by-frame AI video generator:
// 1. Google AI Studio — Gemini Omni 1.2 Flash (Interactions API, 3s-15s, 16:9 & 9:16, background polling) using GEMINI_API_KEY.
// 2. Google AI Studio — Veo 3 Fast -> Veo 2 (predictLongRunning) using GEMINI_API_KEY.
// 3. OpenAI Sora 2 (POST /v1/videos) using OPENAI_API_KEY when Sora access is enabled.
// 4. HuggingFace Free Text-to-Video (Wan2.1 / LTX-Video) when HF_TOKEN is configured.
// Each provider caches permanent auth/billing failures for 10 minutes so fallback to Ezer's free 30fps Hybrid AI engine is instant.
const crypto = require("crypto");
const VEO_BASE = "https://generativelanguage.googleapis.com/v1beta";
const INTERACTIONS_URL = "https://generativelanguage.googleapis.com/v1beta/interactions";
const API_REVISION = "2026-05-20";
const HF_BASE = "https://router.huggingface.co/hf-inference/models";

let fetchImpl = (...a) => fetch(...a);
let omniDownUntil = 0;
let soraDownUntil = 0;
let veoDownUntil = 0;
let hfDownUntil = 0;
const hfBlobs = new Map();
const omniBlobs = new Map();

function geminiKey() {
  const k = String(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "").trim();
  return k && k.length >= 16 && !/replace_with|^Sam_AI|^your[-_ ]|^placeholder/i.test(k) ? k : null;
}

function openaiKey() {
  const k = String(process.env.OPENAI_API_KEY || "").trim();
  return k && k.length >= 10 && !/replace_with|^Sam_AI/i.test(k) ? k : null;
}

function hfToken() {
  const k = String(process.env.HF_TOKEN || process.env.HUGGINGFACE_API_KEY || "").trim();
  return k && k.length >= 10 && !/replace_with/i.test(k) ? k : null;
}

function omniModel() {
  return String(process.env.EZER_GEMINI_VIDEO_MODEL || "gemini-omni-1.2-flash").trim();
}

function veoModels() {
  if (process.env.EZER_VEO_MODEL) return [process.env.EZER_VEO_MODEL.trim()];
  return ["veo-3.0-fast-generate-001", "veo-2.0-generate-001"];
}

function hfModels() {
  if (process.env.EZER_HF_VIDEO_MODEL) return [process.env.EZER_HF_VIDEO_MODEL.trim()];
  return ["Wan-AI/Wan2.1-T2V-14B", "Lightricks/LTX-Video"];
}

function providers() {
  const now = Date.now();
  return {
    googleAiStudio: !!geminiKey() && (now >= omniDownUntil || now >= veoDownUntil),
    omni: !!geminiKey() && now >= omniDownUntil,
    veo: !!geminiKey() && now >= veoDownUntil,
    sora: !!openaiKey() && now >= soraDownUntil,
    hf: !!hfToken() && now >= hfDownUntil
  };
}

function available() {
  const p = providers();
  return p.omni || p.veo || p.sora || p.hf;
}

function aspectForShape(shape) {
  return shape === "9:16" ? "9:16" : "16:9";
}

function soraSizeForShape(shape) {
  return shape === "9:16" ? "720x1280" : "1280x720";
}

function clampOmniDuration(duration) {
  const n = Math.round(Number(duration) || 10);
  return `${Math.max(3, Math.min(15, n))}s`;
}

function keepBlob(map, prefix, buffer, mime, maxItems = 12) {
  const now = Date.now();
  for (const [k, v] of map) if (now - v.at > 10 * 60 * 1000 || map.size >= maxItems) map.delete(k);
  const id = crypto.randomBytes(12).toString("hex");
  map.set(id, { buffer, mime: mime || "video/mp4", at: now });
  return `${prefix}:${id}`;
}

function extractVideoFromInteraction(data) {
  if (!data || typeof data !== "object") return null;
  if (data.output_video && (data.output_video.data || data.output_video.uri)) {
    return {
      data: data.output_video.data || null,
      uri: data.output_video.uri || null,
      mime: data.output_video.mime_type || data.output_video.mimeType || "video/mp4"
    };
  }
  const steps = Array.isArray(data.steps) ? data.steps : [];
  for (let i = steps.length - 1; i >= 0; i--) {
    const content = Array.isArray(steps[i]?.content) ? steps[i].content : [];
    for (const part of content) {
      if (part && part.type === "video" && (part.data || part.uri)) {
        return {
          data: part.data || null,
          uri: part.uri || null,
          mime: part.mime_type || part.mimeType || "video/mp4"
        };
      }
    }
  }
  const outputs = Array.isArray(data.outputs) ? data.outputs : [];
  for (const part of outputs) {
    if (part && part.type === "video" && (part.data || part.uri)) {
      return {
        data: part.data || null,
        uri: part.uri || null,
        mime: part.mime_type || part.mimeType || "video/mp4"
      };
    }
  }
  return null;
}

function resolveOmniVideoUri(video) {
  if (!video) return null;
  if (video.uri && String(video.uri).startsWith("https://generativelanguage.googleapis.com/")) {
    return String(video.uri);
  }
  if (video.data) {
    const buf = Buffer.from(video.data, "base64");
    if (buf.length > 0) return keepBlob(omniBlobs, "omni", buf, video.mime || "video/mp4");
  }
  return null;
}

async function tryOmni({ clean, shape, duration, resolution, firstFrame }) {
  const gk = geminiKey();
  if (!gk || Date.now() < omniDownUntil) return null;
  const m = omniModel();
  try {
    const input = firstFrame && firstFrame.data
      ? [
          { type: "image", data: String(firstFrame.data), mime_type: firstFrame.mimeType || "image/png" },
          { type: "text", text: clean }
        ]
      : clean;
    const res = await fetchImpl(INTERACTIONS_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": gk,
        "Api-Revision": API_REVISION
      },
      body: JSON.stringify({
        model: m,
        input,
        background: true,
        response_format: {
          type: "video",
          aspect_ratio: aspectForShape(shape),
          duration: clampOmniDuration(duration),
          resolution: /^(360p|720p|1080p|4k)$/i.test(String(resolution || "")) ? String(resolution).toLowerCase() : "720p"
        }
      }),
      signal: AbortSignal.timeout(20000)
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      if (data.status === "completed") {
        const uri = resolveOmniVideoUri(extractVideoFromInteraction(data));
        if (uri) return { available: true, provider: "google-ai-studio", done: true, uri, model: m };
      }
      if (data.id) {
        return { available: true, provider: "google-ai-studio", operation: `omni:${data.id}`, model: m };
      }
    }
    const msg = data?.error?.message || `HTTP ${res.status}`;
    if ([401, 403, 404, 429].includes(res.status) || /billing|quota|permission|not found|not supported/i.test(msg)) {
      omniDownUntil = Date.now() + 10 * 60 * 1000;
    }
  } catch {
    omniDownUntil = Date.now() + 5 * 60 * 1000;
  }
  return null;
}

async function tryVeo({ clean, shape }) {
  const gk = geminiKey();
  if (!gk || Date.now() < veoDownUntil) return null;
  let lastReason = "";
  for (const m of veoModels()) {
    try {
      const url = `${VEO_BASE}/models/${encodeURIComponent(m)}:predictLongRunning`;
      const r = await fetchImpl(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": gk },
        body: JSON.stringify({ instances: [{ prompt: clean }], parameters: { sampleCount: 1, aspectRatio: aspectForShape(shape) } }),
        signal: AbortSignal.timeout(15000)
      });
      const data = await r.json().catch(() => ({}));
      if (r.ok && data.name) {
        return { available: true, provider: "veo", operation: String(data.name), model: m };
      }
      lastReason = data?.error?.message || `HTTP ${r.status}`;
      if (r.status !== 404) {
        if ([401, 403, 429].includes(r.status) || /billing|quota|permission|enable/i.test(lastReason)) {
          veoDownUntil = Date.now() + 10 * 60 * 1000;
        }
        break;
      }
    } catch {
      veoDownUntil = Date.now() + 10 * 60 * 1000;
      break;
    }
  }
  if (lastReason && /not found/i.test(lastReason)) veoDownUntil = Date.now() + 10 * 60 * 1000;
  return null;
}

async function trySora({ clean, shape }) {
  const ok = openaiKey();
  if (!ok || Date.now() < soraDownUntil) return null;
  try {
    const model = (process.env.EZER_SORA_MODEL || "sora-2").trim();
    const r = await fetchImpl("https://api.openai.com/v1/videos", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${ok}` },
      body: JSON.stringify({ model, prompt: clean, size: soraSizeForShape(shape), seconds: "4" }),
      signal: AbortSignal.timeout(15000)
    });
    const data = await r.json().catch(() => ({}));
    if (r.ok && data.id) {
      return { available: true, provider: "sora", operation: `sora:${data.id}`, model };
    }
    if ([400, 401, 402, 403, 404, 429].includes(r.status)) soraDownUntil = Date.now() + 10 * 60 * 1000;
  } catch {
    soraDownUntil = Date.now() + 10 * 60 * 1000;
  }
  return null;
}

async function tryHf({ clean }) {
  const hfk = hfToken();
  if (!hfk || Date.now() < hfDownUntil) return null;
  for (const m of hfModels()) {
    try {
      const r = await fetchImpl(`${HF_BASE}/${m}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${hfk}` },
        body: JSON.stringify({ inputs: clean }),
        signal: AbortSignal.timeout(45000)
      });
      const ct = String(r.headers.get("content-type") || "");
      if (r.ok && /video\/|octet-stream/i.test(ct)) {
        const buf = Buffer.from(await r.arrayBuffer());
        if (buf.length > 4096) {
          const uri = keepBlob(hfBlobs, "hf", buf, ct.includes("webm") ? "video/webm" : "video/mp4", 16);
          return { available: true, provider: "hf", done: true, uri, model: m };
        }
      }
      if ([401, 402, 403, 429].includes(r.status)) {
        hfDownUntil = Date.now() + 10 * 60 * 1000;
        break;
      }
    } catch {
      hfDownUntil = Date.now() + 5 * 60 * 1000;
    }
  }
  return null;
}

async function start({ prompt, shape = "16:9", duration = 10, resolution = "720p", firstFrame = null }) {
  const clean = String(prompt || "").trim().slice(0, 800);
  const pinned = String(process.env.EZER_VIDEO_PROVIDER || "auto").trim().toLowerCase();
  const ctx = { clean, shape, duration, resolution, firstFrame };

  const order = pinned === "sora" || pinned === "openai"
    ? [trySora, tryOmni, tryVeo, tryHf]
    : pinned === "veo"
      ? [tryVeo, tryOmni, trySora, tryHf]
      : [tryOmni, tryVeo, trySora, tryHf];

  for (const fn of order) {
    const out = await fn(ctx);
    if (out) return out;
  }

  return { available: false, reason: "No native video diffusion provider active on current server keys" };
}

async function poll(operationName) {
  const op = String(operationName || "").trim();

  // Google AI Studio — Gemini Omni 1.2 Flash background interaction polling
  if (op.startsWith("omni:")) {
    const id = op.slice(5);
    const gk = geminiKey();
    if (!gk || !/^[A-Za-z0-9._-]{4,120}$/.test(id)) {
      throw Object.assign(new Error("Invalid Google AI Studio video interaction ID."), { status: 400 });
    }
    const r = await fetchImpl(`${INTERACTIONS_URL}/${encodeURIComponent(id)}`, {
      headers: { "x-goog-api-key": gk, "Api-Revision": API_REVISION },
      signal: AbortSignal.timeout(20000)
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(data?.error?.message || `Google AI Studio HTTP ${r.status}`), { status: 502 });
    const status = String(data.status || "").toLowerCase();
    if (status === "failed" || status === "cancelled" || data.error) {
      throw Object.assign(new Error(data?.error?.message || "Google AI Studio video generation failed."), { status: 502 });
    }
    if (status !== "completed") return { done: false, status: status || "in_progress" };
    const uri = resolveOmniVideoUri(extractVideoFromInteraction(data));
    if (!uri) {
      throw Object.assign(new Error("Google AI Studio finished without a playable video."), { status: 502 });
    }
    return { done: true, uri };
  }

  // OpenAI Sora 2 polling
  if (op.startsWith("sora:")) {
    const id = op.slice(5);
    const ok = openaiKey();
    if (!ok || !/^[A-Za-z0-9_-]{6,80}$/.test(id)) throw Object.assign(new Error("Invalid Sora video ID."), { status: 400 });
    const r = await fetchImpl(`https://api.openai.com/v1/videos/${encodeURIComponent(id)}`, {
      headers: { Authorization: `Bearer ${ok}` },
      signal: AbortSignal.timeout(15000)
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(data?.error?.message || `Sora HTTP ${r.status}`), { status: 502 });
    if (data.status === "failed" || data.status === "cancelled") {
      throw Object.assign(new Error(data?.error?.message || "Sora video generation failed."), { status: 502 });
    }
    if (data.status !== "completed") return { done: false, progress: Number(data.progress) || 0 };
    return { done: true, uri: `sora:${id}` };
  }

  // Google Veo polling
  const gk = geminiKey();
  if (!gk || !/^(models\/[^/]+\/)?operations\/[A-Za-z0-9._-]+$/.test(op)) {
    throw Object.assign(new Error("Invalid video operation."), { status: 400 });
  }
  const r = await fetchImpl(`${VEO_BASE}/${op}`, {
    headers: { "x-goog-api-key": gk },
    signal: AbortSignal.timeout(15000)
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data?.error?.message || `HTTP ${r.status}`), { status: 502 });
  if (!data.done) return { done: false };
  if (data.error) throw Object.assign(new Error(data.error.message || "Veo generation failed."), { status: 502 });
  const resp = data.response || {};
  const samples = resp.generateVideoResponse?.generatedSamples || resp.generatedVideos || [];
  const uri = samples[0]?.video?.uri || "";
  if (!uri || !uri.startsWith("https://generativelanguage.googleapis.com/")) {
    throw Object.assign(new Error("Veo finished without a playable video URI."), { status: 502 });
  }
  return { done: true, uri };
}

async function fetchVideoBytes(uri) {
  const u = String(uri || "").trim();
  if (u.startsWith("omni:")) {
    const hit = omniBlobs.get(u.slice(5));
    if (!hit) throw Object.assign(new Error("Video expired. Generate again."), { status: 410 });
    return { buffer: hit.buffer, mime: hit.mime };
  }
  if (u.startsWith("hf:")) {
    const hit = hfBlobs.get(u.slice(3));
    if (!hit) throw Object.assign(new Error("Video expired. Generate again."), { status: 410 });
    return { buffer: hit.buffer, mime: hit.mime };
  }
  if (u.startsWith("sora:")) {
    const id = u.slice(5), ok = openaiKey();
    if (!ok || !/^[A-Za-z0-9_-]{6,80}$/.test(id)) throw Object.assign(new Error("Invalid Sora video ID."), { status: 400 });
    const r = await fetchImpl(`https://api.openai.com/v1/videos/${encodeURIComponent(id)}/content`, {
      headers: { Authorization: `Bearer ${ok}` },
      signal: AbortSignal.timeout(30000)
    });
    if (!r.ok) throw Object.assign(new Error(`Could not download Sora video (${r.status}).`), { status: 502 });
    return { buffer: Buffer.from(await r.arrayBuffer()), mime: r.headers.get("content-type") || "video/mp4" };
  }
  const gk = geminiKey();
  if (!gk || !u.startsWith("https://generativelanguage.googleapis.com/")) {
    throw Object.assign(new Error("Invalid video download URI."), { status: 400 });
  }
  const r = await fetchImpl(u, {
    headers: { "x-goog-api-key": gk },
    redirect: "follow",
    signal: AbortSignal.timeout(30000)
  });
  if (!r.ok) throw Object.assign(new Error(`Could not download Google AI Studio video (${r.status}).`), { status: 502 });
  return { buffer: Buffer.from(await r.arrayBuffer()), mime: r.headers.get("content-type") || "video/mp4" };
}

function _resetCooldown() {
  omniDownUntil = 0;
  soraDownUntil = 0;
  veoDownUntil = 0;
  hfDownUntil = 0;
}

function setFetch(fn) {
  fetchImpl = fn;
}

module.exports = {
  available,
  providers,
  modelId: () => (geminiKey() ? omniModel() : veoModels()[0]),
  omniModel,
  start,
  poll,
  fetchVideoBytes,
  setFetch,
  _resetCooldown
};
