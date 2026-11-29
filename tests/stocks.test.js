// Ezer Stocks: Yahoo data parsing (and Stooq backup), pence → pounds, metrics, scoring that follows the member's
// answers, exclusions, caching, and validation. The network is faked with each source's real response shape.
const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("stocks");
const S = require(repo + "/lib/stocks.js");
const day = 864e5, now = Date.UTC(2026, 10, 27, 21);
// a series: steady up, steady down, or wild
function series(kind, start = 100) { const out = []; let v = start; for (let i = 260; i >= 0; i--) { const t = now - i * day; v = kind === "up" ? v * 1.0015 : kind === "down" ? v * 0.998 : v * (1 + (i % 2 ? 0.06 : -0.055)); out.push([t, v]); } return out; }
const SHAPES = { AAPL: "up", TSLA: "wild", NKE: "down", SPY: "up", "AZN.L": "up", "BATS.L": "up" };
let calls = 0, yahooDown = false;
S._setFetch(async url => {
  calls++;
  const y = url.match(/finance\/chart\/([^?]+)/);
  if (y && !yahooDown) { const sym = decodeURIComponent(y[1]); const pts = series(SHAPES[sym] || "up", sym.endsWith(".L") ? 4000 : 100);
    return { ok: true, status: 200, json: async () => ({ chart: { result: [{ meta: { currency: sym.endsWith(".L") ? "GBp" : "USD", regularMarketPrice: pts.at(-1)[1], chartPreviousClose: pts.at(-2)[1], regularMarketTime: pts.at(-1)[0] / 1000, exchangeName: "NMS" }, timestamp: pts.map(p => p[0] / 1000), indicators: { quote: [{ close: pts.map(p => p[1]) }] } }] } }) }; }
  if (url.includes("stooq.com")) { const pts = series("up"); return { ok: true, status: 200, text: async () => "Date,Open,High,Low,Close,Volume\n" + pts.map(p => new Date(p[0]).toISOString().slice(0, 10) + ",1,1,1," + p[1] + ",1").join("\n") }; }
  return { ok: false, status: 404, json: async () => ({}), text: async () => "" };
});
(async () => {
  await t("parses Yahoo data: price, change, metrics; London prices turned from pence into pounds", async () => {
    const a = await S.history("aapl"); assert.equal(a.symbol, "AAPL"); assert.equal(a.name, "Apple"); assert.equal(a.currency, "USD"); assert.ok(a.points.length > 200);
    assert.ok(a.metrics.y1 > 30 && a.metrics.day > 0 && a.metrics.trend === "up"); assert.ok(a.metrics.volatility < 5);
    const z = await S.history("AZN.L"); assert.equal(z.currency, "GBP"); assert.ok(z.price > 40 && z.price < 100, "4000p → £40+");
  });
  await t("caches for a couple of minutes; falls back to Stooq if Yahoo fails", async () => {
    const before = calls; await S.history("AAPL"); assert.equal(calls, before);
    yahooDown = true; const m = await S.history("MSFT"); assert.equal(m.source, "Stooq"); assert.ok(m.price > 0); yahooDown = false;
  });
  await t("bad symbols are refused; unknown symbols that don't exist fail honestly", async () => {
    await assert.rejects(S.history("../etc"), /valid stock symbol/); await assert.rejects(S.history(""), /valid/);
    yahooDown = true; S._setFetch(async () => ({ ok: false, status: 404 })); await assert.rejects(S.history("ZZZZ"), /Couldn't get live prices/);
  });
  await t("scoring follows the answers: calm/funds for careful beginners, swings penalised more for low risk", async () => {
    const up = { metrics: S.metrics({ points: series("up"), price: series("up").at(-1)[1], prevClose: series("up").at(-2)[1] }), tags: ["div"], sector: "tech" };
    const wild = { metrics: S.metrics({ points: series("wild"), price: series("wild").at(-1)[1], prevClose: series("wild").at(-2)[1] }), tags: [], sector: "auto" };
    const etf = { ...up, tags: ["etf", "div"], sector: "fund" };
    assert.ok(S.score(up, {}).score > S.score(wild, {}).score);
    assert.ok(S.score(wild, { risk: "low" }).score < S.score(wild, { risk: "high" }).score);
    assert.ok(S.score(etf, { experience: "new" }).score > S.score(up, { experience: "new" }).score);
    assert.ok(S.score(up, { sectors: ["tech"] }).score > S.score(up, {}).score);
    assert.ok(S.score(up, {}).why.some(w => /uptrend/.test(w))); assert.ok(S.score(wild, {}).why.some(w => /swings/.test(w)));
  });
  await t("exclusions and region: tobacco/weapons/oil left out completely; UK-only shows UK", () => {
    const u = S.universeFor({ avoid: ["tobacco", "weapons", "fossil"] });
    for (const s of ["MO", "BATS.L", "LMT", "BA.L", "XOM", "SHEL.L"]) assert.ok(!u.includes(s), s);
    assert.ok(S.universeFor({ region: "uk" }).every(s => S.UNIVERSE[s][2] === "uk"));
  });
  await t("profile answers are cleaned (unknown values dropped)", () => {
    assert.deepEqual(S.cleanProfile({ risk: "high", goal: "yolo", sectors: ["tech", "x"], avoid: ["tobacco", "y"], watch: ["aapl", "../x"], answered: 1 }), { risk: "high", sectors: ["tech"], avoid: ["tobacco"], watch: ["AAPL"], answered: true });
  });
  await t("board: ranked ideas with sparklines and reasons", async () => {
    S._setFetch(async url => { const y = url.match(/finance\/chart\/([^?]+)/); const sym = y && decodeURIComponent(y[1]); if (!y) return { ok: false, status: 404 }; const pts = series(SHAPES[sym] || (sym.length % 3 ? "up" : "down"));
      return { ok: true, status: 200, json: async () => ({ chart: { result: [{ meta: { currency: "USD", regularMarketPrice: pts.at(-1)[1], chartPreviousClose: pts.at(-2)[1] }, timestamp: pts.map(p => p[0] / 1000), indicators: { quote: [{ close: pts.map(p => p[1]) }] } }] } }) }; });
    const b = await S.board({ region: "us", avoid: ["gambling"] });
    assert.ok(b.stocks.length > 20); assert.equal(b.ideas.length, 6); assert.ok(!b.stocks.some(s => s.symbol === "DKNG"));
    assert.ok(b.stocks[0].score >= b.stocks.at(-1).score); assert.ok(b.stocks[0].spark.length > 15); assert.ok(Array.isArray(b.stocks[0].why));
    const d = S.detail(await S.history("AAPL"), "1m"); assert.ok(d.points.length >= 20 && d.points.length <= 33);
  });
  done("stocks");
})();
