// Zorple's numbers for the admin dashboard. Only daily totals are kept: never what was searched, or by whom.
const config = require("./zorple-config");

const KINDS = ["web", "news", "images", "videos", "shopping", "research"];
const dayOf = date => date.toISOString().slice(0, 10);
async function count(db, name, now = new Date()) {
  await db.run("INSERT INTO app_settings(key,value) VALUES(?,'1') ON CONFLICT(key) DO UPDATE SET value=CAST(CAST(app_settings.value AS INTEGER)+1 AS TEXT)", `zorple_stat_${dayOf(now)}_${name}`);
}
// One finished search: which kind it was, and whether a web search had to fall back to headlines.
async function countSearch(db, found, now = new Date()) {
  await count(db, KINDS.includes(found.kind) ? found.kind : "web", now);
  if (found.kind !== "news" && found.source !== "brave") await count(db, "fallback", now);
}

async function stats(db, { days = 14, now = new Date(), braveReady = false } = {}) {
  const dates = Array.from({ length: days }, (_, i) => dayOf(new Date(now.getTime() - i * 86400000)));
  const month = "zorple_searches_" + now.toISOString().slice(0, 7);
  const samMonth = "zorple_sam_" + now.toISOString().slice(0, 7);
  const keys = [month, samMonth, ...dates.flatMap(d => [...KINDS.map(k => `zorple_stat_${d}_${k}`), `zorple_stat_${d}_fallback`, `zorple_answers_${d}`])];
  const rows = await db.all(`SELECT key, value FROM app_settings WHERE key IN (${keys.map(() => "?").join(",")})`, ...keys);
  const values = new Map(rows.map(r => [r.key, Number(r.value) || 0])), get = k => values.get(k) || 0;
  const daily = dates.map(d => { const row = { date: d, fallback: get(`zorple_stat_${d}_fallback`), answers: get(`zorple_answers_${d}`) }; for (const k of KINDS) row[k] = get(`zorple_stat_${d}_${k}`); row.total = KINDS.reduce((a, k) => a + row[k], 0); return row; });
  const asked = await db.get("SELECT COUNT(*) AS c FROM app_settings WHERE key LIKE ?", `zorple_answers_${dates[0]}_user_%`);
  let members = 0, savedPages = 0, ownLinks = 0;
  for (const r of await db.all("SELECT value FROM app_settings WHERE key LIKE ?", "zorple_user:%")) {
    try {
      const v = JSON.parse(r.value), pages = Array.isArray(v.saved) ? v.saved.length : 0, links = Array.isArray(v.links);
      if (pages || links) members++;
      savedPages += pages; if (links) ownLinks++;
    } catch { /* a damaged row is left out of the totals */ }
  }
  return {
    braveReady, month: { used: get(month), cap: config.limit("monthlySearches"), sam: get(samMonth) },
    today: { ...daily[0], answerCap: config.limit("answersPerDayTotal"), membersAsked: Number(asked?.c || 0) },
    library: { members, savedPages, ownLinks }, daily
  };
}

module.exports = { count, countSearch, stats };
