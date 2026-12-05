// Zorple's limits and site lists. The admin dashboard can change them; anything not set there falls back to the
// server's environment variables, then to the built-in default.
const LIMITS = {
  monthlySearches: { env: "ZORPLE_MONTHLY_SEARCHES", def: 1000, min: 0, max: 100000, label: "Web searches a month (Brave)" },
  searchesPerDay: { env: "ZORPLE_SEARCHES_PER_DAY", def: 20, min: 1, max: 1000, label: "Searches a day from one network" },
  answersPerDay: { env: "ZORPLE_ANSWERS_PER_DAY", def: 30, min: 0, max: 1000, label: "Ezer answers a day for each member" },
  answersPerDayTotal: { env: "ZORPLE_ANSWERS_PER_DAY_TOTAL", def: 300, min: 0, max: 100000, label: "Ezer answers a day across the whole site" }
};
const MAX_SITES = 200;
const KEY = "zorple_config";
let saved = { limits: {}, blocked: [], trusted: [] };

const fail = message => Object.assign(new Error(message), { status: 400 });
const fits = (spec, n) => Number.isInteger(n) && n >= spec.min && n <= spec.max;
const domain = s => String(s || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/[\/?#].*$/, "");

function fallback(name) {
  const spec = LIMITS[name], raw = String(process.env[spec.env] ?? "").trim(), n = Number(raw);
  return raw && Number.isInteger(n) && n >= spec.min ? n : spec.def;
}
const limit = name => saved.limits[name] ?? fallback(name);
const sites = () => ({ blocked: saved.blocked, trusted: saved.trusted });

// Anything stored that no longer makes sense is dropped rather than stopping the server.
function use(value) {
  const limits = {};
  for (const [name, spec] of Object.entries(LIMITS)) if (fits(spec, value?.limits?.[name])) limits[name] = value.limits[name];
  const list = v => (Array.isArray(v) ? v.filter(x => typeof x === "string" && x).slice(0, MAX_SITES) : []);
  saved = { limits, blocked: list(value?.blocked), trusted: list(value?.trusted) };
}
async function load(db) {
  const row = await db.get("SELECT value FROM app_settings WHERE key=?", KEY);
  let value = {};
  try { value = row ? JSON.parse(row.value) : {}; } catch { value = {}; }
  use(value);
}
async function store(db, next) {
  await db.run("INSERT INTO app_settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", KEY, JSON.stringify(next));
  use(next);
}

// null or "" puts a limit back to the server's own setting.
async function saveLimits(db, changes) {
  const limits = { ...saved.limits };
  for (const [name, raw] of Object.entries(changes || {})) {
    const spec = Object.hasOwn(LIMITS, name) ? LIMITS[name] : null;
    if (!spec) throw fail("Unknown Zorple limit.");
    if (raw === null || raw === "") { delete limits[name]; continue; }
    const n = Number(raw);
    if (!fits(spec, n)) throw fail(`${spec.label}: use a whole number from ${spec.min} to ${spec.max}.`);
    limits[name] = n;
  }
  await store(db, { ...saved, limits });
}

function siteList(value) {
  const items = (Array.isArray(value) ? value : String(value || "").split(/[\s,]+/)).map(domain).filter(Boolean);
  const bad = items.find(s => s.length > 100 || !/^([a-z0-9-]+\.)+[a-z][a-z0-9-]+$/.test(s));
  if (bad) throw fail(`"${bad.slice(0, 60)}" doesn't look like a website. Use addresses like example.com.`);
  const unique = [...new Set(items)];
  if (unique.length > MAX_SITES) throw fail(`You can list up to ${MAX_SITES} websites.`);
  return unique;
}
const saveSites = (db, { blocked, trusted } = {}) => store(db, { ...saved, blocked: siteList(blocked), trusted: siteList(trusted) });

const describe = () => ({
  limits: Object.entries(LIMITS).map(([name, s]) => ({ name, label: s.label, value: limit(name), saved: saved.limits[name] ?? null, fallback: fallback(name), min: s.min, max: s.max })),
  ...sites()
});

module.exports = { LIMITS, limit, sites, use, load, saveLimits, saveSites, describe };
