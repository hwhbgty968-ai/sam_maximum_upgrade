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
  { label: "Monkey dancing", prompt: "A cool cartoon monkey wearing sunglasses breakdancing under colorful disco spotlights on a glowing dance floor", style: "neon" },
  { label: "Launch trailer", prompt: "A bold 15-second launch trailer for an AI workspace that helps students and creators build faster", style: "cinematic" },
  { label: "Study explainer", prompt: "Explain how photosynthesis turns sunlight, water, and carbon dioxide into glucose in 4 simple steps", style: "educational" },
  { label: "Alpine ski run", prompt: "A thrilling downhill ski run through powder snow under bright alpine sunshine and dramatic mountain peaks", style: "cinematic" },
  { label: "Travel vibe", prompt: "Warm golden-hour montage celebrating coastal road trips, ocean waves, and slow mornings", style: "warm" }
]);

function inferMood(prompt, style) {
  const s = String(prompt || "").toLowerCase();
  // Detect articulated character / actor for real 30fps cartoon animation
  let actor = null;
  if (/\b(monkey|chimp|ape|gorilla)\b/.test(s)) actor = "monkey";
  else if (/\b(banana)\b/.test(s)) actor = "banana";
  else if (/\b(cat|kitten|kitty)\b/.test(s)) actor = "cat";
  else if (/\b(dog|puppy|pup)\b/.test(s)) actor = "dog";
  else if (/\b(robot|bot|cyborg|android)\b/.test(s)) actor = "robot";
  else if (/\b(astronaut|spaceman|alien)\b/.test(s)) actor = "astronaut";
  else if (/\b(ski|skier|snowboard)\b/.test(s)) actor = "skier";
  else if (/\b(rocket|spaceship|ufo)\b/.test(s)) actor = "rocket";
  else if (/\b(danc|person|guy|girl|boy|kid|man|woman|hero|stickman|character)\b/.test(s)) actor = "dancer";

  let action = "dance";
  if (/\b(ski|snowboard|slide)\b/.test(s)) action = "ski";
  else if (/\b(fly|launch|orbit|space|rocket)\b/.test(s)) action = "fly";
  else if (/\b(run|sprint|chase|race)\b/.test(s)) action = "run";
  else if (/\b(jump|flip|hop|bounce)\b/.test(s)) action = "jump";
  else if (/\b(danc|party|disco|groove|funk|hip.?hop|club|boogie|breakdanc)\b/.test(s)) action = "dance";

  let setting = "stage";
  if (/\b(disco|club|party|danc|neon|groove|beat|dj)\b/.test(s)) setting = "disco";
  else if (/\b(jungle|forest|tree|safari|tropical)\b/.test(s)) setting = "jungle";
  else if (/\b(snow|winter|ski|alps|mountain|ice|arctic)\b/.test(s)) setting = "alps";
  else if (/\b(space|moon|mars|planet|galaxy|star|rocket|astronaut|orbit)\b/.test(s)) setting = "space";
  else if (/\b(beach|ocean|sunset|coast|island|sea)\b/.test(s)) setting = "beach";
  else if (style === "neon") setting = "disco";

  const settingBgMap = {
    disco: "Empty vibrant neon disco club dance floor with glowing colorful LED tiles, spinning mirror disco ball, volumetric purple and cyan spotlights, atmospheric haze, 3D Pixar-style movie environment, wide angle, no people, no animals, no characters, no text",
    alps: "Sunny alpine ski slope with sparkling fresh powder snow, towering snow-capped mountain peaks, pine trees, crisp blue sky, cinematic 3D Pixar-style environment, wide shot, no people, no characters, no text",
    space: "Breathtaking outer space nebula with glowing ringed planet, twinkling stars, colorful cosmic dust clouds, cinematic 3D Pixar-style environment, wide shot, no people, no characters, no text",
    jungle: "Lush vibrant tropical jungle clearing with golden sunbeams filtering through palm trees and glowing fireflies, cinematic 3D Pixar-style environment, wide shot, no animals, no people, no text",
    beach: "Golden hour tropical beach with shimmering turquoise ocean waves, warm sunset sky, palm silhouettes, cinematic 3D Pixar-style environment, wide shot, no people, no characters, no text",
    stage: "Dramatic concert stage with glowing neon light beams, floating dust motes, sleek dark reflective floor, cinematic 3D Pixar-style environment, wide shot, no people, no characters, no text"
  };
  const bgPrompt = settingBgMap[setting] || settingBgMap.stage;
  const subjectName = actor === "monkey" ? "cool 3D Pixar-style cartoon monkey with brown fur and a tan face, wearing neon green sunglasses, a plain white t-shirt and red sneakers"
    : actor === "banana" ? "cool 3D Pixar-style cartoon smiling yellow banana character with arms and legs, wearing neon green sunglasses and red sneakers"
    : actor === "cat" ? "cute 3D Pixar-style cartoon orange tabby cat wearing black sunglasses and white sneakers"
    : actor === "dog" ? "happy 3D Pixar-style cartoon golden puppy wearing black sunglasses and blue sneakers"
    : actor === "robot" ? "sleek silver 3D Pixar-style cartoon robot with round cyan glowing eyes and a blue chest light"
    : actor === "astronaut" ? "cute 3D Pixar-style cartoon astronaut in a white spacesuit with an orange stripe and a reflective gold visor"
    : actor === "skier" ? "energetic 3D Pixar-style cartoon skier wearing a bright yellow ski jacket, yellow ski pants, a red helmet, dark goggles, black gloves and red skis with poles"
    : actor === "rocket" ? "sleek shiny 3D Pixar-style cartoon red-and-white rocket ship with glowing thruster"
    : cleanText(prompt, 120);
  const posePrompts = actor ? [
    `Full body front-facing ${subjectName}, joyful dance pose leaning left with arms raised, the exact same character design, same face, same outfit and same colours in every pose, centered with margin around entire body, isolated on a completely flat uniform bright neon green #00FF00 chroma-key background, no shadow on background, no floor, no props, clean sharp edges, 3D Pixar render, no text`,
    `Full body front-facing ${subjectName}, energetic mid-air jump dance pose with arms spread wide and legs kicked out, the exact same character design, same face, same outfit and same colours in every pose, centered with margin around entire body, isolated on a completely flat uniform bright neon green #00FF00 chroma-key background, no shadow on background, no floor, no props, clean sharp edges, 3D Pixar render, no text`,
    `Full body front-facing ${subjectName}, cool funky dance pose leaning right pointing forward with big grin, the exact same character design, same face, same outfit and same colours in every pose, centered with margin around entire body, isolated on a completely flat uniform bright neon green #00FF00 chroma-key background, no shadow on background, no floor, no props, clean sharp edges, 3D Pixar render, no text`
  ] : [];

  if (/\b(danc|party|monkey|banana|disco|groove|funk|hip.?hop|club|celebrat|beat|rap|pop|dj|boogie|jump|flip|skate|run|walk|sing)\b/.test(s)) {
    return { camera: "bounce", vfx: "disco", music: "groove", actionLoop: true, actor, action, setting, bgPrompt, posePrompts };
  }
  if (/\b(snow|winter|ski|ice|arctic|blizzard|christmas|alps)\b/.test(s)) {
    return { camera: "pan-right", vfx: "snow", music: "cinematic", actionLoop: true, actor, action, setting, bgPrompt, posePrompts };
  }
  if (/\b(cyber|neon|space|sci-?fi|robot|future|gaming|race|fast|action|superhero|anime)\b/.test(s)) {
    return { camera: "zoom-in", vfx: "speedlines", music: "synth", actionLoop: true, actor, action, setting, bgPrompt, posePrompts };
  }
  if (/\b(birthday|confetti|win|victory|award|festival)\b/.test(s)) {
    return { camera: "zoom-in", vfx: "confetti", music: "groove", actionLoop: true, actor, action, setting, bgPrompt, posePrompts };
  }
  return { camera: "zoom-in", vfx: style === "warm" ? "sparkles" : "cinematic", music: style === "neon" ? "synth" : "cinematic", actionLoop: false, actor, action, setting, bgPrompt, posePrompts };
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

  const count = mood.actionLoop ? 6 : (dur >= 15 ? 4 : 3);
  const per = +(dur / count).toFixed(2);
  const shotFrames = mood.actionLoop ? [
    { angle: "Frame 1 of 6: expressive starting pose leaning left, arms raised,", cam: "bounce", heading: title.slice(0, 48), caption: clean.slice(0, 90) },
    { angle: "Frame 2 of 6: dynamic mid-motion pose leaning right with big joyful energy,", cam: "bounce", heading: "Feel the Beat", caption: "" },
    { angle: "Frame 3 of 6: energetic mid-air jump pose with legs bent and arms wide,", cam: "zoom-in", heading: "In the Air", caption: "" },
    { angle: "Frame 4 of 6: stylish spin-around pose in dynamic motion,", cam: "bounce", heading: "Spin Move", caption: "" },
    { angle: "Frame 5 of 6: cool low groove squat pose pointing forward,", cam: "pan-right", heading: "Drop Low", caption: "" },
    { angle: "Frame 6 of 6: triumphant star finale pose with arms high and big smile,", cam: "zoom-out", heading: "Finale", caption: "" }
  ] : [
    { angle: "Wide cinematic establishing shot of", cam: "zoom-in", heading: title.slice(0, 48), caption: clean.slice(0, 110) },
    { angle: "Dynamic action mid-shot showing", cam: "pan-right", heading: "In Motion", caption: (parts[1] || clean).slice(0, 110) },
    { angle: "Expressive close-up angle capturing", cam: "zoom-out", heading: "Up Close", caption: (parts[2] || clean).slice(0, 110) },
    { angle: "Epic dramatic hero finale shot of", cam: "pan-left", heading: "Grand Finale", caption: (parts[3] || clean).slice(0, 110) }
  ];
  const motions = ["zoom", "waves", "pan", "stars"];
  const scenes = [];
  for (let i = 0; i < count; i++) {
    const f = shotFrames[i % shotFrames.length];
    const d = i === count - 1 ? +(dur - per * (count - 1)).toFixed(2) : per;
    scenes.push({
      duration: d,
      heading: f.heading,
      caption: f.caption,
      visualPrompt: `${f.angle} ${clean}, consistent character and background across frames, ${st.label.toLowerCase()} lighting, vibrant 3D Pixar-style animation frame, no text, no watermark`.slice(0, 420),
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
    actionLoop: mood.actionLoop,
    actor: mood.actor,
    action: mood.action,
    setting: mood.setting,
    bgPrompt: mood.bgPrompt,
    posePrompts: mood.posePrompts,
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
  const slice = raw.scenes.slice(0, 8);
  const rawTotal = slice.reduce((s, x) => s + Math.max(0.5, Number(x?.duration) || 2), 0) || dur;
  let used = 0;
  const camCycle = [mood.camera, "pan-right", "zoom-out", "pan-left", "bounce"];
  const scenes = slice.map((x, idx) => {
    const isLast = idx === slice.length - 1;
    const d = isLast ? Math.max(0.8, +(dur - used).toFixed(2)) : Math.max(0.8, +((Math.max(0.5, Number(x?.duration) || 2) / rawTotal) * dur).toFixed(2));
    used += d;
    const vp = cleanText(x?.visualPrompt || x?.visual || x?.imagePrompt || "", 420);
    return {
      duration: d,
      heading: cleanText(x?.heading || x?.title || `Scene ${idx + 1}`, 56) || `Scene ${idx + 1}`,
      caption: cleanText(x?.caption || x?.subtitle || x?.text || "", 140),
      visualPrompt: vp || `${cleanText(prompt, 240)}, action frame ${idx + 1}, consistent character and background, ${st.label.toLowerCase()} style, vivid animation frame, no text, no watermark`,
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
    actionLoop: typeof raw.actionLoop === "boolean" ? raw.actionLoop : mood.actionLoop,
    actor: mood.actor,
    action: mood.action,
    setting: mood.setting,
    bgPrompt: mood.bgPrompt,
    posePrompts: mood.posePrompts,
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

  const mood = inferMood(clean, stKey);
  const sceneCount = mood.actionLoop ? 6 : (dur <= 6 ? 3 : dur <= 10 ? 4 : 5);
  const sys = [
    "You are an animation & film director for Ezer AI Video Studio. Return ONLY valid JSON (no markdown fences, no commentary).",
    `Create a continuous ${dur}-second animated video storyboard with exactly ${sceneCount} sequential keyframe shots matching style "${STYLES[stKey].label}" and aspect ratio ${shKey}.`,
    'JSON schema: {"title":"short title","music":"groove|cinematic|synth|none","actionLoop":true|false,"palette":{"bg1":"#hex","bg2":"#hex","accent":"#hex","text":"#hex"},"scenes":[{"duration":1.6,"heading":"2-5 punchy words","caption":"short subtitle or empty string","visualPrompt":"detailed animation keyframe prompt describing the EXACT SAME character, outfit, lighting and background, advancing the body pose/action step-by-step, ending with: vibrant 3D animation still, no text, no watermark","camera":"zoom-in|zoom-out|pan-left|pan-right|bounce","vfx":"sparkles|disco|confetti|snow|speedlines|cinematic","motion":"zoom|pan|waves|stars|pulse"}]}',
    "CRITICAL: Every scene's visualPrompt MUST lock the exact same character design, colors, and background so the sequence plays like a real animated cartoon/film rather than unrelated slides. For dancing/music/action prompts, set actionLoop: true, camera: 'bounce', vfx: 'disco', music: 'groove', and make each of the 6 frames a distinct sequential dance/action pose!"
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
