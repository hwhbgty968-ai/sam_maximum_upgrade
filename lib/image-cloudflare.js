// Cloudflare Workers AI image generation & photo editing (server-side only; keys never leave the server).
// Reads CLOUDFLARE_API_TOKEN (or CLOUDFLARE_API_KEY) + CLOUDFLARE_ACCOUNT_ID.
// Active Workers AI models:
//   - Text-to-image: @cf/black-forest-labs/flux-1-schnell -> @cf/black-forest-labs/flux-2-klein-4b -> @cf/leonardo/lucid-origin
//   - Background removal: bria/remove-background (transparent PNG cutout) -> FLUX.2 multi-reference edit fallback
//   - Photo editing: @cf/black-forest-labs/flux-2-klein-4b -> @cf/black-forest-labs/flux-2-dev -> @cf/black-forest-labs/flux-2-klein-9b
//     (FLUX.2 models require multipart/form-data with input_image_0)
const GENERATE_MODELS = [
  "@cf/black-forest-labs/flux-1-schnell",
  "@cf/black-forest-labs/flux-2-klein-4b",
  "@cf/leonardo/lucid-origin",
  "@cf/bytedance/stable-diffusion-xl-lightning"
];
const HD_GENERATE_MODELS = [
  "@cf/black-forest-labs/flux-2-dev",
  "@cf/leonardo/lucid-origin",
  "@cf/black-forest-labs/flux-2-klein-9b",
  "@cf/black-forest-labs/flux-1-schnell"
];
const EDIT_MODELS = [
  "@cf/black-forest-labs/flux-2-klein-4b",
  "@cf/black-forest-labs/flux-2-klein-9b",
  "@cf/black-forest-labs/flux-2-dev"
];
const HD_EDIT_MODELS = [
  "@cf/black-forest-labs/flux-2-klein-9b",
  "@cf/black-forest-labs/flux-2-dev",
  "@cf/black-forest-labs/flux-2-klein-4b"
];
const BG_REMOVE_MODEL = "bria/remove-background";
let briaDownUntil = 0;

const DIMS = {
  "1024x1024": { width: 1024, height: 1024 },
  "1536x1024": { width: 1024, height: 768 },
  "1024x1536": { width: 768, height: 1024 }
};

let fetchImpl = (...a) => fetch(...a);
const setFetch = f => { fetchImpl = f; };

const cleanVal = v => {
  const s = String(v || "").trim();
  return s && !/replace_with|^YOUR_|^Sam_AI/i.test(s) && s.length >= 10 && !/\s/.test(s) ? s : null;
};
const token = () => cleanVal(process.env.CLOUDFLARE_API_TOKEN || process.env.CLOUDFLARE_API_KEY);
const accountId = () => cleanVal(process.env.CLOUDFLARE_ACCOUNT_ID);
const available = () => !!(token() && accountId());

function model(isEdit = false) {
  if (isEdit && process.env.EZER_CLOUDFLARE_EDIT_MODEL) return process.env.EZER_CLOUDFLARE_EDIT_MODEL.trim();
  if (!isEdit && process.env.EZER_CLOUDFLARE_IMAGE_MODEL) return process.env.EZER_CLOUDFLARE_IMAGE_MODEL.trim();
  return isEdit ? EDIT_MODELS[0] : GENERATE_MODELS[0];
}

const wantsBgRemove = p => /\b(remove|erase|delete|strip|clear)\s+(the\s+|all\s+)?background\b|\btransparent\s+background\b|\bno\s+background\b|\bcut\s*out\b/i.test(String(p || ""));
const isFlux2 = m => /flux-2/i.test(String(m || ""));
const fail = (status, message) => Object.assign(new Error(message), { status });

function sanitize(s, tok, acct) {
  let out = String(s || "");
  if (tok) out = out.split(tok).join("***");
  if (acct) out = out.split(acct).join("***");
  return out.replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer ***").replace(/\s+/g, " ").trim().slice(0, 180);
}

function isSafeHttpsUrl(raw) {
  try {
    const u = new URL(String(raw));
    if (u.protocol !== "https:") return false;
    const h = u.hostname.toLowerCase();
    if (h === "localhost" || h === "127.0.0.1" || h === "::1" || h.endsWith(".local") || h.endsWith(".internal")) return false;
    if (/^(10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h)) return false;
    return true;
  } catch {
    return false;
  }
}

// The Cloudflare picture models have no safety filter we can rely on, so every description is checked first
// (word list, then Llama Guard), for new pictures and edits. If the check can't run, nothing is made here.
const GUARD = "@cf/meta/llama-guard-3-8b";
const BANNED = /\b(nude|nudes|nudity|naked|topless|undress\w*|porn\w*|nsfw|hentai|erotic\w*|sexual\w*|sexy|genitals?|lingerie)\b/i;
const blocked = detail => Object.assign(fail(422, "That picture can't be made (it was blocked by the image safety filter). No credits were charged."), { final: true, detail });
async function checkPrompt(prompt, tok, acct) {
  if (BANNED.test(prompt)) throw blocked("blocked by Ezer's word list");
  const noAnswer = why => Object.assign(fail(502, "The picture safety check didn't answer, so no picture was made. No credits were charged."), { detail: "cloudflare safety check: " + why });
  let r, j = null;
  try {
    r = await fetchImpl(`https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(acct)}/ai/run/${GUARD}`, {
      method: "POST", signal: AbortSignal.timeout(15000),
      headers: { Authorization: `Bearer ${tok}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [{ role: "user", content: "Make a picture of: " + prompt }] })
    });
    j = JSON.parse(await r.text());
  } catch (e) { throw noAnswer(sanitize(e.message, tok, acct)); }
  const out = r.ok ? j?.result?.response : null, text = typeof out === "string" ? out.trim().toLowerCase() : "";
  if (out?.safe === true || /^safe\b/.test(text)) return;
  if (out?.safe === false || /^unsafe\b/.test(text)) throw blocked("blocked by Llama Guard");
  throw noAnswer(`${r.status} ${sanitize(j?.errors?.map(x => x.message).join("; ") || "unreadable reply", tok, acct)}`);
}

async function parseImageResponse(r, m, tok, acct) {
  const ct = String(r.headers?.get?.("content-type") || "").toLowerCase();
  if (!r.ok) {
    const raw = typeof r.text === "function" ? await r.text() : "";
    let msg = raw;
    try {
      const j = JSON.parse(raw);
      msg = (j?.errors || []).map(x => x.message || x.code).filter(Boolean).join("; ") || j?.error?.message || j?.message || raw;
    } catch {}
    const cleanMsg = sanitize(msg, tok, acct);
    const status = r.status === 429 ? 429 : (r.status === 401 || r.status === 403 ? 503 : 502);
    const userMsg = r.status === 429
      ? "Cloudflare Workers AI is busy or has reached its daily neuron limit. No credits were charged."
      : (r.status === 401 || r.status === 403)
        ? "Cloudflare rejected the API token or account ID (make sure the token has Workers AI permissions). No credits were charged."
        : `Cloudflare image provider said no (${r.status}). No credits were charged.`;
    const err = fail(status, userMsg);
    err.upstream = r.status;
    err.upstreamMessage = cleanMsg;
    err.model = m;
    throw err;
  }

  // Binary image response (e.g. SDXL-Lightning returns image/png directly)
  if (ct.startsWith("image/")) {
    const ab = typeof r.arrayBuffer === "function" ? await r.arrayBuffer() : null;
    const buf = ab ? Buffer.from(ab) : null;
    if (!buf || !buf.length) throw Object.assign(fail(502, "Cloudflare returned an empty image. No credits were charged."), { model: m });
    return { data: buf, mime: ct.split(";")[0].trim() || "image/png", model: m };
  }

  // JSON response (e.g. flux-1-schnell / flux-2 base64 or bria/remove-background URL)
  const raw = typeof r.text === "function" ? await r.text() : "";
  let j = null;
  try { j = JSON.parse(raw); } catch {}
  const img = j?.result?.image || j?.image || null;
  if (typeof img === "string" && img.length > 0) {
    if (/^https:\/\//i.test(img)) {
      if (!isSafeHttpsUrl(img)) throw Object.assign(fail(502, "Cloudflare returned an invalid image URL. No credits were charged."), { model: m });
      const dl = await fetchImpl(img, { signal: AbortSignal.timeout(30000) });
      if (!dl.ok) throw Object.assign(fail(502, `Could not download Cloudflare image (${dl.status}). No credits were charged.`), { model: m, upstream: dl.status });
      const dlCt = String(dl.headers?.get?.("content-type") || "image/png").split(";")[0].trim();
      const buf = Buffer.from(await dl.arrayBuffer());
      if (!buf.length) throw Object.assign(fail(502, "Downloaded Cloudflare image was empty. No credits were charged."), { model: m });
      return { data: buf, mime: /^image\//.test(dlCt) ? dlCt : "image/png", model: m };
    }
    const dataUri = img.match(/^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i);
    if (dataUri) {
      return { data: Buffer.from(dataUri[2], "base64"), mime: dataUri[1].toLowerCase(), model: m };
    }
    const bytes = Buffer.from(img, "base64");
    return { data: bytes, mime: bytes[0] === 0xff && bytes[1] === 0xd8 ? "image/jpeg" : "image/png", model: m };
  }

  const err = fail(502, "Cloudflare returned no picture. No credits were charged.");
  err.model = m;
  err.upstreamMessage = sanitize(raw, tok, acct).slice(0, 140) || "empty response";
  throw err;
}

async function runBgRemove(image, tok, acct) {
  const mime = /^image\/(png|jpeg|webp)$/i.test(String(image.mime || "")) ? image.mime : "image/png";
  const dataUri = `data:${mime};base64,${image.buffer.toString("base64")}`;
  const r = await fetchImpl(`https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(acct)}/ai/run`, {
    method: "POST",
    signal: AbortSignal.timeout(90000),
    headers: { Authorization: `Bearer ${tok}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: BG_REMOVE_MODEL, input: { image: dataUri, preserve_alpha: true } })
  });
  return parseImageResponse(r, BG_REMOVE_MODEL, tok, acct);
}

const isBriaLastingFail = e => e && (e.upstream === 400 || e.upstream === 403 || e.upstream === 404 || e.upstream === 410 || e.status === 503);

function fluxEditPrompt(prompt) {
  const clean = String(prompt || "").trim().slice(0, 1800);
  if (wantsBgRemove(clean)) {
    return "Preserve the main foreground subject from image 0 with crisp, accurate edges and completely remove the entire background, placing only the isolated subject on a clean solid pure white background with zero leftover shadows or artifacts.";
  }
  if (/\b(get\s+rid\s+of|remove|erase|delete|replace|swap)\b/i.test(clean) && /\b(replace|with|instead|make\s+.+\s+a)\b/i.test(clean)) {
    return `Edit image 0 precisely: ${clean}. Completely erase the removed object with zero ghosting or faint remnants, seamlessly blend every replacement to match the original lighting, perspective, and art style, and keep every other untouched element and background of image 0 clean.`;
  }
  if (/\b(get\s+rid\s+of|remove|erase|delete|strip|clear|take\s+(?:out|off|away))\b/i.test(clean)) {
    return `Edit image 0 precisely: ${clean}. Completely erase the specified object with zero ghosting and cleanly reconstruct the area behind it, while keeping all other parts, text, lighting, and details of image 0 untouched.`;
  }
  if (/\b(enhance|upscale|sharpen|restore|clean\s*up|denoise|relight|clearer)\b/i.test(clean)) {
    return `Restore and enhance image 0: ${clean}. Improve sharpness, fine texture, clarity, and balanced lighting while keeping the exact composition, subject identity, colors, and details faithful to image 0.`;
  }
  return `Edit image 0 carefully: ${clean}. Make only the requested change cleanly and naturally, preserving all other parts of image 0 including layout, lighting, text, colors, and untouched details.`;
}

async function runModel(m, { prompt, size, image, quality = "fast" }, tok, acct) {
  const dims = DIMS[size] || DIMS["1024x1024"];
  const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(acct)}/ai/run/${m}`;

  if (isFlux2(m)) {
    // FLUX.2 models on Workers AI require multipart/form-data (with input_image_0 for image editing).
    const form = new FormData();
    form.append("prompt", image ? fluxEditPrompt(prompt) : String(prompt).slice(0, 2048));
    form.append("width", String(dims.width));
    form.append("height", String(dims.height));
    form.append("steps", /klein/i.test(m) ? "4" : "20");
    if (image) {
      const mime = /^image\/(png|jpeg|webp)$/i.test(String(image.mime || "")) ? image.mime : "image/png";
      const ext = mime === "image/jpeg" ? ".jpg" : mime === "image/webp" ? ".webp" : ".png";
      form.append("input_image_0", new Blob([image.buffer], { type: mime }), "input" + ext);
    }
    const r = await fetchImpl(url, {
      method: "POST",
      signal: AbortSignal.timeout(quality === "hd" ? 90000 : 60000),
      headers: { Authorization: `Bearer ${tok}` },
      body: form
    });
    return parseImageResponse(r, m, tok, acct);
  }

  const body = image
    ? {
        prompt: String(prompt).slice(0, 2048),
        image_b64: image.buffer.toString("base64"),
        strength: 0.65,
        num_steps: 20,
        guidance: 7.5,
        width: dims.width,
        height: dims.height
      }
    : (/flux-1-schnell/i.test(m)
        ? { prompt: String(prompt).slice(0, 2048), steps: 4 }
        : { prompt: String(prompt).slice(0, 2048), num_steps: quality === "hd" ? 24 : 20, width: dims.width, height: dims.height });

  const r = await fetchImpl(url, {
    method: "POST",
    signal: AbortSignal.timeout(quality === "hd" ? 90000 : 60000),
    headers: { Authorization: `Bearer ${tok}`, "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  return parseImageResponse(r, m, tok, acct);
}

function candidates(isEdit, quality = "fast") {
  const pinned = isEdit
    ? (process.env.EZER_CLOUDFLARE_EDIT_MODEL ? [process.env.EZER_CLOUDFLARE_EDIT_MODEL.trim()] : [])
    : (process.env.EZER_CLOUDFLARE_IMAGE_MODEL ? [process.env.EZER_CLOUDFLARE_IMAGE_MODEL.trim()] : []);
  const list = isEdit
    ? (quality === "hd" ? HD_EDIT_MODELS : EDIT_MODELS)
    : (quality === "hd" ? HD_GENERATE_MODELS : GENERATE_MODELS);
  return [...new Set([...pinned, ...list])];
}

// -> { data: Buffer, mime, model }
async function run({ prompt, size, image, quality = "fast" } = {}) {
  const tok = token(), acct = accountId();
  if (!tok || !acct) {
    throw fail(503, "Cloudflare Workers AI isn't connected (set CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID).");
  }
  await checkPrompt(String(prompt || "").slice(0, 2000), tok, acct);
  const tried = [];
  let last = null;

  // For background removal edits, try Cloudflare's dedicated Bria background removal model first (unless in cooldown).
  if (image && wantsBgRemove(prompt) && !process.env.EZER_CLOUDFLARE_EDIT_MODEL && Date.now() >= briaDownUntil) {
    try {
      return await runBgRemove(image, tok, acct);
    } catch (e) {
      last = e;
      if (isBriaLastingFail(e)) briaDownUntil = Date.now() + 30 * 60 * 1000;
      tried.push(`${e.model || BG_REMOVE_MODEL}: ${e.upstream || e.status || "?"} ${e.upstreamMessage || sanitize(e.message, tok, acct)}`);
    }
  }

  for (const m of candidates(!!image, quality)) {
    try {
      return await runModel(m, { prompt, size, image, quality }, tok, acct);
    } catch (e) {
      last = e;
      tried.push(`${e.model || m}: ${e.upstream || e.status || "?"} ${e.upstreamMessage || sanitize(e.message, tok, acct)}`);
    }
  }

  const out = last || fail(502, "Cloudflare image provider failed. No credits were charged.");
  out.detail = tried.join(" | ").slice(0, 450);
  throw out;
}

const _resetCooldown = () => { briaDownUntil = 0; };

module.exports = {
  available,
  model,
  run,
  setFetch,
  candidates,
  fluxEditPrompt,
  _resetCooldown,
  GENERATE_MODELS,
  HD_GENERATE_MODELS,
  EDIT_MODELS,
  HD_EDIT_MODELS,
  BG_REMOVE_MODEL,
  GUARD
};
