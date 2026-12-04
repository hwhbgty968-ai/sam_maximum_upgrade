// Prompt-to-Video Studio helper: turns a text prompt into a structured multi-scene
// storyboard (title, colour palette, kinetic motion cues, headings, captions, timings)
// that the browser renders into a real downloadable MP4/WebM video via Canvas + MediaRecorder.
const httpError = (status, message) => Object.assign(new Error(message), { status });

const STYLES = Object.freeze({
  cinematic: { label: "Cinematic", bg1: "#070b18", bg2: "#162447", accent: "#4cc3e6", text: "#f4f7ff", motion: "zoom" },
  neon: { label: "Neon Futuristic", bg1: "#090418", bg2: "#240b4c", accent: "#c084fc", text: "#f8f5ff", motion: "waves" },
  educational: { label: "Study Explainer", bg1: "#0b1726", bg2: "#12344d", accent: "#38bdf8", text: "#f0f9ff", motion: "pan" },
  minimal: { label: "Minimal Kinetic", bg1: "#111318", bg2: "#1f2430", accent: "#f59e0b", text: "#ffffff", motion: "pulse" },
  warm: { label: "Warm Sunset", bg1: "#1c0f13", bg2: "#4a1d28", accent: "#fb923c", text: "#fff7ed", motion: "stars" }
});

const SHAPES = Object.freeze({
  "16:9": { w: 1280, h: 720, label: "Wide 16:9" },
  "9:16": { w: 720, h: 1280, label: "Tall 9:16 (Shorts / Reels)" },
  "1:1": { w: 720, h: 720, label: "Square 1:1" }
});

const DURATIONS = [6, 10, 15, 20];
const MOTIONS = new Set(["zoom", "pan", "waves", "stars", "pulse"]);
const HEX_RE = /^#[0-9a-fA-F]{6}$/;

const PROMPT_IDEAS = Object.freeze([
  { label: "🚀 Launch trailer", prompt: "A bold 15-second launch trailer for an AI workspace that helps students and creators build faster", style: "cinematic" },
  { label: "🎓 Study explainer", prompt: "Explain how photosynthesis turns sunlight, water, and carbon dioxide into glucose in 4 simple steps", style: "educational" },
  { label: "⚡ Motivational short", prompt: "Short punchy motivational video about showing up every day and building momentum", style: "minimal" },
  { label: "🌌 Sci-fi intro", prompt: "Futuristic neon title sequence welcoming viewers to a space station orbiting Europa", style: "neon" },
  { label: "🌅 Travel vibe", prompt: "Warm golden-hour montage celebrating coastal road trips, ocean waves, and slow mornings", style: "warm" }
]);

function clampDuration(raw) {
  const n = Number(raw);
  if (DURATIONS.includes(n)) return n;
  return 10;
}

function cleanText(s, max) {
  return String(s == null ? "" : s).replace(/\s+/g, " ").trim().slice(0, max);
}

function fallbackStoryboard({ prompt, style = "cinematic", duration = 10 }) {
  const st = STYLES[style] || STYLES.cinematic;
  const dur = clampDuration(duration);
  const clean = cleanText(prompt, 300);
  const parts = clean.split(/[.!?;\n]+/).map(x => x.trim()).filter(Boolean);
  const title = cleanText(parts[0] || clean, 60) || "Ezer Video";

  const count = dur >= 15 ? 4 : 3;
  const per = +(dur / count).toFixed(2);
  const motions = ["zoom", "waves", "pan", "stars"];
  const scenes = [];
  if (count === 3) {
    scenes.push(
      { duration: per, heading: title.slice(0, 48), caption: clean.slice(0, 110), motion: st.motion },
      { duration: per, heading: "Key Moment", caption: (parts[1] || clean).slice(0, 110), motion: motions[1] },
      { duration: +(dur - per * 2).toFixed(2), heading: "Made with Ezer", caption: (parts[2] || "Create your own story in seconds.").slice(0, 110), motion: motions[3] }
    );
  } else {
    scenes.push(
      { duration: per, heading: title.slice(0, 48), caption: clean.slice(0, 110), motion: st.motion },
      { duration: per, heading: "The Idea", caption: (parts[1] || "Bring every concept to life with motion and clarity.").slice(0, 110), motion: "waves" },
      { duration: per, heading: "In Focus", caption: (parts[2] || clean).slice(0, 110), motion: "pan" },
      { duration: +(dur - per * 3).toFixed(2), heading: "Ready to Share", caption: "Created in Ezer Photo & Video Studio.", motion: "stars" }
    );
  }
  return {
    title,
    style: STYLES[style] ? style : "cinematic",
    duration: dur,
    palette: { bg1: st.bg1, bg2: st.bg2, accent: st.accent, text: st.text },
    scenes,
    via: "fallback"
  };
}

function normalizeStoryboard(raw, { prompt, style = "cinematic", duration = 10 }) {
  const st = STYLES[style] || STYLES.cinematic;
  const dur = clampDuration(duration);
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.scenes) || !raw.scenes.length) {
    return fallbackStoryboard({ prompt, style, duration: dur });
  }
  const p = raw.palette || {};
  const palette = {
    bg1: HEX_RE.test(p.bg1 || "") ? p.bg1 : st.bg1,
    bg2: HEX_RE.test(p.bg2 || "") ? p.bg2 : st.bg2,
    accent: HEX_RE.test(p.accent || "") ? p.accent : st.accent,
    text: HEX_RE.test(p.text || "") ? p.text : st.text
  };
  const slice = raw.scenes.slice(0, 6);
  const rawTotal = slice.reduce((s, x) => s + Math.max(1, Number(x?.duration) || 3), 0) || dur;
  let used = 0;
  const scenes = slice.map((x, idx) => {
    const isLast = idx === slice.length - 1;
    const d = isLast ? Math.max(1.5, +(dur - used).toFixed(2)) : Math.max(1.5, +((Math.max(1, Number(x?.duration) || 3) / rawTotal) * dur).toFixed(2));
    used += d;
    return {
      duration: d,
      heading: cleanText(x?.heading || x?.title || `Scene ${idx + 1}`, 56) || `Scene ${idx + 1}`,
      caption: cleanText(x?.caption || x?.subtitle || x?.text || "", 140),
      motion: MOTIONS.has(x?.motion) ? x.motion : st.motion
    };
  });
  return {
    title: cleanText(raw.title || prompt, 64) || "Ezer Video",
    style: STYLES[style] ? style : "cinematic",
    duration: dur,
    palette,
    scenes,
    via: "ai"
  };
}

async function generateStoryboard({ prompt, style = "cinematic", shape = "16:9", duration = 10, ai = null }) {
  const clean = cleanText(prompt, 1000);
  if (clean.length < 3) throw httpError(400, "Describe the video you want to make (at least 3 characters).");
  const stKey = STYLES[style] ? style : "cinematic";
  const shKey = SHAPES[shape] ? shape : "16:9";
  const dur = clampDuration(duration);

  if (!ai || !ai.isConfigured || !ai.isConfigured()) {
    return { ...fallbackStoryboard({ prompt: clean, style: stKey, duration: dur }), shape: shKey, dimensions: SHAPES[shKey] };
  }

  const sceneCount = dur <= 6 ? 3 : dur <= 10 ? 4 : 5;
  const sys = [
    "You are a video director for Ezer Video Studio. Return ONLY valid JSON (no markdown fences, no commentary).",
    `Create a ${dur}-second kinetic motion video storyboard with exactly ${sceneCount} punchy scenes matching the style "${STYLES[stKey].label}" and aspect ratio ${shKey}.`,
    'JSON schema: {"title":"short title","palette":{"bg1":"#hex","bg2":"#hex","accent":"#hex","text":"#hex"},"scenes":[{"duration":3,"heading":"2-6 punchy words","caption":"1 concise sentence (max 110 chars)","motion":"zoom|pan|waves|stars|pulse"}]}',
    "Make bg1 and bg2 dark rich colours so light text has high contrast. Keep headings dramatic and short."
  ].join("\n");

  try {
    const candidates = ai.routeCandidates("fast");
    const res = await ai.complete({
      messages: [
        { role: "system", content: sys },
        { role: "user", content: clean }
      ],
      candidates,
      maxTokens: 900
    });
    const txt = String(res?.text || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/```$/i, "").trim();
    const parsed = JSON.parse(txt);
    const norm = normalizeStoryboard(parsed, { prompt: clean, style: stKey, duration: dur });
    return { ...norm, shape: shKey, dimensions: SHAPES[shKey], model: res?.model || null };
  } catch {
    return { ...fallbackStoryboard({ prompt: clean, style: stKey, duration: dur }), shape: shKey, dimensions: SHAPES[shKey] };
  }
}

module.exports = { STYLES, SHAPES, DURATIONS, PROMPT_IDEAS, fallbackStoryboard, normalizeStoryboard, generateStoryboard };
