// Sam's answer rules, routing floor, long-chat memory, cut-off answers and the before/after benchmark.
const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("samsmarter");
const ai = require(repo + "/lib/ai.js"), cx = require(repo + "/lib/context.js"), style = require(repo + "/lib/sam-style.js");
const { SET } = require(repo + "/lib/eval-set.js"), bench = require(repo + "/lib/benchmark.js"), library = require(repo + "/lib/library.js");
const { db, init } = require(repo + "/lib/db.js");
const client = (reply, reason) => () => ({ chat: { completions: { create: async b => {
  const text = reply(b);
  if (b.stream) return (async function* () { yield { choices: [{ delta: { content: text } }] }; yield { choices: [{ delta: {}, finish_reason: reason }] }; })();
  return { choices: [{ message: { content: text }, finish_reason: reason }], usage: { prompt_tokens: 100, completion_tokens: 10 } };
} } }, models: { list: async () => [] } });
const KEYS = { GEMINI_API_KEY: "aaaaaaaaaaaaaaaa" };
(async () => {
  if (init) await init();
  await t("instructions cover directness, every part, checking, honesty and one question", () => {
    for (const re of [/directly/, /every part/i, /check the result/, /Never make up/, /just one/, /continue/]) assert.match(style.CURRENT, re);
    assert.ok(require(repo + "/lib/guests.js").systemPrompt().includes(style.ANSWER_RULES));
  });
  await t("routing: short maths and code skip the quickest model; small talk stays on it; deep is opt-in", () => {
    for (const m of ["12*13", "solve x+1=4", "TypeError: x is undefined"]) assert.equal(ai.chooseTier("auto", { message: m }), "balanced", m);
    assert.equal(ai.chooseTier("auto", { message: "how are you?" }), "fast");
    assert.equal(ai.chooseTier("auto", { message: "Prove that root 2 is irrational" }), "balanced");
    process.env.ROUTE_HARD_TO_DEEP = "on"; assert.equal(ai.chooseTier("auto", { message: "Prove that root 2 is irrational" }), "deep"); delete process.env.ROUTE_HARD_TO_DEEP;
    assert.equal(ai.chooseTier("fast", { message: "solve x+1=4" }), "fast", "the person's own choice wins");
  });
  await t("long chats keep the opening goal AND the newest older messages", () => {
    const rows = [...Array(150)].map((_, i) => ({ role: i % 2 ? "assistant" : "user", content: `msg-${i} ` + "y".repeat(300) }));
    const c = cx.condense(rows);
    assert.match(c.earlier, /msg-0 /); assert.match(c.earlier, /msg-125 /); assert.doesNotMatch(c.earlier, /msg-3 /);
    assert.match(c.earlier, /messages not shown/); assert.ok(c.earlier.length < 6300); assert.equal(c.recent[0].content.split(" ")[0], "msg-126");
  });
  await t("cut-off answers are detected (streamed or not) and say so, closing an open code block", async () => {
    ai.init(KEYS, client(() => "```js\nconst a = 1", "length"));
    const opts = { messages: [{ role: "user", content: "x" }], candidates: ai.routeCandidates({ speed: "balanced" }) };
    for (const r of [await ai.complete(opts), await ai.stream({ ...opts, onDelta: () => {} })]) {
      assert.equal(r.truncated, true); const shown = style.finish(r);
      assert.match(shown, /length limit/); assert.equal((shown.match(/```/g) || []).length, 2);
    }
    ai.init(KEYS, client(() => "done", "stop")); assert.equal(style.finish(await ai.complete({ ...opts, candidates: ai.routeCandidates({}) })), null);
    assert.match(style.finish({ truncated: true, text: "" }), /ran out of room/);
  });
  await t("current-fact questions are recognised for search; ordinary ones aren't", () => {
    assert.equal(library.detectTask("Who is the prime minister of Japan")?.mode, "web");
    assert.equal(library.detectTask("exchange rate pound to euro")?.mode, "web");
    assert.notEqual(library.detectTask("What is photosynthesis?")?.mode, "web");
  });
  await t("test set: 50+ unique, rule-marked questions across all areas, and marks can fail", () => {
    assert.ok(SET.length >= 50); assert.equal(new Set(SET.map(x => x.id)).size, SET.length);
    for (const c of ["maths", "coding", "homework", "facts", "reasoning", "long", "honesty"]) assert.ok(SET.some(x => x.category === c), c);
    for (const x of SET) assert.equal(x.auto("Banana."), false, x.id + " passes a nonsense answer");
    const p = id => SET.find(x => x.id === id).auto;
    assert.ok(p("m1")("**408**")); assert.ok(!p("m1")("4080")); assert.ok(p("m11")("The sum is 5,050.")); assert.ok(p("r1")("The ball costs 5p")); assert.ok(p("t1")("I can't find that paper.")); assert.ok(!p("t1")("The paper shows gradients fold."));
  });
  await t("benchmark: same model both sides, saved result, failures not scored, one run at a time", async () => {
    ai.init(KEYS, client(b => { if (b.messages[1].content.includes("capital of Australia")) throw Object.assign(new Error("429 rate"), { status: 429 }); return b.messages[0].content === style.CURRENT ? "408" : "no idea"; }, "stop"));
    const questions = SET.filter(x => ["m1", "f1"].includes(x.id)); let calls = 0;
    const out = await bench.start({ ai, db, questions, pauseMs: 0, onResult: () => calls++ });
    await assert.rejects(() => bench.start({ ai, db, questions, pauseMs: 0 }), /already running/);
    assert.ok(!JSON.stringify(out).includes("job"));
    await out.job; const s = await bench.status(db);
    assert.equal(s.last.state, "done"); const r = s.last.result;
    assert.equal(r.compared, 1); assert.equal(r.skipped, 1); assert.equal(r.before.passed, 0); assert.equal(r.after.passed, 1); assert.equal(r.after.costUsd, null); assert.equal(calls, 2);
  });
  done("sam-smarter.js");
  process.exit(process.exitCode || 0);
})();
