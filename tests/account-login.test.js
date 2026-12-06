// Real sign-in flows (Email Sign-In + 6-digit inbox code, GitHub Device Sign-In) and
// confirmation codes / alerts / receipts delivered by email + Ezer Messages + bell.
const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("account-login");
process.env.SESSION_SECRET = "x".repeat(40);
delete process.env.GITHUB_OAUTH_CLIENT_SECRET;
process.env.GITHUB_OAUTH_CLIENT_ID = "gh-device-only";
const { db, init } = require(repo + "/lib/db.js");
const C = require(repo + "/lib/connected.js");
const AC = require(repo + "/lib/account-confirmations.js");
const M = require(repo + "/lib/messages.js");
const N = require(repo + "/lib/notifications.js");

(async () => {
  await init(); C.setSecret("acct-login-secret");
  const uid = await db.insert("INSERT INTO users(username,password_hash,plan,role,email,email_verified_at) VALUES('al1','h','max','user','al1@example.com',datetime('now'))");
  const other = await db.insert("INSERT INTO users(username,password_hash,plan,role) VALUES('al2','h','max','user')");
  const user = { id: uid, username: "al1", role: "user" };

  const mails = [];
  AC._setMailerSend(async m => { mails.push(m); return { ok: true }; });
  const smtp = [];
  C._setSmtpSend(async (creds, mail) => { if (creds.password === "wrong-pass") throw new Error("535 auth failed"); smtp.push({ creds, mail }); return { messageId: "x" }; });

  await t("confirmation code: sent by email + Sam Confirmations message + bell; wrong guesses lock out; works once", async () => {
    const r = await AC.requestCode(uid, { purpose: "connect:render", label: "Connect Render" });
    assert.equal(r.emailed, true); assert.equal(r.messaged, true); assert.equal(r.notified, true);
    const code = mails.at(-1).subject.match(/^(\d{6})/)[1];
    assert.match(mails.at(-1).text, new RegExp(code));
    const th = (await M.threads(user)).find(x => x.title.includes("Sam Confirmations"));
    assert.ok(th, "Sam Confirmations thread exists"); assert.equal(th.unread >= 1, true);
    await assert.rejects(AC.verifyCode(uid, "connect:render", "000000".replace(/0/g, code[0] === "9" ? "8" : "9")), /Incorrect code/);
    await assert.rejects(AC.verifyCode(other, "connect:render", code), /expired/, "other users can't use your code");
    assert.deepEqual(await AC.verifyCode(uid, "connect:render", code), { ok: true, verified: true });
    await assert.rejects(AC.verifyCode(uid, "connect:render", code), /expired|already used/);
  });

  await t("5 wrong codes kill the code", async () => {
    await AC.requestCode(uid, { purpose: "act:x", label: "x" });
    const code = mails.at(-1).subject.slice(0, 6);
    const bad = code === "111111" ? "222222" : "111111";
    for (let i = 0; i < 5; i++) await assert.rejects(AC.verifyCode(uid, "act:x", bad));
    await assert.rejects(AC.verifyCode(uid, "act:x", code), /expired|already used/);
  });

  await t("the confirmations thread can't be renamed, left or added to", async () => {
    const th = (await M.threads(user)).find(x => x.title.includes("Sam Confirmations"));
    await assert.rejects(M.leave(user, th.id), /Sam Confirmations/);
    await assert.rejects(M.settings(user, th.id, { title: "x" }), /Sam Confirmations/);
  });

  await t("Email Sign-In: wrong password is refused honestly; right one emails a code and connects after verifying", async () => {
    await assert.rejects(C.startEmailLogin(user, { email: "me@gmail.com", password: "wrong-pass" }), /Couldn't sign in to smtp\.gmail\.com/);
    const s = await C.startEmailLogin(user, { email: "Me@Gmail.com", password: "app-pass-123" });
    assert.equal(s.host, "smtp.gmail.com"); assert.equal(s.email, "me@gmail.com");
    const code = smtp.at(-1).mail.subject.slice(0, 6);
    await assert.rejects(C.finishEmailLogin(user, code === "123456" ? "654321" : "123456"), /Incorrect code/);
    const r = await C.finishEmailLogin(user, code);
    assert.deepEqual(r, { provider: "email_login", label: "me@gmail.com" });
    const row = await db.get("SELECT access_enc FROM connected_accounts WHERE user_id=? AND provider='email_login'", uid);
    assert.doesNotMatch(row.access_enc, /app-pass-123/, "password stored encrypted");
    const list = await C.list(user); const e = list.find(a => a.id === "email_login");
    assert.equal(e.connected, true); assert.equal(e.emailAvailable, true);
    assert.ok(!JSON.stringify(list).includes("app-pass-123"));
  });

  await t("Email Sign-In sends real mail from the user's own inbox on Confirm & Send", async () => {
    const r = await C.act(user, { provider: "email_login", action: "send-email", data: { to: "mum@example.com", subject: "Hi", body: "Dinner?" } });
    assert.match(r.done, /Sent from me@gmail.com to mum@example.com/);
    assert.equal(smtp.at(-1).mail.to, "mum@example.com"); assert.equal(smtp.at(-1).creds.email, "me@gmail.com");
    assert.match(await C.prompt(user), /signed-in email inbox/);
  });

  await t("private mail servers are refused", async () => {
    await assert.rejects(C.startEmailLogin(user, { email: "a@b.com", password: "pass1234", host: "mail.internal" }), /public mail server/);
  });

  await t("GitHub Device Sign-In works with only a Client ID (no secret, no token pasting)", async () => {
    assert.equal(C.oauthConfigured("github"), false); assert.equal(C.deviceConfigured("github"), true);
    let polls = 0;
    C._setFetch(async (url, o = {}) => {
      const json = d => ({ ok: true, status: 200, json: async () => d, text: async () => JSON.stringify(d) });
      if (url === "https://github.com/login/device/code") { assert.match(String(o.body), /client_id=gh-device-only/); return json({ device_code: "DEV", user_code: "ABCD-1234", verification_uri: "https://github.com/login/device", expires_in: 900, interval: 5 }); }
      if (url === "https://github.com/login/oauth/access_token") { polls++; return json(polls === 1 ? { error: "authorization_pending" } : { access_token: "gho_DEVICE", scope: "repo" }); }
      if (url === "https://api.github.com/user") return json({ login: "ryder" });
      return { ok: false, status: 404, json: async () => ({}), text: async () => "" };
    });
    const sess = {};
    const s = await C.startGithubDeviceLogin(sess);
    assert.equal(s.userCode, "ABCD-1234");
    assert.deepEqual(await C.pollGithubDeviceLogin(user, sess), { pending: true, interval: 5 });
    const r = await C.pollGithubDeviceLogin(user, sess);
    assert.equal(r.label, "ryder"); assert.equal(await C.token(uid, "github"), "gho_DEVICE");
    await assert.rejects(C.pollGithubDeviceLogin(user, sess), /expired/);
  });

  await t("connected / disconnected / action alerts reach Messages + bell (and email when verified)", async () => {
    const before = mails.length;
    const a = await AC.notifyConnected(uid, { providerName: "GitHub", icon: "🐙", label: "ryder", method: "GitHub sign-in" });
    assert.equal(a.emailed, true); assert.equal(a.messaged, true);
    assert.match(mails.at(-1).subject, /GitHub connected/);
    await AC.notifyAction(uid, { providerName: "Gmail", summary: "Sent to mum", url: "https://x" });
    await AC.notifyDisconnected(uid, { providerName: "GitHub" });
    assert.equal(mails.length, before + 3);
    const bell = await N.list(uid); assert.ok(bell.some(n => /Disconnected GitHub/.test(n.title)));
    // No verified email → no email, but still a message (never pretends to email).
    const b = await AC.notifyConnected(other, { providerName: "Notion" });
    assert.equal(b.emailed, false); assert.equal(b.messaged, true);
  });

  done("account-login");
  await db.close();
})();
