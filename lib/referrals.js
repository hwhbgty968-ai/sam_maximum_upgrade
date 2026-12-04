// Server-side referral rewards for Ezer.
// Rules enforced strictly on the server:
// - Every member gets a unique 8-character referral code (invite link: /?ref=CODE).
// - When a friend signs up with that code, a 'pending' referral is recorded.
// - Self-referrals (same account or same canonical email address) are blocked.
// - Bonus Ezer Credits (250 each) are paid out ONLY AFTER the referred friend has:
//     1) verified their email address (users.email_verified_at IS NOT NULL), AND
//     2) sent at least one real chat message (messages with role='user').
// - Rewarded referrals are capped at MAX_REWARDS_PER_USER (10) per referring account.
// - Payout runs inside a single DB transaction with ordered row locks so concurrent
//   requests can never double-pay or exceed the cap.
const crypto = require("crypto");
const { db } = require("./db");
const credits = require("./credits");

const REFERRER_BONUS = 250;
const REFERRED_BONUS = 250;
const MAX_REWARDS_PER_USER = 10;
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function cleanCode(raw) {
  const s = String(raw || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  return s.length >= 4 && s.length <= 16 ? s : "";
}

function randomCode(len = 8) {
  const bytes = crypto.randomBytes(len);
  let out = "";
  for (let i = 0; i < len; i++) out += ALPHABET[bytes[i] % ALPHABET.length];
  return out;
}

// Normalises email addresses for self-referral detection (handles case, +tags, and Gmail dots).
function canonicalEmail(raw) {
  const s = String(raw || "").trim().toLowerCase();
  const at = s.indexOf("@");
  if (at <= 0) return "";
  let local = s.slice(0, at);
  let domain = s.slice(at + 1);
  if (!domain) return "";
  if (domain === "googlemail.com") domain = "gmail.com";
  const plus = local.indexOf("+");
  if (plus > 0) local = local.slice(0, plus);
  if (domain === "gmail.com") local = local.replace(/\./g, "");
  return `${local}@${domain}`;
}

async function getOrCreateCode(userId) {
  const uid = Number(userId);
  const existing = await db.get("SELECT referral_code FROM users WHERE id=?", uid);
  if (!existing) return null;
  if (existing.referral_code) return existing.referral_code;

  for (let attempt = 0; attempt < 8; attempt++) {
    const code = randomCode(8);
    try {
      await db.run("UPDATE users SET referral_code=? WHERE id=? AND referral_code IS NULL", code, uid);
      const row = await db.get("SELECT referral_code FROM users WHERE id=?", uid);
      if (row?.referral_code) return row.referral_code;
    } catch (e) {
      if (!/unique|constraint/i.test(String(e.message || ""))) throw e;
    }
  }
  throw new Error("Could not generate a unique referral code.");
}

// Attach a referral code when a new user registers. Never throws on invalid codes so sign-up stays smooth.
async function attachAtSignup(referredUserId, rawCode, opts = {}) {
  const uid = Number(referredUserId);
  const code = cleanCode(rawCode);
  if (!Number.isInteger(uid) || uid <= 0 || !code) return { attached: false, reason: "empty" };

  const referrer = await db.get("SELECT id, email, disabled FROM users WHERE referral_code=?", code);
  if (!referrer || referrer.disabled) return { attached: false, reason: "invalid_code" };
  if (Number(referrer.id) === uid) return { attached: false, reason: "self_referral" };

  const referredRow = opts.email !== undefined ? { email: opts.email } : await db.get("SELECT email FROM users WHERE id=?", uid);
  const refCanon = canonicalEmail(referrer.email);
  const newCanon = canonicalEmail(referredRow?.email);
  if (refCanon && newCanon && refCanon === newCanon) {
    return { attached: false, reason: "self_referral_email" };
  }

  const changes = await db.run(
    "INSERT INTO referrals(referrer_id, referred_id, code, status) VALUES(?,?,?,'pending') ON CONFLICT(referred_id) DO NOTHING",
    referrer.id, uid, code
  );
  return { attached: Number(changes || 0) > 0, referrerId: Number(referrer.id), code };
}

// Checks whether a referred user now qualifies for the referral bonus and pays both accounts atomically.
async function tryReward(referredUserId) {
  const uid = Number(referredUserId);
  if (!Number.isInteger(uid) || uid <= 0) return { rewarded: false, reason: "invalid_user" };

  const pending = await db.get("SELECT id, referrer_id, referred_id FROM referrals WHERE referred_id=? AND status='pending'", uid);
  if (!pending) return { rewarded: false, reason: "none" };

  const cfg = await credits.config();
  return db.tx(async t => {
    const refId = Number(pending.referrer_id);
    // Lock both user rows in deterministic ascending ID order to avoid deadlocks and serialize concurrent payouts.
    const lockOrder = refId === uid ? [uid] : (refId < uid ? [refId, uid] : [uid, refId]);
    for (const id of lockOrder) {
      await t.run("UPDATE users SET id=id WHERE id=?", id);
    }

    const row = await t.get("SELECT * FROM referrals WHERE id=?", pending.id);
    if (!row || row.status !== "pending") return { rewarded: false, reason: "already_processed" };

    if (Number(row.referrer_id) === Number(row.referred_id)) {
      await t.run("UPDATE referrals SET status='blocked' WHERE id=?", row.id);
      return { rewarded: false, reason: "self_referral" };
    }

    const [referrer, referred] = await Promise.all([
      t.get("SELECT id, username, email, email_verified_at, plan, disabled FROM users WHERE id=?", row.referrer_id),
      t.get("SELECT id, username, email, email_verified_at, plan, disabled FROM users WHERE id=?", row.referred_id)
    ]);
    if (!referrer || !referred || referrer.disabled || referred.disabled) {
      return { rewarded: false, reason: "inactive_account" };
    }

    const refCanon = canonicalEmail(referrer.email);
    const newCanon = canonicalEmail(referred.email);
    if (refCanon && newCanon && refCanon === newCanon) {
      await t.run("UPDATE referrals SET status='blocked' WHERE id=?", row.id);
      return { rewarded: false, reason: "self_referral_email" };
    }

    // Condition 1: referred friend must have verified their email address.
    if (!referred.email_verified_at) {
      return { rewarded: false, reason: "email_unverified" };
    }

    // Condition 2: referred friend must have sent at least one message.
    const firstMsg = await t.get("SELECT 1 AS x FROM messages WHERE user_id=? AND role='user' LIMIT 1", referred.id);
    if (!firstMsg) {
      return { rewarded: false, reason: "no_first_message" };
    }

    // Condition 3: referrer must be below the per-account reward cap.
    const capRow = await t.get("SELECT COUNT(*) AS c FROM referrals WHERE referrer_id=? AND status='rewarded'", referrer.id);
    if (Number(capRow?.c || 0) >= MAX_REWARDS_PER_USER) {
      await t.run("UPDATE referrals SET status='capped' WHERE id=?", row.id);
      return { rewarded: false, reason: "cap_reached", cap: MAX_REWARDS_PER_USER };
    }

    // Pay both accounts in the same transaction.
    const m = credits.month();
    const refPlan = { ...(cfg.plans[referrer.plan] || cfg.plans.free) };
    const newPlan = { ...(cfg.plans[referred.plan] || cfg.plans.free) };
    await credits.ensureAllowance(t, referrer.id, refPlan, m);
    await credits.ensureAllowance(t, referred.id, newPlan, m);

    await t.insert(
      "INSERT INTO credit_ledger(user_id, month, delta, kind, description) VALUES(?,?,?,'referral',?)",
      referrer.id, m, REFERRER_BONUS, `Referral bonus: invited ${referred.username}`
    );
    await t.insert(
      "INSERT INTO credit_ledger(user_id, month, delta, kind, description) VALUES(?,?,?,'referral',?)",
      referred.id, m, REFERRED_BONUS, `Referral bonus: invited by ${referrer.username}`
    );
    await t.run(
      "UPDATE referrals SET status='rewarded', referrer_credits=?, referred_credits=?, rewarded_at=datetime('now') WHERE id=?",
      REFERRER_BONUS, REFERRED_BONUS, row.id
    );

    return {
      rewarded: true,
      referrerId: Number(referrer.id),
      referrerUsername: referrer.username,
      referredId: Number(referred.id),
      referredUsername: referred.username,
      referrerCredits: REFERRER_BONUS,
      referredCredits: REFERRED_BONUS
    };
  });
}

async function status(userId, baseUrl = "") {
  const uid = Number(userId);
  const code = await getOrCreateCode(uid);
  const cleanBase = String(baseUrl || "").replace(/\/$/, "");
  const [rows, counts, incoming] = await Promise.all([
    db.all(
      "SELECT r.id, r.status, r.referrer_credits, r.created_at, r.rewarded_at, u.username FROM referrals r LEFT JOIN users u ON u.id=r.referred_id WHERE r.referrer_id=? ORDER BY r.id DESC LIMIT 50",
      uid
    ),
    db.get(
      "SELECT COALESCE(SUM(CASE WHEN status='rewarded' THEN 1 ELSE 0 END),0) AS rewarded, COALESCE(SUM(CASE WHEN status='pending' THEN 1 ELSE 0 END),0) AS pending, COALESCE(SUM(CASE WHEN status='rewarded' THEN referrer_credits ELSE 0 END),0) AS earned FROM referrals WHERE referrer_id=?",
      uid
    ),
    db.get(
      "SELECT r.status, r.referred_credits, r.rewarded_at, u.username FROM referrals r LEFT JOIN users u ON u.id=r.referrer_id WHERE r.referred_id=?",
      uid
    )
  ]);

  const rewardedCount = Number(counts?.rewarded || 0);
  const pendingCount = Number(counts?.pending || 0);
  const totalCreditsEarned = Number(counts?.earned || 0);
  return {
    code,
    link: cleanBase ? `${cleanBase}/?ref=${code}` : `/?ref=${code}`,
    bonusEach: REFERRER_BONUS,
    referrerBonus: REFERRER_BONUS,
    referredBonus: REFERRED_BONUS,
    cap: MAX_REWARDS_PER_USER,
    rewardedCount,
    remainingCap: Math.max(0, MAX_REWARDS_PER_USER - rewardedCount),
    pendingCount,
    totalCreditsEarned,
    referredBy: incoming ? {
      username: incoming.username || null,
      status: incoming.status,
      creditsEarned: Number(incoming.referred_credits || 0),
      rewardedAt: incoming.rewarded_at || null
    } : null,
    referrals: rows.map(r => ({
      id: r.id,
      username: r.username || "Deleted account",
      status: r.status,
      credits: Number(r.referrer_credits || 0),
      createdAt: r.created_at,
      rewardedAt: r.rewarded_at || null
    }))
  };
}

module.exports = {
  REFERRER_BONUS,
  REFERRED_BONUS,
  MAX_REWARDS_PER_USER,
  cleanCode,
  canonicalEmail,
  getOrCreateCode,
  attachAtSignup,
  tryReward,
  status
};
