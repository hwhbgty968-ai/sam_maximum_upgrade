// Name (for Sam) and username (for other people): validation, password check, cooldown, uniqueness, shared-space output.
const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("profile");
process.env.SESSION_SECRET = "x".repeat(40);
const bcrypt = require("bcryptjs");
const { db, init } = require(repo + "/lib/db.js"), P = require(repo + "/lib/profile.js"), friends = require(repo + "/lib/friends.js");
(async () => {
  await init();
  const hash = bcrypt.hashSync("correct-horse-1", 4);
  const mk = n => db.insert("INSERT INTO users(username,password_hash) VALUES(?,?)", n, hash);
  const A = await mk("alice_u"), B = await mk("bobby_u");
  await t("name: saved trimmed, cleared with empty, chat shows name else username", async () => {
    assert.equal((await P.get(A)).shownInChat, "alice_u");
    let p = await P.setName(A, "  Alice   Smith "); assert.equal(p.name, "Alice Smith"); assert.equal(p.shownInChat, "Alice Smith"); assert.equal(p.username, "alice_u");
    p = await P.setName(A, ""); assert.equal(p.name, ""); assert.equal(p.shownInChat, "alice_u");
  });
  await t("name rules: length, links, leading @, markup and control characters", async () => {
    await assert.rejects(P.setName(A, "x".repeat(41)), /40 characters/); await assert.rejects(P.setName(A, "see www.evil.com"), /web link/); await assert.rejects(P.setName(A, "@boss"), /usernames/);
    assert.equal((await P.setName(A, "Al<b>ice\n\u0007")).name, "Al b ice");
  });
  await t("username change needs the right password", async () => {
    await assert.rejects(P.changeUsername(A, "alice_new", "wrong"), e => e.code === "WRONG_PASSWORD" && e.status === 400);
    assert.equal((await P.get(A)).username, "alice_u");
  });
  await t("username rules: format, reserved, taken (any case), same name; suggestions offered", async () => {
    await assert.rejects(P.changeUsername(A, "no", "correct-horse-1"), e => e.status === 409);
    await assert.rejects(P.changeUsername(A, "admin", "correct-horse-1"), e => e.status === 409 && /reserved/.test(e.message));
    await assert.rejects(P.changeUsername(A, "BOBBY_U", "correct-horse-1"), e => e.code === "USERNAME_TAKEN" && e.suggestions.length > 0);
    await assert.rejects(P.changeUsername(A, "alice_u", "correct-horse-1"), /already your username/);
  });
  await t("a good change works, keeps the account, can't be repeated for 7 days, frees the old name", async () => {
    const p = await P.changeUsername(A, "Alice_New", "correct-horse-1");
    assert.equal(p.username, "Alice_New"); assert.equal(p.canChangeUsername, false); assert.ok(p.nextUsernameChange);
    await assert.rejects(P.changeUsername(A, "alice_two", "correct-horse-1"), e => e.status === 429 && e.code === "USERNAME_COOLDOWN");
    assert.equal((await db.get("SELECT id FROM users WHERE username='Alice_New'")).id, A);
    assert.ok(await db.get("SELECT 1 AS x FROM audit_log WHERE action='username_changed' AND actor_id=?", A));
    assert.equal((await mk("alice_u")) > 0, true, "old name is free for someone else");
    await db.run("UPDATE users SET username_changed_at=datetime('now','-8 days') WHERE id=?", A);
    assert.equal((await P.get(A)).canChangeUsername, true);
  });
  await t("shared spaces: friends list shows @username first and the name only as an extra", async () => {
    await P.setName(B, "Bobby B");
    await db.run("INSERT INTO dm_friends(user_a,user_b,status,requested_by) VALUES(?,?, 'accepted', ?)", Math.min(A, B), Math.max(A, B), A);
    const f = (await friends.list({ id: A })).friends[0]; assert.equal(f.username, "bobby_u"); assert.equal(f.name, "Bobby B");
    await P.setName(B, ""); assert.equal((await friends.list({ id: A })).friends[0].name, null);
  });
  await db.close(); done("profile.js");
})();
