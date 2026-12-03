// Creator actions that can change the live app need a recent password check, even though logins last for months.
const HOURS = () => Number(process.env.CREATOR_CONFIRM_HOURS) || 12;
const fresh = (session, now = Date.now()) => !!session?.confirmedAt && now - session.confirmedAt < HOURS() * 3600000;
function requireFresh(req, res, next) {
  if (fresh(req.session)) return next();
  res.status(403).json({ error: "For safety, confirm your password to do this.", code: "CONFIRM_PASSWORD" });
}
// Switching something off never asks; only switching on does.
const requireFreshIf = turnsOn => (req, res, next) => (turnsOn(req.body || {}) ? requireFresh(req, res, next) : next());

module.exports = { HOURS, fresh, requireFresh, requireFreshIf };
