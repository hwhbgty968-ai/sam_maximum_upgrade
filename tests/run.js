// Runs every unit test file on SQLite, and on Postgres too when TEST_PG_URL is set.
const { execFileSync } = require("child_process");
const path = require("path");
const repo = path.join(__dirname, "..");
// One test per line: two people adding tests no longer touch the same line, so pull requests stop conflicting here.
const files = [
  "ai",
  "db",
  "chats",
  "context",
  "images-plan",
  "image-store",
  "app-check",
  "verify",
  "documents-office",
  "data-analysis",
  "eval-kit",
  "restore-drill",
  "profile",
  "offline-send",
  "library",
  "admin",
  "insights",
  "backup",
  "guests",
  "credits",
  "roles",
  "investors",
  "plugins",
  "plugins-extra",
  "connected",
  "creations",
  "appdata",
  "messages",
  "friends",
  "stocks",
  "sam-max",
  "shares",
  "limits",
  "lessons",
  "push",
  "notify-centre",
  "discord",
  "snaps",
  "translate",
  "ui-translate",
  "prompts",
  "shop",
  "tab-guide",
  "workspaces",
  "private",
  "upgrades",
  "creator-safety",
  "import",
  "search",
  "homework",
  "documents",
  "arcade",
  "arcade-admin",
  "arcade-gifts",
  "arcade-shop",
  "arcade-save",
  "arcade-streak",
  "arcade-tournament",
  "backup_name",
  "ui-rendering",
  "admin-page",
  "billing",
  "schedules",
  "research-agent",
  "csp",
  "funnel",
  "public-pages",
  "referrals",
];
const engines = ["sqlite", ...(process.env.TEST_PG_URL ? ["postgres"] : [])];
let failed = 0;
for (const engine of engines) for (const f of files) {
  if ((f === "ai" || f === "import" || f === "stocks") && engine !== "sqlite") continue; // no database involved
  try { process.stdout.write(execFileSync(process.execPath, [path.join(__dirname, f + ".test.js"), repo, engine], { stdio: ["ignore", "pipe", "inherit"] })); }
  catch (e) { failed++; process.stdout.write(e.stdout || ""); }
}
if (!process.env.TEST_PG_URL) console.log("\n(Postgres tests skipped — set TEST_PG_URL to include them.)");
process.exit(failed ? 1 : 0);
