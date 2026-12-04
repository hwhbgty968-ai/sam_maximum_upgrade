"use strict";
// A quick live check of the test site (staging) before its changes are allowed to go live: the main pages must answer
// without server errors. It only reads public pages and never sends anything.
const CHECKS = [
  { path: "/healthz", expect: r => r.status === 200, note: "health check" },
  { path: "/", expect: (r, body) => r.status === 200 && /<html/i.test(body) && /<script/i.test(body), note: "home page" },
  { path: "/pricing", expect: r => r.status === 200, note: "pricing page" }
];

async function smoke(baseUrl, { fetchImpl = (...a) => fetch(...a), timeoutMs = 15000, checks = CHECKS } = {}) {
  const base = String(baseUrl || "").replace(/\/+$/, "");
  if (!/^https:\/\/[\w.-]+/.test(base)) return { ok: false, skipped: true, checks: [], message: "No test site address is set." };
  const out = [];
  for (const c of checks) {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const r = await fetchImpl(base + c.path, { signal: ctl.signal, redirect: "follow", headers: { "user-agent": "ezer-upgrade-smoke" } });
      const body = c.path === "/" ? await r.text() : "";
      out.push({ path: c.path, status: r.status, ok: !!c.expect(r, body), note: c.note });
    } catch (e) { out.push({ path: c.path, status: 0, ok: false, note: c.note, error: String(e.name === "AbortError" ? "timed out" : e.message).slice(0, 120) }); }
    finally { clearTimeout(timer); }
  }
  const bad = out.filter(x => !x.ok);
  return { ok: !bad.length, checks: out, message: bad.length ? "The test site failed: " + bad.map(b => `${b.note} (${b.error || "HTTP " + b.status})`).join(", ") + "." : "The test site's main pages all answered." };
}

module.exports = { smoke, CHECKS };
