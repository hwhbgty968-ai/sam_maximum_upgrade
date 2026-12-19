// Sign-up that only becomes an account once the emailed 6-digit code is entered.
// Until then nothing exists: no user row, no session, no chat. What the person typed (name, hashed password, age, email)
// waits here for 15 minutes in app_settings, keyed by the email address. Codes are single use, 5 wrong guesses kill them,
// and "send again" is limited so nobody can use it to flood an inbox.
const crypto = require("crypto");
const { db } = require("./db");
const mailer = require("./mailer");

const MINUTES = 15, TRIES = 5, COOLDOWN_S = 30, MAX_SENDS_PER_HOUR = 5;
const httpError = (status, message, code, extra) => Object.assign(new Error(message), { status, code, ...extra });
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const sha = s => crypto.createHash("sha256").update(s).digest("hex");
const GMAIL = /^(gmail|googlemail)\.com$/;

// The mailbox an address really lands in: Gmail ignores dots and "+tags", most others ignore "+tags".
// This is what makes "me+2@gmail.com" and "m.e@gmail.com" count as the same person's email.
function canonical(email) {
  const e = String(email || "").trim().toLowerCase(), at = e.lastIndexOf("@");
  if (at < 1) return e;
  let local = e.slice(0, at), domain = e.slice(at + 1);
  local = local.split("+")[0];
  if (GMAIL.test(domain)) { local = local.replace(/\./g, ""); domain = "gmail.com"; }
  return `${local}@${domain}`;
}
const key = email => `signup_pending:${canonical(email)}`;
const read = async email => { const row = await db.get("SELECT value FROM app_settings WHERE key=?", key(email)); if (!row) return null; try { return { raw: row.value, ...JSON.parse(row.value) }; } catch { return null; } };
const write = (email, v) => db.run("INSERT INTO app_settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", key(email), JSON.stringify(v));
const drop = email => db.run("DELETE FROM app_settings WHERE key=?", key(email));
const codeHash = (email, code) => sha(`ezer-signup:${canonical(email)}:${code}`);

async function sendCode(email, username, code) {
  const text = `Hi ${username},\n\nYour Ezer verification code is ${code}. Enter it in Ezer to finish creating your account. It expires in ${MINUTES} minutes.\n\nIf you didn't ask for this, you can ignore this email and no account will be made.\n\n— Ezer`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#111"><h2 style="margin:0 0 12px">Confirm your email for Ezer</h2><p>Hi ${esc(username)},</p><p>Enter this code in Ezer to finish creating your account.</p><p style="font-size:32px;letter-spacing:8px;font-weight:bold;background:#f1f5f9;border-radius:12px;padding:14px;text-align:center;margin:16px 0">${esc(code)}</p><p style="color:#666;font-size:13px;text-align:center">This code expires in ${MINUTES} minutes.</p><p style="color:#666;font-size:13px">If you didn't ask for this, ignore this email. No account will be made.</p></div>`;
  await mailer.send({ to: email, subject: `${code} is your Ezer verification code`, text, html });
}

// Rate limit for sending: one every 30s, five an hour, per address.
function checkSend(p, now) {
  if (p && now - (p.lastSent || 0) < COOLDOWN_S * 1000) {
    const wait = Math.ceil((COOLDOWN_S * 1000 - (now - p.lastSent)) / 1000);
    throw httpError(429, `Wait ${wait} second${wait === 1 ? "" : "s"} before asking for another email.`, "RESEND_WAIT", { retryAfter: wait });
  }
  const recent = (p?.sentAt || []).filter(t => now - t < 3600e3);
  if (recent.length >= MAX_SENDS_PER_HOUR) throw httpError(429, "Too many emails for this address. Try again in an hour.", "RESEND_LIMIT");
  return recent;
}

// data: { email (already cleaned), username, hash, age, ref, keepGuestChat }
async function start(data, now = Date.now()) {
  const prev = await read(data.email);
  const recent = checkSend(prev, now);
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, "0");
  const rec = { email: data.email, username: data.username, hash: data.hash, age: data.age, ref: data.ref || null, keepGuestChat: !!data.keepGuestChat,
    codeHash: codeHash(data.email, code), tries: 0, exp: now + MINUTES * 60e3, lastSent: now, sentAt: [...recent, now] };
  await write(data.email, rec);
  try { await sendCode(data.email, data.username, code); }
  catch (e) { await drop(data.email).catch(() => {}); throw httpError(502, "We couldn't send the email. Check the address and try again.", "MAIL_FAILED"); }
  return { email: data.email, expiresMinutes: MINUTES, resendIn: COOLDOWN_S };
}

// New code for a signup that's waiting. The earlier code stops working.
async function resend(email, now = Date.now()) {
  const p = await read(email);
  if (!p || p.exp < now) throw httpError(400, "That sign-up has expired. Fill the form in again to get a new code.", "CODE_EXPIRED");
  const recent = checkSend(p, now);
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, "0");
  const { raw, ...rest } = p;
  await write(email, { ...rest, codeHash: codeHash(p.email, code), tries: 0, exp: now + MINUTES * 60e3, lastSent: now, sentAt: [...recent, now] });
  try { await sendCode(p.email, p.username, code); }
  catch (e) { throw httpError(502, "We couldn't send the email. Try again in a moment.", "MAIL_FAILED"); }
  return { email: p.email, expiresMinutes: MINUTES, resendIn: COOLDOWN_S };
}

// Checks the code. Right: the waiting sign-up is handed back (and removed, so the code works once). Wrong: counts a try.
async function verify(email, code, now = Date.now()) {
  code = String(code || "").replace(/\D/g, "");
  if (code.length !== 6) throw httpError(400, "Enter the 6-digit code from the email.", "CODE_WRONG");
  const p = await read(email);
  if (!p || p.exp < now) throw httpError(400, "That code has expired. Ask for a new one.", "CODE_EXPIRED");
  if (p.codeHash !== codeHash(p.email, code)) {
    const tries = (p.tries || 0) + 1;
    if (tries >= TRIES) { await drop(email); throw httpError(400, "Too many wrong codes. Start sign-up again.", "CODE_EXPIRED"); }
    const { raw, ...rest } = p;
    await write(email, { ...rest, tries });
    throw httpError(400, `That code isn't right. ${TRIES - tries} ${TRIES - tries === 1 ? "try" : "tries"} left.`, "CODE_WRONG");
  }
  // Only one request can claim it, even if two arrive together.
  if (!(await db.run("DELETE FROM app_settings WHERE key=? AND value=?", key(email), p.raw))) throw httpError(400, "That code was already used.", "CODE_EXPIRED");
  return p;
}

module.exports = { MINUTES, TRIES, COOLDOWN_S, MAX_SENDS_PER_HOUR, canonical, start, resend, verify };
