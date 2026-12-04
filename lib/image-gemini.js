// Gemini image generation/editing over Google's native REST API (server-side only; the key never leaves the server).
// Used when OpenAI image generation isn't available (no credits, no key) — or first, if EZER_IMAGE_PROVIDER=gemini.
// Cheapest first: members pay 25 credits (about $0.05) a picture, and the "Pro" models cost Ezer well over that.
const PREFERRED = ["gemini-nano-banana-2.1", "gemini-3.1-flash-lite-image", "gemini-3.1-flash-image", "gemini-2.5-flash-image", "gemini-2.5-flash-image-preview", "gemini-2.0-flash-exp-image-generation", "gemini-3-pro-image", "gemini-3-pro-image-preview", "nano-banana-pro-preview"];
// What an admin should do when Google has no image quota for the key (shown instead of Google's long raw text).
const QUOTA_HINT = "Add billing to the Google project behind GEMINI_API_KEY (https://aistudio.google.com), or add OpenAI credits (https://platform.openai.com/settings/organization/billing/). Google's image models have no free tier.";
let fetchImpl = (...a) => fetch(...a);
const setFetch = f => { fetchImpl = f; };
const key = () => { const k = (process.env.GEMINI_API_KEY || "").trim(); return k && !/replace_with|^Sam_AI/i.test(k) && k.length >= 10 ? k : null; };
const available = () => !!key();
// The image model: EZER_GEMINI_IMAGE_MODEL, else the best image model the key itself lists, else the default.
function model(listedIds) {
  if (process.env.EZER_GEMINI_IMAGE_MODEL) return process.env.EZER_GEMINI_IMAGE_MODEL.trim();
  const ids = (listedIds || []).map(i => String(i).replace(/^models\//, ""));
  return PREFERRED.find(m => ids.includes(m)) || ids.find(i => /(image|banana)/i.test(i) && !/embed/i.test(i)) || PREFERRED[0];
}
const RATIO = { "1024x1024": "1:1", "1536x1024": "3:2", "1024x1536": "2:3" };
const fail = (status, message) => Object.assign(new Error(message), { status });

// Which image models does THIS key really have? Asked from Google (the chat model list never includes them), cached 10 min.
let disc = { at: 0, ids: [] };
async function discover() {
  const k = key(); if (!k) return [];
  if (Date.now() - disc.at < 10 * 60 * 1000) return disc.ids;
  try {
    const r = await fetchImpl("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", { signal: AbortSignal.timeout(10000), headers: { "x-goog-api-key": k } });
    const j = typeof r.text === "function" ? JSON.parse(await r.text()) : null;
    const ids = (j?.models || []).filter(m => /(image|banana)/i.test(m.name) && !/embed|imagen/i.test(m.name) && (m.supportedGenerationMethods || []).includes("generateContent")).map(m => String(m.name).replace(/^models\//, ""));
    disc = { at: Date.now(), ids };
  } catch { disc = { at: Date.now(), ids: [] }; }
  return disc.ids;
}
const rank = id => { const i = PREFERRED.indexOf(id); return i < 0 ? 99 : i; };
// The order to try: your pinned model, then what the key really has (best first), then the known names.
async function candidates(listedIds) {
  const pinned = process.env.EZER_GEMINI_IMAGE_MODEL ? [process.env.EZER_GEMINI_IMAGE_MODEL.trim()] : [];
  const found = [...(await discover()), ...(listedIds || []).map(i => String(i).replace(/^models\//, "")).filter(i => /(image|banana)/i.test(i) && !/embed/i.test(i))];
  return [...new Set([...pinned, ...found.sort((a, b) => rank(a) - rank(b)), ...(found.length ? [] : PREFERRED)])].slice(0, 4);
}
async function sendGenerate(m, payload, k) {
  const r = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent`, {
    method: "POST", signal: AbortSignal.timeout(60000),
    headers: { "Content-Type": "application/json", "x-goog-api-key": k },
    body: JSON.stringify(payload)
  });
  const text = typeof r.text === "function" ? await r.text() : "";
  let j = null; try { j = JSON.parse(text); } catch {}
  return { r, text, j };
}
async function one(m, { prompt, size, image }, k) {
  const parts = [{ text: String(prompt) }];
  if (image) parts.push({ inlineData: { mimeType: image.mime || "image/png", data: image.buffer.toString("base64") } });
  const genCfg = { responseModalities: ["TEXT", "IMAGE"] };
  if (size && RATIO[size]) genCfg.imageConfig = { aspectRatio: RATIO[size] };
  else if (!image) genCfg.imageConfig = { aspectRatio: "1:1" };
  const payload = { contents: [{ role: "user", parts }], generationConfig: genCfg };
  if (image) {
    payload.systemInstruction = { parts: [{ text: "You are an expert photo editor. Apply the user's requested edit cleanly to the attached image: completely remove any erased object with zero ghosting, blend any replacement naturally into the original lighting and style, and keep every untouched element, text, and detail faithful to the original. Return the edited image as an image output." }] };
  }
  let { r, text, j } = await sendGenerate(m, payload, k);
  // Older Gemini image preview models sometimes reject imageConfig or systemInstruction with 400: retry once with minimal config.
  if (!r.ok && r.status === 400 && /imageConfig|aspectRatio|systemInstruction|unknown name|not supported/i.test(String(j?.error?.message || text || ""))) {
    ({ r, text, j } = await sendGenerate(m, { contents: [{ role: "user", parts }], generationConfig: { responseModalities: ["TEXT", "IMAGE"] } }, k));
  }
  if (!r.ok) {
    const msg = String(j?.error?.message || text || "").replace(/key=[^&\s"]+/gi, "key=***").replace(/\s+/g, " ").slice(0, 300);
    const quota = r.status === 429 && /quota|limit: 0|billing|free.?tier|plan/i.test(msg);
    const e = fail(r.status === 429 ? 429 : r.status === 401 || r.status === 403 ? 503 : 502, "");
    e.upstream = r.status; e.upstreamMessage = msg; e.model = m;
    if (r.status === 400 && /safety|blocked|policy/i.test(msg)) { e.status = 422; e.final = true; e.message = "That picture can't be made (it was blocked by the image safety filter). No credits were charged."; }
    else if (quota) e.quota = true, e.message = "Google says this key has no image quota (image models usually need billing switched on at Google). No credits were charged.";
    else if (r.status === 429) e.message = "Image generation is busy right now. Try again in a minute. No credits were charged.";
    else e.message = `The image provider said no (${r.status}). No credits were charged.`;
    throw e;
  }
  const cand = j?.candidates?.[0], got = (cand?.content?.parts || []).map(p => p.inlineData || p.inline_data).find(d => d?.data);
  if (!got) {
    const why = j?.promptFeedback?.blockReason || cand?.finishReason;
    const e = /SAFETY|BLOCK|PROHIBITED|IMAGE_OTHER/i.test(String(why || "")) ? fail(422, "That picture can't be made (it was blocked by the image safety filter). No credits were charged.") : fail(502, "The image provider returned no picture. No credits were charged.");
    e.final = e.status === 422; e.upstreamMessage = "no image in the reply (" + (why || "no reason") + ")"; e.model = m; throw e;
  }
  return { data: Buffer.from(got.data, "base64"), mime: got.mimeType || got.mime_type || "image/png", model: m };
}

// -> { data: Buffer, mime, model }. Tries up to 4 models; a model that doesn't exist or has no quota moves on to the next.
// On failure the error carries .detail (every model's real reason) for logs and admins; never a placeholder picture.
async function run({ prompt, size, image, listedIds }) {
  const k = key(); if (!k) throw fail(503, "Gemini image generation isn't connected (no GEMINI_API_KEY).");
  const tried = [], models = []; let last = null, noQuota = true;
  for (const m of await candidates(listedIds)) {
    try { return await one(m, { prompt, size, image }, k); }
    catch (e) { last = e; models.push(e.model || m); noQuota = noQuota && e.quota === true; tried.push(`${e.model || m}: ${e.upstream || e.status || "?"} ${e.upstreamMessage || e.message}`); if (e.final) break; }
  }
  const out = last || fail(502, "The image provider failed. No credits were charged.");
  out.detail = tried.join(" | ").slice(0, 900);
  if (models.length && noQuota) out.hint = `${QUOTA_HINT} Tried: ${models.join(", ")}.`;
  throw out;
}
const _reset = () => { disc = { at: 0, ids: [] }; };
module.exports = { available, model, run, setFetch, PREFERRED, discover, candidates, _reset };
