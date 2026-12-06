// Scheduled tasks (Command Centre): let members run recurring Sam prompts on a schedule.
// Rules:
// - Free plan: 0 active tasks. Premium: 3. Max (and Investors): 20. Creator (owner): unlimited.
// - Minimum interval: 1 hour.
// - Stored per user with an IANA timezone; runs through the normal chat pipeline (planRoute / settle).
// - Failed runs cost nothing; 3 consecutive failures pause the task and notify the member.
// - Per-task DB lock prevents duplicate runs and recovers cleanly after a server restart.
const crypto = require("crypto");
const { db } = require("./db");
const credits = require("./credits");
const notifications = require("./notifications");
const push = require("./push");

const PLAN_LIMITS = { free: 1, premium: 5, max: 20 };
const MIN_INTERVAL_HOURS = 1;
const MAX_INTERVAL_HOURS = 168; // 1 week
const MAX_CONSECUTIVE_FAILURES = 3;
const LOCK_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MODES = ["chat", "web", "research"];
const INSTANCE_ID = crypto.randomBytes(6).toString("hex");
const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DAY_MAP = {
  sun: 0, sunday: 0, sundays: 0,
  mon: 1, monday: 1, mondays: 1,
  tue: 2, tues: 2, tuesday: 2, tuesdays: 2,
  wed: 3, weds: 3, wednesday: 3, wednesdays: 3,
  thu: 4, thur: 4, thurs: 4, thursday: 4, thursdays: 4,
  fri: 5, friday: 5, fridays: 5,
  sat: 6, saturday: 6, saturdays: 6
};

const httpError = (status, message, code) => Object.assign(new Error(message), { status, code });
const clip = (s, n) => String(s || "").replace(/\s+/g, " ").trim().slice(0, n);
const pad2 = n => String(n).padStart(2, "0");

// UTC SQL timestamp 'YYYY-MM-DD HH:MM:SS' matches SQLite CURRENT_TIMESTAMP and Postgres datetime('now').
function toSqlUtc(d = new Date()) {
  const dt = d instanceof Date ? d : new Date(d);
  return dt.toISOString().replace("T", " ").slice(0, 19);
}
function fromSqlUtc(s) {
  if (!s) return null;
  const str = String(s).trim();
  const iso = str.includes("T") ? str : str.replace(" ", "T") + "Z";
  const dt = new Date(iso);
  return Number.isNaN(dt.getTime()) ? null : dt;
}
function toIsoUtc(s) {
  const dt = fromSqlUtc(s);
  return dt ? dt.toISOString() : null;
}

// ---- Timezone helpers (zero external deps, using standard Intl.DateTimeFormat) ----
function isValidTimezone(tz) {
  if (typeof tz !== "string" || !tz.trim() || tz.length > 64) return false;
  try { new Intl.DateTimeFormat("en-GB", { timeZone: tz.trim() }).format(new Date(0)); return true; }
  catch { return false; }
}
function normalizeTimezone(tz) {
  const s = String(tz || "UTC").trim() || "UTC";
  if (!isValidTimezone(s)) throw httpError(400, `"${s}" isn't a valid IANA time zone (for example, Europe/London or America/New_York).`);
  return s;
}
function localParts(date, tz) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"
  }).formatToParts(date);
  const g = t => Number(parts.find(p => p.type === t)?.value || 0);
  return { year: g("year"), month: g("month"), day: g("day"), hour: g("hour") === 24 ? 0 : g("hour"), minute: g("minute"), second: g("second") };
}
function zonedWallClockToUtc(year, month, day, hour, minute, tz) {
  let guess = Date.UTC(year, month - 1, day, hour, minute, 0);
  for (let i = 0; i < 2; i++) {
    const p = localParts(new Date(guess), tz);
    const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    const desired = Date.UTC(year, month - 1, day, hour, minute, 0);
    const diff = asUtc - desired;
    if (diff === 0) break;
    guess -= diff;
  }
  return new Date(guess);
}

// ---- Natural-language + structured schedule parsing ----
function parseTimePart(str) {
  const m = String(str || "").trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i);
  if (!m) return null;
  let hour = Number(m[1]), minute = m[2] != null ? Number(m[2]) : 0;
  const ap = m[3] ? m[3].toLowerCase() : null;
  if (minute < 0 || minute > 59) return null;
  if (ap) {
    if (hour < 1 || hour > 12) return null;
    if (ap === "am") hour = hour === 12 ? 0 : hour;
    else hour = hour === 12 ? 12 : hour + 12;
  } else if (hour < 0 || hour > 23) {
    return null;
  }
  return { hour, minute };
}

function guessMode(prompt) {
  return /\b(news|headline|headlines|bbc|reuters|guardian|weather|forecast|stock|stocks|price|prices|latest|today'?s|search|look up|update on|score|scores|match)\b/i.test(prompt) ? "web" : "chat";
}

function deriveTitle(prompt) {
  const clean = clip(prompt, 72);
  if (!clean) return "Scheduled task";
  return clean[0].toUpperCase() + clean.slice(1);
}

// Parse phrases like:
//   "every weekday at 8am, summarise the BBC tech news"
//   "every day at 18:30, recap UK headlines"
//   "every Monday and Friday at 9am: plan my study goals"
//   "every 2 hours, check BBC tech news"
//   "every hour, check the weather"
function parseNaturalSchedule(raw) {
  const text = String(raw || "").trim();
  if (!text) throw httpError(400, "Describe when the task should run and what Sam should do.");

  // Reject sub-hour intervals clearly.
  const subMin = text.match(/^(?:every\s+)?(\d+)\s*(s|sec|secs|second|seconds|m|min|mins|minute|minutes)\b/i);
  if (subMin) {
    const n = Number(subMin[1]), unit = subMin[2].toLowerCase();
    if (unit.startsWith("s") || n < 60) {
      throw httpError(400, "Tasks can run at most once an hour (minimum interval is 1 hour).", "MIN_INTERVAL");
    }
    if (n % 60 !== 0) throw httpError(400, "Use whole hours (minimum interval is 1 hour, e.g. every 1 hour or every 2 hours).", "MIN_INTERVAL");
    const hrs = n / 60;
    const rest = text.slice(subMin[0].length).replace(/^[\s,:\-–—]+/, "").trim();
    if (!rest) throw httpError(400, "Add what you want Sam to do after the schedule.");
    return {
      scheduleKind: hrs === 1 ? "hourly" : "interval",
      spec: { intervalHours: hrs },
      prompt: rest,
      title: deriveTitle(rest),
      mode: guessMode(rest)
    };
  }
  if (/^every\s+(minute|second)\b/i.test(text)) {
    throw httpError(400, "Tasks can run at most once an hour (minimum interval is 1 hour).", "MIN_INTERVAL");
  }

  // Hourly / every N hours
  const hrMatch = text.match(/^(?:hourly|every\s+hour|every\s+(\d+)\s*(?:h|hr|hrs|hour|hours))\b[\s,:\-–—]*(.*)$/i);
  if (hrMatch) {
    const hrs = hrMatch[1] ? Number(hrMatch[1]) : 1;
    if (!Number.isInteger(hrs) || hrs < MIN_INTERVAL_HOURS) throw httpError(400, "Tasks can run at most once an hour (minimum interval is 1 hour).", "MIN_INTERVAL");
    if (hrs > MAX_INTERVAL_HOURS) throw httpError(400, `Interval can be at most ${MAX_INTERVAL_HOURS} hours (1 week).`);
    const prompt = String(hrMatch[2] || "").trim();
    if (!prompt) throw httpError(400, "Add what you want Sam to do after the schedule.");
    return {
      scheduleKind: hrs === 1 ? "hourly" : "interval",
      spec: { intervalHours: hrs },
      prompt,
      title: deriveTitle(prompt),
      mode: guessMode(prompt)
    };
  }

  // Split schedule clause from task prompt on comma / colon / dash, or right after "at <time>"
  const timePattern = /\bat\s+(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\b/i;
  const tm = text.match(timePattern);
  if (!tm) {
    throw httpError(400, "Couldn't read that schedule. Try something like \"every weekday at 8am, summarise the BBC tech news\" or \"every 2 hours, check the weather\".");
  }
  const time = parseTimePart(tm[1]);
  if (!time) throw httpError(400, `Couldn't understand the time "${tm[1]}". Try 8am, 08:30, or 18:00.`);

  const before = text.slice(0, tm.index).trim().toLowerCase();
  let after = text.slice(tm.index + tm[0].length).replace(/^[\s,:\-–—]+/, "").trim();
  // Also allow "summarise the BBC tech news every weekday at 8am"
  let scheduleHead = before;
  let prompt = after;
  if (!prompt && /\bevery\b|\bdaily\b|\bweekdays?\b|\bweekends?\b/i.test(before)) {
    const idx = before.search(/\b(every|daily|weekdays?|weekends?)\b/i);
    if (idx > 0) {
      prompt = text.slice(0, idx).replace(/[\s,:\-–—]+$/, "").trim();
      scheduleHead = before.slice(idx).trim();
    }
  }
  if (!prompt) throw httpError(400, "Add what you want Sam to do (for example: \"every weekday at 8am, summarise the BBC tech news\").");

  let scheduleKind, days;
  if (/^(?:every\s+day|daily|everyday)$/.test(scheduleHead)) {
    scheduleKind = "daily"; days = [0, 1, 2, 3, 4, 5, 6];
  } else if (/^(?:every\s+weekday|weekdays|every\s+workday|mon(?:day)?\s*(?:-|to|–)\s*fri(?:day)?)$/.test(scheduleHead)) {
    scheduleKind = "weekdays"; days = [1, 2, 3, 4, 5];
  } else if (/^(?:every\s+weekend|weekends)$/.test(scheduleHead)) {
    scheduleKind = "weekly"; days = [0, 6];
  } else {
    const cleaned = scheduleHead.replace(/^every\s+/, "").replace(/\band\b/g, ",");
    const tokens = cleaned.split(/[\s,]+/).filter(Boolean);
    const parsed = [...new Set(tokens.map(tok => DAY_MAP[tok]).filter(d => d !== undefined))].sort((a, b) => a - b);
    if (!parsed.length) {
      throw httpError(400, "Couldn't read which days to run. Try \"every day\", \"every weekday\", or \"every Monday and Friday\".");
    }
    scheduleKind = parsed.length === 7 ? "daily" : (parsed.length === 5 && parsed.every((d, i) => d === i + 1)) ? "weekdays" : "weekly";
    days = parsed;
  }

  return {
    scheduleKind,
    spec: { hour: time.hour, minute: time.minute, days },
    prompt,
    title: deriveTitle(prompt),
    mode: guessMode(prompt)
  };
}

function formatScheduleText(kind, spec) {
  if (kind === "hourly") return "Every hour";
  if (kind === "interval") return `Every ${spec.intervalHours} hour${spec.intervalHours === 1 ? "" : "s"}`;
  const t = `${pad2(spec.hour)}:${pad2(spec.minute)}`;
  if (kind === "daily") return `Every day at ${t}`;
  if (kind === "weekdays") return `Every weekday at ${t}`;
  const days = (spec.days || []).map(d => DAY_NAMES[d]).filter(Boolean);
  return `Every ${days.join(", ")} at ${t}`;
}

function normalizeSchedule(input = {}) {
  const timezone = normalizeTimezone(input.timezone);
  let base;
  if (typeof input.phrase === "string" && input.phrase.trim()) {
    base = parseNaturalSchedule(input.phrase);
  } else {
    const kind = String(input.scheduleKind || "").trim().toLowerCase();
    const prompt = String(input.prompt || "").trim();
    if (!prompt) throw httpError(400, "Write what you want Sam to do.");
    if (kind === "hourly") {
      base = { scheduleKind: "hourly", spec: { intervalHours: 1 }, prompt };
    } else if (kind === "interval") {
      if (input.intervalMinutes != null && Number(input.intervalMinutes) < 60) {
        throw httpError(400, "Tasks can run at most once an hour (minimum interval is 1 hour).", "MIN_INTERVAL");
      }
      const hrs = Number(input.intervalHours);
      if (!Number.isInteger(hrs) || hrs < MIN_INTERVAL_HOURS) {
        throw httpError(400, "Tasks can run at most once an hour (minimum interval is 1 hour).", "MIN_INTERVAL");
      }
      if (hrs > MAX_INTERVAL_HOURS) throw httpError(400, `Interval can be at most ${MAX_INTERVAL_HOURS} hours (1 week).`);
      base = { scheduleKind: hrs === 1 ? "hourly" : "interval", spec: { intervalHours: hrs }, prompt };
    } else if (kind === "daily" || kind === "weekdays" || kind === "weekly") {
      const time = input.time ? parseTimePart(input.time) : { hour: Number(input.hour), minute: Number(input.minute ?? 0) };
      if (!time || !Number.isInteger(time.hour) || time.hour < 0 || time.hour > 23 || !Number.isInteger(time.minute) || time.minute < 0 || time.minute > 59) {
        throw httpError(400, "Pick a valid time (for example 08:00).");
      }
      let days;
      if (kind === "daily") days = [0, 1, 2, 3, 4, 5, 6];
      else if (kind === "weekdays") days = [1, 2, 3, 4, 5];
      else {
        const rawDays = Array.isArray(input.days) ? input.days : [];
        days = [...new Set(rawDays.map(Number).filter(d => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b);
        if (!days.length) throw httpError(400, "Pick at least one day of the week.");
      }
      base = { scheduleKind: kind, spec: { hour: time.hour, minute: time.minute, days }, prompt };
    } else {
      throw httpError(400, "Choose a schedule (hourly, interval, daily, weekdays, or weekly).");
    }
  }

  const prompt = String(input.prompt || base.prompt || "").trim().slice(0, 2000);
  if (prompt.length < 3) throw httpError(400, "Describe what Sam should do (at least 3 characters).");
  const title = clip(input.title || base.title || deriveTitle(prompt), 120) || "Scheduled task";
  const rawMode = input.mode || base.mode || guessMode(prompt);
  const mode = MODES.includes(rawMode) ? rawMode : "web";
  const scheduleText = formatScheduleText(base.scheduleKind, base.spec);
  return { title, prompt, mode, scheduleKind: base.scheduleKind, spec: base.spec, scheduleText, timezone };
}

function computeNextRun(kind, spec, timezone, fromDate = new Date()) {
  const from = fromDate instanceof Date ? fromDate : new Date(fromDate);
  if (kind === "hourly" || kind === "interval") {
    const hrs = Math.max(MIN_INTERVAL_HOURS, Number(spec?.intervalHours) || 1);
    return new Date(from.getTime() + hrs * 3600 * 1000);
  }
  const days = new Set(Array.isArray(spec?.days) && spec.days.length ? spec.days : kind === "weekdays" ? [1, 2, 3, 4, 5] : [0, 1, 2, 3, 4, 5, 6]);
  const hour = Number(spec?.hour ?? 8), minute = Number(spec?.minute ?? 0);
  const start = localParts(from, timezone);
  for (let offset = 0; offset <= 8; offset++) {
    const cal = new Date(Date.UTC(start.year, start.month - 1, start.day + offset));
    if (!days.has(cal.getUTCDay())) continue;
    const candidate = zonedWallClockToUtc(cal.getUTCFullYear(), cal.getUTCMonth() + 1, cal.getUTCDate(), hour, minute, timezone);
    if (candidate.getTime() > from.getTime() + 1000) return candidate;
  }
  return new Date(from.getTime() + 24 * 3600 * 1000);
}

// ---- Plan limits ----
// Free: 1, Premium: 5, Max (and Investors): 20, Admins & Creator (owner): unlimited (null).
function maxActiveFor(user, plan) {
  if (user && (user.role === "owner" || user.role === "admin") && !user.disabled) return null;
  if (plan?.id === "admin" || plan?.id === "owner" || plan?.fullAccess) return null;
  const id = plan?.id || user?.plan || "free";
  return PLAN_LIMITS[id] ?? 0;
}

async function quota(user) {
  const plan = await credits.planOf(user.id);
  const limit = maxActiveFor(user, plan);
  const r = await db.get("SELECT COUNT(*) AS c FROM scheduled_tasks WHERE user_id=? AND status='active'", user.id);
  const active = Number(r?.c || 0);
  return { active, limit, unlimited: limit === null, plan: plan.id, planLabel: plan.label };
}

function serializeTask(row) {
  if (!row) return null;
  let spec = {};
  try { spec = JSON.parse(row.schedule_spec || "{}"); } catch {}
  return {
    id: row.id,
    title: row.title,
    prompt: row.prompt,
    mode: row.mode,
    scheduleKind: row.schedule_kind,
    scheduleSpec: spec,
    scheduleText: row.schedule_text,
    timezone: row.timezone,
    status: row.status,
    pauseReason: row.pause_reason || null,
    nextRunAt: toIsoUtc(row.next_run_at),
    lastRunAt: toIsoUtc(row.last_run_at),
    lastStatus: row.last_status || null,
    lastError: row.last_error || null,
    lastSummary: row.last_summary || null,
    lastConversationId: row.last_conversation_id || null,
    consecutiveFailures: Number(row.consecutive_failures || 0),
    running: !!row.locked_at,
    createdAt: toIsoUtc(row.created_at),
    updatedAt: toIsoUtc(row.updated_at)
  };
}

function serializeRun(row) {
  return {
    id: row.id,
    taskId: row.task_id,
    trigger: row.trigger_kind,
    status: row.status,
    conversationId: row.conversation_id || null,
    model: row.model || null,
    creditsCharged: Number(row.credits_charged || 0),
    summary: row.summary || null,
    error: row.error || null,
    startedAt: toIsoUtc(row.started_at),
    finishedAt: toIsoUtc(row.finished_at)
  };
}

// ---- CRUD ----
async function list(userId) {
  const rows = await db.all("SELECT * FROM scheduled_tasks WHERE user_id=? ORDER BY id DESC", userId);
  return rows.map(serializeTask);
}

async function get(userId, taskId) {
  const row = await db.get("SELECT * FROM scheduled_tasks WHERE id=? AND user_id=?", taskId, userId);
  return serializeTask(row);
}

async function create(user, input, { now = new Date() } = {}) {
  const plan = await credits.planOf(user.id);
  const limit = maxActiveFor(user, plan);
  if (limit === 0) {
    throw httpError(403, `Scheduled tasks aren't included on your plan. Premium gets ${PLAN_LIMITS.premium} active tasks and Max gets ${PLAN_LIMITS.max}.`, "PLAN_LIMIT");
  }
  const parsed = normalizeSchedule(input);
  const nextRun = computeNextRun(parsed.scheduleKind, parsed.spec, parsed.timezone, now);
  const nowSql = toSqlUtc(now);
  const nextSql = toSqlUtc(nextRun);

  const id = await db.tx(async t => {
    await t.run("UPDATE users SET id=id WHERE id=?", user.id);
    if (limit !== null) {
      const r = await t.get("SELECT COUNT(*) AS c FROM scheduled_tasks WHERE user_id=? AND status='active'", user.id);
      if (Number(r?.c || 0) >= limit) {
        throw httpError(403, `Your ${plan.label} plan allows up to ${limit} active scheduled task${limit === 1 ? "" : "s"}. Pause or delete one to add another.`, "TASK_LIMIT");
      }
    }
    return t.insert(
      `INSERT INTO scheduled_tasks(user_id, title, prompt, mode, schedule_kind, schedule_spec, schedule_text, timezone, status, next_run_at, created_at, updated_at)
       VALUES(?,?,?,?,?,?,?,?,'active',?,?,?)`,
      user.id, parsed.title, parsed.prompt, parsed.mode, parsed.scheduleKind, JSON.stringify(parsed.spec), parsed.scheduleText, parsed.timezone, nextSql, nowSql, nowSql
    );
  });
  return get(user.id, id);
}

async function pause(userId, taskId, reason = null) {
  const row = await db.get("SELECT id FROM scheduled_tasks WHERE id=? AND user_id=?", taskId, userId);
  if (!row) throw httpError(404, "Scheduled task not found.");
  await db.run("UPDATE scheduled_tasks SET status='paused', pause_reason=?, next_run_at=NULL, updated_at=? WHERE id=? AND user_id=?",
    reason ? clip(reason, 240) : null, toSqlUtc(), taskId, userId);
  return get(userId, taskId);
}

async function resume(user, taskId, { now = new Date() } = {}) {
  const row = await db.get("SELECT * FROM scheduled_tasks WHERE id=? AND user_id=?", taskId, user.id);
  if (!row) throw httpError(404, "Scheduled task not found.");
  const plan = await credits.planOf(user.id);
  const limit = maxActiveFor(user, plan);
  if (limit === 0) throw httpError(403, `Scheduled tasks aren't included on your plan. Premium gets ${PLAN_LIMITS.premium} active tasks and Max gets ${PLAN_LIMITS.max}.`, "PLAN_LIMIT");

  let spec = {};
  try { spec = JSON.parse(row.schedule_spec || "{}"); } catch {}
  const nextSql = toSqlUtc(computeNextRun(row.schedule_kind, spec, row.timezone || "UTC", now));
  const nowSql = toSqlUtc(now);

  await db.tx(async t => {
    await t.run("UPDATE users SET id=id WHERE id=?", user.id);
    if (limit !== null && row.status !== "active") {
      const r = await t.get("SELECT COUNT(*) AS c FROM scheduled_tasks WHERE user_id=? AND status='active'", user.id);
      if (Number(r?.c || 0) >= limit) {
        throw httpError(403, `Your ${plan.label} plan allows up to ${limit} active scheduled task${limit === 1 ? "" : "s"}. Pause or delete one first.`, "TASK_LIMIT");
      }
    }
    await t.run(
      "UPDATE scheduled_tasks SET status='active', pause_reason=NULL, consecutive_failures=0, next_run_at=?, updated_at=? WHERE id=? AND user_id=?",
      nextSql, nowSql, taskId, user.id
    );
  });
  return get(user.id, taskId);
}

async function remove(userId, taskId) {
  const row = await db.get("SELECT id FROM scheduled_tasks WHERE id=? AND user_id=?", taskId, userId);
  if (!row) return false;
  await db.tx(async t => {
    await t.run("DELETE FROM scheduled_task_runs WHERE task_id=? AND user_id=?", taskId, userId);
    await t.run("DELETE FROM scheduled_tasks WHERE id=? AND user_id=?", taskId, userId);
  });
  return true;
}

async function runs(userId, taskId, limit = 20) {
  const row = await db.get("SELECT id FROM scheduled_tasks WHERE id=? AND user_id=?", taskId, userId);
  if (!row) throw httpError(404, "Scheduled task not found.");
  const rows = await db.all(
    "SELECT * FROM scheduled_task_runs WHERE task_id=? AND user_id=? ORDER BY id DESC LIMIT ?",
    taskId, userId, Math.min(Math.max(Number(limit) || 20, 1), 50)
  );
  return rows.map(serializeRun);
}

// ---- Locking and crash recovery ----
const inProcessLocks = new Set();

async function claimLock(taskId, { now = new Date(), staleMs = LOCK_TTL_MS } = {}) {
  if (inProcessLocks.has(taskId)) return null;
  const token = `${INSTANCE_ID}:${crypto.randomBytes(6).toString("hex")}`;
  const nowSql = toSqlUtc(now);
  const staleSql = toSqlUtc(new Date(now.getTime() - staleMs));
  inProcessLocks.add(taskId);
  try {
    const changed = await db.run(
      "UPDATE scheduled_tasks SET locked_at=?, lock_owner=? WHERE id=? AND (locked_at IS NULL OR locked_at < ?)",
      nowSql, token, taskId, staleSql
    );
    if (!changed) { inProcessLocks.delete(taskId); return null; }
    // Any leftover "running" rows from a crashed process are marked interrupted.
    await db.run(
      "UPDATE scheduled_task_runs SET status='failed', error=?, finished_at=? WHERE task_id=? AND status='running'",
      "Interrupted by server restart", nowSql, taskId
    ).catch(() => {});
    return token;
  } catch (e) {
    inProcessLocks.delete(taskId);
    throw e;
  }
}

async function releaseLock(taskId, token) {
  try {
    await db.run("UPDATE scheduled_tasks SET locked_at=NULL, lock_owner=NULL WHERE id=? AND lock_owner=?", taskId, token);
  } finally {
    inProcessLocks.delete(taskId);
  }
}

// Called on server startup: clears locks left behind by a previous process (or older than staleMs).
async function recoverInterruptedRuns({ allFromOtherInstances = true, staleMs = LOCK_TTL_MS, now = new Date() } = {}) {
  const nowSql = toSqlUtc(now);
  const staleSql = toSqlUtc(new Date(now.getTime() - staleMs));
  let cleared = 0;
  if (allFromOtherInstances) {
    cleared = await db.run(
      "UPDATE scheduled_tasks SET locked_at=NULL, lock_owner=NULL WHERE locked_at IS NOT NULL AND (lock_owner IS NULL OR lock_owner NOT LIKE ?)",
      `${INSTANCE_ID}:%`
    );
    await db.run(
      "UPDATE scheduled_task_runs SET status='failed', error=?, finished_at=? WHERE status='running' AND task_id NOT IN (SELECT id FROM scheduled_tasks WHERE locked_at IS NOT NULL)",
      "Interrupted by server restart", nowSql
    );
  } else {
    cleared = await db.run("UPDATE scheduled_tasks SET locked_at=NULL, lock_owner=NULL WHERE locked_at IS NOT NULL AND locked_at < ?", staleSql);
    await db.run(
      "UPDATE scheduled_task_runs SET status='failed', error=?, finished_at=? WHERE status='running' AND started_at < ?",
      "Timed out / server restarted", nowSql, staleSql
    );
  }
  return cleared;
}

// ---- Running a task ----
async function notifyUser(userId, { title, body, url, tag }) {
  try {
    await notifications.send(userId, { kind: "sam", title, body, data: { url }, push: false });
  } catch {}
  try {
    await push.toUser(userId, "sam", { title, body: clip(body, 180), url, tag });
  } catch {}
}

// executor({ user, task }) → { conversationId, answer, model, creditsCharged }
async function runTask(taskId, { trigger = "schedule", executor, now = new Date(), staleMs = LOCK_TTL_MS } = {}) {
  if (typeof executor !== "function") throw new Error("Scheduled task executor is required.");
  const token = await claimLock(taskId, { now, staleMs });
  if (!token) return { skipped: true, reason: "already_running" };

  let runId = null;
  try {
    const task = await db.get("SELECT * FROM scheduled_tasks WHERE id=?", taskId);
    if (!task) return { skipped: true, reason: "not_found" };
    if (trigger === "schedule" && task.status !== "active") return { skipped: true, reason: "not_active" };

    const nowSql = toSqlUtc(now);
    let spec = {};
    try { spec = JSON.parse(task.schedule_spec || "{}"); } catch {}

    const user = await db.get("SELECT * FROM users WHERE id=?", task.user_id);
    if (!user || user.disabled) {
      await db.run("UPDATE scheduled_tasks SET status='paused', pause_reason=?, next_run_at=NULL, updated_at=? WHERE id=?",
        "Account is inactive.", nowSql, taskId);
      return { skipped: true, reason: "user_inactive" };
    }

    const plan = await credits.planOf(user.id);
    const limit = maxActiveFor(user, plan);
    if (limit === 0) {
      const reason = "Paused: scheduled tasks aren't included on the Free plan.";
      await db.run("UPDATE scheduled_tasks SET status='paused', pause_reason=?, next_run_at=NULL, updated_at=? WHERE id=?",
        reason, nowSql, taskId);
      await notifyUser(user.id, { title: `⏸ ${task.title}`, body: reason, url: "/?tab=command", tag: `schedule-pause-${task.id}` });
      return { ok: false, paused: true, error: reason };
    }

    runId = await db.insert(
      "INSERT INTO scheduled_task_runs(task_id, user_id, trigger_kind, status, started_at) VALUES(?,?,?,'running',?)",
      task.id, user.id, trigger, nowSql
    );

    const res = await executor({ user, task: serializeTask(task), trigger });
    const doneSql = toSqlUtc(now instanceof Date && trigger === "test" ? now : new Date());
    const summary = clip(res?.answer || "", 260) || "Completed.";
    const nextSql = task.status === "active"
      ? toSqlUtc(computeNextRun(task.schedule_kind, spec, task.timezone || "UTC", now))
      : null;

    await db.run(
      "UPDATE scheduled_task_runs SET status='ok', conversation_id=?, model=?, credits_charged=?, summary=?, finished_at=? WHERE id=?",
      res?.conversationId || null, res?.model || null, Number(res?.creditsCharged || 0), summary, doneSql, runId
    );
    await db.run(
      `UPDATE scheduled_tasks SET consecutive_failures=0, last_run_at=?, last_status='ok', last_error=NULL, last_summary=?, last_conversation_id=?,
       next_run_at=?, updated_at=? WHERE id=?`,
      doneSql, summary, res?.conversationId || null, nextSql, doneSql, task.id
    );

    const openUrl = res?.conversationId ? `/?chat=${res.conversationId}` : "/?tab=command";
    await notifyUser(user.id, {
      title: `${task.title}`,
      body: summary,
      url: openUrl,
      tag: `schedule-${task.id}`
    });

    return { ok: true, runId, conversationId: res?.conversationId || null, model: res?.model || null, creditsCharged: Number(res?.creditsCharged || 0), summary };
  } catch (err) {
    const errMsg = clip(err?.message || "Scheduled task failed.", 240);
    const doneSql = toSqlUtc();
    const task = await db.get("SELECT * FROM scheduled_tasks WHERE id=?", taskId);
    if (runId) {
      await db.run("UPDATE scheduled_task_runs SET status='failed', error=?, finished_at=? WHERE id=?", errMsg, doneSql, runId).catch(() => {});
    }
    if (task) {
      const fails = Number(task.consecutive_failures || 0) + 1;
      const shouldPause = fails >= MAX_CONSECUTIVE_FAILURES;
      let spec = {};
      try { spec = JSON.parse(task.schedule_spec || "{}"); } catch {}
      const nextSql = !shouldPause && task.status === "active"
        ? toSqlUtc(computeNextRun(task.schedule_kind, spec, task.timezone || "UTC", now))
        : null;
      const pauseReason = shouldPause ? `Paused after ${MAX_CONSECUTIVE_FAILURES} failures in a row: ${errMsg}` : task.pause_reason;
      const nextStatus = shouldPause ? "paused" : task.status;
      await db.run(
        `UPDATE scheduled_tasks SET consecutive_failures=?, last_run_at=?, last_status='failed', last_error=?,
         status=?, pause_reason=?, next_run_at=?, updated_at=? WHERE id=?`,
        fails, doneSql, errMsg, nextStatus, pauseReason, nextSql, doneSql, task.id
      );
      if (shouldPause) {
        await notifyUser(task.user_id, {
          title: `⏸ Scheduled task paused: ${task.title}`,
          body: `Failed ${MAX_CONSECUTIVE_FAILURES} times in a row (${errMsg}). Resume it in Command Centre when ready.`,
          url: "/?tab=command",
          tag: `schedule-pause-${task.id}`
        });
      }
      return { ok: false, runId, error: errMsg, consecutiveFailures: fails, paused: shouldPause };
    }
    return { ok: false, runId, error: errMsg };
  } finally {
    await releaseLock(taskId, token);
  }
}

async function tick({ executor, now = new Date(), limit = 10, staleMs = LOCK_TTL_MS } = {}) {
  const nowSql = toSqlUtc(now);
  const staleSql = toSqlUtc(new Date(now.getTime() - staleMs));
  const due = await db.all(
    `SELECT id FROM scheduled_tasks
     WHERE status='active' AND next_run_at IS NOT NULL AND next_run_at <= ?
       AND (locked_at IS NULL OR locked_at < ?)
     ORDER BY next_run_at ASC LIMIT ?`,
    nowSql, staleSql, Math.min(Math.max(Number(limit) || 10, 1), 50)
  );
  const results = [];
  for (const row of due) {
    results.push({ taskId: row.id, ...(await runTask(row.id, { trigger: "schedule", executor, now, staleMs })) });
  }
  return results;
}

// When the next active task is due (UTC, as stored), or null. Lets the scheduler wait without asking every minute.
async function nextDue() {
  return (await db.get("SELECT MIN(next_run_at) AS n FROM scheduled_tasks WHERE status='active' AND next_run_at IS NOT NULL"))?.n || null;
}

module.exports = {
  nextDue,
  PLAN_LIMITS, MIN_INTERVAL_HOURS, MAX_INTERVAL_HOURS, MAX_CONSECUTIVE_FAILURES, LOCK_TTL_MS, MODES, INSTANCE_ID,
  isValidTimezone, normalizeTimezone, localParts, zonedWallClockToUtc, toSqlUtc, fromSqlUtc, toIsoUtc,
  parseNaturalSchedule, normalizeSchedule, formatScheduleText, computeNextRun,
  maxActiveFor, quota, list, get, create, pause, resume, remove, runs,
  claimLock, releaseLock, recoverInterruptedRuns, runTask, tick
};
