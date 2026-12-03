// Homework handling: spot schoolwork, work out what the person actually wants, and tell Sam how to deliver it.
// Local word checks only (no extra AI call). A specialist the user picks (Tutor, Homework coach) still wins.
const HOMEWORK = /\b(home ?work|worksheet|assignment|course ?work|gcse|a[- ]level|ks[1-5]|exam question|past paper|essay|answer (these|this|the|all|every)( \w+)? questions?|(do|complete|finish|answer|mark|check) (this|these|my|the) (questions?|answers?|work|sheet|task)|question \d+|show (your |the )?working|word (limit|count)|mark scheme)\b/i;
const LEARN = /\b(teach me|help me (to )?(understand|learn)|quiz me|test me|revise|revision|explain how to)\b/i;

const isHomework = message => HOMEWORK.test(String(message || ""));
const wantsTutor = message => LEARN.test(String(message || ""));

// First match wins.
const INTENTS = [
  ["answers", /\b(answers? only|just (the |give me (the )?)?answers?|no explanation)\b/i, "They want answers only: give concise numbered answers with no lesson."],
  ["check", /\b(check|mark|correct) (my|these|this|the)\b/i, "They want their work checked: mark each answer right or wrong, correct mistakes and say briefly why."],
  ["teach", LEARN, "They want to learn it: explain step by step at their level, with an example."],
  ["working", /\bshow (me )?(your |the |all )?working|step[- ]by[- ]step\b/i, "Show the full working for every calculation, then the final answer."],
  ["shorten", /\b(make (it|this) shorter|shorten|condense)\b/i, "Shorten it without losing essential points."],
];
const intent = message => (INTENTS.find(x => x[1].test(String(message || ""))) || [])[0] || "do";

function prompt(message) {
  const found = INTENTS.find(x => x[1].test(String(message || "")));
  return [
    "SCHOOLWORK: this message is about homework or study. Do what was asked and produce the finished work; don't swap it for hints, a tutoring session or general advice unless they asked to be taught.",
    found ? found[2] : "They want it done: write the completed answer or piece of work, showing key working where it helps.",
    "If there are several questions, answer every one in the original order and keep their numbering, including sub-parts. Follow word limits, marking criteria and formatting. Before finishing, check no question was skipped and re-check calculations.",
    "If part of the task is missing, cut off or unreadable, say exactly which part; never invent it. If it is too long for one reply, finish whole sections and say which questions remain.",
    "Only exception: if they say they are in a live test or exam right now, or ask to deceive an examiner (impersonation, beating cheat detection), don't do that part; offer to explain the topic or help them practise."
  ].join("\n");
}

module.exports = { isHomework, wantsTutor, intent, prompt };
