# Ezer Subscription Tier & Feature Grading Policy

> **Mandatory Rule for Every New Feature or Update:**
> Whenever you build or ship a new user-facing feature in Ezer, you **must immediately grade it into Ezer's subscription tiers** (`free`, `premium`, `max`, or `owner`) inside `lib/plans.js` and enforce it on the server if gated.
>
> **Not everything has to be paywalled.** Core everyday chat, basic study helpers, DMs/friends, built-in free plugins, data export, and privacy controls should stay **Free** (`minPlan: "free"`, `enforcedBy: "free_for_all"`). Reserve **Premium (£5.99/mo)** and **Max (£11.99/mo)** for higher AI compute cost, automation, multi-account integrations, power-user scale, and specialist workspaces.

---

## Decision Rubric (How to Grade Any New Feature)

| Tier | What Belongs Here |
|---|---|
| **Free (£0/mo)** | Core discovery, everyday Sam chat (within monthly credits), **0-credit Ezer v1 (Fast & Balanced, daily message cap) + Offline Local Ezer v1 (Built-in WebGPU + Ollama)**, basic study/homework tools, **Ezer Clips** (unlimited watching + up to 3 created clips), social/DMs, privacy & account controls (incl. **security confirmations**: 6-digit codes, sign-in alerts and action receipts by email + Ezer Messages), starter quotas on builders/studios (**2 App Builder builds/day**, **2 Prompt-to-Video generations/day**, **1 published app**) so users can feel real value before upgrading. |
| **Premium (£5.99/mo)** | Generous daily quotas (5× Free: **10 App Builder builds/day**, **10 Prompt-to-Video generations/day**), **0-credit Ezer v1 (incl. Deep, daily message cap)**, Image Studio & inline chat photo creation (Fast square + 8 styles), Scheduled Tasks (up to 3), **30 External Connected Apps** (up to 3) & **Custom Connections** (up to 3 webhooks/APIs/MCP), higher Research Agent depth (5 steps), more custom assistants (10), **Ezer Clips** (up to 25 created clips) & published apps (5), full Arcade access. |
| **Max (£11.99/mo)** | Unlimited Ezer Credits (30 paid Deep/day fair use; **Ezer v1 Deep never counts toward fair-use cap**), power-user scale (20 scheduled tasks, **40 App Builder builds/day**, **40 Prompt-to-Video generations/day**, 30–100 daily studio/image limits), HD image quality, inline chat & studio photo editing & wide/tall sizes, unlimited custom assistants / published apps / connected apps, up to **25 Custom Connections**, specialist tools (Stocks, PIN-locked DMs), and all Shop cosmetics included free. |
| **Creator (`owner`)** | Internal platform controls only: Gemini Plus preview models, Private Mode, Sam Upgrades, Answer Benchmark, and Admin management. |

---

## Required Checklist for Every Feature PR

1. **Register in `lib/plans.js`:** Add the feature to `FEATURES` with `id`, `category`, `label`, `minPlan`, `enforcedBy`, and `describe`.
2. **Apply real server enforcement (if gated or capped):**
   - For binary tier gates (`premium` or `max`): guard the Express route with `plans.requirePlan("premium", "<feature_id>")` or `plans.requirePlan("max", "<feature_id>")`.
   - For quantitative caps: add the cap to `TIER_LIMITS` in `lib/plans.js` (or `DEFAULT_LIMITS` in `lib/limits.js` for daily AI tools) and call `plans.checkCap(req.user, "<cap_key>", currentCount)` on the server route.
   - Always return HTTP `403` with `{ error, code: "PLAN_REQUIRED", requiredPlan }` so the UI automatically displays the contextual upgrade button.
3. **Keep UI & `/pricing` synced automatically:** Both `/pricing` (`lib/public-pages.js`) and the in-app **Plans** tab (`public/index.html`) read directly from `lib/plans.js` (`plans.catalog()` / `GET /api/plans/catalog`). Never hardcode divergent limits in templates.
4. **Add tests:** Cover Free, Premium, Max, Investor (resolves to Max), and Creator (`owner`, unlimited) behavior in `tests/plans.test.js` (and `scripts/ci-server-check.js` for live HTTP routes).
5. **Never touch Arcade** unless explicitly requested (`lib/arcade-access.js` remains Arcade's own source of truth).

---

## Single Source of Truth Files

- `lib/plans.js` — Master categorized registry, `TIER_LIMITS`, `checkAccess()`, `checkCap()`, `requirePlan()`, `catalog()`
- `lib/credits.js` — Monthly credit allowances, model credit costs, Max fair use (30 Deep/day), Investor → Max resolution
- `lib/limits.js` — Daily AI tool usage counters & Image Studio size/edit rules
- `lib/schedules.js` — Active scheduled task caps (`0` / `3` / `20` / Creator unlimited)
- `lib/lessons.js` — Maximum lesson recording length per plan (`60` / `120` / `180` / `240` min)
- `lib/shop.js` — Shop themes & Sam looks (credits on Free/Premium; included free on Max)
- `lib/arcade-access.js` — Free (10) vs Paid (20) Arcade games (separate, do not modify)
