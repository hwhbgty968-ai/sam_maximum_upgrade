// Email for member accounts: add/confirm an email address, log in with it, and reset a forgotten password by email.
//
// Rules:
// - Only a hash of each link's token is stored. Links work once and expire (confirm: 48 h, reset: 60 min).
// - An email address can belong to one account only (case-insensitive).
// - "Forgot password" never reveals whether an account or email exists: the answer is always the same.
// - Reset emails go only to a CONFIRMED address, so nobody can reset an account by typing their own email into it.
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
  return !!(await db.get("SELECT id FROM users WHERE lower(email)=? AND id<>?", email, exceptUserId));
}
function page(title, lines, link, label) {
  const text = `${lines.join("\n\n")}\n\n${label}: ${link}\n\nIf you didn't ask for this, you can ignore this email.\n\n— Ezer`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#111"><h2 style="margin:0 0 12px">${esc(title)}</h2>${lines.map(l => `<p>${esc(l)}</p>`).join("")}<p><a href="${esc(link)}" style="display:inline-block;background:#3baedb;color:#fff;padding:12px 18px;border-radius:10px;text-decoration:none;font-weight:bold">${esc(label)}</a></p><p style="color:#666;font-size:13px">Or paste this link into your browser:<br>${esc(link)}</p><p style="color:#666;font-size:13px">If you didn't ask for this, you can ignore this email.</p><p>— Ezer</p></div>`;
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
  await db.tx(async t => {
    if (String(user.email || "").toLowerCase() !== e) await t.run("UPDATE users SET email=?, email_verified_at=NULL WHERE id=?", e, userId);
    await t.run("UPDATE email_tokens SET used_at=datetime('now') WHERE user_id=? AND kind='confirm' AND used_at IS NULL", userId);
    await t.insert("INSERT INTO email_tokens(user_id, email, kind, token_hash, expires_at) VALUES(?,?,'confirm',?,datetime('now','+48 hours'))", userId, e, sha(token));
  });
  const link = `${base}/verify-email#token=${token}`;
  const m = page("Confirm your email for Ezer", [`Hi ${user.username},`, "Please confirm this is your email address. You'll be able to log in with it and reset your password if you forget it."], link, "Confirm my email");
  await mailer.send({ to: e, subject: "Confirm your email for Ezer", ...m });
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
  const link = `${base}/reset#token=${token}`;
  const m = page("Reset your Ezer password", [`Hi ${u.username},`, `Someone (hopefully you) asked to reset the password for your Ezer account. The link works once and expires in ${expiresInMinutes} minutes.`], link, "Choose a new password");
  await mailer.send({ to: u.email, subject: "Reset your Ezer password", ...m });
  return { sent: true };
}

module.exports = { cleanEmail, emailInUse, requestConfirm, confirm, status, remove, userIdForLogin, forgot, EMAIL_RE };
