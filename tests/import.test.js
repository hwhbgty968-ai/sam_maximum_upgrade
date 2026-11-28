const assert = require("node:assert/strict");
const zlib = require("zlib");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("import");
const imp = require(repo + "/lib/ai-import.js");

// A tiny ZIP writer for the tests (deflate), so we can feed real-looking export archives.
function zip(files) {
  const locals = [], centrals = []; let off = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from(text), comp = zlib.deflateRawSync(data), nb = Buffer.from(name);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(8, 8); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(nb.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(8, 10); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(nb.length, 28); ch.writeUInt32LE(off, 42);
    locals.push(lh, nb, comp); centrals.push(ch, nb); off += 30 + nb.length + comp.length;
  }
  const cd = Buffer.concat(centrals), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 8); end.writeUInt16LE(Object.keys(files).length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cd, end]);
}
const chatgpt = [{ title: "Rocket maths", create_time: 1730000000, current_node: "c", mapping: {
  root: { id: "root", message: null, parent: null, children: ["s"] },
  s: { id: "s", parent: "root", children: ["a"], message: { author: { role: "system" }, content: { parts: [""] } } },
  a: { id: "a", parent: "s", children: ["b"], message: { author: { role: "user" }, content: { content_type: "text", parts: ["How fast is escape velocity?"] } } },
  b: { id: "b", parent: "a", children: ["c", "old"], message: { author: { role: "assistant" }, content: { parts: ["About 11.2 km/s."] } } },
  old: { id: "old", parent: "b", children: [], message: { author: { role: "user" }, content: { parts: ["abandoned branch"] } } },
  c: { id: "c", parent: "b", children: [], message: { author: { role: "user" }, content: { parts: ["Thanks!"] } } } } }];
const claude = [{ name: "Essay help", created_at: "2026-01-02T10:00:00Z", chat_messages: [{ sender: "human", text: "Help with my essay" }, { sender: "assistant", text: "", content: [{ type: "text", text: "Sure — what's the topic?" }] }] }];
const deepseek = [{ title: "Primes", inserted_at: "2026-02-03", current_node: "2", mapping: { root: { parent: null, message: null }, "1": { parent: "root", message: { fragments: [{ type: "REQUEST", content: "Is 97 prime?" }, { type: "THINK", content: "hidden" }, { type: "RESPONSE", content: "Yes, 97 is prime." }] } }, "2": { parent: "1", message: { fragments: [{ type: "REQUEST", content: "And 91?" }, { type: "RESPONSE", content: "No: 7 × 13." }] } } } }];
const gemini = [{ header: "Gemini Apps", title: "Prompted What is a black hole?", time: "2026-03-01T10:00:00Z", safeHtmlItem: [{ html: "<p>A region where <b>gravity</b> is so strong&nbsp;light can't escape.</p>" }] },
  { header: "Gemini Apps", title: "Prompted Who found them?", time: "2026-03-01T10:05:00Z", safeHtmlItem: [{ html: "<p>Predicted by Einstein's maths.</p>" }] },
  { header: "YouTube", title: "Watched a video", time: "2026-03-01T11:00:00Z" }];

(async () => {
  await t("ChatGPT export: follows the current branch, skips system/hidden messages", () => {
    const [c] = imp.parseUpload({ buffer: Buffer.from(JSON.stringify(chatgpt)), filename: "conversations.json" });
    assert.equal(c.source, "ChatGPT"); assert.equal(c.title, "Rocket maths");
    assert.deepEqual(c.messages.map(m => m.role + ":" + m.content), ["user:How fast is escape velocity?", "assistant:About 11.2 km/s.", "user:Thanks!"]);
  });
  await t("Claude export", () => {
    const [c] = imp.parseUpload({ buffer: Buffer.from(JSON.stringify(claude)), filename: "conversations.json" });
    assert.equal(c.source, "Claude"); assert.deepEqual(c.messages.map(m => m.role), ["user", "assistant"]); assert.match(c.messages[1].content, /what's the topic/);
  });
  await t("DeepSeek export: REQUEST/RESPONSE in order, hidden THINK skipped", () => {
    const [c] = imp.parseUpload({ buffer: Buffer.from(JSON.stringify(deepseek)), filename: "deepseek.json" });
    assert.equal(c.source, "DeepSeek");
    assert.deepEqual(c.messages.map(m => m.content), ["Is 97 prime?", "Yes, 97 is prime.", "And 91?", "No: 7 × 13."]);
  });
  await t("Gemini (Google Takeout MyActivity.json): one chat per day, HTML cleaned, other products ignored", () => {
    const out = imp.parseUpload({ buffer: Buffer.from(JSON.stringify(gemini)), filename: "MyActivity.json" });
    assert.equal(out.length, 1); assert.equal(out[0].source, "Gemini");
    assert.deepEqual(out[0].messages.map(m => m.content), ["What is a black hole?", "A region where gravity is so strong light can't escape.", "Who found them?", "Predicted by Einstein's maths."]);
  });
  await t("text transcript (Grok, Copilot, anything)", () => {
    const [c] = imp.parseUpload({ buffer: Buffer.from("User: hi there\nGrok: Hello!\nHow can I help?\nUser: plan my week"), filename: "grok chat.txt" });
    assert.deepEqual(c.messages.map(m => m.role), ["user", "assistant", "user"]); assert.match(c.messages[1].content, /How can I help/); assert.equal(c.title, "grok chat");
  });
  await t("export ZIPs read directly (ChatGPT split files + Claude), other files ignored", () => {
    const buf = zip({ "conversations-000.json": JSON.stringify(chatgpt), "user.json": "{\"email\":\"x\"}", "Claude/conversations.json": JSON.stringify(claude), "file-abc.png": "PNG" });
    const out = imp.parseUpload({ buffer: buf, filename: "export.zip" });
    assert.deepEqual(out.map(c => c.source).sort(), ["ChatGPT", "Claude"]);
  });
  await t("bad files give a clear message", () => {
    assert.throws(() => imp.parseUpload({ buffer: Buffer.from("{nope"), filename: "x.json" }), /couldn't be read/);
    assert.throws(() => imp.parseUpload({ buffer: Buffer.from("[]"), filename: "x.json" }), /No chats found/);
    assert.throws(() => imp.parseUpload({ buffer: Buffer.from("just some notes"), filename: "x.txt" }), /No chats found/);
    assert.throws(() => imp.parseUpload({ buffer: zip({ "readme.txt": "hi" }), filename: "x.zip" }), /No chats found in that ZIP/);
  });
  await t("hand-off pack keeps the newest messages within the limit", () => {
    const msgs = Array.from({ length: 50 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: "message " + i + " " + "x".repeat(900) }));
    const text = imp.handoffPack({ title: "Long chat", messages: msgs, summary: "- goal: test", maxChars: 10000 });
    assert.match(text, /Long chat/); assert.match(text, /goal: test/); assert.match(text, /message 49/); assert.doesNotMatch(text, /message 0 /); assert.match(text, /the last \d+ of 50 messages/);
  });
  done("import");
})();
