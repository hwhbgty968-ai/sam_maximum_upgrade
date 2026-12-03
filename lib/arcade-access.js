// Which Arcade games are free, and whether the current viewer may play the premium ones.
// Free games: guests and everyone. Premium games: any signed-in member on a paid plan (anything but "free"), admins and Investors.
// The list lives here so the server is the source of truth; the Arcade page reads it to show lock badges.
const { db } = require("./db");
const credits = require("./credits");
const roles = require("./roles");

const FREE = ["cock-peak", "apex-gp", "k-point", "oche", "break", "throttle", "crazy-golf", "tidewater", "barrel", "send-it"];
const PREMIUM = ["rooftop-rush", "getaway", "top-bins", "ten-pin", "buzzer-beater", "sideways", "gate-runner", "wingsuit", "kerb", "swing-shift"];
const isFree = g => FREE.includes(String(g));

// Does this request's user have a paid plan? (admins and Investors always do; guests never do.)
async function isPaid(req) {
  const uid = req && req.session && req.session.userId;
  if (!uid) return false;
  if (req.user && roles.canViewAdmin(req.user)) return true;
  try {
    // The Arcade's routes don't load the account themselves, so read the title here.
    if (!req.user && roles.canViewAdmin(await db.get("SELECT role, disabled FROM users WHERE id=?", uid))) return true;
    const p = await credits.planOf(uid); return !!p && p.id !== "free";
  } catch { return false; }
}

// Premium games are held back for anyone whose party has a Free-plan member in it, until that member is kicked or leaves.
async function partyBlock(req) {
  const uid = req && req.session && req.session.userId;
  if (!uid) return [];
  try { return await require("./arcade-party").blockedBy(uid); } catch { return []; }
}

// May this request play the given game?
async function canPlay(req, game) {
  if (isFree(game)) return true;
  if (!PREMIUM.includes(String(game))) return true; // unknown id: don't block (keeps new games playable)
  if (!(await isPaid(req))) return false;
  return !(await partyBlock(req)).length;
}

// Same answer plus the reason, so the lock screen can say "your party" instead of "upgrade".
async function check(req, game) {
  if (isFree(game) || !PREMIUM.includes(String(game))) return { allowed: true };
  if (!(await isPaid(req))) return { allowed: false, reason: "plan" };
  const free = await partyBlock(req);
  return free.length ? { allowed: false, reason: "party", free } : { allowed: true };
}

// What the Arcade page needs to draw locks: the lists, and whether the viewer is paid.
async function status(req) {
  const paid = await isPaid(req), free = paid ? await partyBlock(req) : [];
  return { free: FREE, premium: PREMIUM, paid, loggedIn: !!(req && req.session && req.session.userId), partyBlocked: free.length > 0, partyFree: free };
}

module.exports = { FREE, PREMIUM, isFree, isPaid, canPlay, check, status };
