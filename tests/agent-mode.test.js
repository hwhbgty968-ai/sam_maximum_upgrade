// Agent mode ("Do it for me"): scope + allowed actions are enforced in the desktop app, Esc kills it, the server validates every action.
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
assert(/never type or request passwords/i.test(srv), "prompt forbids passwords/payments");
// the main Ezer window must not pop up over the page while the agent works
assert(/app\.on\("activate", \(\) => \{ if \(agent \|\| Date\.now\(\) < suppressActivate\) return; showMain\(\); \}\)/.test(main), "no main-window pop-up while the agent runs");
assert(/suppressActivate = Date\.now\(\) \+ 3000; overlay\.hide\(\)/.test(main));
console.log("ok - agent mode: Esc kills it, scope/permissions enforced in main process, server validates actions");
// real mouse events (AppleScript "click at" does nothing on web pages / chess boards) + commands in chat open the agent card
assert(/CGEventCreateMouseEvent/.test(main) && /async function realClick/.test(main) && !/click at \{/.test(main), "clicks must be real mouse events");
assert(/openAgent\(text, true\)/.test(ov) && /fromChat/.test(ov), "'play chess' typed in chat opens Do it for me");
console.log("ok - agent clicks are real mouse events; chat commands open the agent card");
// "play chess" in chat opens the agent even while a screen is shared; the agent notices when a click changed nothing and doesn't claim success on a pause menu
assert(!/!opts\.reuse && !shot && D && D\.agent/.test(ov), "an active screen share must not stop the agent card");
assert(/NOTHING CHANGED on screen/.test(ov) && /a pause or menu screen means it is NOT done/.test(srv));
console.log("ok - agent notices unchanged screens and verifies before claiming done");
// sloppy-but-clear model replies are accepted: "50%", 50, "0.5", and the action at the top level
assert.deepStrictEqual(fn({ type: "click", x: "50%", y: 30 }), { type: "click", x: 0.5, y: 0.3 });
assert.deepStrictEqual(fn({ type: "click", x: "0.25", y: "0.75" }), { type: "click", x: 0.25, y: 0.75 });
assert.strictEqual(fn({ type: "click", x: 400, y: 0.5 }), null, "pixel-sized numbers are still rejected");
assert(/attempt < 2 && !action/.test(srv) && /j\.action \|\| \(j\.type \? j : null\)/.test(srv), "agent retries once and accepts a top-level action");
console.log("ok - agent accepts sloppy coordinates, retries once, explains failures");
// pixel coordinates (what vision models often return) and chatter around the JSON
assert.deepStrictEqual(fn({ type: "click", x: 700, y: 450 }, { w: 1400, h: 900 }), { type: "click", x: 0.5, y: 0.5 });
assert.strictEqual(fn({ type: "click", x: 5000, y: 450 }, { w: 1400, h: 900 }), null, "outside the screenshot is rejected");
const fj = new Function(srv.slice(srv.indexOf("function firstJsonObject"), srv.indexOf("function cleanAgentAction")) + ";return {firstJsonObject,parseLooseJson}")();
assert.strictEqual(fj.firstJsonObject('Sure! {"say":"hi {x}","action":{"type":"done"}} hope that helps {not json}'), '{"say":"hi {x}","action":{"type":"done"}}');
assert.deepStrictEqual(fj.parseLooseJson('{"say":"Clicking Resume, x:1","action":{"type":"click","x":0.5,y:0.476,}}'), { say: "Clicking Resume, x:1", action: { type: "click", x: 0.5, y: 0.476 } }, "unquoted keys and trailing commas must parse");
assert.deepStrictEqual(fj.parseLooseJson('{"say":"Moving e2 to e4","action":{"type":"click","x":0.422,y":807/911}}'), { say: "Moving e2 to e4", action: { type: "click", x: 0.422, y: 0.8858 } }, "half-quoted keys and fraction values must parse");
assert.deepStrictEqual(fn({ type: "click", x: "1/2", y: "3/4" }), { type: "click", x: 0.5, y: 0.75 }, "quoted fraction coords must parse");
assert.deepStrictEqual(fn({ type: "click_pair", x: 0.2, y: 0.8, x2: 0.2, y2: 0.6 }), { type: "click_pair", x: 0.2, y: 0.8, x2: 0.2, y2: 0.6 }, "click_pair moves piece in one fast step");
assert.deepStrictEqual(fj.parseLooseJson('{"say":"e2 to e4","action":{"type":"click_pair","x":0.419,y:0.846,"x2":0.419,"y":0.686}}'), { say: "e2 to e4", action: { type: "click_pair", x: 0.419, y: 0.846, x2: 0.419, y2: 0.686 } }, "duplicate y in click_pair becomes y2");
console.log("ok - agent accepts pixel coordinates, unquoted keys, and extracts JSON from chatter");
{ const js = new Function(srv.slice(srv.indexOf("function jpegSize"), srv.indexOf("function firstJsonObject")) + ";return jpegSize")();
  // minimal JPEG header with SOF0 1400x900
  const b = Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x03, 0x84, 0x05, 0x78, 0x01, 0x01, 0x11, 0x00]);
  assert.deepStrictEqual(js(b), { w: 1400, h: 900 }); console.log("ok - jpeg size read for pixel coordinates"); }
