#!/usr/bin/env node
// Usage (needs your real keys in the environment; costs money): node scripts/benchmark-sam.js [out.json]
const fs = require("fs"), ai = require("../lib/ai"), b = require("../lib/benchmark");
(async () => {
  if (!ai.init().length) { console.error("No provider keys found in the environment."); process.exit(1); }
  await ai.verifyModels();
  const candidate = ai.routeCandidates({ speed: "balanced" })[0];
  const rows = await b.run({ ai, candidate, pauseMs: 1500, onRow: r => process.stdout.write(`\r${r.length} calls`) });
  let prices = {}; try { prices = JSON.parse(process.env.MODEL_PRICES || "{}"); } catch {}
  const out = process.argv[2] || "benchmark.json";
  fs.writeFileSync(out, JSON.stringify({ model: candidate.model, summary: b.summarise(rows, prices), rows }, null, 2));
  console.log("\n", b.summarise(rows, prices).before, b.summarise(rows, prices).after, "\nSaved " + out);
})();
