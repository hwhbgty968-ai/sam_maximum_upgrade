// Before/after benchmark for Sam's instructions: every question is asked twice on the SAME model, once with the
// previous wording and once with the current one. It spends real provider money, so it only runs when the
// Creator starts it. Questions a provider failed to answer are reported, never scored.
const style = require("./sam-style");
const { SET } = require("./eval-set");
const KEY = "sam_benchmark";
const VARIANTS = [["before", style.PREVIOUS], ["after", style.CURRENT]];
const sleep = ms => new Promise(r => setTimeout(r, ms));
let running = null;

function summarise(rows, prices = {}) {
  const ids = [...new Set(rows.map(r => r.id))];
  const both = ids.filter(id => rows.filter(r => r.id === id && !r.error).length === 2); // fair: only questions both sides answered
  const side = name => {
    const rs = rows.filter(r => r.variant === name && both.includes(r.id));
    const sum = k => rs.reduce((a, r) => a + (r[k] || 0), 0);
    const price = rs[0] && prices[rs[0].model];
    return { passed: rs.filter(r => r.pass).length, of: rs.length, percent: rs.length ? Math.round(rs.filter(r => r.pass).length / rs.length * 100) : null,
      avgMs: rs.length ? Math.round(sum("ms") / rs.length) : null, inputTokens: sum("input"), outputTokens: sum("output"),
      costUsd: price ? +((sum("input") * price[0] + sum("output") * price[1]) / 1e6).toFixed(4) : null };
  };
  const categories = {};
  for (const r of rows) if (both.includes(r.id)) { const c = categories[r.category] = categories[r.category] || { before: 0, after: 0, of: 0 }; if (r.variant === "before") c.of++; if (r.pass) c[r.variant]++; }
  const failed = rows.filter(r => r.variant === "after" && !r.error && !r.pass).map(r => ({ id: r.id, prompt: r.prompt, answer: r.answer }));
  return { before: side("before"), after: side("after"), categories, compared: both.length, skipped: ids.length - both.length, errors: rows.filter(r => r.error).length, failed };
}

async function ask(ai, candidate, system, item, timeoutMs) {
  const t0 = Date.now(), ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await ai.complete({ signal: ctl.signal, candidates: [candidate], extra: { maxTokens: 4000 }, messages: [{ role: "system", content: system }, { role: "user", content: item.prompt }] });
    return { r, row: { ms: Date.now() - t0, model: r.model, input: r.usage?.input || 0, output: r.usage?.output || 0, pass: !!item.auto(r.text), answer: String(r.text).slice(0, 400), error: null } };
  } catch (e) {
    return { r: null, row: { ms: Date.now() - t0, model: candidate.model, pass: false, error: String(e.kind || e.message || e).slice(0, 120) } };
  } finally { clearTimeout(timer); }
}

async function run({ ai, candidate, questions = SET, pauseMs = 0, timeoutMs = 90000, onRow, onResult }) {
  const rows = [];
  let inARow = 0;
  for (const item of questions) for (const [variant, system] of VARIANTS) {
    const { r, row } = await ask(ai, candidate, system, item, timeoutMs);
    if (r) onResult?.(r);
    rows.push({ id: item.id, category: item.category, prompt: item.prompt, variant, ...row });
    onRow?.(rows);
    inARow = row.error ? inARow + 1 : 0; // stop early rather than hammer a provider that members are using
    if (inARow >= 6) throw new Error(`Stopped after 6 failed calls in a row (${row.error}). Try again later.`);
    if (pauseMs) await sleep(pauseMs);
  }
  return rows;
}

const prices = () => { try { return JSON.parse(process.env.MODEL_PRICES || "{}"); } catch { return {}; } };
async function save(db, value) {
  await db.run("INSERT INTO app_settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", KEY, JSON.stringify(value));
}
async function status(db) {
  let last = null;
  try { last = JSON.parse((await db.get("SELECT value FROM app_settings WHERE key=?", KEY))?.value || "null"); } catch {}
  if (last?.state === "running" && !running) last.state = "interrupted"; // the server restarted mid-run
  return { questions: SET.length, calls: SET.length * 2, last };
}
async function start({ ai, db, onResult, questions = SET, pauseMs = Number(process.env.BENCHMARK_PAUSE_MS ?? 1500) }) {
  if (running) throw Object.assign(new Error("A benchmark is already running."), { status: 409 });
  const candidate = ai.routeCandidates({ speed: "balanced" })[0];
  if (!candidate) throw Object.assign(new Error("No AI provider is configured."), { status: 503 });
  const base = { state: "running", startedAt: new Date().toISOString(), model: `${candidate.provider}:${candidate.model}`, total: questions.length, done: 0 };
  running = base;
  try { await save(db, base); } catch (e) { running = null; throw e; }
  const job = run({ ai, candidate, questions, pauseMs, onResult, onRow: rows => { base.done = Math.floor(rows.length / 2); if (rows.length % 20 === 0) save(db, base).catch(() => {}); } })
    .then(rows => save(db, { ...base, state: "done", done: questions.length, finishedAt: new Date().toISOString(), result: summarise(rows, prices()) }))
    .catch(e => save(db, { ...base, state: "failed", error: String(e.message || e).slice(0, 200) }))
    .finally(() => { running = null; });
  return Object.defineProperty({ ...base }, "job", { value: job }); // job: lets tests wait; never sent to the browser
}
module.exports = { run, summarise, start, status, VARIANTS };
