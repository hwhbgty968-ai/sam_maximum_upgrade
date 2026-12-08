// Daily limits per plan (v6.11). The better the plan, the more uses a day:
// Free < Premium < Max; admins and the Creator are unlimited.
// Limits live in the credits config (Admin → Plans & credits) so they can be changed without code.
//   null = unlimited, 0 = not included in that plan, N = N uses a day.
// A day is midnight-to-midnight UTC (the same clock as credits). Uses are reserved before the AI runs
// and handed back if it fails, so a failed answer never uses up a go.
const { db } = require("./db");

const TOOLS = {
  appbuilder: { label: "App Builder", unit: "build", units: "builds", icon: "" },
  images: { label: "Image Studio", unit: "image", units: "images", icon: "" },
  research: { label: "Deep research", unit: "report", units: "reports", icon: "" },
  studio: { label: "Studios (docs, design, quizzes…)", unit: "creation", units: "creations", icon: "" },
  council: { label: "Sam Council", unit: "answer", units: "answers", icon: "" },
  lessons: { label: "Lesson recorder", unit: "lesson", units: "lessons", icon: "" },
  videos: { label: "Prompt-to-Video Studio", unit: "video", units: "videos", icon: "" },
  ezerv1: { label: "Ezer v3 / v2 / v1 messages", unit: "Ezer message", units: "Ezer messages", icon: "" }, // protects the shared free Cloudflare allowance
  search: { label: "Web search (Google, Tavily…)", unit: "search", units: "searches", icon: "" }, // past the limit Sam uses the free News search instead of stopping
  voice: { label: "Neural AI Voice (Live Voice & Read Aloud)", unit: "voice clip", units: "voice clips", icon: "" },
  remixes: { label: "Zorple 1-Click Remixes", unit: "remix", units: "remixes", icon: "" }
};
const DEFAULT_LIMITS = {
  free: { appbuilder: 2, images: 0, research: 1, studio: 5, council: 1, lessons: 2, videos: 2, search: 5, ezerv1: 40, voice: 15, remixes: 3 },
  premium: { appbuilder: 10, images: 5, research: 10, studio: 25, council: 5, lessons: 8, videos: 10, search: 30, ezerv1: 200, voice: 100, remixes: 20 },
  max: { appbuilder: 40, images: 30, research: 40, studio: 100, council: 20, lessons: 20, videos: 40, search: 100, ezerv1: 500, voice: 500, remixes: null }
};
// What each plan may do in Image Studio, on top of the daily number above. Each image also costs credits
// from the member's own plan (Premium's monthly allowance; Max pays through its subscription). Admins/Creator: no limits.
const IMAGE_SIZES = ["1024x1024", "1536x1024", "1024x1536"];
const IMAGE_QUALITIES = ["fast", "hd"];
const IMAGE_RULES = {
  free: { generate: false, edit: false, sizes: [], hd: false },
  premium: { generate: true, edit: false, sizes: ["1024x1024"], hd: false }, // restricted: Fast square pictures, no edits of uploaded photos
  max: { generate: true, edit: true, sizes: IMAGE_SIZES, hd: true }
};
function imageRules(plan) {
  if (!plan || plan.id === "admin" || plan.id === "owner" || plan.fullAccess) return { generate: true, edit: true, sizes: IMAGE_SIZES, hd: true, all: true };
  return IMAGE_RULES[plan.id] || IMAGE_RULES.free;
}
// Returns null if allowed, or { status, code, message } explaining what the plan doesn't include.
function imageCheck(plan, operation, size, quality = "fast") {
  const r = imageRules(plan), label = plan?.label || "your plan";
  if (!r[operation]) return { status: 403, code: "IMAGE_PLAN", message: operation === "edit"
    ? (r.generate ? `Editing your own photos is a Max feature. ${label} can make new pictures.` : `Image Studio is part of Premium and Max. Upgrade to make and edit pictures.`)
    : `Making pictures is part of Premium and Max. Upgrade to use Image Studio (Premium: square pictures; Max: every size, HD quality, and photo edits).` };
  if (size && !r.sizes.includes(size)) return { status: 403, code: "IMAGE_PLAN", message: `${size === "1536x1024" ? "Landscape" : "Portrait"} pictures are a Max feature. ${label} makes square pictures.` };
  if (quality === "hd" && !r.hd) return { status: 403, code: "IMAGE_PLAN", message: `HD quality pictures are a Max feature. ${label} makes Fast square pictures.` };
  return null;
}

// Picture requests per 15 minutes, on top of the daily limits: the Creator has no cap, admins get a higher one.
// Both only while "admins have full access" is on. Everyone else gets the normal cap.
const IMAGE_BURST = { everyone: 10, admin: 30 };
function imageBurst(user, fullAccess) {
  const role = user && !user.disabled && fullAccess ? user.role : null;
  if (role === "owner" || role === "admin") return { skip: true, limit: null };
  return { skip: false, limit: IMAGE_BURST.everyone };
}

// "Fix these errors" runs in the App Builder use a separate allowance (3 fixes per build allowed),
// so Sam's automatic fixing never eats a user's builds.
const FIX_FACTOR = 3;

const today = (d = new Date()) => d.toISOString().slice(0, 10);
const resetAt = (d = new Date()) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1)).toISOString();

function validateLimits(input) {
  const out = {};
  for (const plan of Object.keys(DEFAULT_LIMITS)) {
    out[plan] = {};
    for (const tool of Object.keys(TOOLS)) {
      const v = input?.[plan]?.[tool] !== undefined ? input[plan][tool] : DEFAULT_LIMITS[plan][tool];
      if (v === null || v === "" || v === "unlimited") { out[plan][tool] = null; continue; }
      const n = Number(v);
      if (!Number.isInteger(n) || n < 0 || n > 100000) throw Object.assign(new Error(`${TOOLS[tool].label} limit for ${plan} must be a whole number from 0 to 100000, or blank for unlimited.`), { status: 400 });
      out[plan][tool] = n;
    }
  }
  return out;
}

// plan: from credits.planOf(). cfg: credits.config().
function limitFor(cfg, plan, tool) {
  if (!plan || plan.id === "admin" || plan.id === "owner" || plan.fullAccess) return null;
  const table = cfg?.dailyLimits || DEFAULT_LIMITS;
  const row = table[plan.id] || table.free || DEFAULT_LIMITS.free;
  const v = row[tool];
  return v === undefined ? (DEFAULT_LIMITS[plan.id] || DEFAULT_LIMITS.free)[tool] ?? null : v;
}

async function usedToday(userId, tool) {
  const r = await db.get("SELECT n FROM daily_usage WHERE user_id=? AND day=? AND tool=?", userId, today(), tool);
  return Number(r?.n || 0);
}

function blockedMessage(cfg, plan, tool, limit) {
  const t = TOOLS[tool], better = [];
  const order = ["free", "premium", "max"], at = order.indexOf(plan.id);
  for (const p of order.slice(at + 1)) {
    const n = limitFor(cfg, { id: p }, tool), label = cfg?.plans?.[p]?.label || p;
    better.push(`${label}: ${n == null ? "unlimited" : n + " a day"}`);
  }
  const head = limit === 0
    ? `${t.label} isn't included in ${plan.label}.`
    : `You've used today's ${limit} ${limit === 1 ? t.unit : t.units} on ${t.label} (${plan.label} plan). You get ${limit} more at midnight (UTC).`;
  return head + (better.length ? ` Bigger plans get more (${better.join(", ")}).` : "");
}

// Reserves one use. Returns { ok:true, release(), used, limit } or { ok:false, status, code, message, ... }.
async function take(userId, tool, { cfg, plan, fix = false } = {}) {
  let limit = limitFor(cfg, plan, tool);
  const key = fix ? tool + "_fix" : tool;
  if (fix && limit != null) limit = limit * FIX_FACTOR;
  const noop = { ok: true, unlimited: true, limit: null, used: 0, release: async () => {} };
  if (limit == null) return noop;
  const base = { tool, limit, plan: plan.id, resetAt: resetAt() };
  if (limit === 0 && !fix) return { ok: false, status: 403, code: "DAILY_LIMIT", used: 0, ...base, message: blockedMessage(cfg, plan, tool, 0) };
  if (limit === 0) return { ok: false, status: 403, code: "DAILY_LIMIT", used: 0, ...base, message: `${TOOLS[tool].label} isn't included in ${plan.label}.` };
  const day = today();
  // Atomic: only increments while under the limit (works the same on SQLite and Postgres).
  const row = await db.get(
    "INSERT INTO daily_usage(user_id, day, tool, n) VALUES(?,?,?,1) ON CONFLICT(user_id, day, tool) DO UPDATE SET n = daily_usage.n + 1 WHERE daily_usage.n < ? RETURNING n",
    userId, day, key, limit);
  if (!row) {
    const message = fix
      ? `Sam has used today's ${limit} automatic fixes. Describe the problem in your own words, or try again tomorrow.`
      : blockedMessage(cfg, plan, tool, limit);
    return { ok: false, status: 429, code: "DAILY_LIMIT", used: limit, ...base, message };
  }
  let released = false;
  return { ok: true, used: Number(row.n), ...base,
    release: async () => { if (released) return; released = true;
      await db.run("UPDATE daily_usage SET n = n - 1 WHERE user_id=? AND day=? AND tool=? AND n > 0", userId, day, key).catch(() => {}); } };
}

// What the user sees: every tool with used / limit / left today, plus what each plan gets.
async function summary(userId, { cfg, plan }) {
  const day = today();
  const rows = await db.all("SELECT tool, n FROM daily_usage WHERE user_id=? AND day=?", userId, day);
  const used = Object.fromEntries(rows.map(r => [r.tool, Number(r.n)]));
  const tools = Object.entries(TOOLS).map(([id, t]) => {
    const limit = limitFor(cfg, plan, id), u = used[id] || 0;
    return { id, ...t, limit, used: u, left: limit == null ? null : Math.max(0, limit - u) };
  });
  const plans = {};
  for (const p of Object.keys(DEFAULT_LIMITS)) plans[p] = { label: cfg?.plans?.[p]?.label || p, limits: Object.fromEntries(Object.keys(TOOLS).map(t => [t, limitFor(cfg, { id: p }, t)])) };
  return { plan: plan.id, planLabel: plan.label, unlimited: plan.id === "admin" || plan.id === "owner" || !!plan.fullAccess, resetAt: resetAt(), tools, plans };
}

module.exports = { IMAGE_BURST, imageBurst, IMAGE_RULES, imageRules, imageCheck, IMAGE_SIZES, IMAGE_QUALITIES, TOOLS, DEFAULT_LIMITS, FIX_FACTOR, validateLimits, limitFor, take, summary, usedToday, today, resetAt };
