// Connecting or disconnecting an account sends a confirmation: a bell note, plus email only to a confirmed address.
const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("connect-notice");
const { db, init } = require(repo + "/lib/db.js");
const mailer = require(repo + "/lib/mailer.js");
const outbox = [];
mailer.configured = () => true;
mailer.send = async m => { outbox.push(m); };
const N = require(repo + "/lib/connect-notice.js");

(async () => {
  await init();
  const sure = await db.insert("INSERT INTO users(username,password_hash,email,email_verified_at) VALUES(?,?,?,datetime('now'))", "sure", "h", "sure@example.com");
  const unsure = await db.insert("INSERT INTO users(username,password_hash,email) VALUES(?,?,?)", "unsure", "h", "unsure@example.com");
  await t("a confirmed email gets a message and a bell note", async () => {
    assert.deepEqual(await N.account(sure, { event: "connected", name: "GitHub", label: "ryder<script>" }), { notified: true, emailed: true });
    assert.equal(outbox[0].to, "sure@example.com"); assert.match(outbox[0].subject, /GitHub connected/); assert.ok(!outbox[0].html.includes("<script>"));
    assert.ok(await db.get("SELECT id FROM notifications WHERE user_id=? AND title=?", sure, "GitHub connected"));
  });
  await t("an unconfirmed email is never written to", async () => {
    assert.deepEqual(await N.account(unsure, { event: "disconnected", name: "GitHub" }), { notified: true, emailed: false });
    assert.equal(outbox.length, 1);
  });
  await t("emails are capped, and a mail failure never throws", async () => {
    for (let i = 0; i < 12; i++) await N.account(sure, { event: "connected", name: "Slack" });
    assert.equal(outbox.length, N.EMAILS_PER_HOUR);
    mailer.send = async () => { throw new Error("down"); };
    assert.equal((await N.account(sure, { event: "connected", name: "Box" })).notified, true);
  });
  done("connect-notice");
})();
