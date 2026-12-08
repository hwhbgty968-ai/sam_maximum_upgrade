// Agent mode ("Do it for me"): scope + allowed actions are enforced in the desktop app, Esc kills it, the server refuses risky/graded tasks.
const assert = require("assert"), fs = require("fs"), path = require("path");
const rd = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const main = rd("desktop/main.js"), pre = rd("desktop/preload.js"), srv = rd("server.js"), ov = rd("public/overlay.js");
// Esc is the kill switch: it ends the agent and removes sharing
assert(/function stopSharing\(\) \{ endAgent\(\);/.test(main), "Esc must end the agent");
assert(/globalShortcut\.register\("Escape", stopSharing\)/.test(main));
// the agent itself can never press Escape (it would hit the kill switch) or dangerous shortcuts
assert(!/escape\s*:/.test(main.slice(main.indexOf("const KEYS"), main.indexOf("const KEYS") + 200)), "no Escape key for the agent");
assert(/LETTER_COMBOS = new Set\(\["a", "c", "v", "x", "z", "f"\]\)/.test(main));
// scope + permission checks happen in the main process
for (const needle of ["Clicking isn't allowed", "Typing isn't allowed", "outside the allowed area", "isn't in front any more", "only one at a time", "agent.steps >= 80", "dialog.showMessageBox"]) assert(main.includes(needle) || needle === "only one at a time" && main.includes("Only one at a time"), "main.js missing: " + needle);
assert(/fromOverlay\(e\) \|\| !agent/.test(main), "only the overlay can drive the agent, and only while a session exists");
// the page gets no raw execute/shell access
assert(/agent: \{/.test(pre) && !/execFile|child_process/.test(pre));
assert(/D\.agent\.act\(/.test(ov) && /Press <kbd>Esc<\/kbd>/.test(ov));
// server: pull cleanAgentAction out and exercise it
const fn = new Function("AGENT_KEYS", srv.slice(srv.indexOf("function cleanAgentAction"), srv.indexOf('app.post("/api/agent/step"')) + ";return cleanAgentAction")(new Set(["return", "tab", "delete", "space", "left", "right", "up", "down", "pageup", "pagedown", "a", "c", "v", "x", "z", "f"]));
assert.deepStrictEqual(fn({ type: "click", x: 0.5, y: 0.25 }), { type: "click", x: 0.5, y: 0.25 });
assert.strictEqual(fn({ type: "click", x: 1.5, y: 0.2 }), null, "off-screen click rejected");
assert.strictEqual(fn({ type: "key", key: "escape" }), null);
assert.strictEqual(fn({ type: "key", key: "q", mods: ["cmd"] }), null, "no cmd+Q");
assert.strictEqual(fn({ type: "run", cmd: "rm -rf /" }), null);
assert.deepStrictEqual(fn({ type: "type", text: "e4\nx" }), { type: "type", text: "e4 x" });
const gi = srv.indexOf("const AGENT_GRADED"), ge = srv.indexOf("const agentBlockedTask"), le = srv.indexOf("\n", ge);
const blk = new Function(srv.slice(gi, le) + "; return agentBlockedTask;")();
for (const t of ["answer my maths quiz", "do my homework", "complete the exam for me", "finish my sparx homework"]) assert.strictEqual(blk(t), true, t);
for (const t of ["make a quiz for my students", "help me study for my exam", "play chess", "write flashcards for my test revision", "open Notes"]) assert.strictEqual(blk(t), false, t);
assert(/never type or request passwords/i.test(srv), "prompt forbids passwords/payments");
console.log("ok - agent mode: Esc kills it, scope/permissions enforced in main process, server validates actions");
