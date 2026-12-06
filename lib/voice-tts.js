// Neural AI Voice TTS for Sam Live Voice:
// 1. OpenAI Neural TTS (gpt-4o-mini-tts / tts-1) using existing OPENAI_API_KEY — human-grade expressive speech.
// 2. Cloudflare Workers AI MeloTTS (@cf/myshell-ai/melotts) using existing CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID — free neural fallback.
// Each provider caches permanent auth/billing failures for 15 minutes so fallback is instant.
const VOICES = Object.freeze({
  nova: { label: "Nova (Warm)", openai: "nova" },
  alloy: { label: "Alloy (Crisp)", openai: "alloy" },
  echo: { label: "Echo (Deep)", openai: "echo" },
  shimmer: { label: "Shimmer (Bright)", openai: "shimmer" },
  onyx: { label: "Onyx (Studio)", openai: "onyx" },
  fable: { label: "Fable (British)", openai: "fable" }
});

let openaiDownUntil = 0;
let cfDownUntil = 0;

function openaiKey() {
  const k = (process.env.OPENAI_API_KEY || "").trim();
  return k && k.length >= 10 && !/replace_with|^Sam_AI/i.test(k) ? k : null;
}

function cfCreds() {
  const token = (process.env.CLOUDFLARE_API_TOKEN || process.env.CLOUDFLARE_API_KEY || "").trim();
  const accountId = (process.env.CLOUDFLARE_ACCOUNT_ID || "").trim();
  return token.length >= 10 && accountId.length >= 10 ? { token, accountId } : null;
}

function configured() {
  return (!!openaiKey() && Date.now() >= openaiDownUntil) || (!!cfCreds() && Date.now() >= cfDownUntil);
}

function cleanText(raw) {
  return String(raw || "")
    .replace(/```[\s\S]*?```/g, " (code block) ")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[*#`_>|]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 1400);
}

async function viaOpenai(text, voice, speed) {
  const key = openaiKey();
  const model = (process.env.EZER_TTS_MODEL || "gpt-4o-mini-tts").trim();
  const v = VOICES[voice]?.openai || "nova";
  const r = await fetch("https://api.openai.com/v1/audio/speech", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({ model, voice: v, input: text, speed: Math.max(0.7, Math.min(1.5, Number(speed) || 1.0)), response_format: "mp3" }),
    signal: AbortSignal.timeout(20000)
  });
  if (!r.ok) {
    const errText = await r.text().catch(() => "");
    if ([401, 402, 403, 429].includes(r.status) || /billing|quota|insufficient/i.test(errText)) {
      openaiDownUntil = Date.now() + 15 * 60 * 1000;
    }
    throw Object.assign(new Error(`OpenAI TTS HTTP ${r.status}`), { status: r.status });
  }
  return { buffer: Buffer.from(await r.arrayBuffer()), mime: "audio/mpeg", provider: "openai" };
}

async function viaCloudflare(text) {
  const cf = cfCreds();
  const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cf.accountId)}/ai/run/@cf/myshell-ai/melotts`;
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${cf.token}` },
    body: JSON.stringify({ prompt: text.slice(0, 800), lang: "en" }),
    signal: AbortSignal.timeout(20000)
  });
  if (!r.ok) {
    if ([401, 403, 429].includes(r.status)) cfDownUntil = Date.now() + 15 * 60 * 1000;
    throw Object.assign(new Error(`Cloudflare TTS HTTP ${r.status}`), { status: r.status });
  }
  const ct = String(r.headers.get("content-type") || "");
  if (/audio\//i.test(ct)) {
    return { buffer: Buffer.from(await r.arrayBuffer()), mime: ct.split(";")[0], provider: "cloudflare" };
  }
  const data = await r.json().catch(() => ({}));
  const b64 = data?.result?.audio || data?.audio || "";
  if (!b64) throw new Error("Cloudflare TTS returned no audio.");
  return { buffer: Buffer.from(b64, "base64"), mime: "audio/mpeg", provider: "cloudflare" };
}

async function speak({ text, voice = "nova", speed = 1.0 }) {
  const clean = cleanText(text);
  if (!clean) throw Object.assign(new Error("Nothing to speak."), { status: 400 });
  if (openaiKey() && Date.now() >= openaiDownUntil) {
    try { return await viaOpenai(clean, voice, speed); }
    catch (e) { console.warn("[voice-tts] OpenAI failed:", e.message); }
  }
  if (cfCreds() && Date.now() >= cfDownUntil) {
    try { return await viaCloudflare(clean); }
    catch (e) { console.warn("[voice-tts] Cloudflare failed:", e.message); }
  }
  throw Object.assign(new Error("Neural voice is not configured on this server."), { status: 503 });
}

module.exports = { VOICES, configured, cleanText, speak, _reset: () => { openaiDownUntil = 0; cfDownUntil = 0; } };
