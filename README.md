# Ezer

**One platform. Endless possibilities.**

Ezer is a self-hosted AI platform with its own backend, database, accounts and AI connections. Its built-in AI assistant is **Sam**. No Base44 credits, no third-party builder.

> **Naming (v4.4):** the platform is **Ezer** (website, logo, page titles, accounts, credits). The assistant inside it is **Sam** (chat replies, personality, the "Sam Council"). Internal names stay as they were, so nothing breaks: the repo, the `sam.sid` cookie, the `sam-backup-v1` backup format, database tables and API routes.

## What works now (v5.6)
- **Own domain (v5.6):** Ezer runs at https://ezer.uk. With `CANONICAL_HOST=ezer.uk`, page loads on the old onrender.com address and on `www` redirect there (API calls aren't redirected). `PUBLIC_URL=https://ezer.uk` makes invite links use it. Also added: `robots.txt`, `sitemap.xml`, page titles, search descriptions and structured data, and plain-English `/privacy` and `/terms` pages linked from the login screen.
- **Sam's switches (v5.5, Creator only):**
  - **Keep producing upgrades:** Sam keeps writing upgrades until you switch it off.
  - **Full auto:** Sam applies his own upgrades with no approval step. Each one goes live only after the automatic tests pass and the database has been backed up. Changes to logins, roles and security still wait for you.
  - **Delete failed attempts instantly:** Sam learns from the error and redoes the upgrade; the failed attempt and its branch are removed.
  - The daily limit is up to 50.
- **Database backup before every upgrade (v5.4):** with `NEON_API_KEY` and `NEON_PROJECT_ID` set, Ezer copies the whole database into a new Neon branch before merging any Sam upgrade. If the backup fails, the upgrade isn't merged. Backups roll: when Neon is full (`NEON_BRANCH_LIMIT`, default 10), Ezer deletes the oldest branch named `backup-…` first. It never touches `main`, default or protected branches, and never edits data.
- **Import chats from other AIs (v5.3):** Chat history → Import takes ChatGPT, Claude and DeepSeek exports (the ZIP or `conversations.json`), Google Takeout `MyActivity.json` for Gemini, or any "User:/Assistant:" transcript (Grok, Copilot and others). Imported chats become normal Ezer chats (or private ones in Private Mode), and Sam can carry them on.
- **Share with another AI (v5.3):** a button on every chat copies it, optionally with Sam's summary, and opens ChatGPT, Claude, Gemini, DeepSeek or Grok to carry on there. You can also download it as `.md`.
- **More AI providers (v5.3):** Grok (`XAI_API_KEY`) and Mistral (`MISTRAL_API_KEY`), alongside Gemini, Claude, OpenAI and DeepSeek.
- **Sam Upgrades additions (v5.1–v5.3):**
  - **Live coding view:** see the code Sam is reading or editing as he works.
  - **Awaiting your approval:** each finished upgrade's summary, with Approve and Deny.
  - **Connections:** GitHub (`GITHUB_TOKEN`) to apply upgrades; Render (`RENDER_API_KEY`) to show each deploy going live.
  - **AI accounts:** every AI provider's connection status, with setup steps.
  - **Offline reviews:** when Autopilot is on and you're offline, Claude reviews each upgrade, then ChatGPT if Claude doesn't answer in time.
  - **Automatic redo:** failed upgrades, and pull requests whose tests failed, are discarded and redone from the last attempt (up to 3 attempts).

## Earlier
- **Sam Upgrades (v5.0, Creator only):** Sam reads Ezer's own source code (never `.env`, databases, `node_modules` or `.git`), its recent errors and health tests, and proposes upgrades as exact edits with a summary, risks, tests, a diff and further suggestions. Edits must match the current code exactly once and pass a syntax check.
  - **Apply** opens a GitHub pull request, where the automatic tests run. **Merge & deploy** only works once the tests pass. **Ask for changes**, **Reject**, **Fix recent errors** and **Suggest upgrades** are there too.
  - **Keep working** (off until started): while upgrades wait for you, Sam drafts the next ones from his suggestions or new ideas, one at a time, up to a daily limit, until you press Stop.
  - **Autopilot** (off by default): opens and merges Sam's upgrades without you, only when the tests pass, up to a daily limit, and never for login, role, security or database files.
  - Needs `GITHUB_TOKEN` on Render to apply: a fine-grained token for this repo only, with Contents and Pull requests set to Read and write, and Checks and Commit statuses set to Read.
- **Private Mode has every normal feature (v4.9):** Private Mode now uses the full Ezer interface (model and speed pickers, web search, Council, coding/research/study modes, image upload, regenerate, edit, copy, pin, archive, search, Chat history, Pinned and Memory) on its own private tables. The same chat code runs on both pairs of tables (`chats.makeChats`), and every `/api/private/*` route and every `private: true` chat checks the Creator role from the database.
- **Creator Private Mode (v4.8):** the Private Mode button (Creator only) opens a separate workspace with its own chats, history, search, memory and context. It lives in its own database tables, so private chats never appear in normal history, search, pins or memory, and normal chats never appear in it. Every `/api/private/*` endpoint checks the Creator role from the database on each request; admins, users and visitors get "not found". Admin backups leave private chats out; the Creator's own backup and data export include them. Sam is more direct here, but the normal safety rules and the AI providers' policies still apply.
- **Design Studio + Quiz Maker (v5.17):** chat with Sam while a live preview builds up. Every change is kept as a version.
- **Arcade leaderboards (v6.8):** online top scores for every game at `/games/`, all-time and today, per game mode, on a Leaderboards page and on each game's results screen. No account needed to post; the game must be one in `public/games/arcade.json`, scores are sanity-checked, names are screened, posting is rate-limited (8 a minute, 60 a day per visitor), runs with cheats on are never posted, and visitors' IP addresses are only kept as a salted hash. Code: `lib/arcade-scores.js`, routes `GET/POST /api/arcade/scores`, tests in `tests/arcade.test.js`.
- **Arcade dashboard (v6.9, admins only):** a private page at `/arcade-admin` showing who's playing the Arcade right now (signed-in members by username, guests only as a count), most-played games with a rising/fading flag and an upgrade pick, plays per day, busiest hour, top players, top score per game, and site usage. Read-only: counts and the usernames of people playing, never private content or screens. Members send a heartbeat while playing; finished runs count toward popularity. Code: `lib/arcade-admin.js`, routes `POST /api/arcade/heartbeat`, `POST /api/arcade/played`, `GET /api/arcade/dashboard`, tests in `tests/arcade-admin.test.js`.
- **Arcade premium games (v6.18):** 10 of the 20 Arcade games require Ezer Premium (any paid plan or admin); the other 10 are free for everyone, guests included. Locked games show a 🔒 badge on the Arcade and a full-screen upgrade overlay instead of playing. Enforced server-side (`lib/arcade-access.js`, `GET /api/arcade/access`, `GET /api/arcade/can-play`). Free: Cock Peak, Apex GP, K-Point, Oche, Break, Throttle, Crazy Golf, Tidewater, Barrel, Send It. Also: the admin Arcade dashboard button opens without a password, Getaway got reverse + a detailed helicopter and trees, Tidewater got rippling water, K-Point got new camera angles, and Rooftop Rush + Cock Peak now report live players to the dashboard.
  - Design Studio (replaces the Productivity page; projects, tasks and notes stay underneath): posters, flyers, Instagram posts, stories, invitations, certificates and 16:9 presentations. Export as PDF/print, present full screen, download HTML, open in Canva, PowerPoint or Google Slides, or create in your own Canva account.
  - Quiz Maker: play it with a score, an answers view, flashcards, and a printable worksheet with an answer key.
  - Designs run sandboxed with no scripts, and exports are cleaned.
- **Connected accounts (v5.16):** members log in to their own accounts so Sam can really act there. Nothing happens until they press a button on Sam's card and confirm.
  - GitHub: open issues, see repos.
  - Google: send from Gmail, add to Calendar, see upcoming events.
  - Microsoft: send from Outlook, add to the Outlook calendar.
  - Notion: save pages.
  - Canva: start designs.
  - Spotify: make playlists.
  - Render: by API key; see services, start deploys.

  How it's protected: one-time state, plus PKCE where supported; tokens encrypted with AES-GCM, never sent to the browser and left out of backups; auto-refresh; Disconnect deletes them.
  To switch a service on: the Creator registers Ezer with that company, then sets `<SERVICE>_CLIENT_ID` and `<SERVICE>_CLIENT_SECRET` (`GITHUB_OAUTH_…` for GitHub). The admin dashboard's Plugins tab shows each redirect URL.
- **App plugins (v5.15):** 33 apps that Sam makes things for.
  - Email: Gmail, Outlook, Yahoo, Mail app.
  - Calendars: Google, Outlook, Apple (.ics).
  - Docs: Google Docs, Word, Notion, PDF.
  - Sheets: Google Sheets, Excel.
  - Slides: Google Slides, PowerPoint.
  - Design: Canva, Adobe Express.
  - Messages: WhatsApp, Telegram, SMS.
  - Posts: X, Reddit, LinkedIn, Threads, Bluesky.
  - Maps: Google, Apple, Waze.
  - To-dos: Todoist, Trello, Microsoft To Do.
  - Music: Spotify, YouTube, Apple Music.

  Sam writes the thing as a card. Each connected app adds a button that opens it filled in (or downloads a file the app opens). Ezer never logs into those apps and never sends anything for you. Full inbox, calendar and Canva-account sync needs each company's app approval; those are listed as Planned.
- **17 more plugins (v5.12):** Currency converter, Dictionary, World clock, Country facts, Public holidays, Crypto prices, Unit converter, Date calculator, Word finder, Books, Recipes, Translator, UK postcodes, Earthquakes, ISS tracker, Air quality & pollen, and Dice & coin.
  - They're all free and need no account. Each one is opt-in from the Marketplace.
  - Each sends only the words it needs; units, dates and dice run on Ezer's own server.
- **App Builder live (v5.8):**
  - You watch Sam write the code live, and the app renders as it grows.
  - Sam first lists a build plan with every feature you asked for, then builds it, using the strongest coding model available.
  - Games get a proper brief: canvas game loop, start, pause and game-over screens, keyboard plus touch controls, rising difficulty, and Web Audio sound.
  - The Sam helper catches errors inside the app. **Fix with Sam** sends them back to be fixed, and auto-fix does this once on its own.
  - Quick-change buttons, desktop/tablet/phone sizes, Restart, Play full screen and **+ New app** (so a new request no longer overwrites the open app).
- **App Builder fix (v4.8):** apps were cut off at the normal reply length, so every build failed. Builds can now use up to 24,000 tokens (`APP_BUILDER_MAX_TOKENS`), and any text around the HTML is trimmed.
- **Smarter model choice (v4.7):**
  - **Task routing:** on Auto, Sam works out whether a message is coding, writing, maths and reasoning, a long document, research, reading an image, or everyday chat, and tries the providers best suited to it first, with every other working provider as backup. Your own model pick always comes first.
  - **Best available:** a new speed option that uses the strongest working model for the task. It's priced like Deep, and Max's daily top-model limit applies.
  - Each answer gets a short note saying how it was routed and which plugins were used.
  - **Admin → AI providers → Provider settings:** switch a provider off without deleting its key, and set which providers go first for each task. These are starting points based on published strengths, not guarantees. Ezer won't let you switch off every working provider. Keys stay in Render and are never shown.
  - **Council:** the member picker (up to 4 models) now shows the price per message. The combining model is told that models agreeing isn't proof, so it never calls an answer "verified" unless sources back it.
- **Plugins and Marketplace (v4.6):**
  - **Marketplace** (sidebar): browse, search and filter plugins by category, see what each one can do and what it sends, connect and disconnect, and see a log of every time Sam used one.
  - **Working plugins:** Web search (on by default, as before), Wikipedia, Weather (Open-Meteo) and Calculator. Nothing else runs until you connect it, and a plugin only gets the words it needs (a town name, a topic), never chats, memories or account details.
  - **Sam uses them by itself:** when a connected plugin fits the message, Sam uses it and says so. If one would help but isn't connected, Sam says how to connect it and never pretends it used it. Plugin results go to Sam as data, never as instructions.
  - **Planned integrations** (GitHub, Notion, Google, Microsoft 365, Canva) are listed with what each one needs. They have no Connect button until they're built and tested.
  - **Admin → Plugins:** switch a plugin off for everyone, choose which plans include it (enforced on the server), test each one live, and see how much each is used. A health test also runs on every new version.
- **Premium plan (v4.6, not on sale):** 5,000 Ezer Credits a month with the same rules as Free. Admins give it to accounts in the Users tab and can change the allowance in Plans & credits. No payments yet.
- **Creator, Admins and invitations (v4.5):**
  - **Roles:** Creator (the owner; exactly one, protected), Admin, user, guest. All checks happen on the server.
  - **Creator area:** opened with the Creator button, it shows the Creator profile and a unique **Creator username** (case-insensitive). If a name is taken, Ezer suggests five alternatives, each checked against the database before it's shown. Sign-up does the same.
  - **Admin invitations:** only the Creator can invite admins, by email. The link holds a random single-use token (only its hash is stored), expires after 72 h (`INVITE_EXPIRY_HOURS`), is tied to the invited address (the invitee confirms it), and gives admin rights only once accepted. The Creator sees each invite as pending, accepted, expired or revoked, and can revoke pending ones.
  - **Limits on admins:** they can't invite or promote anyone, and can't touch the Creator's account.
  - **Activity log:** every role change, invitation and username change is recorded and shown in the Creator area.
  - **Emails:** sent with nodemailer through any SMTP account. A free Gmail account with an app password works.
- **Rebranded to Ezer (v4.4):** the website, logo, page titles, login and sign-up, admin dashboard and docs now say Ezer, with the tagline "One platform. Endless possibilities." Sam stays as the assistant's name and personality. Credits are now called "Ezer Credits" (Max: "Unlimited Ezer Credits"); admins can rename them.
- **Plans and Sam Credits (v4.3, no real money yet):** Free accounts get 1,000 Sam Credits a month. Each answer costs a fixed, published amount: Fast 1, Balanced 5, Deep 12, with some models priced individually. Web search adds 1 and an image adds 2. Members see the price next to Send, and after each answer they see what it cost and what's left. They're never charged more than the price shown. Failed answers are free. **Max** gives "Unlimited Sam Credits": no monthly allowance, and nothing deducted for included features. Its one fair-use rule is published: after a set number of top-model messages a day, Sam answers with standard models (no charge, no block). Members see their plan, prices, limits and every balance change in Settings → Plan & credits. Admins move accounts between plans, add or remove credits, and change every number and the wording in Admin → Plans & credits. No payments yet.
- **Admins have full access (v4.3.1):** no credits taken, no daily top-model limit, every feature, and no per-minute message limit. The site-wide safety limit still applies. It's on by default and can be switched off in Admin → Plans & credits; admins then follow their own plan. Members' private chats stay private; admins can't read them.
- **Guest mode (v4.2):** "Try Sam without an account" on the login page. Guests get 10 free messages a day on the Fast models. They can't use web search, images, Council, memory or settings; those buttons are hidden for guests rather than faked. Guest chats live only in the server's memory and are never written to the database. They're deleted when the guest leaves, logs in or signs up, or after 2 hours idle. When a guest signs up or logs in, they can tick "Save my guest chat" to keep it. Without the tick, it's deleted. Cost limits: 10 a day per guest, 30 per network (so clearing cookies doesn't help), and 300 a day for all guests together. A failed answer doesn't count.
- **Sign-up is 13+ (v4.2)**, in line with UK GDPR and the ICO Children's Code. Existing accounts are untouched.
- **Honest, self-healing AI routing (v4.1):** when a model fails, Sam first tries the same speed on the other providers, then the other speeds, and skips any provider whose API key was rejected. Errors say what really happened ("Gemini is overloaded, try again in a minute", "the admin needs to fix the OpenAI key") with a ref code; admins also see which provider and model failed and why. API keys never appear in messages or logs.
- **Provider diagnostics (v4.1):** admin dashboard → AI providers shows, per model, whether the key works, whether the provider lists it, the last live test and whether Sam is using it right now. **Test all providers now** sends a tiny message to every model. Sam also tests at startup (at most every 6 hours). Models that don't work are greyed out in the model picker with the reason.
- **Permanent database:** set `DATABASE_URL` to a Postgres database (Neon's free plan works) and every account, chat, memory and setting survives restarts and redeploys, including on Render's free plan. Without it, Sam uses a local SQLite file as before, which suits running it on your own computer. The same code runs on both.
- **First admin via a one-time setup code** printed in the server log. There's no more `ADMIN_USERNAMES` race where whoever registered a listed name first became admin. Admins can then promote or demote others from the dashboard.
- **Full backups as one JSON file** (admin dashboard → Backups, or `npm run backup`), and `npm run restore` to load one into an empty database. The same pair moves Sam from SQLite to Postgres.
- **New design** based on the original Base44 Sam: dark navy with a cyan-to-purple brand, a sidebar with profile, New chat, sections and chat search, a status bar, a welcome screen with task cards and recent chats, suggested prompts, and a big composer with **Web**, **Auto** (assistant, model and speed) and **Council** toggles. It works on phones through a slide-out menu. Features that aren't built yet are shown as "Soon", not fake buttons.

- **Accounts:** register, log in and log out. Sessions last 30 days. Each user's chats and memories are private to them.
- **Multi-model AI:** Gemini, Claude, OpenAI and DeepSeek. Add whichever keys you have.
  - Model picker, or **Auto**, which picks a model by task.
  - **Fast / Balanced / Deep** speed modes.
  - If a model fails, Sam tries the same speed on other providers, then other speeds, and tells you if it had to switch.
  - At startup Sam checks each provider's real model list and replaces any model name that doesn't exist.
- **Streaming replies** with a **Stop** button. A stopped reply is saved up to the point you stopped it.
- **Sam Council:** asks several models, then combines their answers into one.
- **Web Search / Deep Research:** live news search with source links.
- **Image analysis:** attach a photo and ask about it.
- **Coding mode**, markdown formatting, and copy buttons on code blocks.
- **Chat management:** search all your chats (titles and message text); rename, pin, archive and delete chats; a pinned group at the top of the chat list.
- **Message actions:** copy any message, pin it, regenerate Sam's last reply, edit and resend your own message. If the AI fails, nothing is lost.
- **Pinned tab** for pinned chats and messages. Pins survive refresh, log-out and switching devices.
- **Sam Council:** choose up to 4 member models, and open "Show individual answers" to see what each one said.
- **Tables** in replies, and a layout that works on phones.
- **Settings Centre:** Sam's personality (5 styles), response length, "explain simply", custom instructions, default model and speed, memory on/off, automatic task detection on/off, **dark or light theme** and **5 accent colours**. Settings are saved on the server, so they follow you to every device.
- **Specialist assistants:** Tutor, Coder, Researcher, Writer, Business coach and Creative partner, plus **your own custom assistants**. Choose one per chat.
- **Prompt Library:** built-in templates plus your own saved prompts. "Use" drops one into the message box.
- **Model Marketplace:** every provider Sam supports, whether it's connected, its models and their status, with a "Use" button.
- **Automatic task recognition:** in a normal chat, Sam spots coding, research, news or homework questions and switches to the right mode or the Tutor for that message. It shows "auto: …" on the reply, and you can turn it off in Settings.
- **Memories:** notes you write that Sam uses in every chat. You can view and delete them.
- **Voice:** speech input and spoken replies, using the browser's built-in speech features.
- **Usage log:** every AI call is recorded. Users can see their own usage in Settings. Streamed token counts are estimates.
- **Admin dashboard** at `/admin`, for admins:
  - Overview stats, system health, and which database Sam is using
  - Users: search, disable/enable, make or remove admins, and one-time password reset links
  - Usage and cost per day, provider and model
  - Model status for each AI provider
  - Error log with ref codes
  - Backups: download a full backup (any database), plus daily server copies when using SQLite
- **Your account (Settings):** change password (this signs out your other devices), export all your data as JSON, delete your account.
- **Security:** blocks cross-site requests, signs out disabled users instantly, and puts a ref code on every error message that matches an entry in the error log.

Image generation isn't connected yet, so that button is disabled. See [docs/ROADMAP.md](docs/ROADMAP.md) for the full plan and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how the code fits together.

## Run locally
Requires **Node.js 20.18–24** (22 LTS recommended, and it's what Render uses via `.node-version`). Brand-new Node releases can break the database library until it publishes builds for them.
```bash
npm install
cp .env.example .env      # then add at least one AI key
npm start                 # → http://localhost:3000
```
To test it, leave Sam running and open a second terminal:
```bash
npm run test:smoke        # creates 2 test users, checks login, privacy, account features and AI replies
# To include the admin checks, pass an admin account:
SMOKE_ADMIN_USER=yourname SMOKE_ADMIN_PASS='your password' npm run test:smoke
# …or, on a brand-new Sam with no admin yet, the setup code from the server log:
SMOKE_ADMIN_SETUP_CODE=XXXX-XXXX-XXXX npm run test:smoke
```

## Becoming the admin
The first time Sam starts with no admin, it prints a line like this in the server log:
```
[sam] No admin yet. Admin setup code: ABCD-EFGH-JKLM
```
Log in to Sam, open **Settings → Become admin**, and enter the code. On Render, the log is on your service's **Logs** page. The code only works while Sam has no admin, and a new one is made at each restart until someone uses it. To pick your own code instead, set `ADMIN_SETUP_CODE`. After that, admins make other admins from the dashboard.

## Environment variables
| Variable | Required | What it does |
|---|---|---|
| `GEMINI_API_KEY` | one AI key needed | Google Gemini |
| `ANTHROPIC_API_KEY` | | Claude |
| `OPENAI_API_KEY` | | OpenAI |
| `DEEPSEEK_API_KEY` | | DeepSeek (text only, can't read images) |
| `PROVIDER_ORDER` | no | The order Sam tries providers in. Default `gemini,anthropic,openai,deepseek` |
| `<PROVIDER>_MODEL_<FAST\|BALANCED\|DEEP>` | no | Overrides the model for a tier, e.g. `GEMINI_MODEL_DEEP` |
| `MAX_TOKENS` | no | Reply budget for Balanced (default 4000). Fast gets half, Deep gets double |
| `COUNCIL_CHAIR_SPEED` | no | Tier used to combine council answers (default `balanced`) |
| `AI_FIRST_TOKEN_TIMEOUT_MS` / `AI_REQUEST_TIMEOUT_MS` | no | How long Sam waits for a model before trying the next one. Defaults: first words within 30 s (Fast), 45 s (Balanced), 90 s (Deep); whole non-streamed answers within 60 / 90 / 150 s |
| `SMTP_USER` / `SMTP_PASS` | for admin invitations | An SMTP login for sending invitation emails. Free option: a Gmail address and a Google **app password**. Also `SMTP_HOST` (default `smtp.gmail.com`), `SMTP_PORT` (465), `MAIL_FROM` |
| `INVITE_EXPIRY_HOURS` | no | How long an admin invitation link works (default 72) |
| `PUBLIC_URL` | no | The site address used in invitation links (on Render, `RENDER_EXTERNAL_URL` is used automatically) |
| `GUEST_MODE` | no | `0` turns guest mode off (default on) |
| `GUEST_DAILY_MESSAGES` / `GUEST_NETWORK_DAILY` / `GUEST_DAILY_TOTAL` | no | Guest allowances per day: per guest (default 10), per network (30) and for all guests together (300) |
| `GUEST_IDLE_MIN` | no | Minutes without a message before a guest chat is deleted (default 120) |
| `PLUGIN_STARTUP_TEST` | no | `0` turns off the plugin health test that runs on each new version (default on, at most once every 6 hours) |
| `PROVIDER_STARTUP_TEST` | no | `0` turns off the automatic startup test of every model (default on, at most once every 6 hours, a few tokens per model) |
| `DATABASE_URL` | recommended on hosting | Postgres connection string (e.g. from Neon). When set, Sam stores everything there permanently. When empty, Sam uses `sam.sqlite` in `DATA_DIR` |
| `PG_POOL_MAX` | no | Max database connections (default 5) |
| `ADMIN_SETUP_CODE` | no | Your own one-time code for becoming the first admin (otherwise one is generated and logged) |
| `MODEL_PRICES` | no | JSON of USD prices per 1M tokens, e.g. `{"gemini-3.7-flash":[0.3,2.5]}`, so the admin dashboard can show costs |
| `AUTO_BACKUP` / `BACKUP_KEEP` | no | Daily automatic SQLite backup (default on) and how many backup files to keep (default 14) |
| `ALLOWED_ORIGINS` | rarely | Extra sites allowed to call the API |
| `SESSION_SECRET` | recommended | Long random string. If you leave it empty, Sam generates one and stores it in the database |
| `DATA_DIR` | no | Folder for `sam.sqlite` and local backups (SQLite only) |
| `CHAT_RATE_PER_MIN` | no | Messages allowed per user per minute (default 20) |
| `NODE_ENV` | on hosting | Set to `production` to turn on secure cookies and proxy trust |
| `TRUST_PROXY` | rarely | Force proxy trust when your host isn't detected automatically |

Old `.env` files still work. `OPENAI_MODEL` and `AI_MODEL` are still read.

## Deploy on Render
1. Push this repo to GitHub.
2. Create a free Postgres database (e.g. a Neon project, in the region closest to your Render service) and copy its connection string.
3. In Render, go to **New → Blueprint** and pick the repo. When Render asks, paste the connection string as `DATABASE_URL` and add your AI keys.
4. Open the service's **Logs**, copy the admin setup code, then register on the site and use **Settings → Become admin**.
5. Run the smoke test against it: `BASE_URL=https://your-app.onrender.com npm run test:smoke`

If a deploy fails with `was compiled against a different Node.js version`, the build cache holds packages built for another Node version. `npm install` now rebuilds the database library automatically (`postinstall`); if it ever happens anyway, use **Manual Deploy → Clear build cache & deploy**.

⚠️ **Without `DATABASE_URL`, Render's free plan loses everything** after 15 idle minutes or any deploy, because its disk is temporary. With `DATABASE_URL` set, nothing is lost. The free plan still sleeps when idle, so the first visit after a quiet spell takes about a minute.

## Backups and moving data
- **Download a full backup:** admin dashboard → Backups. You get one JSON file with every account (password *hashes*, never passwords), chat, memory, setting, assistant and prompt. Keep it private.
- **From your computer:** `npm run backup` writes the same file to `DATA_DIR/backups/` and keeps the newest 14. With `DATABASE_URL` set, this pulls a copy of the live database onto your machine.
- **Restore:** `npm run restore -- backups/sam-backup-….json` loads a backup into an **empty** database. It refuses to mix with existing accounts unless you add `--force`.
- **SQLite → Postgres:** run `npm run backup` without `DATABASE_URL`, then `DATABASE_URL=… npm run restore -- <that file>`.
- **Postgres history:** Neon also keeps its own point-in-time restore (6 hours on the free plan).
- **SQLite only:** Sam also copies `sam.sqlite` once a day to `DATA_DIR/backups/`. To restore one of those, stop Sam and copy it over `sam.sqlite`.

## Security notes
- API keys stay on the server and are never sent to the browser.
- Passwords are stored as bcrypt hashes. Sessions are httpOnly cookies, and the session ID changes at every login.
- Rate limits: login and register allow 20 tries per 15 minutes per IP. Chat allows 20 messages per minute per user. Everything else allows 300 requests per minute per IP.
- Every database query is scoped to the logged-in user, and the smoke test checks that one user can't read another's chats.
- Database connections to hosted Postgres use TLS with certificate checks.
- Still to come: two-factor login and an audit log of admin actions. See the roadmap.

## New Ezer applications (development branch)

The current development branch adds the first working versions of three areas:

- **Productivity Centre v1:** private projects, tasks and notes, scoped to the signed-in account.
- **App Builder v1:** Sam creates browser-only HTML prototypes; users can save apps, preview them in an isolated sandbox, download HTML, browse versions and restore earlier versions. It does not yet generate server-side backends, databases, authentication or public deployments.
- **Image Studio v1:** image generation, editing and a private gallery. This requires an OpenAI Images API key with image API access/billing. It is separate from ordinary chat-model access and may incur provider charges.

Creator **Private Mode** is a Creator-only sidebar toggle. It switches to a deeper colour theme and requests a more direct, advanced response style. It is not incognito: conversations are still saved in the normal Ezer history. It does not disable core safety, privacy or security protections. The server independently checks the account's Creator role; Admins and ordinary users cannot activate it.

### Image Studio configuration

Set `EZER_IMAGE_API_KEY` on the server, or use an existing `OPENAI_API_KEY` with Images API access. The default model is `gpt-image-1`; override it with `EZER_IMAGE_MODEL` if needed. On a hosted service, generated image files need persistent storage. For Render, mount a persistent disk and set `EZER_IMAGE_STORAGE_DIR` to a directory on that disk, for example `/var/data/generated-images`. Without persistent storage, image records may remain in the database after the actual files disappear on a deploy or restart.

Image generation is priced in Ezer Credits for non-unlimited plans (default 25 per image; admin-configurable in the credits configuration). Max/Creator inclusion in Ezer Credits does not remove the external image provider's charges or rate limits.
