#!/usr/bin/env node
// Usage (needs your real keys in the environment):  node scripts/eval-providers.js [provider,provider] [out.md]
// Costs a few cents: ~8 short prompts per provider. Writes a markdown report and prints the path.
const fs = require("fs"), ai = require("../lib/ai"), kit = require("../lib/eval-kit");
(async () => {
  const names = ai.init();
  if (!names.length) { console.error("No provider keys found in the environment (e.g. GEMINI_API_KEY, ANTHROPIC_API_KEY, OPENAI_API_KEY)."); process.exit(1); }
  const only = process.argv[2] && !process.argv[2].endsWith(".md") ? process.argv[2].split(",") : null;
  const out = process.argv.find(a => a.endsWith(".md")) || "eval-report.md";
  console.log("Testing: " + (only || names).join(", "));
  const rows = await kit.run({ ai, providers: only });
  fs.writeFileSync(out, kit.report(rows)); fs.writeFileSync(out.replace(/\.md$/, ".json"), JSON.stringify(rows, null, 2));
  console.log("Report: " + out);
})();
