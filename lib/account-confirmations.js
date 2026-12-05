// Confirmation codes, security alerts, and action receipts for connected accounts & external AI actions.
//
// Delivers like a modern consumer AI platform:
// - Step-up 6-digit verification codes (15-min expiry, 5-attempt lockout, SHA-256 salted hash in email_tokens)
//   sent simultaneously to the member's confirmed Email (when SMTP/Resend is configured) AND their in-app
//   "🔒 Sam Confirmations" Messages inbox + 🔔 Notification Bell (+ Web Push if enabled).
// - Real security alerts whenever an external account or custom app is signed into or disconnected.
// - Real confirmation receipts whenever Sam executes an approved external action (sending email, adding events,
//   opening issues, posting messages, or triggering webhooks/MCP tools).
// - Never fakes email delivery: honestly reports { emailed, messaged, notified }.
const crypto = require("crypto");
const { db } = require("./db");
const mailer = require("./mailer");
const notifications = require("./notifications");
const messages = require("./messages");

const CODE_MINUTES = 15;
const CODE_TRIES = 5;
const httpError = (status, message, code) => Object.assign(new Error(message), { status, code });
const sha = s => crypto.createHash("sha256").update(String(s)).digest("hex");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const maskEmail = e => String(e || "").replace(/^(.).*?(@.*)$/, "$1•••$2");

let mailSendOverride = null;
function _setMailerSend(fn) { mailSendOverride = fn; }
function canSendMail() { return mailSendOverride ? true : mailer.configured(); }
async function sendMail(msg) {
  if (mailSendOverride) return mailSendOverride(msg);
  return mailer.send(msg);
}

function cleanPurpose(purpose) {
  const p = String(purpose || "connect").trim().toLowerCase().replace(/[^a-z0-9:_-]/g, "").slice(0, 64);
  return p || "connect";
}

function codeKind(purpose) {
  return `acct_confirm:${cleanPurpose(purpose)}`;
}

function hashCode(kind, userId, code) {
  return sha(`ezer-acct-confirm:${kind}:${userId}:${code}`);
}

async function getMemberEmail(userId) {
  const u = await db.get("SELECT id, username, email, email_verified_at FROM users WHERE id=?", Number(userId) || 0);
  if (!u) return null;
  return {
    id: u.id,
    username: u.username || "there",
    email: u.email || null,
    verified: !!u.email_verified_at
  };
}

function formatEmailHtml(title, lines, code = null) {
  const codeBlock = code
    ? `<div style="font-size:32px;letter-spacing:8px;font-weight:700;background:#f1f5f9;color:#0f172a;border-radius:12px;padding:14px;text-align:center;margin:16px 0">${esc(code)}</div>
       <p style="color:#64748b;font-size:13px;text-align:center;margin:0 0 14px">This confirmation code expires in ${CODE_MINUTES} minutes.</p>`
    : "";
  return `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;max-width:520px;margin:auto;color:#0f172a;line-height:1.55">
    <h2 style="margin:0 0 12px;font-size:20px">${esc(title)}</h2>
    ${lines.map(l => `<p style="margin:0 0 10px">${esc(l)}</p>`).join("")}
    ${codeBlock}
    <p style="color:#64748b;font-size:13px;margin-top:16px">You can review or disconnect linked apps any time in Ezer → Marketplace → Your accounts &amp; apps.</p>
    <p style="color:#64748b;font-size:13px;margin:6px 0 0">— Sam &amp; Ezer Security</p>
  </div>`;
}

// Deliver a security / confirmation message across Email (when available), Sam Confirmations DM, and Bell + Push.
async function deliver(userId, { title, summary, lines = [], emailSubject = null, code = null, url = "/?tab=market", emailOnlyIfVerified = true }) {
  const uid = Number(userId);
  if (!uid) return { emailed: false, emailHint: null, messaged: false, notified: false };
  const member = await getMemberEmail(uid);
  if (!member) return { emailed: false, emailHint: null, messaged: false, notified: false };

  let emailed = false;
  let emailHint = null;
  const eligibleEmail = member.email && (!emailOnlyIfVerified || member.verified);
  if (eligibleEmail && canSendMail()) {
    try {
      const fullLines = [`Hi ${member.username},`, ...lines];
      const text = [
        ...fullLines,
        ...(code ? [`Your confirmation code: ${code} (expires in ${CODE_MINUTES} minutes)`] : []),
        "Manage connected apps in Ezer → Marketplace."
      ].join("\n\n");
      await sendMail({
        to: member.email,
        subject: emailSubject || title,
        text,
        html: formatEmailHtml(title, fullLines, code)
      });
      emailed = true;
      emailHint = maskEmail(member.email);
    } catch {
      emailed = false;
    }
  }

  const dmBody = code
    ? `🔐 **${title}**\n${summary || lines.join(" ")}\n\nConfirmation code: **${code}** _(expires in ${CODE_MINUTES} minutes)_`
    : `${title}\n${summary || lines.join("\n")}`;

  let messaged = false;
  let threadId = null;
  try {
    const dm = await messages.sendSecurityMessage(uid, dmBody);
    messaged = !!dm;
    threadId = dm?.threadId || null;
  } catch {}

  let notified = false;
  try {
    await notifications.send(uid, {
      kind: "sam",
      title,
      body: code ? `${summary || lines[0] || ""} · Code: ${code} (${CODE_MINUTES}m)`.trim() : (summary || lines.join(" ")),
      data: { url, ...(threadId ? { threadId } : {}) },
      push: true
    });
    notified = true;
  } catch {}

  return { emailed, emailHint, messaged, notified, threadId };
}

// Issue and send a 6-digit confirmation code for connecting an account or confirming an external action.
async function requestCode(userId, { purpose = "connect", label = "account connection", detail = "" } = {}) {
  const uid = Number(userId);
  if (!uid) throw httpError(401, "Log in to Ezer first.");
  const member = await getMemberEmail(uid);
  if (!member) throw httpError(404, "Account not found.");

  const kind = codeKind(purpose);
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, "0");
  const targetEmail = member.email || `${member.username}@ezer.local`;

  await db.tx(async t => {
    await t.run("UPDATE email_tokens SET used_at=datetime('now') WHERE user_id=? AND kind=? AND used_at IS NULL", uid, kind);
    await t.insert(
      "INSERT INTO email_tokens(user_id, email, kind, token_hash, expires_at) VALUES(?,?,?,?,datetime('now',?))",
      uid, targetEmail, kind, `${hashCode(kind, uid, code)}:${crypto.randomBytes(4).toString("hex")}`, `+${CODE_MINUTES} minutes`
    );
  });

  const cleanLabel = String(label || "account").trim().slice(0, 100);
  const cleanDetail = String(detail || "").trim().slice(0, 240);
  const whatLine = cleanDetail
    ? `Enter this 6-digit code in Ezer to confirm: ${cleanLabel} (${cleanDetail}).`
    : `Enter this 6-digit code in Ezer to confirm: ${cleanLabel}.`;

  const delivery = await deliver(uid, {
    title: `Confirm ${cleanLabel}`,
    summary: whatLine,
    lines: [whatLine, "If you didn't request this, ignore this message and your account will stay untouched."],
    emailSubject: `${code} is your Ezer confirmation code (${cleanLabel})`,
    code,
    emailOnlyIfVerified: false
  });

  const channels = [];
  if (delivery.emailed && delivery.emailHint) channels.push(`email (${delivery.emailHint})`);
  if (delivery.messaged) channels.push("Ezer Messages (🔒 Sam Confirmations)");
  if (delivery.notified && !delivery.messaged) channels.push("Ezer Notifications (🔔)");

  return {
    ok: true,
    purpose: cleanPurpose(purpose),
    emailed: delivery.emailed,
    emailHint: delivery.emailHint,
    messaged: delivery.messaged,
    notified: delivery.notified,
    channels,
    expiresInMinutes: CODE_MINUTES
  };
}

// Verify and consume a 6-digit confirmation code. 5 wrong attempts invalidate the code.
async function verifyCode(userId, purpose, rawCode) {
  const uid = Number(userId);
  const code = String(rawCode || "").replace(/\D/g, "");
  if (code.length !== 6) throw httpError(400, "Enter the 6-digit confirmation code.", "CODE_FORMAT");
  const kind = codeKind(purpose);
  const row = await db.get(
    "SELECT id, token_hash FROM email_tokens WHERE user_id=? AND kind=? AND used_at IS NULL AND expires_at > datetime('now') ORDER BY id DESC LIMIT 1",
    uid, kind
  );
  if (!row) throw httpError(400, "That confirmation code expired or was already used. Send a new code.", "CODE_EXPIRED");
  if (String(row.token_hash).split(":")[0] !== hashCode(kind, uid, code)) {
    await db.run("UPDATE email_tokens SET attempts=COALESCE(attempts,0)+1 WHERE id=?", row.id);
    const n = Number((await db.get("SELECT attempts FROM email_tokens WHERE id=?", row.id))?.attempts || CODE_TRIES);
    if (n >= CODE_TRIES) await db.run("UPDATE email_tokens SET used_at=datetime('now') WHERE id=? AND used_at IS NULL", row.id);
    throw httpError(
      400,
      n >= CODE_TRIES ? "Too many wrong attempts. Request a new 6-digit code." : `Incorrect code (${CODE_TRIES - n} ${CODE_TRIES - n === 1 ? "try" : "tries"} left).`,
      "CODE_WRONG"
    );
  }
  const claimed = await db.run("UPDATE email_tokens SET used_at=datetime('now') WHERE id=? AND used_at IS NULL AND COALESCE(attempts,0)<?", row.id, CODE_TRIES);
  if (!claimed) throw httpError(400, "That confirmation code was already used. Send a new code.", "CODE_EXPIRED");
  return { ok: true, verified: true };
}

async function notifyConnected(userId, { providerName, icon = "🔐", label = "", method = "sign-in" } = {}) {
  const acct = label ? ` (${label})` : "";
  const summary = `Signed in & connected ${providerName}${acct} via ${method}. Sam will always ask you to confirm before sending or changing anything.`;
  return deliver(userId, {
    title: `${icon} Connected ${providerName}`,
    summary,
    lines: [
      `Your ${providerName} account${acct} is now linked to Ezer.`,
      "Sam never sends emails, posts messages, or edits files without your confirmation first.",
      "If you did not connect this account, open Ezer → Marketplace and press Disconnect right away."
    ],
    emailSubject: `Security confirmation: ${providerName} connected to your Ezer account`,
    url: "/?tab=market"
  });
}

async function notifyDisconnected(userId, { providerName, icon = "🔒" } = {}) {
  const summary = `${providerName} was disconnected from your Ezer account and its encrypted login was deleted immediately.`;
  return deliver(userId, {
    title: `${icon} Disconnected ${providerName}`,
    summary,
    lines: [summary],
    emailSubject: `${providerName} disconnected from your Ezer account`,
    url: "/?tab=market"
  });
}

async function notifyAction(userId, { providerName, icon = "✅", summary = "", url = null } = {}) {
  const cleanSummary = String(summary || "Action completed.").trim();
  return deliver(userId, {
    title: `${icon} Confirmed on ${providerName}`,
    summary: cleanSummary + (url ? ` (${url})` : ""),
    lines: [
      `Confirmed & completed via ${providerName}: ${cleanSummary}`,
      ...(url ? [`Link: ${url}`] : [])
    ],
    emailSubject: `Ezer confirmation receipt: ${providerName}`,
    url: url || "/?tab=market"
  });
}

module.exports = {
  CODE_MINUTES,
  requestCode,
  verifyCode,
  notifyConnected,
  notifyDisconnected,
  notifyAction,
  _setMailerSend
};
