"use strict";
// Agent mode for Sam Upgrades: instead of one big guess, Sam works like a developer. He searches the code, reads the
// exact lines he needs, makes one edit at a time (each checked against the real file straight away), runs the syntax
// check and Ezer's own tests on his working copy, reads what failed, fixes it, and only then hands in the result.
// Pure logic: every capability (reading, searching, checking, asking the model) is passed in, so it is easy to test.

const MAX_READ = 220;       // lines per read
const MAX_OUT = 6000;       // characters of any tool result shown back to the model

const trim = (s, n = MAX_OUT) => { s = String(s ?? ""); return s.length > n ? s.slice(0, n) + "\n…(cut)" : s; };

function parseAction(text) {
  const s = String(text || ""), a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a < 0 || b <= a) return null;
  try { const j = JSON.parse(s.slice(a, b + 1)); return j && typeof j.action === "string" ? j : null; } catch { return null; }
}

const numbered = (content, start, end) => {
  const lines = String(content).split("\n"), s = Math.max(1, start | 0 || 1), e = Math.min(lines.length, Math.max(s, end | 0 || s + 119), s + MAX_READ - 1);
  return `(${lines.length} lines total; showing ${s}-${e})\n` + lines.slice(s - 1, e).map((l, i) => `${s + i}: ${l}`).join("\n");
};

const PROTOCOL = `You work on the real code like a careful senior developer, one step at a time. Reply with EXACTLY ONE JSON object per turn and nothing else.
Actions:
{"action":"search","query":"words or identifiers from the request"}            -> best-matching files with line hints
{"action":"read","path":"lib/x.js","start":1,"end":120}                          -> numbered lines (max ${MAX_READ} per read)
{"action":"edit","path":"lib/x.js","search":"exact text, once","replace":"new text"} -> applied to your working copy at once; you are told if it doesn't match
{"action":"create","path":"lib/new.js","content":"full file"}                    -> a new file
{"action":"check"}                                                                  -> syntax check plus Ezer's own tests on your working copy
{"action":"finish","title":"short","summary":"2-4 plain sentences","details":["what changed and why"],"risks":[],"tests":["what was tested"],"suggestions":[]}
Method: search, then READ the exact code before you edit it. Make small edits. After the edits, run "check" and fix every problem it reports. Add or update a test when behaviour changes. Only "finish" after a "check" has passed (or when no code change is the right answer: then finish without edits and explain why).`;

const PLAN_PROTOCOL = `You are planning a change to the real code like a careful senior developer. Do NOT edit anything. Reply with EXACTLY ONE JSON object per turn and nothing else.
Actions:
{"action":"search","query":"words or identifiers from the request"}
{"action":"read","path":"lib/x.js","start":1,"end":120}
{"action":"finish","title":"short","summary":"2-4 plain sentences on what you will do and why","steps":["numbered concrete steps, naming the exact files and functions"],"files":["every file you expect to change or add"],"risks":["what could go wrong"],"tests":["the tests you will add or run"],"questions":["anything you need the Creator to decide"]}
Search and READ the real code first so the plan names real files and functions. Keep the plan small and specific; if the request is too broad, say which small first step you would do.`;

async function runAgent({ request, instructions = "", feedback = null, system, ask, listFiles, readFile, search, applyEdits, checkSyntax, selfTest, log = () => {}, maxSteps = 16, planOnly = false }) {
  const all = listFiles();
  const edits = [];
  let working = {};       // path -> { before, after } for files changed so far
  let lastCheckAt = -1;   // how many edits were in place at the last passing check
  let checkPassed = false, testNagged = false;

  const messages = [
    { role: "system", content: system + "\n\n" + (planOnly ? PLAN_PROTOCOL : PROTOCOL) },
    { role: "user", content: `Upgrade request from the Creator:\n${request}` + (instructions ? `\n\nExtra instructions:\n${instructions}` : "") + (feedback ? `\n\nFeedback to act on:\n${feedback}` : "") + `\n\nStart by searching the code.` }
  ];
  const current = rel => (working[rel] ? working[rel].after : readFile(rel));

  for (let step = 1; step <= maxSteps; step++) {
    const r = await ask(messages);
    const act = parseAction(r.text);
    messages.push({ role: "assistant", content: String(r.text || "").slice(0, 8000) });
    let result;
    if (!act) {
      result = 'That was not a single JSON action. Reply with exactly one JSON object using one of the actions.';
    } else if (act.action === "search") {
      const hits = search(String(act.query || request), all, 10);
      log(`Searched the code for "${String(act.query || "").slice(0, 60)}"`);
      result = hits.length ? hits.map(h => `${h.path} (score ${h.score})${h.seen && h.seen.length ? "\n  " + h.seen.join("\n  ") : ""}`).join("\n") : "No matches. Try other words.";
    } else if (act.action === "read") {
      const c = current(String(act.path || ""));
      if (c == null) result = `${act.path} doesn't exist or can't be read.`;
      else { result = numbered(c, act.start, act.end); log(`Read ${act.path} (${String(c).split("\n").length} lines)`, act.path); }
    } else if (planOnly && ["edit", "create", "check"].includes(act.action)) {
      result = "This is planning only: do not edit or check. Search, read, then finish with the plan.";
    } else if (act.action === "edit" || act.action === "create") {
      const e = act.action === "create" ? { path: String(act.path || ""), create: true, content: String(act.content ?? "") } : { path: String(act.path || ""), search: String(act.search ?? ""), replace: String(act.replace ?? "") };
      try {
        const next = applyEdits(readFile, [...edits, e]);
        edits.push(e); working = next; checkPassed = false;
        log(`${e.create ? "Writing new file" : "Editing"} ${e.path}`, e.path);
        result = `OK. ${edits.length} edit${edits.length === 1 ? "" : "s"} in your working copy.`;
      } catch (err) { result = "NOT APPLIED: " + err.message + " Read the file again and copy the text exactly."; }
    } else if (act.action === "check") {
      if (!edits.length) result = "Nothing to check yet: you haven't edited anything.";
      else {
        const problems = [...checkSyntax(working)];
        let ran = [];
        if (!problems.length) { const t = selfTest(working, log); problems.push(...t.problems); ran = t.ran; }
        checkPassed = !problems.length; if (checkPassed) lastCheckAt = edits.length;
        result = problems.length ? "FAILED:\n- " + problems.join("\n- ") + "\nFix the cause with more edits, then run check again." : `PASSED${ran.length ? " (" + ran.join(", ") + ")" : ""}. You can finish now.`;
        log(problems.length ? `Check found problems; Sam is fixing them (${problems.length})` : "✓ Check passed on the working copy");
      }
    } else if (act.action === "finish" && planOnly) {
      return { title: act.title, summary: act.summary, details: Array.isArray(act.steps) ? act.steps : act.details, files: act.files, risks: act.risks, tests: act.tests, questions: act.questions, edits: [], steps: step, model: r.model, provider: r.provider };
    } else if (act.action === "finish") {
      const codeChanged = edits.some(e => /^(lib\/|server\.js|public\/)/.test(e.path)), testTouched = edits.some(e => /^tests\//.test(e.path));
      if (codeChanged && !testTouched && !act.noTestReason && !testNagged) {
        testNagged = true;
        result = "Before you finish: you changed code but no test in tests/. Add or update a test that fails without your change, then run check again. If a test truly isn't possible, finish again with a \"noTestReason\" saying why.";
      } else if (edits.length && !(checkPassed && lastCheckAt === edits.length)) {
        result = "Not yet: run a check that passes on your latest edits first.";
      } else {
        return { title: act.title, summary: act.summary, details: act.details, risks: act.risks, tests: act.noTestReason ? [...(Array.isArray(act.tests) ? act.tests : []), "No new test: " + String(act.noTestReason).slice(0, 200)] : act.tests, suggestions: act.suggestions, edits, steps: step, model: r.model, provider: r.provider };
      }
    } else {
      result = `Unknown action "${act.action}".`;
    }
    messages.push({ role: "user", content: trim(result) });
    // Keep the conversation bounded: old tool output is replaced by a short note.
    if (messages.length > 14) for (let i = 2; i < messages.length - 8; i++) if (messages[i].role === "user" && messages[i].content.length > 300) messages[i] = { role: "user", content: trim(messages[i].content, 160) + "\n(earlier output shortened)" };
  }
  throw new Error(`Sam ran out of steps (${maxSteps}) before finishing. Try a smaller, more specific request.`);
}

module.exports = { runAgent, parseAction, PROTOCOL, PLAN_PROTOCOL };
