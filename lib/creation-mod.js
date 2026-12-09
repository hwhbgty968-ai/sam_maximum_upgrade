"use strict";
// Community Creations moderation. People report a creation (one report each); at HIDE_AT reports it drops out of the
// gallery on its own until an admin looks. Admin can clear it (stays up, can't be auto-hidden again) or remove it
// (unpublished for good). Owners are never told who reported.
const HIDE_AT = 3;
const REASONS = ["spam", "inappropriate", "broken", "stolen", "other"];

function createCreationMod({ db, now = () => new Date().toISOString() }) {
  async function report(appId, userId, reason) {
    const app = await db.get("SELECT id, user_id, published FROM workspace_apps WHERE id=?", appId);
    if (!app || !app.published) { const e = new Error("That creation isn't posted."); e.status = 404; throw e; }
    if (app.user_id === userId) { const e = new Error("That's your own creation."); e.status = 400; throw e; }
    const r = REASONS.includes(String(reason)) ? String(reason) : "other";
    await db.run("INSERT INTO app_reports(app_id, user_id, reason, created_at) VALUES(?,?,?,?) ON CONFLICT(app_id, user_id) DO NOTHING", appId, userId, r, now());
    const n = Number((await db.get("SELECT COUNT(*) AS n FROM app_reports WHERE app_id=?", appId)).n);
    return { reports: n, hidden: n >= HIDE_AT };
  }
  // Admin queue: everything with at least one report that hasn't been cleared or removed, worst first.
  async function queue() {
    const rows = await db.all(`SELECT a.id, a.title, a.slug, a.published, COALESCE(a.mod_status,'') AS mod_status, u.username,
        (SELECT COUNT(*) FROM app_reports r WHERE r.app_id=a.id) AS reports
      FROM workspace_apps a LEFT JOIN users u ON u.id=a.user_id
      WHERE a.id IN (SELECT app_id FROM app_reports) AND COALESCE(a.mod_status,'')='' AND a.published=1
      LIMIT 200`);
    const out = [];
    for (const r of rows) {
      const why = await db.all("SELECT reason, COUNT(*) AS n FROM app_reports WHERE app_id=? GROUP BY reason", r.id);
      out.push({ id: r.id, title: r.title, slug: r.slug, username: r.username, reports: Number(r.reports), hidden: Number(r.reports) >= HIDE_AT, reasons: Object.fromEntries(why.map(w => [w.reason, Number(w.n)])) });
    }
    return out.sort((a, b) => b.reports - a.reports);
  }
  async function decide(appId, action) {
    if (action === "clear") await db.run("UPDATE workspace_apps SET mod_status='cleared' WHERE id=?", appId);
    else if (action === "remove") await db.run("UPDATE workspace_apps SET mod_status='removed', published=0 WHERE id=?", appId);
    else { const e = new Error("Action must be clear or remove."); e.status = 400; throw e; }
    return { ok: true };
  }
  return { report, queue, decide };
}
module.exports = { createCreationMod, HIDE_AT, REASONS };
