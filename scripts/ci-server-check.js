// Starts the real server (SQLite, no AI keys) and calls the everyday routes once.
// Unit tests don't start the server, so a broken route (e.g. an undefined variable) used to pass CI.
// This runs in CI before every merge, including Sam's own upgrades.
const { spawn } = require("child_process"); const fs = require("fs"); const os = require("os"); const path = require("path");
const PORT = 3990 + Math.floor(Math.random() * 9), B = `http://127.0.0.1:${PORT}`;
const env = { ...process.env, PORT: String(PORT), DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), "ezer-ci-")), PROVIDER_STARTUP_TEST: "0", PLUGIN_STARTUP_TEST: "0", NODE_ENV: "test" };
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
  r = await a("POST", "/api/register", { username: name, password: "ci-password-123", age: 20 }); check("sign up", r.status === 200, JSON.stringify(r.data));
  r = await a("GET", "/api/status"); check("logged in", r.data.loggedIn === true, JSON.stringify(r.data));
  r = await a("POST", "/api/conversations", { mode: "chat" }); const id = r.data && r.data.id; check("new chat", r.status === 200 && !!id, JSON.stringify(r.data));
  r = await a("GET", "/api/conversations"); check("chat list", r.status === 200 && r.data.conversations.some(c => c.id === id), JSON.stringify(r.data));
  r = await a("GET", "/api/messages/threads"); check("messages: chat list", r.status === 200 && Array.isArray(r.data.threads), JSON.stringify(r.data));
  r = await a("GET", "/api/messages/unread"); check("messages: unread count", r.status === 200 && r.data.unread === 0, JSON.stringify(r.data));
  r = await a("GET", `/api/conversations/${id}`); check("open chat", r.status === 200, JSON.stringify(r.data));
  r = await a("POST", "/api/chat", { message: "hello", conversationId: id }); check("sending a message answers cleanly (no AI key: a clear error, not a crash)", r.status < 500 || /AI|provider|key|model/i.test(JSON.stringify(r.data)), r.status + " " + JSON.stringify(r.data));
  for (const u of ["/api/settings", "/api/credits", "/api/app-builder/apps", "/api/plugins", "/api/assistants"]) { r = await a("GET", u); check("GET " + u, r.status < 500 && r.status !== 404, r.status + " " + JSON.stringify(r.data)); }
  r = await a("DELETE", `/api/conversations/${id}`); check("delete chat", r.status === 200, JSON.stringify(r.data));
  await b("POST", "/api/register", { username: name + "b", password: "ci-password-123", age: 20 });
  r = await b("GET", `/api/conversations/${id}`); check("another user can't open it", r.status === 404 || r.status === 403, r.status);
  r = await b("GET", "/api/upgrades"); check("Sam Upgrades hidden from non-Creators", r.status === 404 || r.status === 403, r.status);
  const crashes = log.split("\n").filter(l => /"level":"error"/.test(l) && /is not defined|is not a function|Cannot read prop|ReferenceError|TypeError|SyntaxError/.test(l));
  check("no code errors in the server log", !crashes.length, crashes.join("\n"));
  srv.kill(); console.log(`Server check: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); srv.kill(); process.exit(1); });
