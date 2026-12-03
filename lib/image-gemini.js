// Gemini image generation/editing over Google's native REST API (server-side only; the key never leaves the server).
// Used when OpenAI image generation isn't available (no credits, no key) — or first, if EZER_IMAGE_PROVIDER=gemini.
const PREFERRED = ["gemini-3-pro-image", "gemini-3-pro-image-preview", "nano-banana-pro-preview", "gemini-nano-banana-2.1", "gemini-2.5-flash-image"];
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

// -> { data: Buffer, mime }. Throws with .status; never returns a placeholder.
async function run({ prompt, size, image, listedIds }) {
  const k = key(); if (!k) throw fail(503, "Gemini image generation isn't connected (no GEMINI_API_KEY).");
  const m = model(listedIds), parts = [{ text: String(prompt) }];
  if (image) parts.push({ inlineData: { mimeType: image.mime, data: image.buffer.toString("base64") } });
  const r = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent`, {
    method: "POST", signal: AbortSignal.timeout(90000),
    headers: { "Content-Type": "application/json", "x-goog-api-key": k },
    body: JSON.stringify({ contents: [{ role: "user", parts }], generationConfig: { responseModalities: ["TEXT", "IMAGE"], imageConfig: { aspectRatio: RATIO[size] || "1:1" } } })
  });
  const text = typeof r.text === "function" ? await r.text() : "";
  let j = null; try { j = JSON.parse(text); } catch {}
  if (!r.ok) {
    const msg = String(j?.error?.message || text || "").replace(/key=[^&\s"]+/gi, "key=***").slice(0, 200);
    if (r.status === 429) throw fail(429, "Image generation is busy right now. Try again in a minute. No credits were charged.");
    if (r.status === 400 && /safety|blocked|policy/i.test(msg)) throw fail(422, "That picture can't be made (it was blocked by the image safety filter). No credits were charged.");
    throw fail(r.status === 401 || r.status === 403 ? 503 : 502, `The image provider said no (${r.status}${msg ? ": " + msg : ""}). No credits were charged.`);
  }
  const cand = j?.candidates?.[0], got = (cand?.content?.parts || []).map(p => p.inlineData || p.inline_data).find(d => d?.data);
  if (!got) {
    const why = j?.promptFeedback?.blockReason || cand?.finishReason;
    if (/SAFETY|BLOCK|PROHIBITED|IMAGE_OTHER/i.test(String(why || ""))) throw fail(422, "That picture can't be made (it was blocked by the image safety filter). No credits were charged.");
    throw fail(502, "The image provider returned no picture. No credits were charged.");
  }
  return { data: Buffer.from(got.data, "base64"), mime: got.mimeType || got.mime_type || "image/png", model: m };
}
module.exports = { available, model, run, setFetch, PREFERRED };
