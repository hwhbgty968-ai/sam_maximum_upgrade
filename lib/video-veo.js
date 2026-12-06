// Multi-provider native frame-by-frame AI video generator:
// 1. OpenAI Sora 2 (POST /v1/videos) using existing OPENAI_API_KEY when Sora access is enabled.
// 2. Google Veo 3 Fast -> Veo 2 (predictLongRunning) using existing GEMINI_API_KEY when Veo is enabled.
// 3. HuggingFace Free Text-to-Video (Wan2.1 / LTX-Video) when HF_TOKEN is configured.
// Each provider caches permanent auth/billing failures for 10 minutes so fallback to Ezer's free 30fps Hybrid AI engine is instant.
const crypto = require("crypto");
const VEO_BASE = "https://generativelanguage.googleapis.com/v1beta";
const HF_BASE = "https://router.huggingface.co/hf-inference/models";
let soraDownUntil = 0;
let veoDownUntil = 0;
let hfDownUntil = 0;
const hfBlobs = new Map();

function geminiKey() {
  const k = (process.env.GEMINI_API_KEY || "").trim();
  return k && k.length >= 10 && !/replace_with|^Sam_AI/i.test(k) ? k : null;
}

function openaiKey() {
  const k = (process.env.OPENAI_API_KEY || "").trim();
  return k && k.length >= 10 && !/replace_with|^Sam_AI/i.test(k) ? k : null;
}

function hfToken() {
  const k = (process.env.HF_TOKEN || process.env.HUGGINGFACE_API_KEY || "").trim();
  return k && k.length >= 10 && !/replace_with/i.test(k) ? k : null;
}

function veoModels() {
  if (process.env.EZER_VEO_MODEL) return [process.env.EZER_VEO_MODEL.trim()];
  return ["veo-3.0-fast-generate-001", "veo-2.0-generate-001"];
}

function hfModels() {
  if (process.env.EZER_HF_VIDEO_MODEL) return [process.env.EZER_HF_VIDEO_MODEL.trim()];
  return ["Wan-AI/Wan2.1-T2V-14B", "Lightricks/LTX-Video"];
}

function available() {
  return (!!openaiKey() && Date.now() >= soraDownUntil)
    || (!!geminiKey() && Date.now() >= veoDownUntil)
    || (!!hfToken() && Date.now() >= hfDownUntil);
}

function aspectForShape(shape) {
  return shape === "9:16" ? "9:16" : "16:9";
}

function soraSizeForShape(shape) {
  return shape === "9:16" ? "720x1280" : "1280x720";
}

function keepHfBlob(buffer, mime) {
  const now = Date.now();
  for (const [k, v] of hfBlobs) if (now - v.at > 10 * 60 * 1000 || hfBlobs.size >= 16) hfBlobs.delete(k);
  const id = crypto.randomBytes(12).toString("hex");
  hfBlobs.set(id, { buffer, mime: mime || "video/mp4", at: now });
  return `hf:${id}`;
}

async function start({ prompt, shape = "16:9" }) {
  const clean = String(prompt || "").trim().slice(0, 800);

  // 1. OpenAI Sora 2
  const ok = openaiKey();
  if (ok && Date.now() >= soraDownUntil) {
    try {
      const model = (process.env.EZER_SORA_MODEL || "sora-2").trim();
      const r = await fetch("https://api.openai.com/v1/videos", {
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
  }

  // 2. Google Veo 3 Fast -> Veo 2
  const gk = geminiKey();
  if (gk && Date.now() >= veoDownUntil) {
    let lastReason = "";
    for (const m of veoModels()) {
      try {
        const url = `${VEO_BASE}/models/${encodeURIComponent(m)}:predictLongRunning`;
        const r = await fetch(url, {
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
  }

  // 3. HuggingFace Free Text-to-Video (Wan2.1 / LTX-Video)
  const hfk = hfToken();
  if (hfk && Date.now() >= hfDownUntil) {
    for (const m of hfModels()) {
      try {
        const r = await fetch(`${HF_BASE}/${m}`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${hfk}` },
          body: JSON.stringify({ inputs: clean }),
          signal: AbortSignal.timeout(45000)
        });
        const ct = String(r.headers.get("content-type") || "");
        if (r.ok && /video\/|octet-stream/i.test(ct)) {
          const buf = Buffer.from(await r.arrayBuffer());
          if (buf.length > 4096) {
            const uri = keepHfBlob(buf, ct.includes("webm") ? "video/webm" : "video/mp4");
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
  }

  return { available: false, reason: "No native video diffusion provider active on current server keys" };
}

async function poll(operationName) {
  const op = String(operationName || "").trim();
  // OpenAI Sora 2 polling
  if (op.startsWith("sora:")) {
    const id = op.slice(5);
    const ok = openaiKey();
    if (!ok || !/^[A-Za-z0-9_-]{6,80}$/.test(id)) throw Object.assign(new Error("Invalid Sora video ID."), { status: 400 });
    const r = await fetch(`https://api.openai.com/v1/videos/${encodeURIComponent(id)}`, {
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
  const r = await fetch(`${VEO_BASE}/${op}`, {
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
  if (u.startsWith("hf:")) {
    const hit = hfBlobs.get(u.slice(3));
    if (!hit) throw Object.assign(new Error("Video expired. Generate again."), { status: 410 });
    return { buffer: hit.buffer, mime: hit.mime };
  }
  if (u.startsWith("sora:")) {
    const id = u.slice(5), ok = openaiKey();
    if (!ok || !/^[A-Za-z0-9_-]{6,80}$/.test(id)) throw Object.assign(new Error("Invalid Sora video ID."), { status: 400 });
    const r = await fetch(`https://api.openai.com/v1/videos/${encodeURIComponent(id)}/content`, {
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
  const r = await fetch(u, {
    headers: { "x-goog-api-key": gk },
    redirect: "follow",
    signal: AbortSignal.timeout(30000)
  });
  if (!r.ok) throw Object.assign(new Error(`Could not download Veo video (${r.status}).`), { status: 502 });
  return { buffer: Buffer.from(await r.arrayBuffer()), mime: r.headers.get("content-type") || "video/mp4" };
}

module.exports = { available, modelId: () => veoModels()[0], start, poll, fetchVideoBytes };
