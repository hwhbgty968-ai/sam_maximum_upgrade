// Centralized Subscription Tier Registry & Feature Grading Engine for Ezer.
//
// POLICY (mandatory for every new feature or update):
//   Every user-facing feature in Ezer MUST be registered here with a category, a minimum plan
//   ('free' | 'premium' | 'max' | 'owner'), and clear per-plan limits.
//   Not everything has to be paywalled — core chat, study, social, and privacy utilities stay Free,
//   while higher-cost, high-leverage, or power-user capabilities are graded into Premium or Max.
//
// Single source of truth:
//   - Server routes enforce tier gates via checkAccess(), checkCap(), tierLimit(), and requirePlan().
//   - GET /api/plans/catalog, public /pricing, and the in-app Plans tab all render from catalog().
//   - Numeric quotas in lib/credits.js, lib/limits.js, lib/schedules.js, and lib/lessons.js are read live
//     so there is zero drift between backend enforcement and customer-facing plan tables.
//   - Arcade code is NEVER modified here; the Arcade row is a read-only summary of lib/arcade-access.js.
const credits = require("./credits");
const limits = require("./limits");
const schedules = require("./schedules");
const lessons = require("./lessons");
const referrals = require("./referrals");

const PLAN_ORDER = Object.freeze(["free", "premium", "max"]);
const PLAN_RANK = Object.freeze({ free: 0, premium: 1, max: 2, admin: 3, owner: 4 });
const PLAN_LABELS = Object.freeze({ free: "Free", premium: "Premium", max: "Max", admin: "Admin", owner: "Creator" });

// Graded quantitative caps enforced by lib/plans.js (null = unlimited, 0 = not included on that tier).
// Daily AI tool limits live in lib/limits.js; scheduled tasks in lib/schedules.js; lesson lengths in lib/lessons.js.
const TIER_LIMITS = Object.freeze({
  custom_assistants: Object.freeze({
    label: "Custom assistants",
    unit: "custom assistant",
    units: "custom assistants",
    free: 2,
    premium: 10,
    max: null
  }),
  published_apps: Object.freeze({
    label: "Live published apps",
    unit: "published app",
    units: "published apps",
    free: 1,
    premium: 5,
    max: null
  }),
  connected_accounts: Object.freeze({
    label: "Connected external apps",
    unit: "connected app",
    units: "connected apps",
    free: 1,
    premium: 5,
    max: null
  }),
  custom_connections: Object.freeze({
    label: "Custom connections (webhooks, APIs & MCP)",
    unit: "custom connection",
    units: "custom connections",
    free: 0,
    premium: 3,
    max: 25
  }),
  research_steps: Object.freeze({
    label: "Research Agent search steps",
    unit: "step",
    units: "steps",
    free: 3,
    premium: 5,
    max: 5
  }),
  flashcard_decks: Object.freeze({
    label: "Spaced-repetition flashcard decks",
    unit: "deck",
    units: "decks",
    free: 3,
    premium: 25,
    max: null
  }),
  canvas_docs: Object.freeze({
    label: "Ezer Canvas documents",
    unit: "Canvas document",
    units: "Canvas documents",
    free: 5,
    premium: 25,
    max: null
  }),
  saved_apps: Object.freeze({
    label: "Saved Zorple Studio & Ezer 44 creations",
    unit: "saved creation",
    units: "saved creations",
    free: 5,
    premium: 30,
    max: null
  }),
  creator_follows: Object.freeze({
    label: "Zorple creator follows",
    unit: "creator follow",
    units: "creator follows",
    free: 15,
    premium: 100,
    max: null
  }),
  clips_created: Object.freeze({
    label: "Ezer Clips created",
    unit: "clip",
    units: "clips",
    free: 3,
    premium: 25,
    max: null
  })
});

const CATEGORIES = Object.freeze([
  { id: "credits", label: "AI Assistant & Credits" },
  { id: "automation", label: "Research, Automation & Integrations" },
  { id: "study", label: "Study & Learning Suite" },
  { id: "create", label: "Creative & Builder Studios" },
  { id: "social", label: "Finance, Social & Customisation" },
  { id: "arcade", label: "Arcade" }
]);
const CATEGORY_IDS = new Set(CATEGORIES.map(c => c.id));

const fmtN = n => Number(n || 0).toLocaleString("en-GB");
const dailyCell = n => (n == null ? ["Unlimited", false] : n === 0 ? ["Not included", true] : [`${fmtN(n)} a day`, false]);
const capCell = (n, u, us) => (n == null ? ["Unlimited", false] : n === 0 ? ["Not included", true] : [`Up to ${fmtN(n)}`, false]);

// Master feature registry: every Ezer feature, categorized and graded into Free / Premium / Max.
const FEATURES = Object.freeze([
  // ---- 1. Credits & AI Assistant ----
  {
    id: "monthly_credits",
    category: "credits",
    label: "Monthly Ezer Credits",
    minPlan: "free",
    enforcedBy: "lib/credits.js",
    describe: ({ cfg }) => ({
      free: [fmtN(cfg.plans?.free?.monthlyCredits ?? 500), false],
      premium: [fmtN(cfg.plans?.premium?.monthlyCredits ?? 2500), false],
      max: ["Unlimited (no monthly cap)", false]
    })
  },
  {
    id: "sam_chat",
    category: "credits",
    label: "Sam multi-model chat (Auto / Fast / Balanced)",
    minPlan: "free",
    enforcedBy: "lib/credits.js",
    describe: () => ({
      free: ["Included (uses credits)", false],
      premium: ["Included (uses credits)", false],
      max: ["Unlimited", false]
    })
  },
  {
    id: "live_voice",
    category: "credits",
    label: "Sam Live Voice + Camera & Neural AI Voice (Live Voice & Read Aloud)",
    minPlan: "free",
    enforcedBy: "lib/limits.js + lib/voice-tts.js",
    describe: ({ daily }) => ({
      free: [`${fmtN(daily.free?.voice ?? 15)} neural voice clips/day (+ browser voice)`, false],
      premium: [`${fmtN(daily.premium?.voice ?? 100)} neural voice clips/day`, false],
      max: [`${fmtN(daily.max?.voice ?? 500)} neural voice clips/day`, false]
    })
  },
  {
    id: "chat_branch_math",
    category: "credits",
    label: "Chat Branching, LaTeX Math Rendering & Markdown Export",
    minPlan: "free",
    enforcedBy: "free_for_all",
    describe: () => ({
      free: ["Included", false],
      premium: ["Included", false],
      max: ["Included", false]
    })
  },
  {
    id: "offline_suite",
    category: "credits",
    label: "Offline Mode MAX (Multi-thread AI, Notes, Flashcards, Calculator & Pomodoro)",
    minPlan: "free",
    enforcedBy: "free_for_all",
    describe: () => ({
      free: ["Included (works offline)", false],
      premium: ["Included (works offline)", false],
      max: ["Included (works offline)", false]
    })
  },
  {
    id: "chat_canvas",
    category: "credits",
    label: "Side-by-side Canvas editor (direct edit, AI polish & export)",
    minPlan: "free",
    enforcedBy: "free_for_all",
    describe: () => ({
      free: ["Included", false],
      premium: ["Included", false],
      max: ["Included", false]
    })
  },
  {
    id: "inline_charts",
    category: "credits",
    label: "Interactive inline SVG data charts (CSV/Excel & chat)",
    minPlan: "free",
    enforcedBy: "free_for_all",
    describe: () => ({
      free: ["Included", false],
      premium: ["Included", false],
      max: ["Included", false]
    })
  },
  {
    id: "fable_model",
    category: "credits",
    label: "Ezer v3 / v2 / v1 messages (0 credits)",
    minPlan: "free",
    enforcedBy: "lib/fable.js + lib/credits.js + lib/limits.js",
    describe: ({ daily }) => ({
      free: [`0 credits, ${fmtN(daily.free?.ezerv1)} messages a day (Fast & Balanced)`, false],
      premium: [`0 credits, ${fmtN(daily.premium?.ezerv1)} messages a day (all tiers)`, false],
      max: [`0 credits, ${fmtN(daily.max?.ezerv1)} messages a day (all tiers)`, false]
    })
  },
  {
    id: "offline_ollama_v1",
    category: "credits",
    label: "Offline & Local Ezer v1 (Built-in WebGPU with zero installs + Local Ollama, 0 credits)",
    minPlan: "free",
    enforcedBy: "free_for_all",
    describe: () => ({
      free: ["Included (unlimited on your device)", false],
      premium: ["Included (unlimited on your device)", false],
      max: ["Included (unlimited on your device)", false]
    })
  },
  {
    id: "high_effort",
    category: "credits",
    label: "High effort (deepest reasoning in Effort picker)",
    minPlan: "premium",
    enforcedBy: "server.js",
    describe: () => ({
      free: ["Not included", true],
      premium: ["Included", false],
      max: ["Included", false]
    })
  },
  {
    id: "deep_models",
    category: "credits",
    label: "Top-model (Deep) messages",
    minPlan: "free",
    enforcedBy: "lib/credits.js",
    describe: ({ cfg }) => {
      const name = cfg.creditName || "Ezer Credits";
      const fair = cfg.plans?.max?.topModelDailyMessages ?? 30;
      return {
        free: [`Paid with ${name}`, false],
        premium: [`Paid with ${name}`, false],
        max: [fair ? `${fmtN(fair)} a day, then standard models` : "Included", false]
      };
    }
  },
  {
    id: "sam_council",
    category: "credits",
    label: "Sam Council (multi-AI synthesis)",
    minPlan: "free",
    enforcedBy: "lib/limits.js",
    describe: ({ daily }) => ({
      free: dailyCell(daily.free?.council),
      premium: dailyCell(daily.premium?.council),
      max: dailyCell(daily.max?.council)
    })
  },
  {
    id: "web_search",
    category: "credits",
    label: `${limits.TOOLS.search.label} with free News fallback`,
    minPlan: "free",
    enforcedBy: "lib/limits.js + lib/credits.js",
    describe: ({ cfg, daily }) => {
      const w = cfg.costs?.web ?? 1;
      return {
        free: [`${fmtN(daily.free?.search ?? 5)} a day (+${fmtN(w)} credit), then free News`, false],
        premium: [`${fmtN(daily.premium?.search ?? 30)} a day (+${fmtN(w)} credit), then free News`, false],
        max: [`${fmtN(daily.max?.search ?? 100)} a day (0 credits), then free News`, false]
      };
    }
  },
  {
    id: "zorple_search",
    category: "credits",
    label: "Zorple Search (web, images, videos, shopping, reader tabs, !bangs & Ezer AI answers)",
    minPlan: "free",
    enforcedBy: "lib/zorple.js",
    describe: () => ({
      free: ["Included (15 Ezer answers/day)", false],
      premium: ["Included (60 Ezer answers/day)", false],
      max: ["Included (250 Ezer answers/day)", false]
    })
  },
  {
    id: "memories_recall_merge",
    category: "credits",
    label: "Saved memories, cross-chat recall & chat merge",
    minPlan: "free",
    enforcedBy: "free_for_all",
    describe: () => ({
      free: ["Included", false],
      premium: ["Included", false],
      max: ["Included", false]
    })
  },
  {
    id: "custom_assistants",
    category: "credits",
    label: "Custom assistants",
    minPlan: "free",
    enforcedBy: "lib/plans.js",
    capKey: "custom_assistants",
    describe: () => ({
      free: capCell(TIER_LIMITS.custom_assistants.free),
      premium: capCell(TIER_LIMITS.custom_assistants.premium),
      max: capCell(TIER_LIMITS.custom_assistants.max)
    })
  },

  // ---- 2. Research & Command Centre ----
  {
    id: "deep_research",
    category: "automation",
    label: "Deep research & Research Agent reports",
    minPlan: "free",
    enforcedBy: "lib/limits.js",
    describe: ({ daily }) => ({
      free: dailyCell(daily.free?.research),
      premium: dailyCell(daily.premium?.research),
      max: dailyCell(daily.max?.research)
    })
  },
  {
    id: "research_steps",
    category: "automation",
    label: "Research Agent depth (max search steps/run)",
    minPlan: "free",
    enforcedBy: "lib/plans.js",
    capKey: "research_steps",
    describe: () => ({
      free: [`Up to ${TIER_LIMITS.research_steps.free} steps`, false],
      premium: [`Up to ${TIER_LIMITS.research_steps.premium} steps`, false],
      max: [`Up to ${TIER_LIMITS.research_steps.max} steps`, false]
    })
  },
  {
    id: "scheduled_tasks",
    category: "automation",
    label: "Scheduled Tasks (Command Centre)",
    minPlan: "free",
    enforcedBy: "lib/schedules.js",
    describe: () => ({
      free: [schedules.PLAN_LIMITS.free ? `Up to ${fmtN(schedules.PLAN_LIMITS.free)} active` : "Not included", !schedules.PLAN_LIMITS.free],
      premium: [`Up to ${fmtN(schedules.PLAN_LIMITS.premium)} active`, false],
      max: [`Up to ${fmtN(schedules.PLAN_LIMITS.max)} active`, false]
    })
  },
  {
    id: "connected_accounts",
    category: "automation",
    label: "Connected external apps (31 apps with real sign-in: Email, Google, Microsoft, GitHub, Notion, Slack, Linear, Jira, Figma…)",
    minPlan: "free",
    enforcedBy: "lib/plans.js",
    capKey: "connected_accounts",
    describe: () => ({
      free: capCell(TIER_LIMITS.connected_accounts.free),
      premium: capCell(TIER_LIMITS.connected_accounts.premium),
      max: capCell(TIER_LIMITS.connected_accounts.max)
    })
  },
  {
    id: "account_confirmations",
    category: "automation",
    label: "Security confirmations (6-digit codes, sign-in alerts & action receipts by email + Ezer Messages)",
    minPlan: "free",
    enforcedBy: "free_for_all",
    describe: () => ({
      free: ["Included", false],
      premium: ["Included", false],
      max: ["Included", false]
    })
  },
  {
    id: "custom_connections",
    category: "automation",
    label: "Custom Connections (Zapier/Make/n8n webhooks, REST APIs & remote MCP servers)",
    minPlan: "premium",
    enforcedBy: "lib/plans.js",
    capKey: "custom_connections",
    describe: () => ({
      free: capCell(TIER_LIMITS.custom_connections.free),
      premium: capCell(TIER_LIMITS.custom_connections.premium),
      max: capCell(TIER_LIMITS.custom_connections.max)
    })
  },

  // ---- 3. Study & Learning Suite ----
  {
    id: "homework_coach",
    category: "study",
    label: "Homework Coach & worksheet reading (PDF, Word, Excel, PPTX)",
    minPlan: "free",
    enforcedBy: "free_for_all",
    describe: () => ({
      free: ["Included", false],
      premium: ["Included", false],
      max: ["Included", false]
    })
  },
  {
    id: "lesson_recorder",
    category: "study",
    label: "Lesson recorder (live transcription → notes)",
    minPlan: "free",
    enforcedBy: "lib/limits.js + lib/lessons.js",
    describe: ({ daily }) => ({
      free: [`${fmtN(daily.free?.lessons)} a day (${lessons.MAX_MINUTES.free} min max)`, false],
      premium: [`${fmtN(daily.premium?.lessons)} a day (${lessons.MAX_MINUTES.premium} min max)`, false],
      max: [`${fmtN(daily.max?.lessons)} a day (${lessons.MAX_MINUTES.max} min max)`, false]
    })
  },
  {
    id: "studios_bundle",
    category: "study",
    label: "Studios (docs, design, quizzes…)",
    minPlan: "free",
    enforcedBy: "lib/limits.js",
    describe: ({ daily }) => ({
      free: dailyCell(daily.free?.studio),
      premium: dailyCell(daily.premium?.studio),
      max: dailyCell(daily.max?.studio)
    })
  },
  {
    id: "translator",
    category: "study",
    label: "Live Translator & UI language switching",
    minPlan: "free",
    enforcedBy: "free_for_all",
    describe: () => ({
      free: ["Included", false],
      premium: ["Included", false],
      max: ["Included", false]
    })
  },
  {
    id: "flashcards_trainer",
    category: "study",
    label: "Spaced-Repetition Flashcards & Exam Trainer (SM-2 + AI decks)",
    minPlan: "free",
    enforcedBy: "lib/plans.js",
    capKey: "flashcard_decks",
    describe: () => ({
      free: capCell(TIER_LIMITS.flashcard_decks.free),
      premium: capCell(TIER_LIMITS.flashcard_decks.premium),
      max: capCell(TIER_LIMITS.flashcard_decks.max)
    })
  },

  // ---- 4. Creative & Builder Studios ----
  {
    id: "ezer_clips",
    category: "create",
    label: "Ezer Clips (9:16 vertical swipe feed, AI Auto-Clip, Ask Sam & Flashcards)",
    minPlan: "free",
    enforcedBy: "lib/plans.js",
    capKey: "clips_created",
    describe: () => ({
      free: [`Watch unlimited · Up to ${fmtN(TIER_LIMITS.clips_created.free)} clips`, false],
      premium: [`Watch unlimited · Up to ${fmtN(TIER_LIMITS.clips_created.premium)} clips`, false],
      max: ["Watch & create unlimited", false]
    })
  },
  {
    id: "app_builder",
    category: "create",
    label: "Ezer 44 App Builder & Arcade-Grade 2.5D/3D Game Kit (AI builds & Co-Pilot)",
    minPlan: "free",
    enforcedBy: "lib/limits.js",
    describe: ({ daily }) => ({
      free: dailyCell(daily.free?.appbuilder),
      premium: dailyCell(daily.premium?.appbuilder),
      max: dailyCell(daily.max?.appbuilder)
    })
  },
  {
    id: "saved_apps",
    category: "create",
    label: "Zorple Studio & Ezer 44 Saved Creations (Pro IDE, + Blocks, Undo/Redo & .html Export)",
    minPlan: "free",
    enforcedBy: "lib/plans.js",
    capKey: "saved_apps",
    describe: () => ({
      free: capCell(TIER_LIMITS.saved_apps.free),
      premium: capCell(TIER_LIMITS.saved_apps.premium),
      max: capCell(TIER_LIMITS.saved_apps.max)
    })
  },
  {
    id: "published_apps",
    category: "create",
    label: "Live Posted Creations on Zorple For You Feed & /a/slug (with per-app DB)",
    minPlan: "free",
    enforcedBy: "lib/plans.js",
    capKey: "published_apps",
    describe: () => ({
      free: capCell(TIER_LIMITS.published_apps.free),
      premium: capCell(TIER_LIMITS.published_apps.premium),
      max: capCell(TIER_LIMITS.published_apps.max)
    })
  },
  {
    id: "zorple_remixes",
    category: "create",
    label: "Zorple 1-Click Remixes & Scratch-Style See Inside",
    minPlan: "free",
    enforcedBy: "lib/limits.js",
    describe: ({ daily }) => ({
      free: dailyCell(daily.free?.remixes ?? 3),
      premium: dailyCell(daily.premium?.remixes ?? 20),
      max: dailyCell(daily.max?.remixes ?? null)
    })
  },
  {
    id: "video_studio",
    category: "create",
    label: "Prompt-to-Video Studio (AI storyboards) & local clip editor",
    minPlan: "free",
    enforcedBy: "lib/limits.js",
    describe: ({ daily }) => ({
      free: [`${fmtN(daily.free?.videos ?? 2)} storyboards/day (+ local editor)`, false],
      premium: [`${fmtN(daily.premium?.videos ?? 10)} a day (+ Hybrid AI scenes)`, false],
      max: [`${fmtN(daily.max?.videos ?? 40)} a day (+ Hybrid & Native Sora/Veo)`, false]
    })
  },
  {
    id: "video_hybrid_ai",
    category: "create",
    label: "AI Video Studio — Hybrid Pixar-Style Scene Art & Character Cutouts",
    minPlan: "premium",
    enforcedBy: "server.js",
    describe: () => ({
      free: ["Not included", true],
      premium: ["Included", false],
      max: ["Included", false]
    })
  },
  {
    id: "video_native_ai",
    category: "create",
    label: "AI Video Studio — Native Cinema Video (OpenAI Sora 2 / Google Veo 3)",
    minPlan: "max",
    enforcedBy: "server.js",
    describe: () => ({
      free: ["Not included", true],
      premium: ["Not included", true],
      max: ["Included", false]
    })
  },
  {
    id: "image_studio",
    category: "create",
    label: "Image Studio & Inline Chat Photo Creation / Editing",
    minPlan: "premium",
    enforcedBy: "lib/limits.js",
    describe: ({ daily }) => ({
      free: dailyCell(daily.free?.images),
      premium: [`${fmtN(daily.premium?.images)} a day (Fast square 1024×1024 + 8 styles)`, false],
      max: [`${fmtN(daily.max?.images)} a day (Fast & HD, all sizes + photo editing)`, false]
    })
  },
  {
    id: "code_studio",
    category: "create",
    label: "Code Studio (HTML/JS & Python + Matplotlib sandbox + Sam debugger)",
    minPlan: "free",
    enforcedBy: "free_for_all",
    describe: () => ({
      free: ["Included", false],
      premium: ["Included", false],
      max: ["Included", false]
    })
  },
  {
    id: "ezer_canvas",
    category: "create",
    label: "Ezer Canvas (split-screen Doc & Code co-editor with Sam)",
    minPlan: "free",
    enforcedBy: "lib/plans.js",
    capKey: "canvas_docs",
    describe: () => ({
      free: [`Up to ${fmtN(TIER_LIMITS.canvas_docs.free)} docs`, false],
      premium: [`Up to ${fmtN(TIER_LIMITS.canvas_docs.premium)} docs + version history`, false],
      max: ["Unlimited docs + version history", false]
    })
  },
  {
    id: "explore_gallery",
    category: "create",
    label: "Zorple Creations — TikTok For You Feed, Swipe Mode, Profiles & Following",
    minPlan: "free",
    enforcedBy: "lib/plans.js",
    capKey: "creator_follows",
    describe: () => ({
      free: [`Play, like & follow up to ${fmtN(TIER_LIMITS.creator_follows.free)} creators`, false],
      premium: [`Play, like & follow up to ${fmtN(TIER_LIMITS.creator_follows.premium)} creators`, false],
      max: ["Unlimited follows & full access", false]
    })
  },

  // ---- 5. Finance, Social & Customisation ----
  {
    id: "stocks",
    category: "social",
    label: "Stocks workspace (board, quotes, watchlist & AI analysis)",
    minPlan: "max",
    enforcedBy: "server.js",
    describe: () => ({
      free: ["Not included", true],
      premium: ["Not included", true],
      max: ["Included", false]
    })
  },
  {
    id: "locked_dms",
    category: "social",
    label: "PIN-locked private DM chats",
    minPlan: "max",
    enforcedBy: "server.js",
    describe: () => ({
      free: ["Not included", true],
      premium: ["Not included", true],
      max: ["Included", false]
    })
  },
  {
    id: "looks_picker",
    category: "social",
    label: "Looks picker in Settings (8 visual styles)",
    minPlan: "free",
    enforcedBy: "free_for_all",
    describe: () => ({
      free: ["Included", false],
      premium: ["Included", false],
      max: ["Included", false]
    })
  },
  {
    id: "ezer_shop",
    category: "social",
    label: "Ezer Shop (UI themes & Sam looks)",
    minPlan: "free",
    enforcedBy: "lib/shop.js",
    describe: () => ({
      free: ["Buy with Ezer Credits", false],
      premium: ["Buy with Ezer Credits", false],
      max: ["All items included free", false]
    })
  },
  {
    id: "social_core",
    category: "social",
    label: "Direct messages, friends, Spaces, public chat shares & built-in plugins",
    minPlan: "free",
    enforcedBy: "free_for_all",
    describe: () => ({
      free: ["Included", false],
      premium: ["Included", false],
      max: ["Included", false]
    })
  },
  {
    id: "referrals_import",
    category: "social",
    label: `Referral rewards (+${fmtN(referrals.REFERRER_BONUS)} credits each) & chat import`,
    minPlan: "free",
    enforcedBy: "lib/referrals.js",
    describe: () => ({
      free: ["Included", false],
      premium: ["Included", false],
      max: ["Included", false]
    })
  },

  {
    id: "prompt_library",
    category: "social",
    label: "Prompt library & Community picks",
    minPlan: "free",
    enforcedBy: "free_for_all",
    describe: () => ({
      free: ["Included", false],
      premium: ["Included", false],
      max: ["Included", false]
    })
  },
  {
    id: "marketplace",
    category: "social",
    label: "Marketplace (browse plugins & apps; connection limits apply)",
    minPlan: "free",
    enforcedBy: "free_for_all",
    describe: () => ({
      free: ["Included", false],
      premium: ["Included", false],
      max: ["Included", false]
    })
  },

  // ---- 6. Arcade (read-only summary; Arcade code is untouched) ----
  {
    id: "arcade_games",
    category: "arcade",
    label: "Arcade games",
    minPlan: "free",
    enforcedBy: "lib/arcade-access.js",
    describe: () => ({
      free: ["10 free games", false],
      premium: ["All 20 games", false],
      max: ["All 20 games", false]
    })
  }
]);

const FEATURE_BY_ID = Object.freeze(Object.fromEntries(FEATURES.map(f => [f.id, f])));

function rankOf(planOrId) {
  const id = typeof planOrId === "string" ? planOrId : planOrId?.id || "free";
  return PLAN_RANK[id] ?? 0;
}

function meetsPlan(planOrId, minPlan) {
  return rankOf(planOrId) >= rankOf(minPlan);
}

function tierLimit(planOrId, capKey) {
  const id = typeof planOrId === "string" ? planOrId : planOrId?.id || "free";
  if (id === "admin" || id === "owner") return null;
  const spec = TIER_LIMITS[capKey];
  if (!spec) return null;
  return spec[id] !== undefined ? spec[id] : spec.free;
}

function nextPlanWithMore(planId, capKey) {
  const spec = TIER_LIMITS[capKey];
  if (!spec) return "premium";
  const cur = spec[planId] ?? 0;
  const idx = PLAN_ORDER.indexOf(planId);
  for (const p of PLAN_ORDER.slice(Math.max(0, idx) + 1)) {
    const v = spec[p];
    if (v === null || (cur !== null && v > cur)) return p;
  }
  return "max";
}

function planLabel(id) {
  return PLAN_LABELS[id] || id;
}

async function resolveUserPlan(user) {
  if (!user) return { id: "free", label: "Free" };
  if (user.role === "owner" && !user.disabled) return { id: "owner", label: "Creator", unlimited: true, fullAccess: true };
  if (user.role === "admin" && !user.disabled) return { id: "admin", label: "Admin", unlimited: true, fullAccess: true };
  return credits.planOf(user.id);
}

// Checks whether a user's current plan meets a feature's minimum required tier.
async function checkAccess(user, minPlan, featureId = null) {
  const plan = await resolveUserPlan(user);
  if (meetsPlan(plan, minPlan)) return { ok: true, plan };
  const feat = featureId ? FEATURE_BY_ID[featureId] : null;
  const label = feat?.label || "This feature";
  const reqLabel = planLabel(minPlan);
  return {
    ok: false,
    status: 403,
    code: "PLAN_REQUIRED",
    requiredPlan: minPlan,
    featureId: featureId || null,
    plan: plan.id,
    message: `${label} requires the ${reqLabel} plan or higher. Upgrade to ${reqLabel} to unlock it.`
  };
}

// Checks whether a user is under their plan's quantitative cap for a graded feature.
async function checkCap(user, capKey, currentCount) {
  const plan = await resolveUserPlan(user);
  const spec = TIER_LIMITS[capKey];
  if (!spec) return { ok: true, plan, limit: null, used: currentCount };
  const limit = tierLimit(plan, capKey);
  if (limit === null) return { ok: true, plan, limit: null, used: currentCount };
  const used = Number(currentCount || 0);
  if (used < limit) return { ok: true, plan, limit, used };

  const requiredPlan = nextPlanWithMore(plan.id, capKey);
  const betterParts = [];
  const idx = PLAN_ORDER.indexOf(plan.id);
  for (const p of PLAN_ORDER.slice(Math.max(0, idx) + 1)) {
    const v = spec[p];
    if (v === null) betterParts.push(`${planLabel(p)}: unlimited`);
    else if (v > limit) betterParts.push(`${planLabel(p)}: up to ${fmtN(v)}`);
  }
  const upgradeHint = betterParts.length ? ` (${betterParts.join(", ")})` : "";
  const message = limit === 0
    ? `${spec.label} aren't included on the ${plan.label} plan. Upgrade to ${planLabel(requiredPlan)} to unlock them${upgradeHint}.`
    : `Your ${plan.label} plan includes up to ${fmtN(limit)} ${limit === 1 ? spec.unit : spec.units}. Upgrade to ${planLabel(requiredPlan)} for more${upgradeHint}.`;

  return {
    ok: false,
    status: 403,
    code: "PLAN_REQUIRED",
    requiredPlan,
    capKey,
    limit,
    used,
    plan: plan.id,
    message
  };
}

// Express middleware helper for gating any route to a minimum subscription tier.
function requirePlan(minPlan, featureId = null) {
  return async (req, res, next) => {
    try {
      const check = await checkAccess(req.user, minPlan, featureId);
      if (check.ok) return next();
      return res.status(check.status).json({
        error: check.message,
        code: check.code,
        requiredPlan: check.requiredPlan,
        featureId: check.featureId
      });
    } catch (e) {
      return next(e);
    }
  };
}

// Builds the full categorized catalog for GET /api/plans/catalog, public /pricing, and the Plans tab.
function catalog({ creditsConfig, dailyLimits, includeArcade = true } = {}) {
  const cfg = creditsConfig || credits.DEFAULTS;
  const daily = dailyLimits || cfg.dailyLimits || limits.DEFAULT_LIMITS;
  const list = FEATURES.filter(f => includeArcade || f.category !== "arcade");
  const categories = CATEGORIES
    .filter(c => includeArcade || c.id !== "arcade")
    .map(c => ({
      id: c.id,
      label: c.label,
      features: list
        .filter(f => f.category === c.id)
        .map(f => {
          const tiers = f.describe({ cfg, daily });
          return {
            id: f.id,
            category: f.category,
            label: f.label,
            minPlan: f.minPlan,
            enforcedBy: f.enforcedBy,
            free: tiers.free,
            premium: tiers.premium,
            max: tiers.max
          };
        })
    }));
  return {
    plans: PLAN_ORDER,
    categories,
    tierLimits: TIER_LIMITS
  };
}

module.exports = {
  PLAN_ORDER,
  PLAN_RANK,
  PLAN_LABELS,
  TIER_LIMITS,
  CATEGORIES,
  CATEGORY_IDS,
  FEATURES,
  FEATURE_BY_ID,
  rankOf,
  meetsPlan,
  tierLimit,
  resolveUserPlan,
  checkAccess,
  checkCap,
  requirePlan,
  catalog
};
