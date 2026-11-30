// Which Arcade games are free, and whether the current viewer may play the premium ones.
// Free games: guests and everyone. Premium games: any signed-in member on a paid plan (anything but "free"), and admins.
// The list lives here so the server is the source of truth; the Arcade page reads it to show lock badges.
const credits = require("./credits");
const roles = require("./roles");

const FREE = ["cock-peak", "apex-gp", "k-point", "oche", "break", "throttle", "crazy-golf", "tidewater", "barrel", "send-it"];
const PREMIUM = ["rooftop-rush", "getaway", "top-bins", "ten-pin", "buzzer-beater", "sideways", "gate-runner", "wingsuit", "kerb", "swing-shift"];
const isFree = g => FREE.includes(String(g));

// Does this request's user have a paid plan? (admins always do; guests never do.)
async function isPaid(req) {
  const uid = req && req.session && req.session.userId;
  if (!uid) return false;
  if (req.user && roles.isAdmin(req.user)) return true;
  try { const p = await credits.planOf(uid); return !!p && p.id !== "free"; } catch { return false; }
}

// May this request play the given game?
async function canPlay(req, game) {
  if (isFree(game)) return true;
  if (!PREMIUM.includes(String(game))) return true; // unknown id: don't block (keeps new games playable)
  return isPaid(req);
}

// What the Arcade page needs to draw locks: the lists, and whether the viewer is paid.
async function status(req) {
  return { free: FREE, premium: PREMIUM, paid: await isPaid(req), loggedIn: !!(req && req.session && req.session.userId) };
}

module.exports = { FREE, PREMIUM, isFree, isPaid, canPlay, status };
