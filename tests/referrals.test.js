// Unit tests for server-side referral rewards (lib/referrals.js).
const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("referrals");
const { db, init } = require(repo + "/lib/db.js");
const credits = require(repo + "/lib/credits.js");
const referrals = require(repo + "/lib/referrals.js");

async function mkUser(username, { email = null, verified = false, plan = "free" } = {}) {
  const id = await db.insert(
    "INSERT INTO users(username,password_hash,role,plan,email,email_verified_at) VALUES(?,?,?,?,?,?)",
    username, "hash", "user", plan, email, verified ? "2026-12-01 00:00:00" : null
  );
  return id;
}

async function addUserMessage(userId, content = "Hello Sam") {
  const cid = await db.insert("INSERT INTO conversations(user_id,title,mode) VALUES(?,?,?)", userId, "Test", "chat");
  await db.insert("INSERT INTO messages(user_id,conversation_id,role,content) VALUES(?,?,?,?)", userId, cid, "user", content);
}

(async () => {
  await init();

  await t("generates a stable unique referral code per account", async () => {
    const u1 = await mkUser("ref_alice", { email: "alice@example.com", verified: true });
    const u2 = await mkUser("ref_bob", { email: "bob@example.com", verified: true });
    const c1 = await referrals.getOrCreateCode(u1);
    const c1Again = await referrals.getOrCreateCode(u1);
    const c2 = await referrals.getOrCreateCode(u2);
    assert.equal(c1, c1Again);
    assert.notEqual(c1, c2);
    assert.match(c1, /^[A-Z0-9]{8}$/);
  });

  await t("blocks self-referrals by same account or same canonical email (including Gmail +tag and dots)", async () => {
    const u1 = await mkUser("self_owner", { email: "Jane.Doe@gmail.com", verified: true });
    const code = await referrals.getOrCreateCode(u1);

    const sameUser = await referrals.attachAtSignup(u1, code, { email: "Jane.Doe@gmail.com" });
    assert.equal(sameUser.attached, false);
    assert.equal(sameUser.reason, "self_referral");

    const alt = await mkUser("self_alt", { email: "janedoe+test2@googlemail.com", verified: true });
    const sameEmail = await referrals.attachAtSignup(alt, code, { email: "janedoe+test2@googlemail.com" });
    assert.equal(sameEmail.attached, false);
    assert.equal(sameEmail.reason, "self_referral_email");

    const invalid = await referrals.attachAtSignup(alt, "ZZZZ9999");
    assert.equal(invalid.attached, false);
    assert.equal(invalid.reason, "invalid_code");
  });

  await t("rewards ONLY after friend verifies email AND sends a first message (works in either order, never double-pays)", async () => {
    const referrer = await mkUser("ref_host", { email: "host@example.com", verified: true });
    const code = await referrals.getOrCreateCode(referrer);

    // Order A: message first, then verify email
    const f1 = await mkUser("ref_f1", { email: "f1@example.com", verified: false });
    assert.equal((await referrals.attachAtSignup(f1, code, { email: "f1@example.com" })).attached, true);

    assert.equal((await referrals.tryReward(f1)).reason, "email_unverified");
    await addUserMessage(f1, "Hi Sam!");
    assert.equal((await referrals.tryReward(f1)).reason, "email_unverified");

    await db.run("UPDATE users SET email_verified_at=datetime('now') WHERE id=?", f1);
    const paid1 = await referrals.tryReward(f1);
    assert.equal(paid1.rewarded, true);
    assert.equal(paid1.referrerCredits, referrals.REFERRER_BONUS);
    assert.equal(paid1.referredCredits, referrals.REFERRED_BONUS);

    // Repeat attempt must never double-pay
    const repeat = await referrals.tryReward(f1);
    assert.equal(repeat.rewarded, false);

    // Both accounts should have monthly allowance (1000) + 250 bonus = 1250
    const hostSummary = await credits.summary(referrer);
    const f1Summary = await credits.summary(f1);
    assert.equal(hostSummary.balance, 1000 + referrals.REFERRER_BONUS);
    assert.equal(f1Summary.balance, 1000 + referrals.REFERRED_BONUS);

    // Order B: verify email first, then send first message
    const f2 = await mkUser("ref_f2", { email: "f2@example.com", verified: true });
    assert.equal((await referrals.attachAtSignup(f2, code, { email: "f2@example.com" })).attached, true);
    assert.equal((await referrals.tryReward(f2)).reason, "no_first_message");

    await addUserMessage(f2, "First message after verification");
    const paid2 = await referrals.tryReward(f2);
    assert.equal(paid2.rewarded, true);

    const hostAfter2 = await credits.summary(referrer);
    assert.equal(hostAfter2.balance, 1000 + 2 * referrals.REFERRER_BONUS);
  });

  await t("enforces per-account cap server-side (MAX_REWARDS_PER_USER = 10)", async () => {
    const capHost = await mkUser("ref_cap_host", { email: "caphost@example.com", verified: true });
    const code = await referrals.getOrCreateCode(capHost);

    for (let i = 1; i <= referrals.MAX_REWARDS_PER_USER; i++) {
      const f = await mkUser(`ref_cap_f${i}`, { email: `cap${i}@example.com`, verified: true });
      await referrals.attachAtSignup(f, code, { email: `cap${i}@example.com` });
      await addUserMessage(f, `msg ${i}`);
      const res = await referrals.tryReward(f);
      assert.equal(res.rewarded, true, `referral #${i} should be rewarded`);
    }

    // 11th friend meets all criteria, but referrer is at the cap -> blocked & marked 'capped'
    const fOver = await mkUser("ref_cap_over", { email: "capover@example.com", verified: true });
    await referrals.attachAtSignup(fOver, code, { email: "capover@example.com" });
    await addUserMessage(fOver, "11th friend");
    const overRes = await referrals.tryReward(fOver);
    assert.equal(overRes.rewarded, false);
    assert.equal(overRes.reason, "cap_reached");

    const hostCredits = await credits.summary(capHost);
    assert.equal(hostCredits.balance, 1000 + referrals.MAX_REWARDS_PER_USER * referrals.REFERRER_BONUS);
    const overCredits = await credits.summary(fOver);
    assert.equal(overCredits.balance, 1000, "capped referral must not grant credits");

    const st = await referrals.status(capHost, "https://ezer.uk");
    assert.equal(st.code, code);
    assert.equal(st.link, `https://ezer.uk/?ref=${code}`);
    assert.equal(st.rewardedCount, referrals.MAX_REWARDS_PER_USER);
    assert.equal(st.remainingCap, 0);
    assert.equal(st.totalCreditsEarned, referrals.MAX_REWARDS_PER_USER * referrals.REFERRER_BONUS);
    assert.equal(st.referrals.find(r => r.username === "ref_cap_over")?.status, "capped");
  });

  done("referrals");
})();
