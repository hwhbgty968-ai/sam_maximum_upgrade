// Starts the real server (SQLite, no AI keys) and calls the everyday routes once.
// Unit tests don't start the server, so a broken route (e.g. an undefined variable) used to pass CI.
// This runs in CI before every merge, including Sam's own upgrades.
const { spawn } = require("child_process"); const fs = require("fs"); const os = require("os"); const path = require("path");
const PORT = 3990 + Math.floor(Math.random() * 9), B = `http://127.0.0.1:${PORT}`;
const env = { ...process.env, PORT: String(PORT), DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), "ezer-ci-")), PROVIDER_STARTUP_TEST: "0", PLUGIN_STARTUP_TEST: "0", NODE_ENV: "test", ADMIN_SETUP_CODE: "CI-SETUP-CODE", AUTH_FAILS_PER_15MIN: "1000" };
for (const k of ["DATABASE_URL", "SESSION_SECRET", "GEMINI_API_KEY", "ANTHROPIC_API_KEY", "OPENAI_API_KEY", "DEEPSEEK_API_KEY", "XAI_API_KEY", "MISTRAL_API_KEY", "SMTP_USER", "SMTP_PASS", "GITHUB_TOKEN", "RENDER_API_KEY", "NEON_API_KEY"]) delete env[k];
const srv = spawn(process.execPath, ["server.js"], { cwd: path.join(__dirname, ".."), env }); let log = "";
srv.stdout.on("data", d => log += d); srv.stderr.on("data", d => log += d);
let pass = 0, fail = 0; const check = (n, ok, info = "") => { ok ? pass++ : fail++; console.log((ok ? "  ✅ " : "  ❌ ") + n + (ok ? "" : "  → " + String(info).slice(0, 400))); };
const client = () => { let cookie = ""; return async (m, u, b) => { const r = await fetch(B + u, { method: m, headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) }, body: b ? JSON.stringify(b) : undefined }); const s = r.headers.get("set-cookie"); if (s) cookie = s.split(";")[0]; const t = await r.text(); let d = t; try { d = JSON.parse(t) } catch {} return { status: r.status, data: d }; }; };
(async () => {
  for (let i = 0; i < 300 && !/Sam is ready/.test(log); i++) await new Promise(r => setTimeout(r, 100));
  check("server starts", /Sam is ready/.test(log), log.slice(-800));
  const a = client(), b = client(), name = "ci" + Date.now().toString(36);
  let r = await a("GET", "/api/status"); check("status", r.status === 200 && r.data.loggedIn === false, JSON.stringify(r.data));
  r = await a("GET", "/features"); check("logged-out /features loads with SEO title", r.status === 200 && /<title>.*Features.*Ezer/i.test(String(r.data)), r.status);
  r = await a("GET", "/pricing"); check("logged-out /pricing loads with real plan prices", r.status === 200 && /£4\.99/.test(String(r.data)) && /£9\.99/.test(String(r.data)), r.status);
  for (const [p, re] of [["/study", /Study/i], ["/app-builder", /App Builder/i], ["/research", /Research/i]]) {
    r = await a("GET", p); check(`logged-out ${p} loads with SEO title`, r.status === 200 && re.test(String(r.data)), r.status);
  }
  r = await a("GET", "/zorple"); check("Zorple search page loads", r.status === 200 && /Powered by Ezer/.test(String(r.data)), r.status);
  r = await a("GET", "/api/zorple/search?q=bikes"); check("Zorple search needs a login", r.status === 401, r.status);
  r = await a("POST", "/api/zorple/answer", { id: "x" }); check("Zorple answers need a login", r.status === 401, r.status);
  r = await a("GET", "/robots.txt"); check("robots.txt allows SEO landing pages", r.status === 200 && /Allow: \/features/.test(String(r.data)) && /Allow: \/pricing/.test(String(r.data)) && /Allow: \/study/.test(String(r.data)) && /Allow: \/app-builder/.test(String(r.data)) && /Allow: \/research/.test(String(r.data)), r.status);
  r = await a("GET", "/sitemap.xml"); check("sitemap.xml lists SEO landing pages", r.status === 200 && /\/features<\/loc>/.test(String(r.data)) && /\/pricing<\/loc>/.test(String(r.data)) && /\/study<\/loc>/.test(String(r.data)) && /\/app-builder<\/loc>/.test(String(r.data)) && /\/research<\/loc>/.test(String(r.data)), r.status);
  r = await a("POST", "/api/register", { username: name, password: "ci-password-123", age: 20 }); check("sign up", r.status === 200, JSON.stringify(r.data));
  r = await a("GET", "/api/status"); check("logged in", r.data.loggedIn === true, JSON.stringify(r.data));
  r = await a("GET", "/api/zorple/search?q="); check("Zorple refuses an empty search", r.status === 400, r.status + " " + JSON.stringify(r.data));
  r = await a("GET", "/api/zorple/page?u=https://example.com/&k=nope"); check("Zorple tabs only open links Zorple listed", r.status === 403, r.status);
  r = await a("POST", "/api/conversations", { mode: "chat" }); const id = r.data && r.data.id; check("new chat", r.status === 200 && !!id, JSON.stringify(r.data));
  r = await a("GET", "/api/conversations"); check("chat list", r.status === 200 && r.data.conversations.some(c => c.id === id), JSON.stringify(r.data));
  r = await a("GET", "/api/messages/threads"); check("messages: chat list", r.status === 200 && Array.isArray(r.data.threads), JSON.stringify(r.data));
  r = await a("GET", "/api/messages/unread"); check("messages: unread count", r.status === 200 && r.data.unread === 0, JSON.stringify(r.data));
  r = await a("GET", `/api/conversations/${id}`); check("open chat", r.status === 200, JSON.stringify(r.data));
  r = await a("POST", "/api/chat", { message: "hello", conversationId: id }); check("sending a message answers cleanly (no AI key: a clear error, not a crash)", r.status < 500 || /AI|provider|key|model/i.test(JSON.stringify(r.data)), r.status + " " + JSON.stringify(r.data));
  for (const u of ["/api/settings", "/api/credits", "/api/usage/live", "/api/plans/catalog", "/api/referrals", "/api/accounts", "/api/accounts/custom", "/api/app-builder/apps", "/api/plugins", "/api/assistants", "/api/schedules", "/api/agents/research", "/api/clips", "/api/clips/accounts", "/api/flashcards", "/api/canvas"]) { r = await a("GET", u); check("GET " + u, r.status < 500 && r.status !== 404, r.status + " " + JSON.stringify(r.data)); }
  r = await a("GET", "/api/usage/live"); check("live usage returns credits, ezerV1, daily tools, and workspace caps", r.status === 200 && r.data?.credits && r.data?.ezerV1 && Array.isArray(r.data?.daily) && Array.isArray(r.data?.caps), JSON.stringify(r.data).slice(0, 140));
  r = await a("GET", "/api/plans/catalog"); check("plans catalog exposes categorized features", r.status === 200 && Array.isArray(r.data?.categories) && r.data.categories.length >= 5, JSON.stringify(r.data).slice(0, 140));
  r = await a("GET", "/api/agents/research"); check("Free plan research agent capped at 3 steps", r.status === 200 && r.data?.caps?.maxSteps === 3, JSON.stringify(r.data));
  r = await a("POST", "/api/accounts/render/key", { key: "rnd_fake_1234567890" }); check("Free plan may try its one connected app (the fake key is refused, not the plan)", r.status === 400 && r.data?.code !== "PLAN_REQUIRED", r.status + " " + JSON.stringify(r.data));
  r = await a("POST", "/api/accounts/custom", { name: "Test Hook", url: "https://hooks.zapier.com/hooks/catch/1/x" }); check("Free plan cannot create custom connections (PLAN_REQUIRED)", r.status === 403 && r.data?.code === "PLAN_REQUIRED", r.status + " " + JSON.stringify(r.data));
  await a("POST", "/api/assistants", { name: "Helper 1", instructions: "Help with maths." });
  await a("POST", "/api/assistants", { name: "Helper 2", instructions: "Help with English." });
  r = await a("POST", "/api/assistants", { name: "Helper 3", instructions: "Third assistant should hit Free cap." });
  check("Free plan capped at 2 custom assistants (PLAN_REQUIRED)", r.status === 403 && r.data?.code === "PLAN_REQUIRED", r.status + " " + JSON.stringify(r.data));
  r = await a("GET", "/api/video/presets"); check("GET /api/video/presets", r.status === 200 && Array.isArray(r.data?.ideas), r.status);
  r = await a("POST", "/api/video/storyboard", { prompt: "Launch trailer for Ezer", style: "cinematic", shape: "16:9", duration: 10 }); check("POST /api/video/storyboard returns storyboard", r.status === 200 && Array.isArray(r.data?.storyboard?.scenes), r.status + " " + JSON.stringify(r.data));
  r = await a("POST", "/api/app-builder/enhance", { prompt: "study timer", theme: "dark_saas" }); check("POST /api/app-builder/enhance expands prompt", r.status === 200 && typeof r.data?.enhanced === "string" && r.data.enhanced.length > 30, r.status + " " + JSON.stringify(r.data));
  r = await a("POST", "/api/schedules", { phrase: "every weekday at 8am, summarise the BBC tech news", timezone: "Europe/London" }); check("Free plan gets one scheduled task", r.status === 201, r.status + " " + JSON.stringify(r.data));
  r = await a("POST", "/api/schedules", { phrase: "every day at 9am, weather", timezone: "Europe/London" }); check("Free plan cannot create a second scheduled task", r.status === 403, r.status + " " + JSON.stringify(r.data));
  r = await a("DELETE", `/api/conversations/${id}`); check("delete chat", r.status === 200, JSON.stringify(r.data));
  const m1 = (await a("POST", "/api/conversations", { mode: "chat" })).data.id;
  const m2 = (await a("POST", "/api/conversations", { mode: "chat" })).data.id;
  r = await a("POST", "/api/conversations/merge", { ids: [m1, m2], title: "Merged CI chat" });
  check("any member can merge their own chats", r.status === 200 && r.data.conversation?.title === "Merged CI chat" && r.data.mergedCount === 2, r.status + " " + JSON.stringify(r.data));
  const mergedId = r.data?.conversation?.id;
  await b("POST", "/api/register", { username: name + "b", password: "ci-password-123", age: 20 });
  const bm = (await b("POST", "/api/conversations", { mode: "chat" })).data.id;
  r = await b("POST", "/api/conversations/merge", { ids: [bm, mergedId] }); check("can't merge another user's chat", r.status === 404, r.status);
  r = await b("GET", `/api/conversations/${id}`); check("another user can't open it", r.status === 404 || r.status === 403, r.status);
  r = await b("GET", "/api/upgrades"); check("Sam Upgrades hidden from non-Creators", r.status === 404 || r.status === 403, r.status);
  await investorChecks(a, name);
  const crashes = log.split("\n").filter(l => /"level":"error"/.test(l) && /is not defined|is not a function|Cannot read prop|ReferenceError|TypeError|SyntaxError/.test(l));
  check("no code errors in the server log", !crashes.length, crashes.join("\n"));
  srv.kill();
  // Run the Playwright-style CSP UI check on every main page.
  try { require("child_process").execFileSync(process.execPath, [path.join(__dirname, "..", "tests", "csp-ui.test.js")], { stdio: "inherit" }); check("CSP UI check", true); }
  catch (e) { check("CSP UI check", false, e.message); }
  console.log(`Server check: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); srv.kill(); process.exit(1); });

// ---- Investors: a view-only title below admin. Checked on the real server, because the rule lives in the routes:
// an Investor may open the pages admins look at, and every route that saves, sends, tests or deletes must refuse them.
// The list of guarded routes is read from server.js itself, so a route added later is covered without editing this file.
async function investorChecks(creator, name) {
  console.log("Investors (view-only title)");
  const src = fs.readFileSync(path.join(__dirname, "..", "server.js"), "utf8"), routes = [];
  for (const m of src.matchAll(/^app\.(get|post|put|patch|delete)\(\s*"([^"]+)"\s*,([^\n]*)/gm)) routes.push({ method: m[1].toUpperCase(), path: m[2], guards: m[3].split(/\b(?:wrap|api)\(|async \(|\(req,/)[0] });
  const LOCKED = /\brequireAdmin\b|\badminOnly\b|\brequireOwner\b|\bownerOnly\b|\brequirePrivate\b/, VIEW = /\brequireAdminView\b|\badminView\b/;
  const locked = routes.filter(r => LOCKED.test(r.guards)), view = routes.filter(r => VIEW.test(r.guards));
  check("the route list was read from server.js", locked.length > 40 && view.length > 15, `${locked.length} locked, ${view.length} view`);
  check("only GET routes are ever opened to Investors", view.every(r => r.method === "GET"), view.filter(r => r.method !== "GET").map(r => r.method + " " + r.path).join(", "));
  const bare = routes.filter(r => /^\/api\/(admin|creator)\//.test(r.path) && !LOCKED.test(r.guards) && !VIEW.test(r.guards) && r.path !== "/api/admin/claim");
  check("every admin and Creator route names its guard", !bare.length, bare.map(r => r.method + " " + r.path).join(", "));
  check("the full backup is never opened to Investors", locked.some(r => r.path === "/api/admin/backup/download") && !view.some(r => /backup\/download/.test(r.path)));

  let r = await creator("POST", "/api/admin/claim", { code: "CI-SETUP-CODE" }); check("the setup code makes the first account the Creator", r.status === 200, JSON.stringify(r.data));
  // Real-server check for scheduled tasks + research agent (Creator is unlimited).
  r = await creator("POST", "/api/schedules", { phrase: "every 30 minutes, too fast", timezone: "Europe/London" }); check("schedules reject sub-hour interval on real server", r.status === 400, r.status + " " + JSON.stringify(r.data));
  r = await creator("POST", "/api/schedules", { phrase: "every weekday at 8am, summarise the BBC tech news", timezone: "Europe/London" }); const schedId = r.data?.task?.id; check("Creator creates a scheduled task on real server", r.status === 201 && !!schedId, r.status + " " + JSON.stringify(r.data));
  r = await creator("POST", `/api/schedules/${schedId}/pause`); check("Creator pauses scheduled task", r.status === 200 && r.data?.task?.status === "paused", r.status + " " + JSON.stringify(r.data));
  r = await creator("POST", `/api/schedules/${schedId}/resume`); check("Creator resumes scheduled task", r.status === 200 && r.data?.task?.status === "active", r.status + " " + JSON.stringify(r.data));
  r = await creator("GET", `/api/schedules/${schedId}/runs`); check("Creator reads run history", r.status === 200 && Array.isArray(r.data?.runs), r.status + " " + JSON.stringify(r.data));
  r = await creator("DELETE", `/api/schedules/${schedId}`); check("Creator deletes scheduled task", r.status === 200 && r.data?.ok === true, r.status + " " + JSON.stringify(r.data));
  r = await creator("POST", "/api/agents/research", { topic: "UK renewable energy" }); check("Research agent answers cleanly without AI key (503, not crash)", r.status === 503, r.status + " " + JSON.stringify(r.data));
  const adm = client(), inv = client(), mem = client(), pw = "ci-password-123";
  for (const [c, n] of [[adm, name + "adm"], [inv, name + "inv"], [mem, name + "mem"]]) await c("POST", "/api/register", { username: n, password: pw, age: 30 });
  const accept = async c => { const n = (await c("GET", "/api/notifications")).data.notifications.find(x => (x.kind === "admin_invite" || x.kind === "investor_invite") && x.data.status === "pending"); return n ? [n, await c("POST", `/api/notifications/${n.id}/respond`, { accept: true })] : [null, { status: 0, data: "no invitation in the bell" }]; };
  r = await creator("POST", "/api/creator/invite-user", { username: name + "adm" }); check("the Creator invites an admin", r.status === 200, JSON.stringify(r.data));
  [, r] = await accept(adm); check("…who accepts and is an admin", r.status === 200 && r.data.role === "admin", JSON.stringify(r.data));

  r = await mem("POST", "/api/admin/investors/invite", { username: name + "inv" }); check("a member can't invite an Investor", r.status === 403, r.status);
  r = await inv("GET", "/api/admin/overview"); check("before the title: the admin pages are closed", r.status === 403 && r.data.error === "Admins only.", JSON.stringify(r.data));
  r = await adm("POST", "/api/admin/investors/invite", { username: name + "inv" }); check("an admin invites an Investor by username", r.status === 200 && r.data.invite.role === "investor", JSON.stringify(r.data));
  r = await adm("POST", "/api/admin/investors/invite", { email: "backer@example.com" }); check("by email: a clear message when email sending isn't set up (no fake success)", r.status === 503 && r.data.code === "MAIL_NOT_CONFIGURED", JSON.stringify(r.data));
  r = await adm("POST", "/api/creator/invite-user", { username: name + "mem" }); check("an admin still can't invite admins", r.status === 403, r.status);
  r = await inv("GET", "/api/status"); check("invited but not accepted: still an ordinary member", r.data.isInvestor === false && r.data.canCheat === false, JSON.stringify(r.data));
  let bell; [bell, r] = await accept(inv);
  check("the invitation in the bell says it's for the Investor title", !!bell && bell.kind === "investor_invite" && /Investor/.test(bell.title), JSON.stringify(bell));
  check("accepting makes them an Investor", r.status === 200 && r.data.role === "investor", JSON.stringify(r.data));
  r = await inv("GET", "/api/status");
  check("status: an Investor, not an admin; may view and may cheat", r.data.isInvestor === true && r.data.isAdmin === false && r.data.isOwner === false && r.data.staffView === true && r.data.canCheat === true && r.data.role === "investor", JSON.stringify(r.data));
  r = await mem("GET", "/api/status"); check("status: a member has none of it", r.data.isInvestor === false && r.data.staffView === false && r.data.canCheat === false && r.data.isAdmin === false, JSON.stringify(r.data));
  r = await adm("GET", "/api/status"); check("status: an admin can cheat and isn't an Investor", r.data.isAdmin === true && r.data.canCheat === true && r.data.isInvestor === false, JSON.stringify(r.data));

  // A flagged report with a private conversation attached, to prove Investors never receive members' messages.
  try {
    const sdb = new (require("better-sqlite3"))(path.join(env.DATA_DIR, "sam.sqlite")); sdb.pragma("busy_timeout = 5000");
    sdb.prepare("INSERT INTO dm_reports(reporter_id, reported_id, reason, details, snapshot, status, ai_status, ai_severity, ai_summary, evidence) VALUES(1,2,'spam','note','PRIVATE-SNAPSHOT','open','escalated','high','summary',?)").run(JSON.stringify([{ who: "x", text: "PRIVATE-MESSAGE", at: "2026-01-01 00:00:00", reported: true }]));
    sdb.close();
  } catch (e) { check("planted a flagged report", false, e.message); }

  let bad = [];
  for (const v of view) { r = await inv("GET", v.path); if (r.status !== 200) bad.push(`${v.path} → ${r.status}`); }
  check(`an Investor can open all ${view.length} look-only admin pages`, !bad.length, bad.join(", "));
  bad = []; for (const v of view) { r = await mem("GET", v.path); if (r.status !== 403) bad.push(`${v.path} → ${r.status}`); }
  check("a member can open none of them", !bad.length, bad.join(", "));
  bad = [];
  for (const l of locked) {
    r = await inv(l.method, l.path.replace(/:\w+\??/g, "1"), l.method === "GET" ? undefined : {});
    const refused = (r.status === 403 && (r.data.code === "VIEW_ONLY" || /Only the Creator/.test(r.data.error || ""))) || (r.status === 404 && /requirePrivate/.test(l.guards));
    if (!refused) bad.push(`${l.method} ${l.path} → ${r.status} ${JSON.stringify(r.data).slice(0, 80)}`);
  }
  check(`an Investor is refused by all ${locked.length} routes that change things or belong to the Creator`, !bad.length, bad.join(" | "));
  r = await inv("GET", "/api/admin/backup/download"); check("an Investor can't download the database backup", r.status === 403, r.status);
  // Founders tab, unit economics, and Arcade time numbers: the Creator and admins only, never Investors.
  for (const u of ["/api/admin/insights", "/api/admin/economics", "/api/admin/arcade-insights"]) { r = await inv("GET", u); check(`an Investor can't open ${u} (Founders numbers)`, r.status === 403, r.status); r = await adm("GET", u); check(`an admin can open ${u}`, r.status === 200, r.status); }
  check("the Founders routes are not on the Investor list", !view.some(v => /insights|economics/.test(v.path)));
  r = await inv("GET", "/api/admin/reports?status=open"); const rep = (r.data.reports || [])[0];
  check("reports: an Investor sees the report but never the private conversation", r.status === 200 && !!rep && rep.evidence === null && rep.snapshot === null && rep.evidenceHidden === true && !/PRIVATE-/.test(JSON.stringify(r.data)), JSON.stringify(r.data).slice(0, 300));
  r = await adm("GET", "/api/admin/reports?status=open"); check("reports: an admin still sees it (they can act on it)", /PRIVATE-MESSAGE/.test(JSON.stringify(r.data)), JSON.stringify(r.data).slice(0, 200));
  r = await inv("GET", "/api/admin/investors"); check("the Investors tab opens for an Investor, without the controls", r.status === 200 && r.data.canManage === false && r.data.investors.some(u => u.username === name + "inv"), JSON.stringify(r.data).slice(0, 200));
  r = await adm("GET", "/api/admin/users?q=" + name + "inv"); const invId = r.data.users[0].id; check("the user list shows the title", r.data.users[0].isInvestor === true && r.data.users[0].isAdmin === false, JSON.stringify(r.data.users[0]));
  r = await inv("PATCH", `/api/admin/users/${invId}`, { plan: "max" }); check("an Investor can't give themselves a plan", r.status === 403, r.status);
  r = await inv("POST", `/api/admin/users/${invId}/credits`, { amount: 5000 }); check("…or credits", r.status === 403, r.status);

  // Arcade: every game, the cheat flag, the dashboard and the gift list to look at; never the coins.
  r = await inv("GET", "/api/arcade/access"); const premium = r.data.premium[0]; check("Arcade: an Investor counts as paid", r.data.paid === true, JSON.stringify(r.data).slice(0, 120));
  r = await inv("GET", "/api/arcade/can-play?game=" + premium); check("Arcade: an Investor can play a premium game", r.data.allowed === true, JSON.stringify(r.data));
  r = await mem("GET", "/api/arcade/can-play?game=" + premium); check("Arcade: a Free member still can't", r.data.allowed === false, JSON.stringify(r.data));
  r = await inv("GET", "/api/arcade/dashboard"); check("Arcade dashboard opens for an Investor", r.status === 200 && !!r.data.arcade && !!r.data.site, r.status);
  r = await inv("GET", "/api/arcade/gifts"); check("Arcade: an Investor can look at the gift list", r.status === 200 && Array.isArray(r.data), JSON.stringify(r.data).slice(0, 120));
  r = await inv("POST", "/api/arcade/gift", { username: "me", amount: 999999 }); check("Arcade: an Investor can't give coins (not even to themselves)", r.status === 403, r.status + " " + JSON.stringify(r.data));
  r = await mem("GET", "/api/arcade/gifts"); check("Arcade: a member can't see the gift list", r.status === 403, r.status);
  r = await inv("POST", "/api/conversations", { mode: "chat" }); check("an Investor is still a normal member everywhere else (can start a chat)", r.status === 200, JSON.stringify(r.data));
  // Max: for their own use of Ezer. It changes nothing about what they can edit (all the refusals above still hold).
  r = await inv("GET", "/api/credits"); check("an Investor gets the Max plan (unlimited)", r.data.plan && r.data.plan.id === "max" && r.data.plan.unlimited === true, JSON.stringify(r.data).slice(0, 200));
  r = await inv("GET", "/api/status"); check("status shows Max", r.data.plan && r.data.plan.id === "max", JSON.stringify(r.data.plan));
  r = await inv("GET", "/api/limits"); check("Max daily limits apply", r.status === 200 && r.data.plan === "max", JSON.stringify(r.data).slice(0, 160));
  r = await inv("PUT", "/api/stocks/profile", {}); check("Stocks (a Max feature) is open to an Investor", r.status !== 403, r.status + " " + JSON.stringify(r.data).slice(0, 120));
  r = await mem("PUT", "/api/stocks/profile", {}); check("…and still closed to a Free member", r.status === 403 && r.data.code === "MAX_ONLY", r.status);
  r = await mem("GET", "/api/credits"); check("a Free member is still on Free", r.data.plan && r.data.plan.id === "free", JSON.stringify(r.data.plan));

  // Taking the title away works at once, with no need to log out.
  r = await inv("POST", `/api/admin/investors/${invId}/remove`, {}); check("an Investor can't remove an Investor", r.status === 403, r.status);
  r = await adm("POST", `/api/admin/investors/${invId}/remove`, {}); check("an admin takes the title away", r.status === 200 && r.data.changed === true, JSON.stringify(r.data));
  r = await inv("GET", "/api/admin/overview"); check("…and the admin pages close on the very next request", r.status === 403, r.status);
  r = await inv("GET", "/api/status"); check("…and the cheat flag goes", r.data.isInvestor === false && r.data.canCheat === false && r.data.role === "user", JSON.stringify(r.data));
  r = await inv("GET", "/api/credits"); check("…and Max goes: back to their own plan", r.data.plan && r.data.plan.id === "free", JSON.stringify(r.data.plan));
}
