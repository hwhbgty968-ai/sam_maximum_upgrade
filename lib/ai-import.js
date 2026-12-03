// Import chats from other AI apps (ChatGPT, Claude, Gemini, DeepSeek, Grok, or any "User:/Assistant:" transcript),
// and build hand-off packs so a chat can continue in another AI.
//
// Accepted uploads: the export ZIP as downloaded (ChatGPT / Claude "Export data", Google Takeout, DeepSeek export),
// or the JSON file inside it (conversations.json, conversations-000.json, MyActivity.json), or a .md/.txt transcript.
// Only chat text is imported — attachments, images and account details in the export are ignored.
const zlib = require("zlib");

const MAX_CONVERSATIONS = 2000, MAX_MESSAGES = 2000, MAX_TEXT = 20000;
const clip = s => String(s ?? "").replace(/\u0000/g, "").slice(0, MAX_TEXT);

// ---------------------------------------------------------------- ZIP (no library: central directory + inflate)
function unzip(buf, want = name => /\.json$/i.test(name), maxBytes = 200 * 1024 * 1024) {
  const files = {};
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 66000); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw Object.assign(new Error("That file isn't a readable ZIP."), { status: 400 });
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), usize = buf.readUInt32LE(p + 24);
    const nlen = buf.readUInt16LE(p + 28), elen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nlen).toString("utf8");
    p += 46 + nlen + elen + clen;
    if (!want(name) || usize > maxBytes) continue;
    const lnlen = buf.readUInt16LE(off + 26), lelen = buf.readUInt16LE(off + 28);
    const data = buf.slice(off + 30 + lnlen + lelen, off + 30 + lnlen + lelen + csize);
    try { files[name] = method === 0 ? data : method === 8 ? zlib.inflateRawSync(data, { maxOutputLength: maxBytes }) : null; } catch { files[name] = null; }
  }
  return files;
}

// ---------------------------------------------------------------- Formats
const textOf = c => {
  if (c == null) return "";
  if (typeof c === "string") return c;
  if (Array.isArray(c)) return c.map(textOf).filter(Boolean).join("\n");
  if (typeof c === "object") return textOf(c.text ?? c.parts ?? c.content ?? (c.type === "text" ? c.value : ""));
  return "";
};
const roleOf = r => { r = String(r || "").toLowerCase(); return /^(user|human|me|you|request|prompt)$/.test(r) ? "user" : /^(assistant|ai|model|bot|chatgpt|claude|gemini|deepseek|grok|response|sam)$/.test(r) ? "assistant" : null; };

// ChatGPT (and DeepSeek, which uses the same mapping tree): walk from current_node back to the root, then reverse.
function fromMapping(c, source) {
  const map = c.mapping || {};
  let id = c.current_node || Object.keys(map).find(k => !(map[k].children || []).length);
  const nodes = [], seen = new Set();
  while (id && map[id] && !seen.has(id)) {
    seen.add(id);
    const m = map[id].message, msgs = [];
    if (m) {
      if (Array.isArray(m.fragments)) { // DeepSeek: REQUEST / RESPONSE (THINK = hidden reasoning, skipped)
        const req = m.fragments.filter(f => /REQUEST/i.test(f.type)).map(f => f.content).join("\n");
        const res = m.fragments.filter(f => /RESPONSE/i.test(f.type)).map(f => f.content).join("\n");
        if (req.trim()) msgs.push({ role: "user", content: clip(req) });
        if (res.trim()) msgs.push({ role: "assistant", content: clip(res) });
      } else {
        const role = roleOf(m.author?.role || m.role), text = textOf(m.content?.parts ?? m.content);
        if (role && text.trim() && !m.metadata?.is_visually_hidden_from_conversation) msgs.push({ role, content: clip(text) });
      }
    }
    nodes.push(msgs);
    id = map[id].parent;
  }
  return { title: c.title || "Imported chat", created: c.create_time ? new Date((c.create_time > 1e12 ? c.create_time : c.create_time * 1000)).toISOString() : (c.inserted_at || null), source, messages: nodes.reverse().flat() };
}
function fromClaude(c) {
  const messages = (c.chat_messages || []).map(m => ({ role: roleOf(m.sender), content: clip(m.text || textOf(m.content)) })).filter(m => m.role && m.content.trim());
  return { title: c.name || "Imported Claude chat", created: c.created_at || null, source: "Claude", messages };
}
const stripHtml = h => String(h || "").replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div|li|h\d)>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\n{3,}/g, "\n\n").trim();
// Google Takeout My Activity (Gemini Apps): one entry per prompt; grouped into one chat per day.
function fromGeminiActivity(list) {
  const days = {};
  for (const e of list) {
    if (!/gemini|bard/i.test(e.header || e.products?.join(" ") || "")) continue;
    const prompt = String(e.title || "").replace(/^(Prompted|You said|Asked)\s*/i, "").trim();
    const reply = stripHtml((e.safeHtmlItem || []).map(x => x.html).join("\n")) || textOf(e.subtitles?.map(s => s.name));
    if (!prompt && !reply) continue;
    const day = String(e.time || "").slice(0, 10) || "unknown";
    (days[day] ||= []).push({ t: e.time, prompt, reply });
  }
  return Object.entries(days).sort().map(([day, items]) => ({
    title: `Gemini chats ${day}`, created: day, source: "Gemini",
    messages: items.sort((a, b) => String(a.t).localeCompare(String(b.t))).flatMap(i => [i.prompt && { role: "user", content: clip(i.prompt) }, i.reply && { role: "assistant", content: clip(i.reply) }].filter(Boolean))
  }));
}
// Plain transcript: lines starting "User:", "You:", "Me:" / "Assistant:", "ChatGPT:", "Claude:", "Gemini:", "DeepSeek:", "Grok:", "AI:".
function fromTranscript(text, name = "Imported chat") {
  const re = /^\s*(?:\*\*|#+\s*)?(user|you|me|human|assistant|ai|chatgpt|claude|gemini|deepseek|grok|sam|model)\s*(?:\*\*)?\s*:\s*(?:\*\*)?/i;
  const messages = [];
  for (const line of String(text).split(/\r?\n/)) {
    const m = line.match(re);
    if (m) messages.push({ role: roleOf(m[1]), content: line.slice(m[0].length) });
    else if (messages.length) messages[messages.length - 1].content += "\n" + line;
  }
  const clean = messages.map(m => ({ role: m.role, content: clip(m.content.trim()) })).filter(m => m.role && m.content);
  return clean.length ? [{ title: name.replace(/\.(md|txt)$/i, ""), created: null, source: "Transcript", messages: clean }] : [];
}

function fromJSON(data, hint = "") {
  if (data && !Array.isArray(data) && Array.isArray(data.conversations)) data = data.conversations;
  if (data && !Array.isArray(data) && (data.mapping || data.chat_messages || data.messages)) data = [data];
  if (!Array.isArray(data)) return [];
  if (data.some(e => e && (e.header || e.safeHtmlItem) && /gemini|bard/i.test(JSON.stringify(e).slice(0, 400)))) return fromGeminiActivity(data);
  return data.slice(0, MAX_CONVERSATIONS).map(c => {
    if (!c || typeof c !== "object") return null;
    if (c.mapping) {
      const isDS = /deepseek/i.test(hint) || JSON.stringify(c).includes('"fragments"');
      const conv = fromMapping(c, isDS ? "DeepSeek" : /grok/i.test(hint) ? "Grok" : "ChatGPT");
      return conv;
    }
    if (c.chat_messages) return fromClaude(c);
    if (Array.isArray(c.messages)) return { title: c.title || c.name || "Imported chat", created: c.created_at || c.createdTime || null, source: hint || "Import",
      messages: c.messages.map(m => ({ role: roleOf(m.role || m.sender || m.author?.role || m.author), content: clip(m.content != null ? textOf(m.content) : m.text) })).filter(m => m.role && m.content.trim()) };
    return null;
  }).filter(c => c && c.messages.length).map(c => ({ ...c, messages: c.messages.slice(0, MAX_MESSAGES) }));
}

// Reads whatever was uploaded and returns [{ title, source, created, messages:[{role, content}] }].
function parseUpload({ buffer, filename = "" }) {
  const name = String(filename);
  const isZip = buffer.length > 4 && buffer.readUInt32LE(0) === 0x04034b50;
  if (isZip) {
    const files = unzip(buffer, n => /(^|\/)(conversations(-\d+)?|MyActivity|chats?)\.json$/i.test(n) || /Gemini.*\.json$/i.test(n));
    const out = [];
    for (const [n, data] of Object.entries(files)) { if (!data) continue; try { out.push(...fromJSON(JSON.parse(data.toString("utf8")), name + " " + n)); } catch {} }
    if (!out.length) throw Object.assign(new Error("No chats found in that ZIP. Upload the export ZIP from ChatGPT, Claude, DeepSeek or Google Takeout (My Activity → Gemini Apps, JSON format)."), { status: 400 });
    return out;
  }
  const text = buffer.toString("utf8").replace(/^﻿/, "");
  if (/^\s*[[{]/.test(text)) {
    let data; try { data = JSON.parse(text); } catch { throw Object.assign(new Error("That JSON file couldn't be read."), { status: 400 }); }
    const out = fromJSON(data, name);
    if (!out.length) throw Object.assign(new Error("No chats found in that file. Supported: ChatGPT/DeepSeek conversations.json, Claude conversations.json, Google Takeout MyActivity.json (Gemini), or a User:/Assistant: transcript."), { status: 400 });
    return out;
  }
  const out = fromTranscript(text, name || "Imported chat");
  if (!out.length) throw Object.assign(new Error("No chats found. A text transcript needs lines starting with \"User:\" and \"Assistant:\" (or ChatGPT:, Claude:, Gemini:…)."), { status: 400 });
  return out;
}

// ---------------------------------------------------------------- Hand-off pack (continue a chat in another AI)
const AI_LINKS = { chatgpt: "https://chatgpt.com/", claude: "https://claude.ai/new", gemini: "https://gemini.google.com/app", deepseek: "https://chat.deepseek.com/", grok: "https://grok.com/" };
function handoffPack({ title, messages, summary = null, maxChars = 24000 }) {
  const lines = [];
  let used = 0;
  for (const m of [...messages].reverse()) {
    const block = `**${m.role === "user" ? "Me" : "Sam (Ezer)"}:** ${m.content}`;
    if (used + block.length > maxChars) break;
    lines.unshift(block); used += block.length;
  }
  const cut = lines.length < messages.length;
  return [
    `I'm continuing a conversation I had with Sam, the AI assistant in Ezer. Please read the context below, then help me carry on from where it stopped.`,
    ``, `# ${title || "Ezer chat"}`,
    summary ? `\n## Summary\n${summary}\n` : "",
    `## Conversation${cut ? ` (the last ${lines.length} of ${messages.length} messages)` : ""}`, ``, lines.join("\n\n")
  ].join("\n");
}

module.exports = { parseUpload, unzip, fromJSON, fromTranscript, handoffPack, AI_LINKS };
