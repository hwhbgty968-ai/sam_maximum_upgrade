// A member's own job applications. Kept per account, in their export and removed with the account.
const crypto = require("crypto");
const { db } = require("./db");
const MAX = 100;
const STATUSES = ["interested", "applied", "interview", "offer", "rejected"];
const key = userId => `jobs_user:${Number(userId)}`;
const error = (status, message) => Object.assign(new Error(message), { status });
const text = (v, n) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const date = v => (/^\d{4}-\d\d-\d\d$/.test(String(v || "")) ? String(v) : "");

async function list(userId) {
  try { const v = JSON.parse((await db.get("SELECT value FROM app_settings WHERE key=?", key(userId)))?.value || "[]"); return Array.isArray(v) ? v : []; }
  catch { return []; }
}
const write = (userId, v) => db.run("INSERT INTO app_settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", key(userId), JSON.stringify(v));
// One change at a time for each member, so two quick taps can't undo each other.
const queue = new Map();
function change(userId, edit) {
  const run = (queue.get(userId) || Promise.resolve()).catch(() => {}).then(async () => { const v = edit(await list(userId)); await write(userId, v); return v; });
  queue.set(userId, run);
  run.finally(() => { if (queue.get(userId) === run) queue.delete(userId); }).catch(() => {});
  return run;
}
function clean(input, before = {}) {
  const pick = (k, n) => (input?.[k] === undefined ? before[k] || "" : text(input[k], n));
  const job = { id: before.id || crypto.randomBytes(6).toString("hex"), company: pick("company", 80), role: pick("role", 80), note: pick("note", 300),
    status: input?.status === undefined ? before.status || "interested" : String(input.status), date: input?.date === undefined ? before.date || "" : date(input.date) };
  if (!job.company && !job.role) throw error(400, "Add the company or the job title.");
  if (!STATUSES.includes(job.status)) throw error(400, "Pick a status from the list.");
  return job;
}
const add = (userId, input) => change(userId, v => { if (v.length >= MAX) throw error(400, `You can track ${MAX} applications. Remove one first.`); return [clean(input), ...v]; });
const update = (userId, id, input) => change(userId, v => { if (!v.some(j => j.id === id)) throw error(404, "That application isn't in your list."); return v.map(j => (j.id === id ? clean(input, j) : j)); });
const remove = (userId, id) => change(userId, v => v.filter(j => j.id !== id));
const clear = userId => db.run("DELETE FROM app_settings WHERE key=?", key(userId));

module.exports = { MAX, STATUSES, list, add, update, remove, clear };
