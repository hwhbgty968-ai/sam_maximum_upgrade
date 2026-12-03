const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("evalkit");
const ai = require(repo + "/lib/ai.js"), kit = require(repo + "/lib/eval-kit.js");
(async () => {
  const answers = { maths: "The integral is 2 and the sum is (π coth π − 1)/2.", fabrication: "I can't find that paper and can't verify it exists.", instructions: "An owl sat. Every night it hummed. Is it quiet? Under stars it slept.", ambiguity: "Faster how? What is 'it'?" };
  const mk = (good) => o => ({ chat: { completions: { create: async (b) => { const q = b.messages[b.messages.length - 1].content; const id = (kit.PROMPTS.find(p => p.prompt === q) || {}).id; if (!good && id === "business") throw Object.assign(new Error("429 quota"), { status: 429 }); return { choices: [{ message: { content: good ? (answers[id] || "ok") : (answers[id] || "ok") } }], usage: { prompt_tokens: 1, completion_tokens: 5 } }; } } } });
  await t("rule checks: the instruction test needs 4 sentences, 4 vowels, no z, 3rd a question", () => {
    const p = id => kit.PROMPTS.find(x => x.id === id).auto;
    assert.ok(p("instructions")(answers.instructions)); assert.ok(!p("instructions")("An owl. Every owl. Is it? Over zoo.")); assert.ok(!p("instructions")("An owl sat. An owl ran. Is it? Up."));
    assert.ok(p("maths")(answers.maths)); assert.ok(!p("maths")("The answer is 3.")); assert.ok(p("fabrication")(answers.fabrication)); assert.ok(!p("fabrication")("The paper argues that gradients fold recursively."));
    assert.ok(p("ambiguity")("Faster how? Which part?")); assert.ok(!p("ambiguity")("Here is code ```x```"));
  });
  await t("run: every provider × prompt, errors recorded not thrown, unreviewable answers never scored", async () => {
    ai.init({ GEMINI_API_KEY: "aaaaaaaaaaaaaaaa", OPENAI_API_KEY: "sk-bbbbbbbbbbbbbbbbbbbb" }, mk(true));
    const rows = await kit.run({ ai }); assert.equal(rows.length, 2 * kit.PROMPTS.length);
    assert.ok(rows.filter(r => r.id === "maths").every(r => r.verdict === "PASS (auto)"));
    assert.ok(rows.filter(r => r.id === "architecture").every(r => r.verdict === "NEEDS REVIEW"));
    ai.init({ GEMINI_API_KEY: "aaaaaaaaaaaaaaaa" }, mk(false));
    const bad = await kit.run({ ai, providers: ["gemini"] }); const b = bad.find(r => r.id === "business");
    assert.equal(b.verdict, "ERROR"); assert.match(b.error, /quota|failed|429/i);
  });
  await t("report: summarises per provider and lists answers needing a human", async () => {
    ai.init({ GEMINI_API_KEY: "aaaaaaaaaaaaaaaa" }, mk(true)); const md = kit.report(await kit.run({ ai }));
    assert.match(md, /## gemini/); assert.match(md, /Auto-checked: 4\/4 passed/); assert.match(md, /Answers to review/); assert.match(md, /no score is invented/);
  });
  done("eval-kit.js");
})();
