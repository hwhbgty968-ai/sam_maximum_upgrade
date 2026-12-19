// Google AI Studio (Gemini API) image generation & editing.
// Supports both the Interactions API (Nano Banana 3 HD/transparent, Nano Banana 2.1)
// and generateContent (auto-discovered key models + Nano Banana fallback), using only current models.
const BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const INTERACTIONS_URL = "https://generativelanguage.googleapis.com/v1beta/interactions";
const API_REVISION = "2026-05-20";

const PREFERRED = [
  "gemini-nano-banana-2.1",
  "gemini-3.1-flash-lite-image",
  "gemini-3-pro-image",
  "gemini-nano-banana-3"
];
const FAST_MODELS = [
  "gemini-nano-banana-2.1",
  "gemini-3.1-flash-lite-image",
  "gemini-3-pro-image"
];
const HD_MODELS = [
  "gemini-nano-banana-3",
  "gemini-nano-banana-2.1",
  "gemini-3-pro-image",
  "gemini-3.1-flash-lite-image"
];
const RATIO = { "1024x1024": "1:1", "1536x1024": "3:2", "1024x1536": "2:3" };
const BAD = /^(replace_with|your[_-]|changeme|example|test$|sam_ai_gpt$)/i;

let fetchImpl = (...a) => fetch(...a);
let discovered = null; // { key, at, ids }

function apiKey() {
  const k = (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "").trim();
  return k && k.length >= 10 && !BAD.test(k) ? k : null;
}

const available = () => !!apiKey();
const configured = available;
const strip = id => String(id || "").replace(/^models\//, "").trim();
const isImageModel = id => /(nano-banana|image|imagen)/i.test(id) && !/embedding|aqa|veo|tts|audio/i.test(id);

function rank(id) {
  const s = strip(id);
  const p = PREFERRED.indexOf(s);
  if (p >= 0) return p;
  if (/flash-lite-image/i.test(s)) return 10;
  if (/flash.*image/i.test(s)) return 15;
  if (/nano-banana/i.test(s)) return 20;
  if (/pro.*image/i.test(s)) return 30;
  return 50;
}

async function readJson(res) {
  try {
    if (typeof res.json === "function") return await res.json();
    if (typeof res.text === "function") return JSON.parse(await res.text());
  } catch {}
  return {};
}

async function discoverModels(k) {
  if (discovered && discovered.key === k && Date.now() - discovered.at < 15 * 60 * 1000) return discovered.ids;
  try {
    const r = await fetchImpl(`${BASE}?pageSize=200`, {
      headers: { "x-goog-api-key": k },
      signal: AbortSignal.timeout(8000)
    });
    if (!r.ok) return null;
    const j = await readJson(r);
    const list = Array.isArray(j.models) ? j.models : [];
    const ids = list
      .filter(m => {
        const id = strip(m?.name);
        const methods = Array.isArray(m?.supportedGenerationMethods) ? m.supportedGenerationMethods : [];
        return isImageModel(id) && (!methods.length || methods.includes("generateContent"));
      })
      .map(m => strip(m.name))
      .sort((a, b) => rank(a) - rank(b));
    discovered = { key: k, at: Date.now(), ids };
    return ids;
  } catch {
    return null;
  }
}

function model(listedIds, opts = {}) {
  const pin = (process.env.EZER_GEMINI_IMAGE_MODEL || "").trim();
  if (pin) return strip(pin);
  if (Array.isArray(listedIds) && listedIds.length) {
    const hits = listedIds.map(strip).filter(isImageModel).sort((a, b) => rank(a) - rank(b));
    if (hits.length) return hits[0];
  }
  return (opts && (opts.quality === "hd" || opts.transparent)) ? HD_MODELS[0] : PREFERRED[0];
}

async function candidates(listedIds, opts = {}) {
  const pin = (process.env.EZER_GEMINI_IMAGE_MODEL || "").trim();
  const baseList = (opts && (opts.quality === "hd" || opts.transparent)) ? HD_MODELS : PREFERRED;
  if (pin) return [...new Set([strip(pin), ...baseList])].slice(0, 4);
  if (Array.isArray(listedIds) && listedIds.length) {
    const hits = [...new Set(listedIds.map(strip).filter(isImageModel))].sort((a, b) => rank(a) - rank(b));
    if (hits.length) return hits.slice(0, 4);
  }
  const k = apiKey();
  if (k) {
    const found = await discoverModels(k);
    if (found && found.length) return found.slice(0, 4);
  }
  return baseList.slice(0, 4);
}

function scrub(s) {
  return String(s || "")
    .replace(/AIza[A-Za-z0-9_-]{8,}/g, "AIza***")
    .replace(/gem-[A-Za-z0-9_-]{6,}/g, "gem-***")
    .replace(/key=[^&\s"]+/gi, "key=***");
}

function extractImageFromInteraction(data) {
  if (!data || typeof data !== "object") return null;
  if (data.output_image && data.output_image.data) {
    return {
      data: data.output_image.data,
      mime: data.output_image.mime_type || data.output_image.mimeType || "image/png"
    };
  }
  const steps = Array.isArray(data.steps) ? data.steps : [];
  for (let i = steps.length - 1; i >= 0; i--) {
    const content = Array.isArray(steps[i]?.content) ? steps[i].content : [];
    for (const part of content) {
      if (part && part.type === "image" && part.data) {
        return { data: part.data, mime: part.mime_type || part.mimeType || "image/png" };
      }
    }
  }
  const outputs = Array.isArray(data.outputs) ? data.outputs : [];
  for (const part of outputs) {
    if (part && part.type === "image" && part.data) {
      return { data: part.data, mime: part.mime_type || part.mimeType || "image/png" };
    }
  }
  return null;
}

async function callInteractions(k, m, { prompt, size, image, quality, transparent }) {
  const input = image
    ? [
        { type: "image", data: image.buffer.toString("base64"), mime_type: image.mime || image.mimetype || "image/png" },
        { type: "text", text: prompt }
      ]
    : prompt;
  const responseFormat = {
    type: "image",
    mime_type: "image/png",
    aspect_ratio: RATIO[size] || "1:1",
    image_size: quality === "hd" ? "2K" : "1K"
  };
  if (transparent && m === "gemini-nano-banana-3") {
    responseFormat.background = "transparent";
  }
  const res = await fetchImpl(INTERACTIONS_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": k,
      "Api-Revision": API_REVISION
    },
    body: JSON.stringify({ model: m, input, response_format: responseFormat }),
    signal: AbortSignal.timeout(90000)
  });
  const j = await readJson(res);
  if (!res.ok) {
    const msg = scrub(j?.error?.message || `HTTP ${res.status}`);
    return { ok: false, status: res.status, msg };
  }
  const img = extractImageFromInteraction(j);
  if (img) {
    return {
      ok: true,
      data: Buffer.from(img.data, "base64"),
      mime: img.mime || "image/png",
      model: m
    };
  }
  return { ok: false, status: 200, noImage: true, msg: "no picture returned" };
}

async function callGenerateContent(k, m, { prompt, size, image }, withImageConfig = true, withSys = true) {
  const parts = [{ text: prompt }];
  if (image) {
    parts.push({
      inlineData: {
        mimeType: image.mime || image.mimetype || "image/png",
        data: image.buffer.toString("base64")
      }
    });
  }
  const generationConfig = { responseModalities: ["TEXT", "IMAGE"] };
  if (withImageConfig && size && RATIO[size]) {
    generationConfig.imageConfig = { aspectRatio: RATIO[size] };
  }
  const payload = { contents: [{ role: "user", parts }], generationConfig };
  if (image && withSys) {
    payload.systemInstruction = {
      parts: [{ text: "Edit the provided image precisely as requested while keeping the rest of the photo natural and consistent. Output the edited image." }]
    };
  }
  const res = await fetchImpl(`${BASE}/${encodeURIComponent(m)}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": k },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(90000)
  });
  const j = await readJson(res);
  if (!res.ok) {
    const msg = scrub(j?.error?.message || `HTTP ${res.status}`);
    if (withImageConfig && res.status === 400 && /imageConfig|aspectRatio|unknown name|not supported|systemInstruction/i.test(msg)) {
      return callGenerateContent(k, m, { prompt, size, image }, false, false);
    }
    return { ok: false, status: res.status, msg };
  }
  const cand = j?.candidates?.[0];
  const block = j?.promptFeedback?.blockReason || cand?.finishReason || "";
  const outParts = cand?.content?.parts || [];
  const imgPart = outParts.find(p => (p.inlineData || p.inline_data)?.data);
  if (imgPart) {
    const inline = imgPart.inlineData || imgPart.inline_data;
    return {
      ok: true,
      data: Buffer.from(inline.data, "base64"),
      mime: inline.mimeType || inline.mime_type || "image/png",
      model: m
    };
  }
  if (/SAFETY|PROHIBITED|BLOCKLIST|RECITATION/i.test(block)) {
    return { ok: false, status: 422, safety: true, msg: `blocked (${block})` };
  }
  return { ok: false, status: 200, noImage: true, msg: "no picture returned" };
}

async function run({ prompt, size, image, listedIds, quality, transparent, useInteractions }) {
  const k = apiKey();
  if (!k) throw Object.assign(new Error("Google AI Studio (GEMINI_API_KEY) is not configured."), { status: 503 });

  const list = await candidates(listedIds, { quality, transparent });
  const tried = [];
  let sawQuota = false, sawRate = false, sawAuth = false, lastStatus = 502;

  for (const m of list) {
    const preferInteractions = !!useInteractions || (m === "gemini-nano-banana-3" && (quality === "hd" || !!transparent));
    let r = preferInteractions
      ? await callInteractions(k, m, { prompt, size, image, quality, transparent })
      : await callGenerateContent(k, m, { prompt, size, image }, true);

    // If Interactions API returned 404/400 (not safety) or empty payload, cleanly try generateContent on the same model.
    if (!r.ok && preferInteractions && (r.noImage || r.status === 404 || (r.status === 400 && !/safety|policy|blocked/i.test(r.msg)))) {
      r = await callGenerateContent(k, m, { prompt, size, image }, true);
    }

    if (r.ok) {
      return { data: r.data, buffer: r.data, mime: r.mime, model: r.model, provider: "gemini" };
    }

    tried.push(`${m}: ${r.status} ${r.msg}`);
    lastStatus = r.status;

    if (r.safety || (r.status === 400 && /safety|policy|blocked|prohibited|harm/i.test(r.msg))) {
      throw Object.assign(
        new Error("That picture can't be made (it was blocked by the image safety filter). No credits were charged."),
        { status: 422, detail: scrub(tried.join(" | ")).slice(0, 400) }
      );
    }
    if (r.status === 401 || r.status === 403) {
      sawAuth = true;
      break;
    }
    if (r.status === 429) {
      sawRate = true;
      if (/quota|limit:\s*0|billing|free.?tier/i.test(r.msg)) sawQuota = true;
      continue;
    }
    if (r.status === 404 || r.status === 400) continue;
    if (r.noImage) {
      throw Object.assign(
        new Error("Google AI Studio returned no picture. Try rephrasing your prompt. No credits were charged."),
        { status: 502, detail: scrub(tried.join(" | ")).slice(0, 400) }
      );
    }
  }

  const detail = scrub(tried.join(" | ")).slice(0, 400);
  if (sawAuth) {
    throw Object.assign(
      new Error("Google AI Studio image generation failed due to API key permissions. No credits were charged."),
      { status: 503, upstream: lastStatus, detail }
    );
  }
  if (sawQuota) {
    throw Object.assign(
      new Error("Google AI Studio has no image quota on this billing plan. No credits were charged."),
      { status: 429, quota: true, detail, hint: "Add billing to the Google project for GEMINI_API_KEY in Google AI Studio." }
    );
  }
  if (sawRate) {
    throw Object.assign(
      new Error("Google AI Studio image generation is busy right now. Try again in a moment. No credits were charged."),
      { status: 429, detail }
    );
  }
  throw Object.assign(
    new Error("Google AI Studio image generation failed. No credits were charged."),
    { status: 502, detail }
  );
}

function setFetch(fn) { fetchImpl = fn; }
function _reset() { discovered = null; }

module.exports = {
  available,
  configured,
  model,
  candidates,
  run,
  setFetch,
  _reset,
  PREFERRED,
  FAST_MODELS,
  HD_MODELS
};
