// Ezer Clips — TikTok-style 9:16 vertical swipe feed, upgraded for learning, building & AI:
// - Kinetic 4-scene animated clips with captions & voiceover (created by Sam AI or members)
// - Interactive live Ezer App Showcase cards (play & remix right from the feed)
// - Real likes, saves/bookmarks, views, comments, and 1-tap "Ask Sam" / "Make Flashcards" hooks
// - Anti-doomscroll category filters (For You, Study, Tech & Code, Creative, Apps, Saved)
const { db } = require("./db");

const httpError = (status, message, code) => Object.assign(new Error(message), { status, code });
const CATEGORIES = Object.freeze(["study", "tech", "creative", "apps"]);
const SOURCES = Object.freeze(["youtube", "tiktok", "x", "instagram", "ezer"]);
const SOCIAL_PROVIDERS = Object.freeze(["youtube", "tiktok", "x", "instagram"]);
const BG_STYLES = Object.freeze(["aurora", "sunset", "ocean", "emerald", "midnight", "rose"]);

// Parse a pasted YouTube Shorts/Watch, TikTok, X (Twitter), or Instagram Reel URL into a safe official embed.
function parseSocialUrl(rawUrl) {
  const input = String(rawUrl || "").trim();
  let u;
  try { u = new URL(input); } catch { throw httpError(400, "Paste a valid https:// link from YouTube, TikTok, X, or Instagram."); }
  if (u.protocol !== "https:" && u.protocol !== "http:") throw httpError(400, "Only http(s) video links are supported.");
  const host = u.hostname.toLowerCase().replace(/^www\./, "").replace(/^m\./, "");

  // YouTube (Shorts, watch?v=, youtu.be)
  if (host === "youtube.com" || host === "youtu.be" || host === "youtube-nocookie.com") {
    let vid = null;
    if (host === "youtu.be") vid = u.pathname.split("/").filter(Boolean)[0];
    else if (u.pathname.startsWith("/shorts/")) vid = u.pathname.split("/")[2];
    else if (u.pathname.startsWith("/embed/")) vid = u.pathname.split("/")[2];
    else vid = u.searchParams.get("v");
    if (!vid || !/^[A-Za-z0-9_-]{6,20}$/.test(vid)) throw httpError(400, "Could not find a YouTube video ID in that link.");
    return {
      source: "youtube",
      externalId: vid,
      externalUrl: `https://www.youtube.com/shorts/${vid}`,
      embedUrl: `https://www.youtube.com/embed/${vid}?playsinline=1&rel=0`,
      thumbUrl: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
      defaultTitle: "YouTube Short",
      creatorHandle: "YouTube"
    };
  }

  // TikTok (/video/<id>)
  if (host === "tiktok.com" || host.endsWith(".tiktok.com")) {
    const m = u.pathname.match(/\/(?:@([^/]+)\/)?video\/(\d{6,25})/);
    if (!m) throw httpError(400, "Paste a full TikTok video link (e.g. https://www.tiktok.com/@user/video/1234567890).");
    const handle = m[1] ? "@" + m[1] : "TikTok";
    const vid = m[2];
    return {
      source: "tiktok",
      externalId: vid,
      externalUrl: `https://www.tiktok.com/${m[1] ? "@" + m[1] : "@tiktok"}/video/${vid}`,
      embedUrl: `https://www.tiktok.com/embed/v2/${vid}`,
      thumbUrl: "",
      defaultTitle: `TikTok by ${handle}`,
      creatorHandle: handle
    };
  }

  // X / Twitter (/user/status/<id>)
  if (host === "x.com" || host === "twitter.com") {
    const m = u.pathname.match(/\/([^/]+)\/status\/(\d{6,25})/);
    if (!m) throw httpError(400, "Paste a full X / Twitter post link (e.g. https://x.com/user/status/1234567890).");
    const handle = "@" + m[1];
    const tid = m[2];
    return {
      source: "x",
      externalId: tid,
      externalUrl: `https://x.com/${m[1]}/status/${tid}`,
      embedUrl: `https://platform.twitter.com/embed/Tweet.html?id=${tid}&theme=dark`,
      thumbUrl: "",
      defaultTitle: `X Post by ${handle}`,
      creatorHandle: handle
    };
  }

  // Instagram (/reel/<code> or /p/<code>)
  if (host === "instagram.com") {
    const m = u.pathname.match(/\/(?:reel|reels|p)\/([A-Za-z0-9_-]{5,24})/);
    if (!m) throw httpError(400, "Paste an Instagram Reel or post link (e.g. https://www.instagram.com/reel/CODE/).");
    const code = m[1];
    return {
      source: "instagram",
      externalId: code,
      externalUrl: `https://www.instagram.com/reel/${code}/`,
      embedUrl: `https://www.instagram.com/reel/${code}/embed/`,
      thumbUrl: "",
      defaultTitle: "Instagram Reel",
      creatorHandle: "Instagram"
    };
  }

  throw httpError(400, "Supported links: YouTube Shorts, TikTok, X (Twitter), and Instagram Reels.");
}

const STARTER_CLIPS = Object.freeze([
  {
    title: "How Black Holes Bend Time",
    caption: "Gravity isn't just a pull — it literally slows down clocks. #physics #space #learnin30s",
    category: "study",
    bgStyle: "midnight",
    scenes: [
      { badge: "01 · THE HOOK", headline: "Stand near a black hole for 1 hour…", body: "And 7 years could pass back on Earth. Here is why that actually happens." },
      { badge: "02 · SPACETIME", headline: "Mass bends space AND time", body: "Einstein showed gravity is curved spacetime — like a heavy bowling ball resting on a trampoline." },
      { badge: "03 · TIME DILATION", headline: "Deeper gravity = slower ticks", body: "GPS satellites orbiting Earth already run 38 microseconds faster every single day and have to be corrected!" },
      { badge: "04 · TAKEAWAY", headline: "Tap Ask Sam or Flashcards", body: "Want to test yourself on General Relativity? Save this clip to Flashcards in one tap." }
    ]
  },
  {
    title: "Big-O Notation in 20 Seconds",
    caption: "Why some code runs in 1ms and other code freezes your laptop. #coding #cs #tech",
    category: "tech",
    bgStyle: "ocean",
    scenes: [
      { badge: "01 · O(1)", headline: "Instant lookup", body: "Checking arr[0] or a HashMap key takes the exact same time whether you have 10 items or 10 million." },
      { badge: "02 · O(log n)", headline: "Cut the problem in half", body: "Binary search finds 1 item in 1,000,000 sorted entries in at most 20 steps!" },
      { badge: "03 · O(n) vs O(n²)", headline: "Watch out for nested loops", body: "1 loop over 10,000 items = 10,000 steps. A loop inside a loop = 100,000,000 steps." },
      { badge: "04 · PRO TIP", headline: "Swap nested loops for a Set", body: "Turning an inner array.includes() into a Set.has() upgrades O(n²) straight to O(n)." }
    ]
  },
  {
    title: "How AI Predicts the Next Word",
    caption: "What happens inside an LLM in the millisecond after you hit Send. #ai #ezer #tech",
    category: "tech",
    bgStyle: "aurora",
    scenes: [
      { badge: "01 · TOKENS", headline: "Words become numbers", body: "Your prompt is split into chunks called tokens (about 3–4 letters each) and turned into vectors." },
      { badge: "02 · ATTENTION", headline: "Every word looks at every other word", body: "Self-attention links pronouns, context, and intent across your entire conversation at once." },
      { badge: "03 · PROBABILITIES", headline: "Millions of math ops per word", body: "The model scores every possible next token and picks the sharpest continuation — one token at a time." },
      { badge: "04 · TRY IT", headline: "Run it locally offline too", body: "Ezer can even run a compact AI model right on your own device with zero Wi-Fi!" }
    ]
  },
  {
    title: "The 2-Minute Focus Rule",
    caption: "Beat procrastination before your brain talks you out of starting. #study #focus #habits",
    category: "study",
    bgStyle: "emerald",
    scenes: [
      { badge: "01 · THE TRAP", headline: "Starting is 90% of the friction", body: "Your brain dreads a 2-hour essay — so you scroll instead of opening the document." },
      { badge: "02 · THE RULE", headline: "Shrink the task to 2 minutes", body: "Don't 'revise Biology'. Just 'open notes and read 1 heading'. Anyone can do 2 minutes." },
      { badge: "03 · MOMENTUM", headline: "Motion creates motivation", body: "Once you cross the 2-minute barrier, the Zeigarnik effect makes your brain want to keep going." },
      { badge: "04 · ACTION", headline: "Try it right now", body: "Pick one thing you've been putting off and give it 120 seconds." }
    ]
  },
  {
    title: "Why the Sky Is Blue (and Sunsets Red)",
    caption: "Rayleigh scattering explained without the boring textbook jargon. #science #study",
    category: "study",
    bgStyle: "sunset",
    scenes: [
      { badge: "01 · WHITE LIGHT", headline: "Sunlight contains every colour", body: "Red light has long, lazy waves. Blue light has short, choppy waves." },
      { badge: "02 · SCATTERING", headline: "Blue bounces off air molecules", body: "Short blue waves crash into nitrogen & oxygen in the atmosphere and scatter in every direction — painting the sky blue." },
      { badge: "03 · SUNSETS", headline: "At dusk, light travels 10× farther", body: "All the blue scatters away before reaching your eyes, leaving glowing oranges and reds behind." },
      { badge: "04 · BONUS", headline: "Mars has the opposite!", body: "Dust on Mars makes daytime skies butterscotch-orange and sunsets pale blue." }
    ]
  },
  {
    title: "Build Your Own App in 60 Seconds",
    caption: "Turn any idea into a live shareable web app inside Ezer App Builder. #create #apps",
    category: "creative",
    bgStyle: "rose",
    scenes: [
      { badge: "01 · IDEA", headline: "Describe it in plain English", body: "A study timer, habit tracker, quiz game, or portfolio — just tell Sam what you want." },
      { badge: "02 · LIVE PREVIEW", headline: "Watch it come alive instantly", body: "Test every button, tweak colours, and ask Sam to add new features in seconds." },
      { badge: "03 · PUBLISH", headline: "Share one link anywhere", body: "Publish to /explore so anyone can play, inspect, and remix your creation." },
      { badge: "04 · YOUR TURN", headline: "Tap + Create Clip or App Builder", body: "Show off what you built right here in Ezer Clips!" }
    ]
  }
]);

let seeded = false;
const DISCOVERY_VIDEOS = Object.freeze([
  { source: "youtube", externalId: "QqsLTNkzvaY", creatorHandle: "Kurzgesagt", category: "study", title: "What If You Fall into a Black Hole?", caption: "Visual journey past the event horizon. #space #science" },
  { source: "youtube", externalId: "ok-plXXHlWw", creatorHandle: "Fireship", category: "tech", title: "HTML in 100 Seconds", caption: "Fast-paced web dev breakdown. #coding #webdev" },
  { source: "youtube", externalId: "aircAruvnKk", creatorHandle: "3Blue1Brown", category: "tech", title: "But what is a neural network?", caption: "How deep learning actually thinks. #ai #math" },
  { source: "youtube", externalId: "uD4izuDMUQA", creatorHandle: "melodysheep", category: "study", title: "TIMELAPSE OF THE FUTURE: A Journey to the End of Time", caption: "Cosmic timeline in stunning visuals. #space #cinema" },
  { source: "youtube", externalId: "TNhaISOUy6Q", creatorHandle: "Fireship", category: "tech", title: "10 React Hooks Explained", caption: "Clean modern React tips in minutes. #coding #react" },
  { source: "youtube", externalId: "dGiQaabX3_o", creatorHandle: "Kurzgesagt", category: "study", title: "What Happened Before History? Human Origins", caption: "The story of humanity before writing. #history #science" },
  { source: "youtube", externalId: "Mus_vwhTCq0", creatorHandle: "Fireship", category: "tech", title: "JavaScript Pro Tips — Code This, NOT That", caption: "Level up your JS in 10 quick patterns. #javascript #coding" },
  { source: "youtube", externalId: "MBRqu0YOH14", creatorHandle: "Kurzgesagt", category: "creative", title: "Optimistic Nihilism", caption: "Finding meaning in a huge universe. #philosophy #space" },
  { source: "youtube", externalId: "rStL7niR7gs", creatorHandle: "CGP Grey", category: "study", title: "The Rules for Rulers", caption: "How power really works across history. #history #politics" },
  { source: "youtube", externalId: "yWO-cvGETRQ", creatorHandle: "Kurzgesagt", category: "study", title: "Why Black Holes Could Delete The Universe", caption: "The Black Hole Information Paradox explained. #physics #space" },
  { source: "youtube", externalId: "MnrJzXM7a6o", creatorHandle: "Apple Archive", category: "tech", title: "Steve Jobs introduces iPhone in 2007", caption: "The moment smartphones changed forever. #tech #design" },
  { source: "youtube", externalId: "LNHBMFCzznE", creatorHandle: "TEDx Talks", category: "study", title: "After watching this, your brain will not be the same", caption: "Neuroplasticity & how your brain learns. #science #focus" },
  { source: "youtube", externalId: "x7X9w_GIm1s", creatorHandle: "Fireship", category: "tech", title: "Python in 100 Seconds", caption: "Why Python powers AI, web, and science. #python #coding" },
  { source: "youtube", externalId: "WUvTyaaNkzM", creatorHandle: "3Blue1Brown", category: "study", title: "The Essence of Calculus", caption: "See calculus visually instead of memorising formulas. #math #study" },
  { source: "youtube", externalId: "fLeJJPxua3E", creatorHandle: "Veritasium", category: "study", title: "Why Gravity is NOT a Force", caption: "Mind-bending general relativity made crystal clear. #physics #science" },
  { source: "youtube", externalId: "pTn6Ewhb27k", creatorHandle: "Veritasium", category: "study", title: "Why No One Has Measured The Speed Of Light", caption: "A wild puzzle hidden in Einstein's physics. #physics #space" },
  { source: "youtube", externalId: "z-EtmaFJieY", creatorHandle: "Fireship", category: "tech", title: "Git Explained in 100 Seconds", caption: "Commits, branches, rebase & merge made simple. #coding #git" },
  { source: "youtube", externalId: "0fKg7e37bQE", creatorHandle: "Kurzgesagt", category: "study", title: "The Immune System Explained", caption: "Inside the microscopic war keeping you alive. #biology #science" },
  { source: "youtube", externalId: "jfKfPfyJRdk", creatorHandle: "Lofi Girl", category: "creative", title: "Lofi Hip Hop Radio — Beats to Study & Code To", caption: "Chill focus soundtrack right inside Ezer. #music #focus #study" },
  { source: "youtube", externalId: "5qap5aO4i9A", creatorHandle: "Fireship", category: "tech", title: "TypeScript in 100 Seconds", caption: "Static types for JavaScript in under 2 minutes. #coding #typescript" },
  { source: "youtube", externalId: "xuCn8ux2gbs", creatorHandle: "bill wurtz", category: "study", title: "history of the entire world, i guess", caption: "All of human & cosmic history in one legendary ride. #history #creative" },
  { source: "youtube", externalId: "NybHckSEQBI", creatorHandle: "3Blue1Brown", category: "tech", title: "But how does Bitcoin actually work?", caption: "Cryptography, hashes & blockchains explained visually. #tech #math" },
  { source: "youtube", externalId: "3sK3wJAxGfs", creatorHandle: "Kurzgesagt", category: "study", title: "How Large Can a Bacteria Get?", caption: "Life at the limits of physics and biology. #science #biology" },
  { source: "youtube", externalId: "lkIFF4maKMU", creatorHandle: "Fireship", category: "tech", title: "100+ JavaScript Concepts You Need to Know", caption: "Ultimate rapid-fire JS refresher. #coding #javascript" }
]);

function shuffleArray(list) {
  const arr = list.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

async function ensureSeeded() {
  if (seeded) return;
  const row = await db.get("SELECT COUNT(*) AS c FROM clips");
  if (Number(row?.c || 0) === 0) {
    for (const s of STARTER_CLIPS) {
      await db.insert(
        "INSERT INTO clips(user_id, kind, title, caption, category, scenes_json, bg_style, duration_sec) VALUES(?,?,?,?,?,?,?,?)",
        0, "kinetic", s.title, s.caption, s.category, JSON.stringify(s.scenes), s.bgStyle, s.scenes.length * 5
      );
    }
  }
  // Ensure all curated discovery videos exist (even on existing databases)
  const existingYt = await db.all("SELECT external_id FROM clips WHERE user_id=0 AND source='youtube'");
  const haveIds = new Set(existingYt.map(r => r.external_id));
  for (const v of DISCOVERY_VIDEOS) {
    if (haveIds.has(v.externalId)) continue;
    await db.insert(
      `INSERT INTO clips(user_id, kind, source, external_id, external_url, embed_url, thumb_url, creator_handle, title, caption, category, scenes_json, bg_style, duration_sec)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      0,
      "embed",
      "youtube",
      v.externalId,
      `https://www.youtube.com/watch?v=${v.externalId}`,
      `https://www.youtube.com/embed/${v.externalId}?playsinline=1&rel=0`,
      `https://i.ytimg.com/vi/${v.externalId}/hqdefault.jpg`,
      v.creatorHandle,
      v.title,
      v.caption,
      v.category || "youtube",
      "[]",
      "sunset",
      60
    );
  }
  seeded = true;
}

function cleanScenes(raw) {
  const arr = Array.isArray(raw) ? raw : [];
  const out = [];
  for (let i = 0; i < Math.min(arr.length, 6); i++) {
    const x = arr[i] || {};
    const headline = String(x.headline || x.title || "").trim().slice(0, 110);
    const body = String(x.body || x.text || "").trim().slice(0, 260);
    if (!headline && !body) continue;
    const badge = String(x.badge || `0${out.length + 1}`).trim().slice(0, 32);
    out.push({ badge, headline: headline || body.slice(0, 60), body });
  }
  return out;
}

function formatClip(row, likedSet, savedSet) {
  let scenes = [];
  try { scenes = JSON.parse(row.scenes_json || "[]"); } catch {}
  const source = row.source || "ezer";
  let embedUrl = row.embed_url || null;
  let privateEmbedUrl = embedUrl;
  if (source === "youtube" && row.external_id) {
    embedUrl = `https://www.youtube.com/embed/${row.external_id}?playsinline=1&rel=0`;
    privateEmbedUrl = `https://www.youtube-nocookie.com/embed/${row.external_id}?playsinline=1&rel=0`;
  }
  return {
    id: Number(row.id),
    userId: Number(row.user_id || 0),
    author: row.creator_handle || row.username || "Sam (Ezer)",
    kind: row.kind || "kinetic",
    source,
    externalId: row.external_id || null,
    externalUrl: row.external_url || null,
    embedUrl,
    privateEmbedUrl,
    thumbUrl: row.thumb_url || null,
    title: row.title,
    caption: row.caption || "",
    category: row.category || "study",
    bgStyle: BG_STYLES.includes(row.bg_style) ? row.bg_style : "aurora",
    appSlug: row.app_slug || null,
    scenes: Array.isArray(scenes) ? scenes : [],
    durationSec: Number(row.duration_sec || 20),
    likesCount: Number(row.likes_count || 0),
    viewsCount: Number(row.views_count || 0),
    commentsCount: Number(row.comments_count || 0),
    liked: likedSet ? likedSet.has(Number(row.id)) : false,
    saved: savedSet ? savedSet.has(Number(row.id)) : false,
    createdAt: row.created_at
  };
}

function interleaveBySource(items) {
  const buckets = new Map();
  for (const item of items) {
    const key = item.source || "ezer";
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(item);
  }
  const queues = [...buckets.values()];
  const mixed = [];
  while (queues.length) {
    for (let i = 0; i < queues.length; i++) {
      const next = queues[i].shift();
      if (next) mixed.push(next);
    }
    for (let i = queues.length - 1; i >= 0; i--) {
      if (!queues[i].length) queues.splice(i, 1);
    }
  }
  return mixed;
}

async function listFeed(userId, { category = "all", limit = 20, offset = 0, shuffle = false } = {}) {
  await ensureSeeded();
  const cat = String(category || "all").toLowerCase();
  const lim = Math.min(40, Math.max(1, Number(limit) || 20));
  const off = Math.max(0, Number(offset) || 0);

  let rows;
  if (cat === "saved") {
    if (!userId) return { clips: [] };
    rows = await db.all(
      `SELECT c.*, u.username FROM clips c
       JOIN clip_saves s ON s.clip_id = c.id AND s.user_id = ?
       LEFT JOIN users u ON u.id = c.user_id
       ORDER BY s.created_at DESC LIMIT ? OFFSET ?`,
      userId, lim, off
    );
  } else if (cat === "history") {
    if (!userId) return { clips: [] };
    rows = await db.all(
      `SELECT c.*, u.username FROM clips c
       JOIN clip_history h ON h.clip_id = c.id AND h.user_id = ?
       LEFT JOIN users u ON u.id = c.user_id
       ORDER BY h.watched_at DESC LIMIT ? OFFSET ?`,
      userId, lim, off
    );
  } else if (SOURCES.includes(cat)) {
    rows = await db.all(
      `SELECT c.*, u.username FROM clips c
       LEFT JOIN users u ON u.id = c.user_id
       WHERE COALESCE(c.source, 'ezer') = ?
       ORDER BY c.id DESC LIMIT ? OFFSET ?`,
      cat, lim, off
    );
  } else if (CATEGORIES.includes(cat)) {
    rows = await db.all(
      `SELECT c.*, u.username FROM clips c
       LEFT JOIN users u ON u.id = c.user_id
       WHERE c.category = ?
       ORDER BY c.id DESC LIMIT ? OFFSET ?`,
      cat, lim, off
    );
  } else {
    rows = await db.all(
      `SELECT c.*, u.username FROM clips c
       LEFT JOIN users u ON u.id = c.user_id
       ORDER BY c.id DESC LIMIT ? OFFSET ?`,
      Math.max(lim, 48), off
    );
  }

  const ids = rows.map(r => Number(r.id));
  const likedSet = new Set();
  const savedSet = new Set();
  const watchedSet = new Set();
  const prefCreators = new Map();
  const prefCats = new Map();
  if (userId && ids.length) {
    const ph = ids.map(() => "?").join(",");
    const [likes, saves, hist] = await Promise.all([
      db.all(`SELECT clip_id FROM clip_likes WHERE user_id=? AND clip_id IN (${ph})`, userId, ...ids),
      db.all(`SELECT clip_id FROM clip_saves WHERE user_id=? AND clip_id IN (${ph})`, userId, ...ids),
      cat !== "history" ? db.all("SELECT clip_id FROM clip_history WHERE user_id=? ORDER BY watched_at DESC LIMIT 80", userId) : Promise.resolve([])
    ]);
    likes.forEach(x => likedSet.add(Number(x.clip_id)));
    saves.forEach(x => savedSet.add(Number(x.clip_id)));
    hist.forEach(x => watchedSet.add(Number(x.clip_id)));
    if (cat === "all" && !shuffle) {
      const affRows = await db.all(
        `SELECT c.creator_handle, c.category FROM clip_likes l JOIN clips c ON c.id=l.clip_id WHERE l.user_id=? ORDER BY l.created_at DESC LIMIT 30`,
        userId
      );
      for (const a of affRows) {
        if (a.creator_handle) prefCreators.set(a.creator_handle, (prefCreators.get(a.creator_handle) || 0) + 1);
        if (a.category) prefCats.set(a.category, (prefCats.get(a.category) || 0) + 1);
      }
    }
  }

  let formatted = rows.map(r => formatClip(r, likedSet, savedSet));
  if (shuffle && cat !== "saved" && cat !== "history") {
    formatted = shuffleArray(formatted);
  } else if (cat === "all" && userId) {
    // TikTok-style For You ranking: unwatched clips first, boosted by likes/views/comments + creator/category affinity
    formatted.sort((a, b) => {
      const score = c => {
        const unwatched = watchedSet.has(c.id) ? 0 : 28;
        const engage = (c.likesCount || 0) * 4.5 + (c.commentsCount || 0) * 3 + Math.log1p(c.viewsCount || 0) * 4;
        const aff = (prefCreators.get(c.author) || 0) * 6 + (prefCats.get(c.category) || 0) * 3.5;
        return unwatched + engage + aff;
      };
      return score(b) - score(a) || b.id - a.id;
    });
  }
  const out = cat === "all" ? interleaveBySource(formatted).slice(0, lim) : formatted.slice(0, lim);
  return { clips: out };
}

async function countByUser(userId) {
  const row = await db.get("SELECT COUNT(*) AS c FROM clips WHERE user_id=?", Number(userId) || 0);
  return Number(row?.c || 0);
}

async function createClip(userId, input = {}) {
  await ensureSeeded();
  const title = String(input.title || "").trim().slice(0, 90);
  if (title.length < 2) throw httpError(400, "Give your clip a title (at least 2 characters).");
  const caption = String(input.caption || "").trim().slice(0, 280);
  const category = CATEGORIES.includes(String(input.category || "").toLowerCase()) ? String(input.category).toLowerCase() : "study";
  const bgStyle = BG_STYLES.includes(String(input.bgStyle || "").toLowerCase()) ? String(input.bgStyle).toLowerCase() : BG_STYLES[Math.floor(Math.random() * BG_STYLES.length)];
  const kind = input.appSlug ? "app" : "kinetic";
  const appSlug = input.appSlug ? String(input.appSlug).trim().replace(/[^a-z0-9-]/gi, "").slice(0, 64) : null;

  let scenes = cleanScenes(input.scenes);
  if (!scenes.length) {
    const lines = String(input.script || caption || title).split(/\n+/).map(s => s.trim()).filter(Boolean).slice(0, 5);
    scenes = lines.map((line, idx) => ({
      badge: `0${idx + 1}`,
      headline: line.slice(0, 90),
      body: idx === 0 && caption && caption !== line ? caption.slice(0, 220) : ""
    }));
  }
  if (!scenes.length) throw httpError(400, "Add at least one scene or line for your clip.");

  const durationSec = Math.max(8, Math.min(60, scenes.length * 5));
  const id = await db.insert(
    "INSERT INTO clips(user_id, kind, title, caption, category, scenes_json, bg_style, app_slug, duration_sec) VALUES(?,?,?,?,?,?,?,?,?)",
    userId, kind, title, caption, category, JSON.stringify(scenes), bgStyle, appSlug, durationSec
  );
  const row = await db.get("SELECT c.*, u.username FROM clips c LEFT JOIN users u ON u.id=c.user_id WHERE c.id=?", id);
  return formatClip(row, new Set(), new Set());
}

async function deleteClip(userId, clipId, isAdmin = false) {
  const id = Number(clipId);
  if (!Number.isInteger(id) || id <= 0) throw httpError(400, "Invalid clip id.");
  const row = await db.get("SELECT id, user_id FROM clips WHERE id=?", id);
  if (!row) throw httpError(404, "Clip not found.");
  if (!isAdmin && Number(row.user_id) !== Number(userId)) throw httpError(403, "You can only delete your own clips.");
  await db.run("DELETE FROM clip_likes WHERE clip_id=?", id);
  await db.run("DELETE FROM clip_saves WHERE clip_id=?", id);
  await db.run("DELETE FROM clip_comments WHERE clip_id=?", id);
  await db.run("DELETE FROM clips WHERE id=?", id);
  return { ok: true };
}

async function toggleLike(userId, clipId) {
  const id = Number(clipId);
  const row = await db.get("SELECT id FROM clips WHERE id=?", id);
  if (!row) throw httpError(404, "Clip not found.");
  const had = await db.get("SELECT 1 AS x FROM clip_likes WHERE clip_id=? AND user_id=?", id, userId);
  if (had) {
    await db.run("DELETE FROM clip_likes WHERE clip_id=? AND user_id=?", id, userId);
    await db.run("UPDATE clips SET likes_count = CASE WHEN likes_count > 0 THEN likes_count - 1 ELSE 0 END WHERE id=?", id);
  } else {
    await db.run("INSERT INTO clip_likes(clip_id, user_id) VALUES(?,?)", id, userId);
    await db.run("UPDATE clips SET likes_count = COALESCE(likes_count,0) + 1 WHERE id=?", id);
  }
  const updated = await db.get("SELECT likes_count FROM clips WHERE id=?", id);
  return { liked: !had, likesCount: Number(updated?.likes_count || 0) };
}

async function toggleSave(userId, clipId) {
  const id = Number(clipId);
  const row = await db.get("SELECT id FROM clips WHERE id=?", id);
  if (!row) throw httpError(404, "Clip not found.");
  const had = await db.get("SELECT 1 AS x FROM clip_saves WHERE clip_id=? AND user_id=?", id, userId);
  if (had) await db.run("DELETE FROM clip_saves WHERE clip_id=? AND user_id=?", id, userId);
  else await db.run("INSERT INTO clip_saves(clip_id, user_id) VALUES(?,?)", id, userId);
  return { saved: !had };
}

async function recordView(clipId, userId = null, privateMode = false) {
  const id = Number(clipId);
  if (!Number.isInteger(id) || id <= 0) return { ok: false };
  await db.run("UPDATE clips SET views_count = COALESCE(views_count,0) + 1 WHERE id=?", id);
  if (userId && !privateMode) {
    const now = new Date().toISOString();
    await db.run("DELETE FROM clip_history WHERE user_id=? AND clip_id=?", Number(userId), id);
    await db.run("INSERT INTO clip_history(user_id, clip_id, watched_at) VALUES(?,?,?)", Number(userId), id, now);
  }
  return { ok: true };
}

async function listComments(clipId) {
  const id = Number(clipId);
  const rows = await db.all(
    `SELECT cm.id, cm.clip_id, cm.user_id, cm.body, cm.created_at, u.username
     FROM clip_comments cm LEFT JOIN users u ON u.id = cm.user_id
     WHERE cm.clip_id=? ORDER BY cm.id DESC LIMIT 60`,
    id
  );
  return rows.map(r => ({
    id: Number(r.id),
    clipId: Number(r.clip_id),
    userId: Number(r.user_id),
    author: r.username || "Member",
    body: r.body,
    createdAt: r.created_at
  }));
}

async function addComment(userId, clipId, body) {
  const id = Number(clipId);
  const row = await db.get("SELECT id FROM clips WHERE id=?", id);
  if (!row) throw httpError(404, "Clip not found.");
  const text = String(body || "").trim().slice(0, 400);
  if (!text) throw httpError(400, "Type a comment first.");
  const cid = await db.insert("INSERT INTO clip_comments(clip_id, user_id, body) VALUES(?,?,?)", id, userId, text);
  await db.run("UPDATE clips SET comments_count = COALESCE(comments_count,0) + 1 WHERE id=?", id);
  const created = await db.get(
    "SELECT cm.id, cm.clip_id, cm.user_id, cm.body, cm.created_at, u.username FROM clip_comments cm LEFT JOIN users u ON u.id=cm.user_id WHERE cm.id=?",
    cid
  );
  return {
    id: Number(created.id),
    clipId: Number(created.clip_id),
    userId: Number(created.user_id),
    author: created.username || "Member",
    body: created.body,
    createdAt: created.created_at
  };
}

async function deleteComment(userId, commentId, isAdmin = false) {
  const cid = Number(commentId);
  const row = await db.get("SELECT id, clip_id, user_id FROM clip_comments WHERE id=?", cid);
  if (!row) throw httpError(404, "Comment not found.");
  if (!isAdmin && Number(row.user_id) !== Number(userId)) throw httpError(403, "You can only delete your own comments.");
  await db.run("DELETE FROM clip_comments WHERE id=?", cid);
  await db.run("UPDATE clips SET comments_count = CASE WHEN comments_count > 0 THEN comments_count - 1 ELSE 0 END WHERE id=?", row.clip_id);
  return { ok: true };
}

function buildAiPrompt(topic, category = "study") {
  return [
    {
      role: "system",
      content: "You write punchy, accurate, high-retention 4-scene vertical short-form clips (like educational TikToks/Shorts) for Ezer Clips. Output ONLY valid JSON with no markdown fences: {\"title\":\"short catchy title\",\"caption\":\"1-sentence caption with 2-3 hashtags\",\"bgStyle\":\"aurora|sunset|ocean|emerald|midnight|rose\",\"scenes\":[{\"badge\":\"01 · HOOK\",\"headline\":\"6-10 word punchy hook\",\"body\":\"1-2 crisp sentences (max 160 chars)\"}]}. Always 4 scenes."
    },
    {
      role: "user",
      content: `Create a 4-scene vertical Ezer Clip in category "${category}" about: ${String(topic || "").trim().slice(0, 260)}`
    }
  ];
}

function parseGeneratedClip(rawText, fallbackTopic, category = "study") {
  const s = String(rawText || "").trim();
  const match = s.match(/\{[\s\S]*\}/);
  if (match) {
    try {
      const parsed = JSON.parse(match[0]);
      const scenes = cleanScenes(parsed.scenes);
      if (scenes.length >= 2) {
        return {
          title: String(parsed.title || fallbackTopic || "Ezer Clip").trim().slice(0, 90),
          caption: String(parsed.caption || "").trim().slice(0, 280),
          category: CATEGORIES.includes(category) ? category : "study",
          bgStyle: BG_STYLES.includes(String(parsed.bgStyle || "").toLowerCase()) ? String(parsed.bgStyle).toLowerCase() : "aurora",
          scenes
        };
      }
    } catch {}
  }
  const cleanTopic = String(fallbackTopic || "Quick Insight").trim().slice(0, 80);
  return {
    title: cleanTopic,
    caption: `${cleanTopic} explained in 4 quick scenes. #ezer #${category}`,
    category: CATEGORIES.includes(category) ? category : "study",
    bgStyle: "aurora",
    scenes: [
      { badge: "01 · HOOK", headline: cleanTopic, body: "Here's the fast breakdown you need to know." },
      { badge: "02 · KEY IDEA", headline: "Why it matters", body: "Understanding the core principle makes everything else click." },
      { badge: "03 · EXAMPLE", headline: "In practice", body: "Tap Ask Sam to explore real-world examples and deep dives." },
      { badge: "04 · RECAP", headline: "Save & practise", body: "Turn this clip into Flashcards or bookmark it for later." }
    ]
  };
}

async function upsertExternalClips(userId, items = []) {
  await ensureSeeded();
  const saved = [];
  for (const it of items) {
    if (!it || !it.source || !it.externalId) continue;
    const existing = await db.get(
      "SELECT c.*, u.username FROM clips c LEFT JOIN users u ON u.id=c.user_id WHERE c.user_id=? AND c.source=? AND c.external_id=?",
      userId, it.source, String(it.externalId)
    );
    if (existing) {
      saved.push(formatClip(existing, new Set(), new Set()));
      continue;
    }
    const title = String(it.title || it.defaultTitle || `${it.source} clip`).trim().slice(0, 100);
    const caption = String(it.caption || "").trim().slice(0, 280);
    const id = await db.insert(
      `INSERT INTO clips(user_id, kind, source, external_id, external_url, embed_url, thumb_url, creator_handle, title, caption, category, scenes_json, bg_style, duration_sec)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      userId,
      "embed",
      it.source,
      String(it.externalId),
      it.externalUrl || null,
      it.embedUrl || null,
      it.thumbUrl || null,
      it.creatorHandle || it.source,
      title,
      caption,
      it.category || it.source,
      "[]",
      it.source === "youtube" ? "sunset" : it.source === "tiktok" ? "aurora" : it.source === "x" ? "midnight" : "rose",
      30
    );
    const row = await db.get("SELECT c.*, u.username FROM clips c LEFT JOIN users u ON u.id=c.user_id WHERE c.id=?", id);
    saved.push(formatClip(row, new Set(), new Set()));
  }
  return saved;
}

async function importFromUrl(userId, { url, title, caption } = {}) {
  const parsed = parseSocialUrl(url);
  const [clip] = await upsertExternalClips(userId, [{
    ...parsed,
    title: String(title || "").trim() || parsed.defaultTitle,
    caption: String(caption || "").trim() || parsed.externalUrl
  }]);
  return clip;
}

function _resetSeedFlag() { seeded = false; }

module.exports = {
  CATEGORIES,
  SOURCES,
  SOCIAL_PROVIDERS,
  BG_STYLES,
  STARTER_CLIPS,
  parseSocialUrl,
  upsertExternalClips,
  importFromUrl,
  ensureSeeded,
  listFeed,
  countByUser,
  createClip,
  deleteClip,
  toggleLike,
  toggleSave,
  recordView,
  listComments,
  addComment,
  deleteComment,
  buildAiPrompt,
  parseGeneratedClip,
  _resetSeedFlag
};
