// Sign-up only becomes an account once the emailed code is entered; one mailbox = one account; resend is limited.
const assert = require("assert"), fs = require("fs"), path = require("path");
const store = new Map(), sent = [];
let failMail = false;
const fakeDb = {
  async get(sql, key) { return /FROM app_settings/.test(sql) && store.has(key) ? { value: store.get(key) } : undefined; },
  async run(sql, ...a) {
    if (/^INSERT INTO app_settings/.test(sql)) { store.set(a[0], a[1]); return 1; }
    if (/^DELETE FROM app_settings WHERE key=\? AND value=\?/.test(sql)) { if (store.get(a[0]) === a[1]) { store.delete(a[0]); return 1; } return 0; }
    if (/^DELETE FROM app_settings/.test(sql)) return store.delete(a[0]) ? 1 : 0;
    throw new Error("unexpected sql " + sql);
  }
};
require.cache[require.resolve("../lib/db")] = { id: "db", filename: require.resolve("../lib/db"), loaded: true, exports: { db: fakeDb } };
require.cache[require.resolve("../lib/mailer")] = { id: "m", filename: require.resolve("../lib/mailer"), loaded: true,
  exports: { configured: () => true, send: async m => { if (failMail) throw new Error("smtp down"); sent.push(m); } } };
const ps = require("../lib/pending-signup");
const codeOf = () => sent[sent.length - 1].text.match(/code is (\d{6})/)[1];
const data = { email: "kid@example.com", username: "kid", hash: "hash", age: 20 };
const rejects = async (p, code) => { try { await p; } catch (e) { if (code) assert.strictEqual(e.code, code, e.message); return e; } assert.fail("should have been refused"); };

(async () => {
  // the same mailbox written differently is the same email
  assert.strictEqual(ps.canonical("M.E+news@Gmail.com"), "me@gmail.com");
  assert.strictEqual(ps.canonical("me@googlemail.com"), "me@gmail.com");
  assert.strictEqual(ps.canonical("bob+x@example.com"), "bob@example.com");
  assert.strictEqual(ps.canonical("b.ob@example.com"), "b.ob@example.com");

  // start: a 6-digit code is emailed; only a waiting record exists (never the password in plain text)
  const t0 = 1_000_000;
  const r = await ps.start(data, t0);
  assert.strictEqual(sent.length, 1); assert.strictEqual(sent[0].to, "kid@example.com"); assert.match(sent[0].subject, /^\d{6} is your Ezer verification code$/);
  assert.strictEqual(r.resendIn, 30); assert.strictEqual(store.size, 1);
  assert.ok(![...store.values()][0].includes(codeOf()), "the code itself is not stored");

  // wrong codes count; the 5th kills the sign-up
  let e = await rejects(ps.verify("kid@example.com", "000000", t0 + 1000).then(() => { if (codeOf() === "000000") throw new Error("unlucky"); }), "CODE_WRONG");
  assert.match(e.message, /4 tries left/);
  // a code with letters/short is refused without counting
  await rejects(ps.verify("kid@example.com", "12", t0 + 1000), "CODE_WRONG");
  // right code: hands back the sign-up once, and removes it
  const p = await ps.verify("KID@example.com", codeOf(), t0 + 2000);
  assert.strictEqual(p.username, "kid"); assert.strictEqual(p.hash, "hash"); assert.strictEqual(store.size, 0);
  await rejects(ps.verify("kid@example.com", codeOf(), t0 + 3000), "CODE_EXPIRED");

  // 5 wrong guesses kill it
  await ps.start(data, t0 + 100_000);
  for (let i = 1; i <= 4; i++) await rejects(ps.verify("kid@example.com", "999999", t0 + 100_001), "CODE_WRONG");
  const dead = await rejects(ps.verify("kid@example.com", "999999", t0 + 100_002), "CODE_EXPIRED");
  assert.match(dead.message, /Too many/); assert.strictEqual(store.size, 0);

  // expiry after 15 minutes
  await ps.start(data, t0 + 200_000);
  await rejects(ps.verify("kid@example.com", codeOf(), t0 + 200_000 + 16 * 60e3), "CODE_EXPIRED");

  // resend: 30s cooldown, new code kills the old, 5 an hour
  const base = t0 + 400_000; sent.length = 0; store.clear();
  await ps.start(data, base); const first = codeOf();
  const wait = await rejects(ps.resend("kid@example.com", base + 5000), "RESEND_WAIT"); assert.strictEqual(wait.status, 429); assert.ok(wait.retryAfter >= 24 && wait.retryAfter <= 25);
  await ps.resend("kid@example.com", base + 31_000); assert.strictEqual(sent.length, 2);
  if (codeOf() !== first) await rejects(ps.verify("kid@example.com", first, base + 32_000), "CODE_WRONG");
  for (let i = 2; i < 5; i++) await ps.resend("kid@example.com", base + 31_000 * i + 1000);
  await rejects(ps.resend("kid@example.com", base + 31_000 * 6), "RESEND_LIMIT");
  await rejects(ps.resend("nobody@example.com", base), "CODE_EXPIRED");
  // plus-address / dotted gmail share the one waiting sign-up
  store.clear(); await ps.start({ ...data, email: "me@gmail.com" }, base);
  await rejects(ps.start({ ...data, email: "m.e+2@gmail.com" }, base + 1000), "RESEND_WAIT");

  // if the email can't be sent, nothing is left waiting
  store.clear(); failMail = true;
  await rejects(ps.start(data, base + 900_000), "MAIL_FAILED"); assert.strictEqual(store.size, 0); failMail = false;

  // the route creates NO user (or session) before the code: start comes before any INSERT INTO users, and verify is the only one that makes a verified account
  const srv = fs.readFileSync(path.join(__dirname, "..", "server.js"), "utf8");
  const reg = srv.slice(srv.indexOf('app.post("/api/register",'), srv.indexOf('app.post("/api/register/verify"'));
  assert.ok(reg.indexOf("pendingSignup.start") > -1 && reg.indexOf("pendingSignup.start") < reg.indexOf("INSERT INTO users"), "register holds the sign-up before creating anything when email works");
  const hold = reg.slice(reg.indexOf("if (mailer.configured()) {"), reg.indexOf("// Check + insert inside one lock"));
  assert.ok(/pending: true/.test(hold) && !/startSession|INSERT INTO users/.test(hold), "register returns pending, no account and no login");
  const ver = srv.slice(srv.indexOf('app.post("/api/register/verify"'), srv.indexOf('app.post("/api/register/resend"'));
  assert.ok(/pendingSignup\.verify\(/.test(ver) && /email_verified_at\) VALUES\(\?,\?,\?,datetime\('now'\),\?,\?,datetime\('now'\)\)/.test(ver), "verify creates the already-verified account");
  assert.ok(/emailInUse/.test(reg) && /emailInUse/.test(ver), "one email per account is checked at start and again at verify");
  console.log("ok - sign-up waits for the emailed code; one email per account; resend limited");
})().catch(e => { console.error("FAIL", e); process.exit(1); });
