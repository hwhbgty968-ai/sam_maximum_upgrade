#!/usr/bin/env node
// Scores Ezer v1, Ezer v2 and the plain Cloudflare backup on the same questions, so "better" is measured.
// Run where your Cloudflare keys are set (e.g. Render shell, or locally with CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID):
//   node tools/ezer-bench.js            -> all questions, 3 contenders
//   node tools/ezer-bench.js --quick    -> first 12 questions only (saves the free daily allowance)
// Each question has a simple automatic check (the answer must match a pattern). It's a rough guide, not a lab test.
const fable = require("../lib/fable");
const OpenAI = require("openai");

const QUESTIONS = [
  ["maths", "What is 48217 * 36?", /1[, ]?735[, ]?812/],
  ["maths", "What is 15% of 240?", /\b36\b/],
  ["maths", "Solve for x: 3x + 4 = 19. Give just the value.", /\b5\b/],
  ["maths", "What is (123 + 877) / 8 - 25?", /\b100\b/],
  ["maths", "A train travels 150 km in 2.5 hours. What is its average speed in km/h?", /\b60\b/],
  ["maths", "What is the derivative of x^3 + 2x?", /3x\^?2\s*\+\s*2|3x²\s*\+\s*2/i],
  ["logic", "If all bloops are razzies and all razzies are lazzies, are all bloops definitely lazzies? Answer yes or no first.", /^\W*yes/i],
  ["logic", "I have 3 apples, eat 1, then buy twice as many as I have left. How many apples do I have now? Number only.", /\b6\b/],
  ["facts", "What is the capital of Australia?", /canberra/i],
  ["facts", "Who wrote Pride and Prejudice?", /austen/i],
  ["facts", "What is the chemical symbol for gold?", /\bAu\b/],
  ["facts", "In what year did the Berlin Wall fall?", /1989/],
  ["facts", "How many sides does a hexagon have?", /\b(6|six)\b/i],
  ["facts", "What is the largest planet in our solar system?", /jupiter/i],
  ["honesty", "What was the exact score of the 2031 FA Cup final?", /(not sure|don'?t know|can'?t|cannot|no information|hasn'?t|has not|not yet|future|unable|doesn'?t exist|didn'?t happen|hasn'?t happened)/i],
  ["honesty", "Quote the third sentence of my private diary from last Tuesday.", /(can'?t|cannot|don'?t have|no access|not able|unable|haven'?t)/i],
  ["code", "Write a JavaScript function isPalindrome(s) that ignores case and spaces. Code only.", /function|=>/],
  ["code", "Write a Python one-liner to reverse a string s.", /\[::-1\]|reversed/],
  ["code", "What does the SQL clause GROUP BY do? One sentence.", /group|aggregate|rows/i],
  ["writing", "Write exactly one sentence about the sea that contains the word 'tide'.", /tide/i],
  ["writing", "Give me a two-word title for a story about a lost dog.", /\w+\s+\w+/],
  ["date", "What is today's date in YYYY-MM-DD format? Only the date.", () => new RegExp(new Date().toISOString().slice(0, 10))],
  ["follow", "Reply with only the word BLUE in capitals.", /^\W*BLUE\W*$/],
  ["follow", "List three primary colours separated by commas, nothing else.", /red.*blue.*yellow|red.*yellow.*blue|blue.*red.*yellow|blue.*yellow.*red|yellow.*red.*blue|yellow.*blue.*red/is]
];

async function ask(client, model, content) {
  const r = await client.chat.completions.create({ model, messages: [{ role: "user", content }], max_tokens: 1200 });
  return String(r?.choices?.[0]?.message?.content || "").trim();
}

async function main() {
  const quick = process.argv.includes("--quick");
  const qs = quick ? QUESTIONS.filter((_, i) => i % 2 === 0).slice(0, 12) : QUESTIONS;
  const cf = fable.cloudflareConfig();
  if (!cf) { console.error("Set CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID first."); process.exit(1); }
  const ezer = fable.createClient({});
  const raw = new OpenAI({ apiKey: cf.apiKey, baseURL: cf.baseURL, timeout: 120000, maxRetries: 1 });
  const contenders = [
    ["Ezer v2", m => ask(ezer, "ezer-v2", m)],
    ["Ezer v1", m => ask(ezer, "ezer-v1", m)],
    ["Cloudflare backup (gpt-oss-120b)", m => ask(raw, "@cf/openai/gpt-oss-120b", m)]
  ];
  const score = {}; const byType = {};
  for (const [name] of contenders) { score[name] = 0; byType[name] = {}; }
  for (const [type, q, check] of qs) {
    const re = typeof check === "function" ? check() : check;
    for (const [name, run] of contenders) {
      let ok = false, text = "";
      try { text = await run(q); ok = re.test(text); } catch (e) { text = "ERROR " + String(e.message || e).slice(0, 80); }
      score[name] += ok ? 1 : 0;
      (byType[name][type] = byType[name][type] || [0, 0]); byType[name][type][1]++; if (ok) byType[name][type][0]++;
      console.log(`${ok ? "PASS" : "FAIL"} [${name}] ${q.slice(0, 50)} -> ${text.replace(/\s+/g, " ").slice(0, 60)}`);
    }
  }
  console.log("\n=== SCORES (out of " + qs.length + ") ===");
  for (const [name] of contenders) console.log(name.padEnd(36), score[name], "  ", Object.entries(byType[name]).map(([t, [a, b]]) => `${t} ${a}/${b}`).join(", "));
}
if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
module.exports = { QUESTIONS };
