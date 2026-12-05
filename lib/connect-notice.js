// Confirmation after an account is connected or disconnected: a note in the member's bell (and devices), and an
// email to their confirmed address. Never contains keys or tokens, and never gets in the way of the action itself.
const { db } = require("./db");
const mailer = require("./mailer");
const notifications = require("./notifications");

const EMAILS_PER_HOUR = 6; // per member, so connect/disconnect loops can't flood an inbox
const sent = new Map();
function mayEmail(userId, now = Date.now()) {
  const recent = (sent.get(userId) || []).filter(t => now - t < 3600000);
  if (recent.length >= EMAILS_PER_HOUR) return false;
  sent.set(userId, [...recent, now]);
  return true;
}
const clean = (s, n = 120) => String(s || "").replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

async function account(userId, { event, name, label = "", base = "https://ezer.uk" }) {
  const out = { notified: false, emailed: false };
  try {
    const on = event === "connected", service = clean(name, 80) || "An account", who = clean(label);
    const title = `${service} ${on ? "connected" : "disconnected"}`;
    const what = on ? `${service} was connected to your Ezer account${who && who !== service ? ` as ${who}` : ""}.` : `${service} was disconnected from your Ezer account and its saved login was deleted.`;
    const warn = "If this wasn't you, open Marketplace and disconnect it, then change your Ezer password.";
    try { await notifications.send(userId, { kind: "sam", title, body: `${what} ${warn}`, data: { url: "/?tab=market" } }); out.notified = true; } catch {}
    if (!mailer.configured()) return out;
    const u = await db.get("SELECT username, email, email_verified_at FROM users WHERE id=?", userId);
    if (!u?.email || !u.email_verified_at || !mayEmail(userId)) return out;
    const link = `${String(base).replace(/\/+$/, "")}/?tab=market`;
    const lines = [`Hi ${u.username},`, what, warn];
    await mailer.send({
      to: u.email, subject: `Ezer: ${title}`,
      text: `${lines.join("\n\n")}\n\nManage connected accounts: ${link}\n\n— Ezer`,
      html: `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#111"><h2>${esc(title)}</h2>${lines.map(l => `<p>${esc(l)}</p>`).join("")}<p><a href="${esc(link)}">Manage connected accounts</a></p></div>`
    });
    out.emailed = true;
  } catch {}
  return out;
}
module.exports = { account, mayEmail, EMAILS_PER_HOUR };
