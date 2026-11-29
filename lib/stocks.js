// Ezer Stocks (Max): live prices, charts and ideas that adapt to the member's answers.
// Prices: Yahoo Finance's public chart data, with Stooq as a backup. Cached for a couple of minutes.
// Ideas are a transparent score from real numbers (trend, momentum, how much it swings, dividends) weighted by
// the member's answers. It's information to research, not financial advice; Sam never invents numbers.
const httpError = (status, message) => Object.assign(new Error(message), { status });
let fetchImpl = (...a) => fetch(...a);
const _setFetch = f => { fetchImpl = f; cache.clear(); };

// name, sector, region, tags (div = pays a dividend; etf; avoid flags: tobacco, weapons, fossil, gambling, alcohol)
const UNIVERSE = {
  AAPL: ["Apple", "tech", "us", ["div"]], MSFT: ["Microsoft", "tech", "us", ["div"]], NVDA: ["Nvidia", "tech", "us", []], GOOGL: ["Alphabet (Google)", "tech", "us", ["div"]],
  AMZN: ["Amazon", "consumer", "us", []], META: ["Meta (Facebook)", "tech", "us", ["div"]], TSLA: ["Tesla", "auto", "us", []], AMD: ["AMD", "tech", "us", []],
  NFLX: ["Netflix", "media", "us", []], DIS: ["Disney", "media", "us", ["div"]], JPM: ["JPMorgan Chase", "finance", "us", ["div"]], V: ["Visa", "finance", "us", ["div"]],
  MA: ["Mastercard", "finance", "us", ["div"]], JNJ: ["Johnson & Johnson", "health", "us", ["div"]], UNH: ["UnitedHealth", "health", "us", ["div"]], LLY: ["Eli Lilly", "health", "us", ["div"]],
  PG: ["Procter & Gamble", "consumer", "us", ["div"]], KO: ["Coca-Cola", "consumer", "us", ["div"]], PEP: ["PepsiCo", "consumer", "us", ["div"]], WMT: ["Walmart", "consumer", "us", ["div"]],
  COST: ["Costco", "consumer", "us", ["div"]], MCD: ["McDonald's", "consumer", "us", ["div"]], NKE: ["Nike", "consumer", "us", ["div"]], XOM: ["ExxonMobil", "energy", "us", ["div", "fossil"]],
  NEE: ["NextEra Energy (renewables)", "energy", "us", ["div", "green"]], ENPH: ["Enphase (solar)", "energy", "us", ["green"]], LMT: ["Lockheed Martin", "industrial", "us", ["div", "weapons"]],
  MO: ["Altria", "consumer", "us", ["div", "tobacco"]], DKNG: ["DraftKings", "media", "us", ["gambling"]], RBLX: ["Roblox", "gaming", "us", []], EA: ["Electronic Arts", "gaming", "us", ["div"]],
  NTDOY: ["Nintendo", "gaming", "us", ["div"]], SONY: ["Sony", "gaming", "us", ["div"]],
  "AZN.L": ["AstraZeneca", "health", "uk", ["div"]], "SHEL.L": ["Shell", "energy", "uk", ["div", "fossil"]], "HSBA.L": ["HSBC", "finance", "uk", ["div"]], "ULVR.L": ["Unilever", "consumer", "uk", ["div"]],
  "GSK.L": ["GSK", "health", "uk", ["div"]], "RR.L": ["Rolls-Royce", "industrial", "uk", ["weapons"]], "LLOY.L": ["Lloyds Bank", "finance", "uk", ["div"]], "TSCO.L": ["Tesco", "consumer", "uk", ["div"]],
  "BATS.L": ["British American Tobacco", "consumer", "uk", ["div", "tobacco"]], "BA.L": ["BAE Systems", "industrial", "uk", ["div", "weapons"]], "DGE.L": ["Diageo", "consumer", "uk", ["div", "alcohol"]], ARM: ["Arm Holdings", "tech", "us", []],
  SPY: ["S&P 500 index fund (500 big US companies)", "fund", "us", ["etf", "div"]], QQQ: ["Nasdaq-100 index fund (big tech)", "fund", "us", ["etf"]], "VWRL.L": ["Vanguard FTSE All-World (whole world)", "fund", "uk", ["etf", "div"]],
  "ISF.L": ["iShares FTSE 100 (100 biggest UK companies)", "fund", "uk", ["etf", "div"]]
};
const SECTORS = { tech: "Tech", gaming: "Gaming", consumer: "Shops & brands", finance: "Banks & payments", health: "Health & medicine", energy: "Energy", industrial: "Industry & aerospace", media: "Media & entertainment", auto: "Cars", fund: "Index funds (spread out)" };
const AVOIDS = { tobacco: "Tobacco", weapons: "Weapons & defence", fossil: "Oil & gas", gambling: "Gambling", alcohol: "Alcohol" };
const QUESTIONS = {
  experience: { q: "How much do you know about investing?", o: { new: "I'm new to it", some: "A bit", lots: "Quite a lot" } },
  goal: { q: "What's your main goal?", o: { growth: "Grow my money over time", income: "Regular income (dividends)", learn: "Just learning how it works", fun: "Follow companies I like" } },
  risk: { q: "How would you feel if a share dropped 20% in a month?", o: { low: "Very worried: keep it steady", medium: "Uneasy, but I'd wait", high: "Fine, that's investing" } },
  horizon: { q: "How long would you keep money invested?", o: { short: "Under a year", medium: "1–5 years", long: "5+ years" } },
  region: { q: "Which markets?", o: { both: "UK and US", uk: "Mostly UK", us: "Mostly US" } }
};

const cache = new Map(), TTL = 2 * 60 * 1000;
const sym = s => String(s || "").toUpperCase().trim();
const validSym = s => /^[A-Z0-9][A-Z0-9.\-^=]{0,14}$/.test(s);
async function getJSON(url) { const r = await fetchImpl(url, { headers: { "User-Agent": "Mozilla/5.0 (Ezer stocks)", Accept: "application/json,text/csv,*/*" }, signal: AbortSignal.timeout(12000) }); if (!r.ok) throw new Error("HTTP " + r.status); return r; }
async function fromYahoo(s) {
  const r = await getJSON(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(s)}?range=1y&interval=1d&includePrePost=false`);
  const d = (await r.json())?.chart?.result?.[0]; if (!d?.timestamp) throw new Error("no data");
  const close = d.indicators?.quote?.[0]?.close || [], pts = d.timestamp.map((t, i) => [t * 1000, close[i]]).filter(p => Number.isFinite(p[1]));
  const m = d.meta || {}; const price = Number(m.regularMarketPrice) || pts.at(-1)?.[1];
  return { symbol: s, name: m.longName || m.shortName || null, currency: m.currency || "USD", price, prevClose: Number(m.chartPreviousClose ?? m.previousClose) || null, marketTime: m.regularMarketTime ? m.regularMarketTime * 1000 : pts.at(-1)?.[0], exchange: m.exchangeName || null, points: pts, source: "Yahoo Finance" };
}
async function fromStooq(s) {
  const st = s.endsWith(".L") ? s.slice(0, -2).toLowerCase() + ".uk" : s.includes(".") ? s.toLowerCase() : s.toLowerCase() + ".us";
  const r = await getJSON(`https://stooq.com/q/d/l/?s=${encodeURIComponent(st)}&i=d`);
  const rows = (await r.text()).trim().split("\n").slice(1).map(l => l.split(",")).filter(x => x.length >= 5 && Number.isFinite(+x[4]));
  if (rows.length < 5) throw new Error("no data");
  const pts = rows.slice(-260).map(x => [Date.parse(x[0] + "T21:00:00Z"), +x[4]]);
  return { symbol: s, name: null, currency: s.endsWith(".L") ? "GBp" : "USD", price: pts.at(-1)[1], prevClose: pts.at(-2)?.[1] || null, marketTime: pts.at(-1)[0], exchange: null, points: pts, source: "Stooq" };
}
async function history(symbol) {
  const s = sym(symbol); if (!validSym(s)) throw httpError(400, "That isn't a valid stock symbol.");
  const c = cache.get(s); if (c && Date.now() - c.at < TTL) return c.data;
  let data = null, err = null;
  for (const f of [fromYahoo, fromStooq]) { try { data = await f(s); break; } catch (e) { err = e; } }
  if (!data) { if (c) return { ...c.data, stale: true }; throw httpError(404, `Couldn't get live prices for ${s}. Check the symbol (UK shares end in .L, e.g. TSCO.L), or try again in a minute.`); }
  const u = UNIVERSE[s]; data.name = u?.[0] || data.name || s;
  // London prices come in pence (GBp): show pounds.
  if (data.currency === "GBp" || data.currency === "GBX") { data.currency = "GBP"; data.price /= 100; if (data.prevClose) data.prevClose /= 100; data.points = data.points.map(([t, v]) => [t, v / 100]); }
  const out = { ...data, metrics: metrics(data), sector: u?.[1] || null, region: u?.[2] || (s.endsWith(".L") ? "uk" : "us"), tags: u?.[3] || [] };
  cache.set(s, { at: Date.now(), data: out }); return out;
}
function metrics(d) {
  const v = d.points.map(p => p[1]), n = v.length, last = d.price ?? v[n - 1];
  const back = days => { const t = (d.points.at(-1)?.[0] || Date.now()) - days * 864e5; const p = d.points.find(x => x[0] >= t); return p ? p[1] : v[0]; };
  const pct = (a, b) => (a && b ? (a / b - 1) * 100 : null);
  const rets = []; for (let i = 1; i < n; i++) rets.push(Math.log(v[i] / v[i - 1]));
  const recent = rets.slice(-60), mean = recent.reduce((a, b) => a + b, 0) / (recent.length || 1);
  const vol = Math.sqrt(recent.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, recent.length - 1)) * Math.sqrt(252) * 100;
  const sma = k => (n >= k ? v.slice(-k).reduce((a, b) => a + b, 0) / k : null);
  let peak = -Infinity, dd = 0; for (const x of v) { peak = Math.max(peak, x); dd = Math.min(dd, x / peak - 1); }
  const hi = Math.max(...v), lo = Math.min(...v);
  return { day: pct(last, d.prevClose), w1: pct(last, back(7)), m1: pct(last, back(30)), m3: pct(last, back(91)), m6: pct(last, back(182)), y1: pct(last, v[0]),
    volatility: Number.isFinite(vol) ? vol : null, maxDrawdown: dd * 100, sma50: sma(50), sma200: sma(200), high52: hi, low52: lo, fromHigh: pct(last, hi),
    upDays: rets.slice(-20).filter(x => x > 0).length, trend: sma(50) && sma(200) ? (last > sma(50) && sma(50) > sma(200) ? "up" : last < sma(50) && sma(50) < sma(200) ? "down" : "mixed") : "mixed" };
}

function cleanProfile(p = {}) {
  const o = {};
  for (const [k, def] of Object.entries(QUESTIONS)) if (def.o[p[k]]) o[k] = p[k];
  if (Array.isArray(p.sectors)) o.sectors = [...new Set(p.sectors)].filter(x => SECTORS[x]).slice(0, 10);
  if (Array.isArray(p.avoid)) o.avoid = [...new Set(p.avoid)].filter(x => AVOIDS[x]);
  if (Array.isArray(p.watch)) o.watch = [...new Set(p.watch.map(sym))].filter(validSym).slice(0, 30);
  o.answered = !!p.answered; return o;
}
// The score: easy to explain. Every point comes from a real number.
function score(s, p = {}) {
  const m = s.metrics, why = [];
  if (m.y1 == null || m.volatility == null) return { score: -999, why: ["Not enough price history"] };
  const riskW = { low: 1.6, medium: 1, high: 0.5 }[p.risk || "medium"], horizon = p.horizon || "medium";
  let sc = 0;
  const mom = horizon === "short" ? (m.m1 * 0.5 + m.m3 * 0.5) : horizon === "long" ? (m.y1 * 0.6 + m.m6 * 0.4) : (m.m3 * 0.4 + m.y1 * 0.6);
  sc += Math.max(-40, Math.min(60, mom)) * 0.6;
  if (m.trend === "up") { sc += 8; why.push("Steady uptrend (above its 50- and 200-day averages)"); } else if (m.trend === "down") { sc -= 10; why.push("In a downtrend right now"); }
  sc -= Math.max(0, m.volatility - 20) * 0.35 * riskW;
  if (m.volatility < 22) why.push("Usually moves calmly"); else if (m.volatility > 45) why.push("Big swings: riskier");
  if (m.y1 > 25) why.push(`Up ${Math.round(m.y1)}% in a year`); else if (m.y1 < -15) why.push(`Down ${Math.round(-m.y1)}% in a year`);
  if (s.tags.includes("div") && (p.goal === "income" || p.risk === "low")) { sc += 6; why.push("Pays dividends"); }
  if (s.tags.includes("etf")) { sc += p.experience === "new" || p.risk === "low" || p.goal === "learn" ? 10 : 2; why.push("Index fund: spreads your money over many companies"); }
  if (p.sectors?.includes(s.sector)) { sc += 7; why.push(`In a sector you picked (${SECTORS[s.sector]})`); }
  if (m.fromHigh != null && m.fromHigh < -30) { sc -= 5 * riskW; why.push(`${Math.round(-m.fromHigh)}% below its 1-year high`); }
  return { score: Math.round(sc * 10) / 10, why: why.slice(0, 4) };
}
function universeFor(p = {}) {
  return Object.entries(UNIVERSE).filter(([s, [, sector, region, tags]]) => (!p.region || p.region === "both" || p.region === region) && !(p.avoid || []).some(a => tags.includes(a))).map(([s]) => s);
}
async function board(p = {}, { limit = 60 } = {}) {
  const syms = [...new Set([...universeFor(p), ...(p.watch || [])])].slice(0, limit);
  const out = [], errors = [];
  for (let i = 0; i < syms.length; i += 8) {
    const got = await Promise.all(syms.slice(i, i + 8).map(s => history(s).then(h => h, e => { errors.push(`${s}: ${e.message}`); return null; })));
    out.push(...got.filter(Boolean));
  }
  const rows = out.map(s => { const sc = score(s, p); return { symbol: s.symbol, name: s.name, currency: s.currency, price: s.price, sector: s.sector, region: s.region, tags: s.tags, metrics: s.metrics, spark: spark(s.points, 30), score: sc.score, why: sc.why, watched: (p.watch || []).includes(s.symbol), source: s.source, stale: !!s.stale, marketTime: s.marketTime }; });
  rows.sort((a, b) => b.score - a.score);
  return { stocks: rows, ideas: rows.filter(r => r.score > -999).slice(0, 6).map(r => r.symbol), errors: errors.slice(0, 5), updatedAt: new Date().toISOString() };
}
function spark(points, days) { const t = (points.at(-1)?.[0] || 0) - days * 864e5; return points.filter(p => p[0] >= t).map(p => Math.round(p[1] * 100) / 100); }
function detail(h, range = "3m") {
  const days = { "1w": 7, "1m": 31, "3m": 92, "6m": 183, "1y": 366 }[range] || 92;
  const t = (h.points.at(-1)?.[0] || 0) - days * 864e5, pts = h.points.filter(p => p[0] >= t);
  return { symbol: h.symbol, name: h.name, currency: h.currency, price: h.price, prevClose: h.prevClose, marketTime: h.marketTime, exchange: h.exchange, source: h.source, stale: !!h.stale, sector: h.sector, tags: h.tags, metrics: h.metrics, range, points: pts };
}
// What Sam gets when asked to explain: only the real numbers above.
function brief(h, p) {
  const m = h.metrics, f = x => (x == null ? "n/a" : (Math.round(x * 10) / 10) + "%");
  return `${h.name} (${h.symbol}), ${h.currency} ${h.price?.toFixed(2)}. Today ${f(m.day)}, 1 week ${f(m.w1)}, 1 month ${f(m.m1)}, 3 months ${f(m.m3)}, 1 year ${f(m.y1)}. Yearly swing size (volatility) ${f(m.volatility)}, worst drop in the year ${f(m.maxDrawdown)}, ${f(m.fromHigh)} from its 1-year high. Trend: ${m.trend}. Sector: ${SECTORS[h.sector] || "unknown"}. ${h.tags.includes("div") ? "Pays dividends." : ""} ${h.tags.includes("etf") ? "It's an index fund." : ""}`;
}
module.exports = { UNIVERSE, SECTORS, AVOIDS, QUESTIONS, history, metrics, score, board, detail, brief, cleanProfile, universeFor, validSym, _setFetch };
