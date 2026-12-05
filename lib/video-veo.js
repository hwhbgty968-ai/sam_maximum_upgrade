// Optional Google Veo native text-to-video helper (uses existing GEMINI_API_KEY when Veo is enabled on the project).
// Fails fast and caches unavailability for 10 minutes so free-tier keys fall back immediately to Ezer's AI Action Film engine.
const BASE = "https://generativelanguage.googleapis.com/v1beta";
let downUntil = 0;

function apiKey() {
  const k = (process.env.GEMINI_API_KEY || "").trim();
  if (!k || k.length < 10 || /replace_with|^Sam_AI/i.test(k)) return null;
  return k;
}

function modelId() {
  return (process.env.EZER_VEO_MODEL || "veo-2.0-generate-001").trim();
}

function available() {
  return !!apiKey() && Date.now() >= downUntil;
}

function aspectForShape(shape) {
  return shape === "9:16" ? "9:16" : "16:9";
}

function markDownIfPermanent(status, msg) {
  if ([401, 403, 404, 429].includes(status) || /billing|quota|not found|permission|enable/i.test(String(msg || ""))) {
    downUntil = Date.now() + 10 * 60 * 1000;
  }
}

async function start({ prompt, shape = "16:9" }) {
  const key = apiKey();
  if (!key || Date.now() < downUntil) return { available: false, reason: "Veo not active on this key" };
  const url = `${BASE}/models/${encodeURIComponent(modelId())}:predictLongRunning`;
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      instances: [{ prompt: String(prompt || "").trim().slice(0, 800) }],
      parameters: { sampleCount: 1, aspectRatio: aspectForShape(shape) }
    }),
    signal: AbortSignal.timeout(15000)
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok || !data.name) {
    const msg = data?.error?.message || `HTTP ${r.status}`;
    markDownIfPermanent(r.status, msg);
    return { available: false, reason: msg };
  }
  return { available: true, operation: String(data.name), model: modelId() };
}

async function poll(operationName) {
  const key = apiKey();
  const op = String(operationName || "").trim();
  if (!key || !/^(models\/[^/]+\/)?operations\/[A-Za-z0-9._-]+$/.test(op)) {
    throw Object.assign(new Error("Invalid video operation."), { status: 400 });
  }
  const r = await fetch(`${BASE}/${op}`, {
    headers: { "x-goog-api-key": key },
    signal: AbortSignal.timeout(15000)
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = data?.error?.message || `HTTP ${r.status}`;
    markDownIfPermanent(r.status, msg);
    throw Object.assign(new Error(msg), { status: 502 });
  }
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
  const key = apiKey();
  const u = String(uri || "").trim();
  if (!key || !u.startsWith("https://generativelanguage.googleapis.com/")) {
    throw Object.assign(new Error("Invalid video download URI."), { status: 400 });
  }
  const r = await fetch(u, {
    headers: { "x-goog-api-key": key },
    redirect: "follow",
    signal: AbortSignal.timeout(30000)
  });
  if (!r.ok) throw Object.assign(new Error(`Could not download Veo video (${r.status}).`), { status: 502 });
  return { buffer: Buffer.from(await r.arrayBuffer()), mime: r.headers.get("content-type") || "video/mp4" };
}

module.exports = { available, modelId, start, poll, fetchVideoBytes };
