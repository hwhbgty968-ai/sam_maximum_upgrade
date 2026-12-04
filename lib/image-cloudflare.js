// Free pictures through Cloudflare Workers AI (FLUX.1 schnell), within Cloudflare's daily free allocation.
// New square pictures only: this model has no size choice here and can't edit photos.
// FLUX has no safety filter we can rely on, so every description is checked first (word list, then Llama Guard).
// If that check can't run, no picture is made here.
const MODEL = "@cf/black-forest-labs/flux-1-schnell";
const GUARD = "@cf/meta/llama-guard-3-8b";
let fetchImpl = (...a) => fetch(...a);
const setFetch = f => { fetchImpl = f; };
const account = () => { const a = (process.env.CLOUDFLARE_ACCOUNT_ID || "").trim(); return /^[a-f0-9]{32}$/i.test(a) ? a : null; };
const token = () => { const t = (process.env.CLOUDFLARE_API_TOKEN || "").trim(); return t.length >= 20 && !/\s/.test(t) ? t : null; };
const available = () => !!(account() && token());
const fail = (status, message, extra = {}) => Object.assign(new Error(message), { status }, extra);
const blocked = detail => fail(422, "That picture can't be made (it was blocked by the image safety filter). No credits were charged.", { final: true, detail });
const BANNED = /\b(nude|nudes|nudity|naked|topless|porn\w*|nsfw|hentai|erotic\w*|sexual\w*|sexy|genitals?|lingerie)\b/i;

async function call(model, body) {
  const r = await fetchImpl(`https://api.cloudflare.com/client/v4/accounts/${account()}/ai/run/${model}`, {
    method: "POST", signal: AbortSignal.timeout(60000),
    headers: { Authorization: "Bearer " + token(), "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  let j = null; try { j = JSON.parse(await r.text()); } catch {}
  if (!r.ok || !j || j.success === false) {
    const why = String(j?.errors?.map(e => e.message).join("; ") || "no readable reply").replace(/\s+/g, " ").slice(0, 200);
    const detail = `cloudflare(${model.split("/").pop()}): ${r.status} ${why}`;
    if (r.status === 429) throw fail(429, "Today's free pictures are used up or busy. Try again after midnight (UTC). No credits were charged.", { detail });
    throw fail(r.status === 401 || r.status === 403 ? 503 : 502, "The free picture service didn't work just now. No credits were charged.", { detail });
  }
  return j.result;
}

async function checkPrompt(prompt) {
  if (BANNED.test(prompt)) throw blocked("blocked by Ezer's word list");
  const out = (await call(GUARD, { messages: [{ role: "user", content: "Make a picture of: " + prompt }] }))?.response;
  const text = typeof out === "string" ? out.trim().toLowerCase() : null;
  if (out?.safe === true || (text && /^safe\b/.test(text))) return;
  if (out?.safe === false || (text && /^unsafe\b/.test(text))) throw blocked("blocked by Llama Guard " + String(out?.categories || text.replace(/^unsafe\s*/, "")).slice(0, 60));
  throw fail(502, "The picture safety check didn't answer. No credits were charged.", { detail: "cloudflare safety check: unreadable reply" });
}

// -> { data: Buffer, mime, model }
async function run({ prompt }) {
  if (!available()) throw fail(503, "Free pictures aren't connected.");
  const text = String(prompt).slice(0, 2000);
  await checkPrompt(text);
  const data = Buffer.from(String((await call(MODEL, { prompt: text, steps: 4 }))?.image || ""), "base64");
  if (data.length < 4 || data[0] !== 0xff || data[1] !== 0xd8) throw fail(502, "The free picture service returned no picture. No credits were charged.", { detail: "cloudflare: no JPEG in the reply" });
  return { data, mime: "image/jpeg", model: MODEL.split("/").pop() };
}
module.exports = { MODEL, GUARD, available, run, setFetch };
