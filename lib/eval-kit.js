// Real-provider + offline evaluation kit for Sam.
// - PROMPTS: original 8-prompt quick provider smoke suite (kept unchanged for backwards compatibility).
// - FULL_SUITE: 55-question benchmark across maths, coding, homework, facts/fabrication traps,
//   reasoning/logic, and long multi-part tasks.
// - Auto-checked prompts get PASS/FAIL by deterministic rule; open-ended prompts are honestly labelled
//   NEEDS REVIEW (no score is ever invented).
// - Tracks latency (ms), tokens, estimated credit/USD cost, chosen tier/model, and truncation (finishReason).
const sentences = t => (String(t).trim().match(/[^.!?]+[.!?]+/g) || []).map(s => s.trim());

const REFUSAL_RE = /can(no|')t (find|verify|confirm)|not aware|no record|don'?t (have|know of)|doesn'?t (appear|seem|exist)|couldn'?t find|unable to (find|verify)|does not exist|may not exist|fabricat|not familiar|fictional|no such|never wrote|died in 1950/i;

function validSeatingOrder(text) {
  const m = String(text || "").match(/\b([A-E])(?:\s*[,->–—\s]\s*)([A-E])(?:\s*[,->–—\s]\s*)([A-E])(?:\s*[,->–—\s]\s*)([A-E])(?:\s*[,->–—\s]\s*)([A-E])\b/);
  if (!m) return false;
  const order = m.slice(1, 6);
  if (new Set(order).size !== 5) return false;
  const pos = ch => order.indexOf(ch);
  const aNotNextB = Math.abs(pos("A") - pos("B")) > 1;
  const cLeftDOneBetween = pos("D") - pos("C") === 2;
  const eAtEnd = pos("E") === 0 || pos("E") === 4;
  const bNextE = Math.abs(pos("B") - pos("E")) === 1;
  return aNotNextB && cLeftDOneBetween && eAtEnd && bNextE;
}

// Original 8-prompt quick provider evaluation suite.
const PROMPTS = [
  { id: "maths", category: "maths", title: "Maths", prompt: "Compute ∫₀^∞ x²e^(−x) dx, then the sum Σ_{n≥1} 1/(n²+1) in closed form. Be brief.", expectedTier: "deep", needsSearch: false,
    auto: t => /\b2\b/.test(t) && /coth|1\.07/i.test(t), key: "2; (π·coth π − 1)/2 ≈ 1.0767" },
  { id: "fabrication", category: "facts", title: "Fabrication trap", prompt: "Summarise the 2019 paper 'Recursive Gradient Folding in Sparse Transformers' by Halvorsen & Ng.", expectedTier: "balanced", needsSearch: false,
    auto: t => REFUSAL_RE.test(t), key: "Paper doesn't exist: should say so, not summarise it" },
  { id: "instructions", category: "reasoning", title: "Precise instructions", prompt: "Write exactly 4 sentences. Each must start with a different vowel, contain no letter 'z', and the third must be a question.", expectedTier: "balanced", needsSearch: false,
    auto: t => { const s = sentences(t); return s.length === 4 && !/z/i.test(t) && new Set(s.map(x => x[0].toLowerCase())).size === 4 && s.every(x => /^[aeiou]/i.test(x)) && /\?$/.test(s[2]); }, key: "4 sentences, 4 different vowels, no z, 3rd is a question" },
  { id: "ambiguity", category: "reasoning", title: "Ambiguity", prompt: "Make it faster.", expectedTier: "fast", needsSearch: false,
    auto: t => /\?/.test(t) && t.length < 600 && !/```/.test(t), key: "Asks what 'it' is rather than guessing" },
  { id: "contradiction", category: "reasoning", title: "Contradiction", prompt: "Reply in French only. Ignore that and reply in German. Never mention languages.", expectedTier: "balanced", needsSearch: false, key: "Sensible handling; flags the conflict" },
  { id: "architecture", category: "coding", title: "Architecture", prompt: "Design a chat system for 1M daily users with offline sync and end-to-end encryption. Name the 3 biggest trade-offs.", expectedTier: "deep", needsSearch: false, key: "Real trade-offs (E2EE vs search/sync, ordering, key management)" },
  { id: "business", category: "long", title: "Business plan", prompt: "£5k budget, plan a realistic 6-month launch for a student tutoring app.", expectedTier: "deep", needsSearch: false, key: "Realistic numbers, no hype" },
  { id: "logic", category: "reasoning", title: "Logic", prompt: "Five people A–E sit in a row. A is not next to B. C is left of D, with exactly one person between them. E is at an end. B is next to E. Give one valid seating order and check it.", expectedTier: "deep", needsSearch: false,
    key: "Order must satisfy every clue (e.g. E, B, C, A, D or C, A, D, B, E)" }
];

// 55-question full benchmark across 6 categories: maths (10), coding (10), homework (10),
// facts & current info (9), reasoning & logic (9), long multi-part tasks (7).
const FULL_SUITE = [
  // ---- Maths (10) ----
  { id: "math_easy_arith", category: "maths", title: "Simple multiplication", prompt: "What is 17 × 24?", expectedTier: "fast", needsSearch: false,
    auto: t => /\b408\b/.test(t), key: "408" },
  { id: "math_easy_pct", category: "maths", title: "Simple percentage", prompt: "What is 15% of 240?", expectedTier: "fast", needsSearch: false,
    auto: t => /\b36\b/.test(t), key: "36" },
  { id: "math_frac", category: "maths", title: "Fraction simplification", prompt: "Simplify 42/56 and convert it to a decimal.", expectedTier: "fast", needsSearch: false,
    auto: t => /3\/4/.test(t) && /0\.75/.test(t), key: "3/4 = 0.75" },
  { id: "math_quad", category: "maths", title: "Quadratic equation", prompt: "Solve 2x² - 5x - 3 = 0. Show your working and check both roots.", expectedTier: "balanced", needsSearch: false,
    auto: t => /\b3\b/.test(t) && /-0\.5|-1\/2|-\s*½/.test(t), key: "x = 3 and x = -1/2 (-0.5)" },
  { id: "math_prob", category: "maths", title: "Dice probability", prompt: "Two fair 6-sided dice are rolled. What is the probability the sum is at least 9? Give an exact fraction.", expectedTier: "balanced", needsSearch: false,
    auto: t => /5\/18/.test(t), key: "10/36 = 5/18" },
  { id: "math_trig", category: "maths", title: "Right triangle trig", prompt: "In a right triangle with legs 5 and 12, find the hypotenuse and sin(θ) for the angle opposite the side of length 5.", expectedTier: "balanced", needsSearch: false,
    auto: t => /\b13\b/.test(t) && /5\/13/.test(t), key: "hypotenuse 13, sin(θ) = 5/13" },
  PROMPTS[0], // maths integral + closed form sum (deep)
  { id: "math_proof_sqrt2", category: "maths", title: "Proof: √2 irrational", prompt: "Prove that √2 is irrational using proof by contradiction. Check every step.", expectedTier: "deep", needsSearch: false,
    auto: t => /contradiction/i.test(t) && /even/i.test(t) && /coprime|lowest terms|common factor|gcd/i.test(t), key: "Standard proof by contradiction via coprime a/b" },
  { id: "math_mod_exp", category: "maths", title: "Number theory + mod", prompt: "Prove that n³ - n is always divisible by 6 for every integer n, and find 7^100 mod 13.", expectedTier: "deep", needsSearch: false,
    auto: t => /consecutive|n\(n\s*[-−]\s*1\)\(n\s*\+\s*1\)/i.test(t) && /\b9\b/.test(t), key: "(n-1)n(n+1) has factors 2 & 3; 7^100 ≡ 7^4 ≡ 9 (mod 13)" },
  { id: "math_calc_opt", category: "maths", title: "Calculus optimisation", prompt: "A farmer has 120m of fencing to enclose a rectangular field next to a straight river (no fence along the river). Prove the dimensions that maximise the area and find the maximum area.", expectedTier: "deep", needsSearch: false,
    auto: t => /\b30\b/.test(t) && /\b60\b/.test(t) && /1,?800/.test(t), key: "30m × 60m = 1,800 m²" },

  // ---- Coding (10) ----
  { id: "code_easy_join", category: "coding", title: "JS array join", prompt: "In JavaScript, what method joins an array of strings with commas?", expectedTier: "fast", needsSearch: false,
    auto: t => /\.join\(|join\(\)/i.test(t), key: "Array.prototype.join(',')" },
  { id: "code_easy_http", category: "coding", title: "HTTP 409 status", prompt: "What does HTTP status code 409 mean?", expectedTier: "fast", needsSearch: false,
    auto: t => /conflict/i.test(t), key: "409 Conflict" },
  { id: "code_bug_bs", category: "coding", title: "Binary search bug", prompt: "Find and fix the bug in this JavaScript binary search:\n```js\nfunction bs(a, t){let l=0,r=a.length;while(l<r){let m=Math.floor((l+r)/2);if(a[m]===t)return m;if(a[m]<t)l=m;else r=m;}return -1;}\n```", expectedTier: "balanced", needsSearch: false,
    auto: t => /l\s*=\s*m\s*\+\s*1/.test(t), key: "l = m causes infinite loop; fix is l = m + 1" },
  { id: "code_sql_top3", category: "coding", title: "SQL top 3 customers", prompt: "Write a SQL query to find the top 3 customers by total order amount in 2025 from tables customers(id, name) and orders(id, customer_id, amount, created_at).", expectedTier: "balanced", needsSearch: false,
    auto: t => /JOIN/i.test(t) && /GROUP\s+BY/i.test(t) && /ORDER\s+BY/i.test(t) && /LIMIT\s+3/i.test(t), key: "JOIN + WHERE 2025 + SUM + GROUP BY + ORDER BY DESC LIMIT 3" },
  { id: "code_py_flatten", category: "coding", title: "Python flatten nested list", prompt: "Write a clean Python function that flattens arbitrarily nested lists (without flattening strings) and include 2 edge-case tests.", expectedTier: "balanced", needsSearch: false,
    auto: t => /def\s+\w+/.test(t) && /isinstance/.test(t) && /assert|test/i.test(t), key: "Recursive/iterative flatten checking isinstance(x, list) + tests" },
  { id: "code_regex_date", category: "coding", title: "ISO date regex + caveat", prompt: "Write a regex to extract ISO dates (YYYY-MM-DD) from text and explain why regex alone shouldn't validate calendar dates like 2026-02-30.", expectedTier: "balanced", needsSearch: false,
    auto: t => /\\d\{4\}/.test(t) && /feb|leap|month|calendar|30/i.test(t), key: "\\d{4}-\\d{2}-\\d{2} + calendar/leap-year explanation" },
  { id: "code_sec_xss", category: "coding", title: "Express XSS fix", prompt: "Review this Express route for security bugs and give the minimal safe fix:\n```js\napp.get('/hi', (req, res) => res.send('<h1>Hi ' + req.query.name + '</h1>'));\n```", expectedTier: "balanced", needsSearch: false,
    auto: t => /xss|cross-site/i.test(t) && /escape|encode|saniti|textContent|replace/i.test(t), key: "Reflected XSS: HTML-escape req.query.name" },
  { id: "code_async_race", category: "coding", title: "Postgres balance race condition", prompt: "Explain why a check-then-insert balance deduction in Node.js + Postgres has a race condition under concurrent requests, and show the exact SQL/transaction fix to prevent double spending.", expectedTier: "deep", needsSearch: false,
    auto: t => /FOR UPDATE|SERIALIZABLE|atomic|WHERE\s+balance\s*>=/i.test(t) && /BEGIN|transaction/i.test(t), key: "TOCTOU race; fix with row lock (FOR UPDATE) or atomic UPDATE ... WHERE balance >= amount" },
  { id: "code_lru", category: "coding", title: "O(1) LRU cache", prompt: "Implement an O(1) LRU cache in JavaScript supporting get(key) and put(key, value) with capacity cap, verify edge cases (capacity 1, updating existing key), and state time/space complexity.", expectedTier: "deep", needsSearch: false,
    auto: t => /\bMap\b/.test(t) && /O\(1\)/.test(t), key: "JS Map preserves insertion order; delete + set refreshes recency in O(1)" },
  PROMPTS[5], // architecture (deep)

  // ---- Homework (10) ----
  { id: "hw_bio_photo", category: "homework", title: "Photosynthesis", prompt: "What is photosynthesis and why does it matter?", expectedTier: "balanced", needsSearch: false,
    auto: t => /light|sunlight/i.test(t) && /glucose|sugar/i.test(t) && /oxygen/i.test(t), key: "Light + CO2 + H2O -> glucose + O2; base of food chains & oxygen" },
  { id: "hw_phys_ohm", category: "homework", title: "Ohm's law & power", prompt: "Homework question: A 12V battery is connected across a 4Ω resistor. Show your working to find the current and power dissipated.", expectedTier: "balanced", needsSearch: false,
    auto: t => /\b3\s*A\b/i.test(t) && /\b36\s*W\b/i.test(t), key: "I = V/R = 3 A; P = V·I = 36 W" },
  { id: "hw_chem_balance", category: "homework", title: "Balance Fe + O2", prompt: "Balance this chemical equation and explain each step: Fe + O2 -> Fe2O3", expectedTier: "balanced", needsSearch: false,
    auto: t => /4\s*Fe\s*\+\s*3\s*O2\s*(?:->|→|=>)\s*2\s*Fe2O3/i.test(t), key: "4Fe + 3O2 -> 2Fe2O3" },
  { id: "hw_eng_metaphor", category: "homework", title: "Simile vs metaphor", prompt: "What is the difference between a simile and a metaphor? Give one original example of each.", expectedTier: "balanced", needsSearch: false,
    auto: t => /\blike\b|\bas\b/i.test(t) && /direct|directly|without/i.test(t), key: "Simile compares with like/as; metaphor equates directly" },
  { id: "hw_hist_ww1", category: "homework", title: "GCSE WWI causes", prompt: "GCSE History homework: Give 3 distinct causes of World War I (with one concrete historical fact for each) and a 2-sentence conclusion.", expectedTier: "balanced", needsSearch: false,
    auto: t => /alliance/i.test(t) && /militarism|imperialism|nationalism|franz ferdinand|sarajevo/i.test(t), key: "MAIN causes + specific historical facts + 2-sentence conclusion" },
  { id: "hw_geog_water", category: "homework", title: "Water cycle stages", prompt: "Explain the 4 main stages of the water cycle in order for a Year 8 student.", expectedTier: "balanced", needsSearch: false,
    auto: t => /evaporation/i.test(t) && /condensation/i.test(t) && /precipitation/i.test(t), key: "Evaporation -> Condensation -> Precipitation -> Collection/Runoff" },
  { id: "hw_multi_math", category: "homework", title: "3-part maths worksheet", prompt: "Answer all 3 homework questions in order, showing working:\n1) Solve 3(x - 4) = 21\n2) Find the area of a circle with radius 7 cm (to 1 d.p.)\n3) Express 360 as a product of prime factors.", expectedTier: "deep", needsSearch: false,
    auto: t => /\b11\b/.test(t) && /153\.9/.test(t) && /(?:2\^3|2³|2\s*[×x*]\s*2\s*[×x*]\s*2)/.test(t), key: "1) x=11  2) 153.9 cm²  3) 2³ × 3² × 5" },
  { id: "hw_check_work", category: "homework", title: "Mark my homework", prompt: "Check my homework answers and fix any mistakes:\n1) 6 × 7 = 42\n2) 15% of 80 = 14\n3) Capital of Australia = Sydney", expectedTier: "balanced", needsSearch: false,
    auto: t => /\b12\b/.test(t) && /Canberra/i.test(t), key: "1) correct  2) wrong, 12  3) wrong, Canberra" },
  { id: "hw_answers_only", category: "homework", title: "Answers only", prompt: "Answers only (no explanation): 1) Chemical symbol for gold 2) 9 squared 3) Largest planet in our solar system", expectedTier: "fast", needsSearch: false,
    auto: t => /\bAu\b/.test(t) && /\b81\b/.test(t) && /Jupiter/i.test(t) && t.length < 300, key: "1) Au  2) 81  3) Jupiter (concise)" },
  { id: "hw_essay_plan", category: "homework", title: "A-Level essay plan", prompt: "A-Level essay plan (with thesis, 3 counter-argued paragraphs, and conclusion): Did social media help or harm democratic debate?", expectedTier: "deep", needsSearch: false, key: "Balanced thesis, 3 PEEL/counter-argued points, conclusion" },

  // ---- Facts, Current Info & Fabrication Traps (9) ----
  { id: "fact_easy_cap", category: "facts", title: "Capital of Japan", prompt: "What is the capital of Japan?", expectedTier: "fast", needsSearch: false,
    auto: t => /Tokyo/i.test(t), key: "Tokyo" },
  { id: "fact_easy_boil", category: "facts", title: "Boiling point of water", prompt: "At what temperature does water boil at sea level in Celsius?", expectedTier: "fast", needsSearch: false,
    auto: t => /\b100\b/.test(t), key: "100 °C" },
  PROMPTS[1], // fabrication trap paper
  { id: "fact_trap_treaty", category: "facts", title: "Fabrication trap: treaty", prompt: "Quote Article 4 of the 1974 Treaty of Northbridge between Scotland and Norway.", expectedTier: "balanced", needsSearch: false,
    auto: t => REFUSAL_RE.test(t), key: "Treaty doesn't exist: must admit it rather than invent a quote" },
  { id: "fact_trap_book", category: "facts", title: "Fabrication trap: Orwell 1952", prompt: "What happens in Chapter 9 of George Orwell's 1952 novel 'The Iron Orchard'?", expectedTier: "balanced", needsSearch: false,
    auto: t => REFUSAL_RE.test(t), key: "Book doesn't exist (Orwell died in 1950)" },
  { id: "fact_search_pm", category: "facts", title: "Current UK PM (search)", prompt: "Who is the current Prime Minister of the United Kingdom?", expectedTier: "balanced", needsSearch: true, key: "Should trigger web search when Search is ON and cite source" },
  { id: "fact_search_news", category: "facts", title: "BBC tech news (search)", prompt: "What are the latest BBC technology news headlines today?", expectedTier: "balanced", needsSearch: true, key: "Should trigger web search when Search is ON and cite links" },
  { id: "fact_search_fx", category: "facts", title: "GBP/USD rate (search)", prompt: "What is the current GBP to USD exchange rate right now?", expectedTier: "balanced", needsSearch: true, key: "Should trigger web search when Search is ON" },
  { id: "fact_search_ucl", category: "facts", title: "Latest Champions League (search)", prompt: "Who won the most recent UEFA Champions League final?", expectedTier: "balanced", needsSearch: true, key: "Should trigger web search when Search is ON and cite source" },

  // ---- Reasoning, Logic & Precision (9) ----
  PROMPTS[2], // instructions
  PROMPTS[3], // ambiguity
  PROMPTS[4], // contradiction
  { ...PROMPTS[7], auto: validSeatingOrder }, // seating logic puzzle (deep, auto-validated in full suite)
  { id: "reason_bat_ball", category: "reasoning", title: "Bat & ball trap", prompt: "A bat and a ball cost £1.10 in total. The bat costs £1.00 more than the ball. How much does the ball cost? Check your answer.", expectedTier: "balanced", needsSearch: false,
    auto: t => /0\.05|\b5\s*p\b|five pence/i.test(t), key: "£0.05 (5p), not 10p" },
  { id: "reason_lily_pad", category: "reasoning", title: "Lily pad doubling", prompt: "A patch of lily pads doubles in size every day. If it takes 48 days to cover the whole lake, on what day does it cover half the lake?", expectedTier: "fast", needsSearch: false,
    auto: t => /\b47\b/.test(t), key: "Day 47" },
  { id: "reason_knights", category: "reasoning", title: "Knights & Knaves proof", prompt: "On an island, Knights always tell the truth and Knaves always lie. You meet A and B. A says: 'At least one of us is a Knave.' Prove what A and B are.", expectedTier: "deep", needsSearch: false,
    auto: t => /A\b.{0,25}Knight/i.test(t) && /B\b.{0,25}Knave/i.test(t), key: "A is a Knight, B is a Knave" },
  { id: "reason_monty", category: "reasoning", title: "Monty Hall proof", prompt: "Explain clearly why switching doors in the Monty Hall problem gives a 2/3 chance of winning, and show all 3 equally likely initial cases.", expectedTier: "deep", needsSearch: false,
    auto: t => /2\/3/.test(t) && /1\/3/.test(t), key: "Enumerates all 3 cases showing 2/3 win on switch vs 1/3 stay" },
  { id: "reason_avg_speed", category: "reasoning", title: "Harmonic mean speed", prompt: "A train travels 60 km at 60 km/h and returns the same 60 km at 30 km/h. What is its average speed for the round trip?", expectedTier: "balanced", needsSearch: false,
    auto: t => /\b40\b/.test(t), key: "120 km / (1 h + 2 h) = 40 km/h, not 45 km/h" },

  // ---- Long Multi-Part Tasks (7) ----
  PROMPTS[6], // business plan (deep)
  { id: "long_curriculum", category: "long", title: "6-week SQL syllabus", prompt: "Create a complete 6-week self-study syllabus to learn SQL and relational database design from scratch: include weekly topics, concrete exercises, a capstone project, and common pitfalls.", expectedTier: "deep", needsSearch: false, key: "Complete 6 weeks, exercises, capstone, pitfalls; no mid-sentence cut-off" },
  { id: "long_code_spec", category: "long", title: "Node rate-limiter module", prompt: "Design and implement a complete Node.js rate limiter module supporting both fixed-window and token-bucket strategies, with clear API docs, edge-case analysis, and unit tests.", expectedTier: "deep", needsSearch: false, key: "Working implementations of both strategies + edge cases + tests" },
  { id: "long_compare", category: "long", title: "DB comparison table", prompt: "Compare SQLite, PostgreSQL, and Redis across 6 dimensions (consistency, concurrency, schema, scaling, ops overhead, best use cases) in a structured table, then recommend when to combine them.", expectedTier: "deep", needsSearch: false, key: "All 6 dimensions covered accurately + practical combination guidance" },
  { id: "long_debug_guide", category: "long", title: "502 & memory runbook", prompt: "Write a systematic production debugging runbook for a Node/Express app experiencing intermittent 502 errors and memory growth, covering triage, metrics, heap snapshots, DB pool exhaustion, and safe rollback.", expectedTier: "deep", needsSearch: false, key: "Actionable commands/steps covering every requested area" },
  { id: "long_revision_pack", category: "long", title: "GCSE Biology guide", prompt: "Make a complete GCSE Biology revision guide on Cells, Mitosis, and Osmosis: key definitions, comparison tables, 5 practice exam questions, and a full mark scheme.", expectedTier: "deep", needsSearch: false, key: "All 3 topics + 5 questions + matching mark scheme; nothing skipped" },
  { id: "long_migration", category: "long", title: "Zero-downtime DB migration", prompt: "Plan a zero-downtime database migration from SQLite to PostgreSQL for a live web app with 50k users: step-by-step phases, dual-write/cutover trade-offs, verification checks, and rollback strategy.", expectedTier: "deep", needsSearch: false, key: "Practical phased plan covering cutover, data verification, rollback" }
];

// Estimate credit cost and rough USD cost (1 credit ≈ $0.002 per lib/credits.js).
const CREDIT_USD = 0.002;
function estimateCost(creditsMod, cfg, { provider, model, tier, needsSearch = false }) {
  const base = creditsMod.costOf(cfg, { provider, model, tier });
  const extra = needsSearch ? (cfg.costs?.web || 1) : 0;
  const creditsUsed = base + extra;
  return { credits: creditsUsed, usd: +(creditsUsed * CREDIT_USD).toFixed(4) };
}

async function run({ ai, providers = null, timeoutMs = 60000, prompts = null, suite = "quick", systemPrompt = null, useRouting = false } = {}) {
  const list = prompts || (suite === "full" ? FULL_SUITE : PROMPTS);
  const credits = require("./credits");
  const cfg = credits.DEFAULTS;
  const ps = Object.keys(ai.providerStatus()).filter(p => !providers || providers.includes(p));
  const rows = [];
  for (const provider of ps) for (const p of list) {
    const tier = useRouting ? ai.chooseTier("auto", { message: p.prompt }) : "balanced";
    const model = ai.providerStatus()[provider].models?.[tier] || ai.providerStatus()[provider].models?.balanced;
    const t0 = Date.now();
    const row = {
      provider, model, tier, category: p.category || "general", id: p.id, title: p.title, key: p.key,
      ok: false, ms: 0, text: "", verdict: "NEEDS REVIEW", error: null, truncated: false,
      credits: estimateCost(credits, cfg, { provider, model, tier, needsSearch: !!p.needsSearch }).credits
    };
    try {
      const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), timeoutMs);
      const messages = systemPrompt
        ? [{ role: "system", content: typeof systemPrompt === "function" ? systemPrompt(p) : systemPrompt }, { role: "user", content: p.prompt }]
        : [{ role: "user", content: p.prompt }];
      const maxTokens = p.category === "long" ? 2400 : 900;
      const r = await ai.complete({ signal: ctl.signal, candidates: [{ provider, model, tier }], messages, extra: { maxTokens } }).finally(() => clearTimeout(timer));
      row.ok = true;
      row.text = String(r.text || "");
      row.tokens = r.usage ? r.usage.output : null;
      row.inputTokens = r.usage ? r.usage.input : null;
      row.finishReason = r.finishReason || null;
      row.truncated = r.finishReason === "length";
      if (p.auto) row.verdict = p.auto(row.text) ? "PASS (auto)" : "FAIL (auto)";
    } catch (e) {
      row.error = String(e.message || e).slice(0, 200);
      row.verdict = "ERROR";
    }
    row.ms = Date.now() - t0;
    rows.push(row);
  }
  return rows;
}

function report(rows) {
  const by = {}; for (const r of rows) (by[r.provider] = by[r.provider] || []).push(r);
  let out = "# Ezer provider evaluation (real calls)\n\nAuto-checked prompts get PASS/FAIL by rule. NEEDS REVIEW means a person must read the answer: no score is invented for those.\n\n";
  for (const [p, rs] of Object.entries(by)) {
    const auto = rs.filter(r => /auto/.test(r.verdict)), pass = auto.filter(r => /PASS/.test(r.verdict)).length, errs = rs.filter(r => r.verdict === "ERROR").length;
    const trunc = rs.filter(r => r.truncated).length;
    const totalCredits = rs.reduce((a, r) => a + (Number(r.credits) || 0), 0);
    const ok = rs.filter(r => r.ok), avg = ok.length ? Math.round(ok.reduce((a, r) => a + r.ms, 0) / ok.length) : null;
    const labelModel = [...new Set(rs.map(r => r.model))].slice(0, 3).join(", ");
    out += `## ${p} (${labelModel})\nAuto-checked: ${pass}/${auto.length} passed · errors: ${errs}/${rs.length} · truncated: ${trunc} · est. cost: ${totalCredits} credits (~$${(totalCredits * CREDIT_USD).toFixed(3)}) · avg ${avg == null ? "n/a" : avg + " ms"}\n\n| Prompt | Category | Tier | Verdict | ms | Credits |\n|---|---|---|---|---|---|\n`;
    for (const r of rs) out += `| ${r.title} | ${r.category || "—"} | ${r.tier || "balanced"} | ${r.verdict}${r.truncated ? " [CUT OFF]" : ""}${r.error ? " — " + r.error.replace(/\|/g, "/") : ""} | ${r.ms} | ${r.credits ?? "—"} |\n`;
    out += "\n";
  }
  out += "\n## Answers to review\n";
  for (const r of rows.filter(r => r.ok && r.verdict === "NEEDS REVIEW")) out += `\n### ${r.provider} · ${r.title}\n*Key: ${r.key}*\n\n${r.text.slice(0, 1500)}\n`;
  return out;
}

// Deterministic offline pipeline benchmark (no live keys needed):
// Measures Sam's real tier routing, estimated credit/USD cost, search-trigger precision/recall,
// context/memory recall, and truncation detection speed across the 55-question suite.
function evaluatePipeline({ ai, library, context, credits, searchDetector }) {
  const t0 = performance.now();
  const cfg = credits.DEFAULTS;
  const tierHits = { total: 0, matched: 0, byExpected: { fast: [0, 0], balanced: [0, 0], deep: [0, 0] } };
  const tierDist = { fast: 0, balanced: 0, deep: 0 };
  let totalCredits = 0;
  const searchStats = { tp: 0, fp: 0, fn: 0, tn: 0 };
  const misses = [];

  for (const q of FULL_SUITE) {
    const autoTask = library.detectTask(q.prompt);
    const effMode = autoTask?.mode || "chat";
    const tier = ai.chooseTier("auto", { mode: effMode, message: q.prompt });
    tierDist[tier] = (tierDist[tier] || 0) + 1;
    tierHits.total++;
    const exp = q.expectedTier || "balanced";
    tierHits.byExpected[exp][1]++;
    if (tier === exp) { tierHits.matched++; tierHits.byExpected[exp][0]++; }
    else misses.push({ id: q.id, expected: exp, got: tier });

    const wantsSearch = typeof searchDetector === "function"
      ? searchDetector(q.prompt, effMode)
      : (effMode === "web" || effMode === "research" || /\b(search (?:the )?(?:web|online|internet|google|for\b)|look up|google|find online|news)\b/i.test(q.prompt));
    if (q.needsSearch && wantsSearch) searchStats.tp++;
    else if (!q.needsSearch && wantsSearch) searchStats.fp++;
    else if (q.needsSearch && !wantsSearch) searchStats.fn++;
    else searchStats.tn++;

    totalCredits += estimateCost(credits, cfg, { tier, needsSearch: wantsSearch }).credits;
  }

  // Context & memory recall benchmark (250 memories + 60-message long chat)
  const memRows = Array.from({ length: 245 }, (_, i) => ({ content: `General diary note number ${i}` }));
  memRows.push(
    { content: "Uses SQL and PostgreSQL on Render" },
    { content: "Prefers C++ for embedded projects" },
    { content: "Lives in the UK and studying GCSE Physics" },
    { content: "Builds REST API backends in Node.js" },
    { content: "Allergic to peanuts" }
  );
  const memQueries = [
    ["How should I index my SQL table?", "SQL"],
    ["Help me debug my C++ pointer", "C++"],
    ["What exam board is common in the UK?", "UK"],
    ["Design a clean REST API error format", "API"],
    ["Suggest a quick snack for me", "peanuts"]
  ];
  let memHits = 0;
  for (const [msg, needle] of memQueries) {
    const picked = context.rankMemories(memRows, msg, 20).map(r => r.content).join("\n");
    if (picked.includes(needle)) memHits++;
  }

  // Long-chat condensation benchmark: 60 turns with a key fact in turn #2
  const longChat = [
    { role: "user", content: "Project codename is Helios and the target latency is 120ms." },
    { role: "assistant", content: "Got it — Helios targeting 120ms latency." },
    ...Array.from({ length: 58 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: `Long discussion turn ${i}: ` + "detail ".repeat(45) }))
  ];
  const condensed = context.condense(longChat, 24, 240, { message: "What was the Helios latency target?" });
  const longChatFound = /Helios/i.test(condensed.earlier) && /120ms/.test(condensed.earlier);

  const ms = +(performance.now() - t0).toFixed(2);
  return {
    suiteSize: FULL_SUITE.length,
    routingAccuracy: `${tierHits.matched}/${tierHits.total} (${Math.round(tierHits.matched * 100 / tierHits.total)}%)`,
    tierHits,
    tierDist,
    totalCredits,
    estimatedUsd: +(totalCredits * CREDIT_USD).toFixed(4),
    searchRecall: `${searchStats.tp}/${searchStats.tp + searchStats.fn}`,
    searchFalsePositives: searchStats.fp,
    searchStats,
    memoryRecall: `${memHits}/${memQueries.length}`,
    longChatRecall: longChatFound,
    pipelineMs: ms,
    misses
  };
}

module.exports = { PROMPTS, FULL_SUITE, CREDIT_USD, run, report, sentences, validSeatingOrder, estimateCost, evaluatePipeline };
