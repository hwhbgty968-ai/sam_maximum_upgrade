"use strict";
const assert = require("node:assert");
const { runAgent, parseAction } = require("../lib/upgrade-agent");

let pass = 0, fail = 0;
const t = async (name, fn) => { try { await fn(); pass++; console.log("  ✅ " + name); } catch (e) { fail++; console.log("  ❌ " + name + " → " + e.message); } };

// A tiny fake repo and a scripted "model".
const FILES = { "lib/a.js": "const x = 1;\nmodule.exports = x;\n" };
const deps = (script, extra = {}) => {
  let i = 0; const seen = [];
  return {
    seen,
    d: {
      request: "make x equal 2", system: "sys", log: () => {}, listFiles: () => [{ path: "lib/a.js" }],
      readFile: rel => FILES[rel] ?? null, search: () => [{ path: "lib/a.js", score: 5, seen: ["1: const x = 1;"] }],
      applyEdits: (get, edits) => {
        const out = {};
        for (const e of edits) { const cur = out[e.path] ? out[e.path].after : get(e.path); if (e.create) { out[e.path] = { before: null, after: e.content }; continue; } if (!cur || cur.split(e.search).length !== 2) throw new Error("text not found once"); out[e.path] = { before: cur, after: cur.replace(e.search, e.replace) }; }
        return out;
      },
      checkSyntax: () => [], selfTest: () => ({ problems: [], ran: ["a tests"] }),
      ask: async m => { seen.push(m[m.length - 1].content); return { text: JSON.stringify(script[i++]), model: "fake", provider: "fake" }; },
      ...extra
    }
  };
};

(async () => {
  await t("parseAction pulls one JSON action out of chatty text", () => {
    assert.equal(parseAction('ok {"action":"read","path":"a"} thanks').action, "read");
    assert.equal(parseAction("no json"), null); assert.equal(parseAction('{"x":1}'), null);
  });

  await t("search, read, edit, check, finish: returns the edits and the model's summary", async () => {
    const { d, seen } = deps([
      { action: "search", query: "x" }, { action: "read", path: "lib/a.js" },
      { action: "edit", path: "lib/a.js", search: "const x = 1;", replace: "const x = 2;" },
      { action: "check" }, { action: "finish", noTestReason: "n/a", title: "x is 2", summary: "done", details: ["changed x"], risks: [], tests: ["a"], suggestions: [] }]);
    const r = await runAgent(d);
    assert.equal(r.title, "x is 2"); assert.equal(r.edits.length, 1); assert.equal(r.edits[0].replace, "const x = 2;");
    assert.ok(seen.some(s => /1: const x = 1;/.test(s)), "the model was shown numbered lines");
    assert.ok(seen.some(s => /PASSED/.test(s)));
  });

  await t("an edit that doesn't match is refused and not recorded; the model can retry", async () => {
    const { d, seen } = deps([
      { action: "edit", path: "lib/a.js", search: "nope", replace: "x" },
      { action: "edit", path: "lib/a.js", search: "const x = 1;", replace: "const x = 3;" },
      { action: "check" }, { action: "finish", noTestReason: "n/a", title: "t", summary: "s" }]);
    const r = await runAgent(d);
    assert.equal(r.edits.length, 1); assert.ok(seen.some(s => /NOT APPLIED/.test(s)));
  });

  await t("cannot finish before a passing check; a failing check is shown and can be fixed", async () => {
    let n = 0;
    const { d, seen } = deps([
      { action: "edit", path: "lib/a.js", search: "const x = 1;", replace: "const x = (;" },
      { action: "finish", noTestReason: "n/a", title: "t", summary: "s" }, { action: "check" },
      { action: "edit", path: "lib/a.js", search: "const x = (;", replace: "const x = 2;" },
      { action: "check" }, { action: "finish", noTestReason: "n/a", title: "t", summary: "fixed" }],
      { checkSyntax: f => (/\(;/.test(Object.values(f)[0].after) ? ["lib/a.js: Unexpected token ';'"] : []) });
    const r = await runAgent(d);
    assert.ok(seen.some(s => /run a check that passes/.test(s)), "early finish refused");
    assert.ok(seen.some(s => /FAILED[\s\S]*Unexpected token/.test(s)), "failure shown to the model");
    assert.equal(r.summary, "fixed"); assert.equal(r.edits.length, 2);
  });

  await t("editing after a passing check requires checking again", async () => {
    const { d, seen } = deps([
      { action: "edit", path: "lib/a.js", search: "const x = 1;", replace: "const x = 2;" }, { action: "check" },
      { action: "edit", path: "lib/a.js", search: "const x = 2;", replace: "const x = 5;" }, { action: "finish", noTestReason: "n/a", title: "t", summary: "s" },
      { action: "check" }, { action: "finish", noTestReason: "n/a", title: "t", summary: "s2" }]);
    const r = await runAgent(d);
    assert.equal(r.summary, "s2"); assert.ok(seen.some(s => /run a check that passes/.test(s)));
  });

  await t("no code change is allowed: finish with no edits", async () => {
    const { d } = deps([{ action: "finish", noTestReason: "n/a", title: "No change", summary: "It already works." }]);
    const r = await runAgent(d); assert.equal(r.edits.length, 0);
  });

  await t("tests-first gate: code changed with no test is nudged once; a test edit or a stated reason lets it finish", async () => {
    const edit = { action: "edit", path: "lib/a.js", search: "const x = 1;", replace: "const x = 2;" };
    const a = deps([edit, { action: "check" }, { action: "finish", title: "t", summary: "s" }, { action: "finish", title: "t", summary: "s2" }]);
    const r1 = await runAgent(a.d); assert.equal(r1.summary, "s2"); assert.ok(a.seen.some(x => /no test in tests/.test(x)));
    const b = deps([edit, { action: "create", path: "tests/a.test.js", content: "// t" }, { action: "check" }, { action: "finish", title: "t", summary: "ok" }]);
    const r2 = await runAgent(b.d); assert.equal(r2.summary, "ok"); assert.ok(!b.seen.some(x => /no test in tests/.test(x)));
    const c = deps([edit, { action: "check" }, { action: "finish", title: "t", summary: "r", noTestReason: "pure wording change" }]);
    const r3 = await runAgent(c.d); assert.ok(r3.tests.some(x => /pure wording change/.test(x)));
  });

  await t("plan-only mode: can search and read, refuses edits, returns steps and files without edits", async () => {
    const { d, seen } = deps([{ action: "search", query: "x" }, { action: "edit", path: "lib/a.js", search: "a", replace: "b" },
      { action: "finish", title: "Plan", summary: "s", steps: ["1. edit lib/a.js"], files: ["lib/a.js"], risks: ["r"], tests: ["t"], questions: [] }], { planOnly: true });
    const r = await runAgent(d);
    assert.deepEqual(r.edits, []); assert.deepEqual(r.files, ["lib/a.js"]); assert.deepEqual(r.details, ["1. edit lib/a.js"]);
    assert.ok(seen.some(x => /planning only/.test(x)));
  });

  await t("garbage replies are corrected, and it gives up after maxSteps", async () => {
    const { d, seen } = deps(Array.from({ length: 5 }, () => ({ nothing: true })), { maxSteps: 4 });
    await assert.rejects(() => runAgent(d), /ran out of steps/);
    assert.ok(seen.some(s => /not a single JSON action/.test(s)));
  });

  console.log(`upgrade-agent.js: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
