// Homework: ordinary schoolwork is done (not turned into a tutoring session), and intent is respected.
const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("hw");
const H = require(repo + "/lib/homework.js");
(async () => {
  await t("schoolwork is recognised across subjects; everyday chat isn't", () => {
    for (const m of ["Do my maths homework", "Complete every question on this worksheet", "Write a GCSE history essay about 1066", "Answer these questions about osmosis", "check my answers", "question 3 please"]) assert.ok(H.isHomework(m), m);
    for (const m of ["hi Sam", "what's the weather", "fix my code", "I have a question about my account"]) assert.ok(!H.isHomework(m), m);
  });
  await t("intent: do, answers only, check, teach, working", () => {
    assert.equal(H.intent("do this homework for me"), "do");
    assert.equal(H.intent("homework: answers only"), "answers");
    assert.equal(H.intent("check my answers"), "check");
    assert.equal(H.intent("teach me this worksheet"), "teach");
    assert.equal(H.intent("do question 2 and show your working"), "working");
  });
  await t("the instructions ask for finished, complete work and keep the live-exam limit", () => {
    const p = H.prompt("do my homework");
    assert.match(p, /produce the finished work/); assert.match(p, /answer every one/); assert.match(p, /live test or exam/);
  });
  done("homework");
})();
