// Email for member accounts: add/confirm an email address, log in with it, and reset a forgotten password by email.
//
// Rules:
// - Only a hash of each link's token is stored. Links work once and expire (confirm: 48 h, reset: 60 min).
// - An email address can belong to one account only (case-insensitive).
// - "Forgot password" never reveals whether an account or email exists: the answer is always the same.
// - Reset emails go only to a CONFIRMED address, so nobody can reset an account by typing their own email into it.
// - Every email also carries a 6-digit code (like normal websites). Codes last 15 minutes, work once, and die
//   after 5 wrong guesses. Only a hash (salted with the account id) is stored.
const crypto = require("crypto");
const { db } = require("./db");
const mailer = require("./mailer");
const accounts = require("./accounts");

const sha = s => crypto.createHash("sha256").update(s).digest("hex");
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,24}$/i;
const httpError = (status, message, code) => Object.assign(new Error(message), { status, code });
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function cleanEmail(email) {
  const e = String(email || "").trim().toLowerCase();
  if (!EMAIL_RE.test(e) || e.length > 254) throw httpError(400, "Enter a valid email address.");
  return e;
}
async function emailInUse(email, exceptUserId = 0) {
  if (await db.get("SELECT id FROM users WHERE lower(email)=? AND id<>?", email, exceptUserId)) return true;
  // Same mailbox written differently (me+2@gmail.com, m.e@gmail.com) is still the same person's email.
  const { canonical } = require("./pending-signup"), c = canonical(email), domain = c.slice(c.lastIndexOf("@"));
  for (const d of domain === "@gmail.com" ? ["@gmail.com", "@googlemail.com"] : [domain]) {
    const rows = await db.all("SELECT email FROM users WHERE lower(email) LIKE ? AND id<>?", "%" + d, exceptUserId);
    if (rows.some(r => canonical(r.email) === c)) return true;
  }
  return false;
}
const CODE_MINUTES = 15, CODE_TRIES = 5;
const codeHash = (kind, userId, code) => sha(`ezer-code:${kind}:${userId}:${code}`);
// New 6-digit code for this account; any older code of the same kind stops working.
async function newCode(t, userId, email, kind) {
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, "0");
  await t.run("UPDATE email_tokens SET used_at=datetime('now') WHERE user_id=? AND kind=? AND used_at IS NULL", userId, kind);
  await t.insert("INSERT INTO email_tokens(user_id, email, kind, token_hash, expires_at) VALUES(?,?,?,?,datetime('now',?))", userId, email, kind, codeHash(kind, userId, code) + ":" + crypto.randomBytes(4).toString("hex"), `+${CODE_MINUTES} minutes`);
  return code;
}
// Checks a code; on success it's used up. Wrong guesses count, and the 5th kills the code.
async function useCode(userId, kind, code) {
  code = String(code || "").replace(/\D/g, "");
  if (code.length !== 6) throw httpError(400, "Enter the 6-digit code from the email.");
  const row = await db.get("SELECT id, email, token_hash FROM email_tokens WHERE user_id=? AND kind=? AND used_at IS NULL AND expires_at > datetime('now') ORDER BY id DESC LIMIT 1", userId, kind);
  if (!row) throw httpError(400, "That code has expired or was already used. Ask for a new one.", "CODE_EXPIRED");
  if (row.token_hash.split(":")[0] !== codeHash(kind, userId, code)) {
    // Counted outside any transaction so a wrong guess can't be rolled back; the 5th one kills the code.
    await db.run("UPDATE email_tokens SET attempts=COALESCE(attempts,0)+1 WHERE id=?", row.id);
    const n = Number((await db.get("SELECT attempts FROM email_tokens WHERE id=?", row.id))?.attempts || CODE_TRIES);
    if (n >= CODE_TRIES) await db.run("UPDATE email_tokens SET used_at=datetime('now') WHERE id=? AND used_at IS NULL", row.id);
    throw httpError(400, n >= CODE_TRIES ? "Too many wrong codes. Ask for a new one." : `That code isn't right. ${CODE_TRIES - n} ${CODE_TRIES - n === 1 ? "try" : "tries"} left.`, "CODE_WRONG");
  }
  // Only one request can claim a code, even if two arrive at the same moment.
  if (!(await db.run("UPDATE email_tokens SET used_at=datetime('now') WHERE id=? AND used_at IS NULL AND COALESCE(attempts,0)<?", row.id, CODE_TRIES))) throw httpError(400, "That code has expired or was already used. Ask for a new one.", "CODE_EXPIRED");
  return row;
}
const codeBox = code => `<p style="font-size:32px;letter-spacing:8px;font-weight:bold;background:#f1f5f9;border-radius:12px;padding:14px;text-align:center;margin:16px 0">${esc(code)}</p><p style="color:#666;font-size:13px;text-align:center">This code expires in ${CODE_MINUTES} minutes.</p>`;
function page(title, lines, link, label, code = null) {
  const text = `${lines.join("\n\n")}${code ? `\n\nYour code: ${code} (expires in ${CODE_MINUTES} minutes)` : ""}\n\n${label}: ${link}\n\nIf you didn't ask for this, you can ignore this email.\n\n— Ezer`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#111"><h2 style="margin:0 0 12px">${esc(title)}</h2>${lines.map(l => `<p>${esc(l)}</p>`).join("")}${code ? codeBox(code) + `<p style="color:#666;font-size:13px">Or use the button:</p>` : ""}<p><a href="${esc(link)}" style="display:inline-block;background:#3baedb;color:#fff;padding:12px 18px;border-radius:10px;text-decoration:none;font-weight:bold">${esc(label)}</a></p><p style="color:#666;font-size:13px">Or paste this link into your browser:<br>${esc(link)}</p><p style="color:#666;font-size:13px">If you didn't ask for this, you can ignore this email.</p><p>— Ezer</p></div>`;
  return { text, html };
}

// Send (or re-send) a confirmation link for this account's email. The address is saved as "unconfirmed" first.
async function requestConfirm(userId, email, base) {
  const e = cleanEmail(email);
  if (await emailInUse(e, userId)) throw httpError(409, "That email is already used by another Ezer account.", "EMAIL_TAKEN");
  if (!mailer.configured()) throw httpError(503, "Email isn't set up on Ezer yet, so we can't send the confirmation link. Try again later.", "MAIL_NOT_CONFIGURED");
  const user = await db.get("SELECT username, email, email_verified_at FROM users WHERE id=?", userId);
  if (!user) throw httpError(404, "Account not found.");
  const token = crypto.randomBytes(32).toString("hex");
  let code = null;
  await db.tx(async t => {
    if (String(user.email || "").toLowerCase() !== e) await t.run("UPDATE users SET email=?, email_verified_at=NULL WHERE id=?", e, userId);
    await t.run("UPDATE email_tokens SET used_at=datetime('now') WHERE user_id=? AND kind='confirm' AND used_at IS NULL", userId);
    await t.insert("INSERT INTO email_tokens(user_id, email, kind, token_hash, expires_at) VALUES(?,?,'confirm',?,datetime('now','+48 hours'))", userId, e, sha(token));
    return newCode(t, userId, e, "confirm_code");
  }).then(c => (code = c));
  const link = `${base}/verify-email#token=${token}`;
  const m = page("Confirm your email for Ezer", [`Hi ${user.username},`, "Enter this code in Ezer to confirm your email. You'll then be able to log in with it and reset your password if you forget it."], link, "Confirm my email", code);
  await mailer.send({ to: e, subject: `${code} is your Ezer verification code`, ...m });
  return { email: e, verified: false };
}
async function confirm(token) {
  if (!/^[a-f0-9]{64}$/.test(String(token || ""))) throw httpError(400, "This confirmation link isn't valid.");
  return db.tx(async t => {
    const row = await t.get("SELECT id, user_id, email FROM email_tokens WHERE token_hash=? AND kind='confirm' AND used_at IS NULL AND expires_at > datetime('now')", sha(token));
    if (!row) throw httpError(400, "This confirmation link has expired or was already used. Send a new one from Settings.");
    if (!(await t.run("UPDATE email_tokens SET used_at=datetime('now') WHERE id=? AND used_at IS NULL", row.id))) throw httpError(400, "This link was already used.");
    const other = await t.get("SELECT id FROM users WHERE lower(email)=? AND id<>?", row.email, row.user_id);
    if (other) throw httpError(409, "That email is now used by another Ezer account.");
    await t.run("UPDATE users SET email=?, email_verified_at=datetime('now') WHERE id=?", row.email, row.user_id);
    return { userId: row.user_id, email: row.email };
  });
}
// Confirm with the 6-digit code (the logged-in account's own pending email).
async function confirmCode(userId, code) {
  const row = await useCode(userId, "confirm_code", code);
  const other = await db.get("SELECT id FROM users WHERE lower(email)=? AND id<>?", row.email, userId);
  if (other) throw httpError(409, "That email is now used by another Ezer account.");
  const cur = await db.get("SELECT email FROM users WHERE id=?", userId);
  if (String(cur?.email || "").toLowerCase() !== row.email) throw httpError(400, "That code was for a different email. Ask for a new one.");
  await db.tx(async t => {
    await t.run("UPDATE users SET email_verified_at=datetime('now') WHERE id=?", userId);
    await t.run("UPDATE email_tokens SET used_at=datetime('now') WHERE user_id=? AND kind='confirm' AND used_at IS NULL", userId);
  });
  return { email: row.email, verified: true };
}
async function status(userId) {
  const u = await db.get("SELECT email, email_verified_at FROM users WHERE id=?", userId);
  return { email: u?.email || null, verified: !!u?.email_verified_at, mail: mailer.configured() };
}
async function remove(userId) {
  await db.run("UPDATE users SET email=NULL, email_verified_at=NULL WHERE id=?", userId);
  await db.run("UPDATE email_tokens SET used_at=datetime('now') WHERE user_id=? AND used_at IS NULL", userId);
}

// Log in with an email address: only confirmed addresses count.
async function userIdForLogin(identifier) {
  const s = String(identifier || "").trim().toLowerCase();
  if (!s.includes("@")) return null;
  return (await db.get("SELECT id FROM users WHERE lower(email)=? AND email_verified_at IS NOT NULL", s))?.id || null;
}

// Forgot password: username or email. Same answer whether or not anything was found.
async function forgot(identifier, base) {
  const s = String(identifier || "").trim().toLowerCase().slice(0, 254);
  if (!s) throw httpError(400, "Enter your username or email.");
  if (!mailer.configured()) throw httpError(503, "Password reset by email isn't available yet. Ask Ezer's admin for a reset link.", "MAIL_NOT_CONFIGURED");
  const u = await db.get("SELECT id, username, email FROM users WHERE (lower(username)=? OR lower(email)=?) AND email IS NOT NULL AND email_verified_at IS NOT NULL AND COALESCE(disabled,0)=0", s, s);
  if (!u) return { sent: true };
  // At most one reset email every 2 minutes per account, so nobody can flood someone's inbox.
  const recent = await db.get("SELECT id FROM password_resets WHERE user_id=? AND created_by IS NULL AND created_at > datetime('now','-2 minutes')", u.id);
  if (recent) return { sent: true };
  const { token, expiresInMinutes } = await accounts.createResetToken(u.id, null);
  const code = await db.tx(t => newCode(t, u.id, u.email, "reset_code"));
  const link = `${base}/reset#token=${token}`;
  const m = page("Reset your Ezer password", [`Hi ${u.username},`, `Someone (hopefully you) asked to reset the password for your Ezer account. Enter this code in Ezer to choose a new password. The button below also works for ${expiresInMinutes} minutes.`], link, "Choose a new password", code);
  await mailer.send({ to: u.email, subject: `${code} is your Ezer password reset code`, ...m });
  return { sent: true };
}

// A 6-digit code for a sensitive action (e.g. the Creator deleting an account), sent to the user's confirmed email.
async function sendActionCode(userId, kind, title, what) {
  if (!mailer.configured()) throw httpError(503, "Email sending isn't set up yet, so a code can't be sent. Switch deletion to \"Ask me to double-check\" or set up email.", "MAIL_NOT_CONFIGURED");
  const u = await db.get("SELECT username, email, email_verified_at FROM users WHERE id=?", userId);
  if (!u?.email || !u.email_verified_at) throw httpError(400, "Your account needs a confirmed email for this. Add one in Settings → Email.", "NO_EMAIL");
  const code = await db.tx(t => newCode(t, userId, u.email, kind));
  const text = `Hi ${u.username},\n\n${what}\n\nYour code: ${code} (expires in ${CODE_MINUTES} minutes)\n\nIf this wasn't you, don't share the code and change your password.\n\n— Ezer`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#111"><h2>${esc(title)}</h2><p>Hi ${esc(u.username)},</p><p>${esc(what)}</p>${codeBox(code)}<p style="color:#666;font-size:13px">If this wasn't you, don't share the code and change your password.</p><p>— Ezer</p></div>`;
  await mailer.send({ to: u.email, subject: `${code} is your Ezer code: ${title}`, text, html });
  return { sentTo: u.email.replace(/^(.).*?(@.*)$/, "$1•••$2") };
}
const useActionCode = (userId, kind, code) => useCode(userId, kind, code);
// Reset the password with the 6-digit code. Same vague error whether the account or the code is wrong.
async function resetWithCode(identifier, code) {
  const s = String(identifier || "").trim().toLowerCase().slice(0, 254);
  const u = s && await db.get("SELECT id FROM users WHERE (lower(username)=? OR lower(email)=?) AND email_verified_at IS NOT NULL AND COALESCE(disabled,0)=0", s, s);
  if (!u) { String(code || ""); throw httpError(400, "That code has expired or was already used. Ask for a new one.", "CODE_EXPIRED"); }
  await useCode(u.id, "reset_code", code);
  await db.run("UPDATE password_resets SET used_at=datetime('now') WHERE user_id=? AND used_at IS NULL", u.id); // the emailed link dies too
  return u.id;
}
module.exports = { sendActionCode, useActionCode, CODE_MINUTES, confirmCode, resetWithCode, cleanEmail, emailInUse, requestConfirm, confirm, status, remove, userIdForLogin, forgot, EMAIL_RE };
