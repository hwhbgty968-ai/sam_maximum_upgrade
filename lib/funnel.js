// Privacy-friendly signup-to-paid funnel tracking.
// Counts: visit -> signup -> first_message -> paid_upgrade.
// - No third-party scripts, pixels, or tracking cookies.
// - Page visits are deduplicated per UTC day using a daily-rotated HMAC-SHA256 hash
//   of the network address and a short UA prefix; raw IP addresses are never stored.
// - Account milestones (signup, first_message, paid_upgrade) are recorded once per user.
const crypto = require("crypto");
const { db } = require("./db");

const STAGES = Object.freeze(["signup", "first_message", "paid_upgrade"]);
const STAGE_SET = new Set(STAGES);

const BOT_RE = /bot|crawler|spider|slurp|facebookexternalhit|twitterbot|whatsapp|telegrambot|slackbot|discordbot|linkedinbot|preview|headless|uptime|pingdom|statuscake|render\/|curl|wget|python-requests|go-http-client|lighthouse/i;

let salt = "ezer-funnel";
function setSalt(s) { salt = String(s || "ezer-funnel"); }

function dayStr(offsetDays = 0, now = Date.now()) {
  return new Date(now - offsetDays * 86400000).toISOString().slice(0, 10);
}

function isBot(userAgent) {
  const ua = String(userAgent || "").trim();
  if (!ua) return true;
  return BOT_RE.test(ua);
}

function normalizePage(page) {
  const clean = String(page || "/").split(/[?#]/)[0].trim();
  if (!clean || !clean.startsWith("/")) return "/";
  return clean.slice(0, 64);
}

// Daily-rotated one-way hash: cannot be reversed to an IP and cannot be linked across days.
function visitorHash(ip, day, userAgent = "") {
  const key = `${salt}:funnel:${day}`;
  const input = `${String(ip || "unknown")}|${String(userAgent || "").slice(0, 64)}`;
  return crypto.createHmac("sha256", key).update(input).digest("hex").slice(0, 32);
}

// Record a privacy-friendly unique daily visit for a public page ('/', '/features', '/pricing').
async function recordVisit(req, page = "/", opts = {}) {
  try {
    if (req && req.method && req.method !== "GET") return { recorded: false, reason: "method" };
    const headers = req?.headers || {};
    const purpose = String(headers["sec-purpose"] || headers.purpose || headers["x-purpose"] || "").toLowerCase();
    if (purpose.includes("prefetch") || purpose.includes("preview")) return { recorded: false, reason: "prefetch" };
    const ua = headers["user-agent"] || "";
    if (!opts.allowBot && isBot(ua)) return { recorded: false, reason: "bot" };

    const day = opts.day || dayStr(0);
    const ip = req?.ip || req?.socket?.remoteAddress || "unknown";
    const hash = visitorHash(ip, day, ua);
    const normPage = normalizePage(page);
    const changes = await db.run(
      "INSERT INTO funnel_visits(day, visitor_hash, page) VALUES(?,?,?) ON CONFLICT(day, visitor_hash) DO NOTHING",
      day, hash, normPage
    );
    return { recorded: Number(changes || 0) > 0, day, page: normPage };
  } catch {
    return { recorded: false, reason: "error" };
  }
}

// Record a one-time funnel milestone for a user: 'signup', 'first_message', or 'paid_upgrade'.
async function recordStage(userId, stage, detail = null, tx = null) {
  const uid = Number(userId);
  if (!Number.isInteger(uid) || uid <= 0 || !STAGE_SET.has(stage)) return { recorded: false };
  const runner = tx || db;
  const info = detail == null ? null : String(detail).slice(0, 120);
  try {
    const changes = await runner.run(
      "INSERT INTO funnel_events(user_id, stage, detail) VALUES(?,?,?) ON CONFLICT(user_id, stage) DO NOTHING",
      uid, stage, info
    );
    return { recorded: Number(changes || 0) > 0 };
  } catch {
    return { recorded: false };
  }
}

function pct(num, den) {
  if (!den) return null;
  return +((num / den) * 100).toFixed(1);
}

async function windowCounts(sinceDay = null) {
  const cnt = async (sql, ...args) => Number((await db.get(sql, ...args))?.c || 0);
  const [visits, signups, firstMessages, paidUpgrades] = sinceDay
    ? await Promise.all([
        cnt("SELECT COUNT(*) AS c FROM funnel_visits WHERE day >= ?", sinceDay),
        cnt("SELECT COUNT(*) AS c FROM funnel_events WHERE stage='signup' AND created_at >= ?", sinceDay),
        cnt("SELECT COUNT(*) AS c FROM funnel_events WHERE stage='first_message' AND created_at >= ?", sinceDay),
        cnt("SELECT COUNT(*) AS c FROM funnel_events WHERE stage='paid_upgrade' AND created_at >= ?", sinceDay)
      ])
    : await Promise.all([
        cnt("SELECT COUNT(*) AS c FROM funnel_visits"),
        cnt("SELECT COUNT(*) AS c FROM funnel_events WHERE stage='signup'"),
        cnt("SELECT COUNT(*) AS c FROM funnel_events WHERE stage='first_message'"),
        cnt("SELECT COUNT(*) AS c FROM funnel_events WHERE stage='paid_upgrade'")
      ]);
  return {
    visits,
    signups,
    firstMessages,
    paidUpgrades,
    conversion: {
      visitToSignupPct: pct(signups, visits),
      signupToFirstMessagePct: pct(firstMessages, signups),
      firstMessageToPaidPct: pct(paidUpgrades, firstMessages),
      signupToPaidPct: pct(paidUpgrades, signups),
      visitToPaidPct: pct(paidUpgrades, visits)
    }
  };
}

async function summary() {
  const d7 = dayStr(6);
  const d30 = dayStr(29);
  const [last7d, last30d, allTime, byPage, firstVisit, firstEvent] = await Promise.all([
    windowCounts(d7),
    windowCounts(d30),
    windowCounts(null),
    db.all("SELECT page, COUNT(*) AS visits FROM funnel_visits WHERE day >= ? GROUP BY page ORDER BY visits DESC LIMIT 10", d30),
    db.get("SELECT MIN(day) AS d FROM funnel_visits"),
    db.get("SELECT MIN(created_at) AS d FROM funnel_events")
  ]);
  const dates = [firstVisit?.d, firstEvent?.d ? String(firstEvent.d).slice(0, 10) : null].filter(Boolean).sort();
  return {
    trackingSince: dates[0] || null,
    last7d,
    last30d,
    allTime,
    byPage30d: byPage.map(r => ({ page: r.page, visits: Number(r.visits) }))
  };
}

module.exports = { STAGES, setSalt, dayStr, isBot, visitorHash, recordVisit, recordStage, summary };
