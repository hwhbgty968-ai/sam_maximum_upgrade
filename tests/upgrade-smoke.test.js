"use strict";
const assert = require("node:assert");
const { smoke } = require("../lib/upgrade-smoke");
let pass = 0, fail = 0;
const t = async (name, fn) => { try { await fn(); pass++; console.log("  ✅ " + name); } catch (e) { fail++; console.log("  ❌ " + name + " → " + e.message); } };
const fakeFetch = map => async url => { const path = url.replace(/^https:\/\/[^/]+/, ""); const r = map[path] ?? { status: 404, body: "" }; if (r.throw) throw new Error(r.throw); return { status: r.status, text: async () => r.body || "" }; };
const GOOD = { "/healthz": { status: 200 }, "/": { status: 200, body: "<html><script>1</script></html>" }, "/pricing": { status: 200 } };

(async () => {
  await t("all main pages answering passes", async () => {
    const r = await smoke("https://test.example.com/", { fetchImpl: fakeFetch(GOOD) });
    assert.equal(r.ok, true); assert.equal(r.checks.length, 3);
  });
  await t("a 500 on any page fails and names it", async () => {
    const r = await smoke("https://test.example.com", { fetchImpl: fakeFetch({ ...GOOD, "/pricing": { status: 500 } }) });
    assert.equal(r.ok, false); assert.match(r.message, /pricing page \(HTTP 500\)/);
  });
  await t("a blank home page (no html/script) fails", async () => {
    const r = await smoke("https://test.example.com", { fetchImpl: fakeFetch({ ...GOOD, "/": { status: 200, body: "oops" } }) });
    assert.equal(r.ok, false);
  });
  await t("a network error or timeout fails instead of throwing", async () => {
    const r = await smoke("https://test.example.com", { fetchImpl: fakeFetch({ ...GOOD, "/healthz": { throw: "ECONNREFUSED" } }) });
    assert.equal(r.ok, false); assert.match(r.message, /ECONNREFUSED/);
  });
  await t("no usable address is skipped, never sent anywhere", async () => {
    for (const u of ["", "http://insecure.example.com", "javascript:alert(1)"]) { const r = await smoke(u, { fetchImpl: () => { throw new Error("must not fetch"); } }); assert.equal(r.skipped, true, u); }
  });
  console.log(`upgrade-smoke.js: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
