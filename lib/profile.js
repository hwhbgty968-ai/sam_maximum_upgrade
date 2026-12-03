// Two names per person:
//  - Name (display_name): what Sam calls you in your own chats. Free text, not unique, optional.
//  - Username (@handle): unique, what other people see in shared spaces (friends, messages, groups, community).
//    In shared spaces the username always comes first; the name is only a small extra line.
// Changing the username needs the account password, is limited to once every 7 days, and keeps the person's
// friends, chats and data (everything is tied to the account id, not the name).
const bcrypt = require("bcryptjs");
const { db } = require("./db");
const roles = require("./roles");
const COOLDOWN_DAYS = 7;
const bad = (status, message, extra = {}) => Object.assign(new Error(message), { status, ...extra });

function cleanName(input) {
  const n = String(input ?? "").replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim();
  if (n.length > 40) throw bad(400, "Keep your name to 40 characters or fewer.");
  if (/https?:\/\/|www\./i.test(n)) throw bad(400, "A name can't contain a web link.");
  if (/^@/.test(n)) throw bad(400, "Don't start your name with @. That's for usernames.");
  return n; // "" clears it
}
async function get(userId) {
  const u = await db.get("SELECT username, display_name, username_changed_at FROM users WHERE id=?", userId);
  if (!u) return null;
  const last = u.username_changed_at ? new Date(String(u.username_changed_at).replace(" ", "T") + (/[zZ]|[+-]\d\d:?\d\d$/.test(u.username_changed_at) ? "" : "Z")) : null;
  const next = last ? new Date(last.getTime() + COOLDOWN_DAYS * 864e5) : null;
  return { username: u.username, name: u.display_name || "", shownInChat: u.display_name || u.username, canChangeUsername: !next || next <= new Date(), nextUsernameChange: next && next > new Date() ? next.toISOString() : null, cooldownDays: COOLDOWN_DAYS };
}
async function setName(userId, name) {
  const n = cleanName(name);
  await db.run("UPDATE users SET display_name=? WHERE id=?", n || null, userId);
  return get(userId);
}
async function changeUsername(userId, newName, password) {
  const name = String(newName || "").trim();
  const row = await db.get("SELECT username, password_hash FROM users WHERE id=?", userId);
  if (!row) throw bad(404, "Account not found.");
  if (!(await bcrypt.compare(String(password || ""), row.password_hash))) throw bad(400, "Your password is wrong.", { code: "WRONG_PASSWORD" });
  if (name === row.username) throw bad(400, "That is already your username.");
  const cur = await get(userId);
  if (!cur.canChangeUsername) throw bad(429, `You can change your username once every ${COOLDOWN_DAYS} days. Next change: ${cur.nextUsernameChange.slice(0, 10)}.`, { code: "USERNAME_COOLDOWN", next: cur.nextUsernameChange });
  const check = await roles.checkName(name, { kind: "username", exceptUserId: userId });
  if (!check.available && name.toLowerCase() !== row.username.toLowerCase()) throw bad(409, check.reason, { code: "USERNAME_TAKEN", suggestions: check.suggestions });
  await db.tx(async t => {
    await roles.nameLock(t);
    if (name.toLowerCase() !== row.username.toLowerCase() && (await roles.takenSet([name], userId, t)).size) throw bad(409, `"${name}" is already taken.`, { code: "USERNAME_TAKEN" });
    await t.run("UPDATE users SET username=?, username_changed_at=datetime('now') WHERE id=?", name, userId);
    await roles.audit(t, { actorId: userId, action: "username_changed", targetId: userId, detail: `${row.username} -> ${name}`.slice(0, 80) });
  });
  return get(userId);
}
module.exports = { get, setName, changeUsername, cleanName, COOLDOWN_DAYS };
