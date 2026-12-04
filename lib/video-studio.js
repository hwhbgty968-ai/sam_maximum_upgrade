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
const CAMERAS = new Set(["zoom-in", "zoom-out", "pan-left", "pan-right", "bounce"]);
const VFX = new Set(["sparkles", "disco", "confetti", "snow", "speedlines", "cinematic"]);
const MUSIC = new Set(["groove", "cinematic", "synth", "none"]);
const HEX_RE = /^#[0-9a-fA-F]{6}$/;

const PROMPT_IDEAS = Object.freeze([
  { label: "🐒 Monkey dancing", prompt: "A cool cartoon monkey wearing sunglasses breakdancing under colorful disco spotlights on a glowing dance floor", style: "neon" },
  { label: "🚀 Launch trailer", prompt: "A bold 15-second launch trailer for an AI workspace that helps students and creators build faster", style: "cinematic" },
  { label: "🎓 Study explainer", prompt: "Explain how photosynthesis turns sunlight, water, and carbon dioxide into glucose in 4 simple steps", style: "educational" },
  { label: "⛷️ Alpine ski run", prompt: "A thrilling downhill ski run through powder snow under bright alpine sunshine and dramatic mountain peaks", style: "cinematic" },
  { label: "🌅 Travel vibe", prompt: "Warm golden-hour montage celebrating coastal road trips, ocean waves, and slow mornings", style: "warm" }
]);

function inferMood(prompt, style) {
  const s = String(prompt || "").toLowerCase();
  if (/\b(danc|party|monkey|disco|groove|funk|hip.?hop|club|celebrat|beat|rap|pop|dj|boogie)\b/.test(s)) {
    return { camera: "bounce", vfx: "disco", music: "groove" };
  }
  if (/\b(snow|winter|ski|ice|arctic|blizzard|christmas|alps)\b/.test(s)) {
    return { camera: "pan-right", vfx: "snow", music: "cinematic" };
  }
  if (/\b(cyber|neon|space|sci-?fi|robot|future|gaming|race|fast|action|superhero|anime)\b/.test(s)) {
    return { camera: "zoom-in", vfx: "speedlines", music: "synth" };
  }
  if (/\b(birthday|confetti|win|victory|award|festival)\b/.test(s)) {
    return { camera: "zoom-in", vfx: "confetti", music: "groove" };
  }
  return { camera: "zoom-in", vfx: style === "warm" ? "sparkles" : "cinematic", music: style === "neon" ? "synth" : "cinematic" };
}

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
  const mood = inferMood(clean, style);

  const count = dur >= 15 ? 4 : 3;
  const per = +(dur / count).toFixed(2);
  const shotFrames = [
    { angle: "Wide cinematic establishing shot of", cam: mood.camera === "bounce" ? "bounce" : "zoom-in", heading: title.slice(0, 48), caption: clean.slice(0, 110) },
    { angle: "Dynamic action mid-shot showing", cam: mood.camera === "bounce" ? "bounce" : "pan-right", heading: "In Motion", caption: (parts[1] || clean).slice(0, 110) },
    { angle: "Expressive close-up angle capturing", cam: "zoom-out", heading: "Up Close", caption: (parts[2] || clean).slice(0, 110) },
    { angle: "Epic dramatic hero finale shot of", cam: mood.camera === "bounce" ? "bounce" : "pan-left", heading: "Grand Finale", caption: (parts[3] || clean).slice(0, 110) }
  ];
  const motions = ["zoom", "waves", "pan", "stars"];
  const scenes = [];
  for (let i = 0; i < count; i++) {
    const f = shotFrames[i];
    const d = i === count - 1 ? +(dur - per * (count - 1)).toFixed(2) : per;
    scenes.push({
      duration: d,
      heading: f.heading,
      caption: f.caption,
      visualPrompt: `${f.angle} ${clean}, ${st.label.toLowerCase()} lighting, vivid rich detail, cinematic film frame, no text, no watermark`.slice(0, 400),
      motion: i === 0 ? st.motion : motions[i % motions.length],
      camera: f.cam,
      vfx: mood.vfx
    });
  }
  return {
    title,
    style: STYLES[style] ? style : "cinematic",
    duration: dur,
    music: mood.music,
    palette: { bg1: st.bg1, bg2: st.bg2, accent: st.accent, text: st.text },
    scenes,
    via: "fallback"
  };
}

function normalizeStoryboard(raw, { prompt, style = "cinematic", duration = 10 }) {
  const st = STYLES[style] || STYLES.cinematic;
  const dur = clampDuration(duration);
  const mood = inferMood(prompt, style);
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
  const camCycle = [mood.camera, "pan-right", "zoom-out", "pan-left", "bounce"];
  const scenes = slice.map((x, idx) => {
    const isLast = idx === slice.length - 1;
    const d = isLast ? Math.max(1.5, +(dur - used).toFixed(2)) : Math.max(1.5, +((Math.max(1, Number(x?.duration) || 3) / rawTotal) * dur).toFixed(2));
    used += d;
    const vp = cleanText(x?.visualPrompt || x?.visual || x?.imagePrompt || "", 420);
    return {
      duration: d,
      heading: cleanText(x?.heading || x?.title || `Scene ${idx + 1}`, 56) || `Scene ${idx + 1}`,
      caption: cleanText(x?.caption || x?.subtitle || x?.text || "", 140),
      visualPrompt: vp || `${cleanText(prompt, 240)}, scene ${idx + 1}, ${st.label.toLowerCase()} style, vivid cinematic film frame, no text, no watermark`,
      motion: MOTIONS.has(x?.motion) ? x.motion : st.motion,
      camera: CAMERAS.has(x?.camera) ? x.camera : camCycle[idx % camCycle.length],
      vfx: VFX.has(x?.vfx) ? x.vfx : mood.vfx
    };
  });
  return {
    title: cleanText(raw.title || prompt, 64) || "Ezer Video",
    style: STYLES[style] ? style : "cinematic",
    duration: dur,
    music: MUSIC.has(raw.music) ? raw.music : mood.music,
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
    "You are a film director for Ezer AI Video Studio. Return ONLY valid JSON (no markdown fences, no commentary).",
    `Create a continuous ${dur}-second visual video storyboard with exactly ${sceneCount} sequential film shots matching style "${STYLES[stKey].label}" and aspect ratio ${shKey}.`,
    'JSON schema: {"title":"short title","music":"groove|cinematic|synth|none","palette":{"bg1":"#hex","bg2":"#hex","accent":"#hex","text":"#hex"},"scenes":[{"duration":2.5,"heading":"2-5 punchy words","caption":"short subtitle (max 80 chars)","visualPrompt":"rich shot-by-shot image prompt describing the exact subject, pose/action, camera angle, lighting & setting, ending with no text, no watermark","camera":"zoom-in|zoom-out|pan-left|pan-right|bounce","vfx":"sparkles|disco|confetti|snow|speedlines|cinematic","motion":"zoom|pan|waves|stars|pulse"}]}',
    "CRITICAL: Every scene's visualPrompt must keep the EXACT same main character, outfit, and setting for visual continuity, while advancing the action/pose and camera angle shot-by-shot (like real film frames, NOT slides). Use camera 'bounce' and vfx 'disco' for dancing/music prompts."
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
