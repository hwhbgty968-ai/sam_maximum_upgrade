#!/usr/bin/env node
// Usage (needs your real keys in the environment):
//   node scripts/eval-providers.js [provider,provider] [out.md] [--suite=quick|full] [--routing]
// Quick suite: 8 prompts. Full suite (--suite=full): 55 prompts across maths, coding, homework, facts, reasoning, long tasks.
const fs = require("fs"), ai = require("../lib/ai"), kit = require("../lib/eval-kit");
(async () => {
  const args = process.argv.slice(2);
  const suiteArg = args.find(a => a.startsWith("--suite="));
  const suite = suiteArg ? suiteArg.split("=")[1] : "quick";
  const useRouting = args.includes("--routing");
  const positional = args.filter(a => !a.startsWith("--"));
  const names = ai.init();
  if (!names.length) { console.error("No provider keys found in the environment (e.g. GEMINI_API_KEY, ANTHROPIC_API_KEY, OPENAI_API_KEY)."); process.exit(1); }
  const only = positional[0] && !positional[0].endsWith(".md") ? positional[0].split(",") : null;
  const out = positional.find(a => a.endsWith(".md")) || `eval-report-${suite}.md`;
  console.log(`Testing (${suite} suite, ${suite === "full" ? kit.FULL_SUITE.length : kit.PROMPTS.length} prompts, routing=${useRouting}): ${(only || names).join(", ")}`);
  const rows = await kit.run({ ai, providers: only, suite, useRouting });
  fs.writeFileSync(out, kit.report(rows));
  fs.writeFileSync(out.replace(/\.md$/, ".json"), JSON.stringify(rows, null, 2));
  console.log("Report: " + out);
})();
