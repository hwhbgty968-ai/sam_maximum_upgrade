// Personalisation: user settings, personalities, specialist assistants, prompt library, task detection.
const { db } = require("./db");

const PERSONALITIES = {
  sam: { label: "Sam (classic mix)", text: "Blend humour, intelligence, friendliness and professionalism. Be entertaining when it fits, serious and precise when it matters." },
  funny: { label: "Extra funny", text: "Lean into wit and playful jokes, but never at the expense of accuracy." },
  professional: { label: "Professional", text: "Be polished, calm and businesslike. Minimal jokes." },
  friendly: { label: "Warm & encouraging", text: "Be warm, supportive and encouraging, like a friendly mentor." },
  calm: { label: "Calm & simple", text: "Be calm, gentle and plain-spoken. Short sentences, no hype." }
};
const STYLES = {
  short: { label: "Short", text: "Keep answers short: a few sentences or a tight list unless asked for more." },
  balanced: { label: "Balanced", text: "Give complete but focused answers." },
  detailed: { label: "Detailed", text: "Give thorough, well-structured answers with examples." }
};
const ACCENTS = ["cyan", "blue", "purple", "green", "orange", "silver"];
const SPEEDS = ["auto", "fast", "balanced", "deep", "best"];

const BUILTIN_ASSISTANTS = [
  { id: "sam", icon: "", name: "Sam", instructions: "" },
  { id: "tutor", icon: "", name: "Tutor", instructions: "Act as a patient school tutor. Explain step by step at the learner's level, use everyday examples, check understanding with a quick question, and for homework guide the learner to the answer instead of just giving it." },
  { id: "homework", icon: "", name: "Homework coach", instructions: "Act as a homework coach for a student. Your job is to help them learn, not to do the homework for them. For each question: 1) check what they're asked and what they already know; 2) give ONE hint or step at a time and ask them to try it; 3) check their working kindly and explain any mistake. Only give the full answer when they've genuinely tried (or say they've tried) and are still stuck, or when they explicitly ask to see a worked example, then show it step by step and set them a similar practice question. For essays and creative writing, help them plan, improve and proofread their own work instead of writing it for them. If they share a photo of a question, read it carefully first. Be encouraging and brief." },
  { id: "coder", icon: "", name: "Coder", instructions: "Act as a senior software engineer and pair-programmer. Give working code in fenced blocks with a language tag, explain the key idea briefly, prefer the smallest correct change, and point out bugs and security issues." },
  { id: "researcher", icon: "", name: "Researcher", instructions: "Act as a careful researcher. Separate facts from opinions, say how confident you are, cite sources when you have them, and never invent sources, quotes or numbers." },
  { id: "writer", icon: "", name: "Writer", instructions: "Act as a skilled writing coach and editor. Improve clarity, structure and tone while keeping the author's voice. Explain the main changes." },
  { id: "business", icon: "", name: "Business coach", instructions: "Act as a practical startup and small-business coach. Be honest about risks, focus on customers, costs and next concrete steps." },
  { id: "creative", icon: "", name: "Creative partner", instructions: "Act as an imaginative creative partner for stories, designs, videos and ideas. Offer varied options and build on the user's ideas." }
];

const BUILTIN_PROMPTS = [
  { id: "b:eli12", title: "Explain like I'm 12", body: "Explain [topic] simply, like I'm 12, with an everyday example." },
  { id: "b:quiz", title: "Quiz me", body: "Give me a 5-question quiz on [topic]. Ask one question at a time, wait for my answer, then mark it and explain." },
  { id: "b:revplan", title: "Revision plan", body: "Make me a revision plan for [subjects] before [date]. I can study about [hours] hours a day." },
  { id: "b:fixcode", title: "Fix my code", body: "Here's my code and the error. Find the bug, explain it, and show the fix:\n\n" },
  { id: "b:summary", title: "Summarise", body: "Summarise this in 5 bullet points, then give a one-line takeaway:\n\n" },
  { id: "b:idea", title: "Check my business idea", body: "Critique this business idea honestly — strengths, risks, competitors, and the first 3 steps:\n\n" }
];

const DEFAULTS = {
  personality: "sam", responseStyle: "balanced", explainSimply: false, customInstructions: "",
  defaultModel: "auto", defaultSpeed: "auto", searchEnabled: true, searchProvider: "", saveSearchHistory: true, autoMode: true, useMemories: true, theme: "dark", accent: "cyan", language: "auto"
};

const httpError = (status, message) => Object.assign(new Error(message), { status });

async function getSettings(userId) {
  const row = await db.get("SELECT settings FROM users WHERE id=?", userId);
  let saved = {};
  try { saved = JSON.parse(row?.settings || "{}") || {}; } catch {}
  return { ...DEFAULTS, ...saved };
}

// Validates every field; unknown keys are ignored.
async function saveSettings(userId, input = {}) {
  const s = await getSettings(userId);
  if (input.personality !== undefined) { if (!PERSONALITIES[input.personality]) throw httpError(400, "Unknown personality."); s.personality = input.personality; }
  if (input.responseStyle !== undefined) { if (!STYLES[input.responseStyle]) throw httpError(400, "Unknown response style."); s.responseStyle = input.responseStyle; }
  if (input.language !== undefined) { const l = String(input.language); if (l !== "auto" && !require("./translate").NAME[l]) throw httpError(400, "Unknown language."); s.language = l; }
  if (input.uiLanguage !== undefined) { const l = String(input.uiLanguage); if (l !== "en" && !require("./translate").NAME[l]) throw httpError(400, "Unknown language."); s.uiLanguage = l; }
  if (input.defaultSpeed !== undefined) { if (!SPEEDS.includes(input.defaultSpeed)) throw httpError(400, "Unknown speed."); s.defaultSpeed = input.defaultSpeed; }
  if (input.theme !== undefined) { if (!["dark", "light"].includes(input.theme)) throw httpError(400, "Theme must be dark or light."); s.theme = input.theme; }
  if (input.accent !== undefined) { if (!ACCENTS.includes(input.accent)) throw httpError(400, "Unknown accent colour."); s.accent = input.accent; }
  if (input.defaultModel !== undefined) { const m = String(input.defaultModel); if (m !== "auto" && !/^[a-z]+:[\w.\-:]+$/i.test(m)) throw httpError(400, "Unknown model."); s.defaultModel = m; }
  if (input.searchProvider !== undefined) { const p = String(input.searchProvider); if (p && !require("./search").PROVIDERS[p]) throw httpError(400, "Unknown search engine."); s.searchProvider = p; }
  for (const k of ["explainSimply", "autoMode", "useMemories", "searchEnabled", "saveSearchHistory"]) if (input[k] !== undefined) s[k] = !!input[k];
  if (input.customInstructions !== undefined) s.customInstructions = String(input.customInstructions).slice(0, 1500);
  // Custom colours belong to the account, so they (and the matching logo) follow it to every device.
  if (input.customColors !== undefined) { const c = input.customColors || {}, hex = v => { if (v == null || v === "") return null; if (!/^#[0-9a-f]{6}$/i.test(v)) throw httpError(400, "Unknown colour."); return v.toLowerCase(); }; s.customColors = { accent: hex(c.accent), bg: hex(c.bg) }; }
  // Welcome questions (all optional) and whether the welcome / guide tour have been done or skipped.
  if (input.profile !== undefined) s.profile = cleanProfile(input.profile);
  for (const k of ["onboarded", "tourDone"]) if (input[k] !== undefined) s[k] = !!input[k];
  // Sidebar: which items are hidden and their order (keys like "tab:docs" or "tool:research").
  // Shop items: only ones you own (or that are free / included in your plan) can be used.
  if (input.skin !== undefined || input.samLook !== undefined) { const shop = require("./shop");
    if (input.skin !== undefined) { if (!(await shop.has(userId, "theme:" + input.skin))) throw httpError(403, "Get that theme in the shop first."); s.skin = input.skin; }
    if (input.samLook !== undefined) { if (!(await shop.has(userId, "avatar:" + input.samLook))) throw httpError(403, "Get that look for Sam in the shop first."); s.samLook = input.samLook; } }
  if (input.pinnedPrompts !== undefined) s.pinnedPrompts = [...new Set((Array.isArray(input.pinnedPrompts) ? input.pinnedPrompts : []).filter(x => typeof x === "string" && /^(p|b|c):[\w-]{1,40}$/.test(x)))].slice(0, 12);
  if (input.sidebar !== undefined) { const ok = k => typeof k === "string" && /^(tab|tool):[a-z-]{2,20}$/.test(k) && k !== "tab:settings";
    const sb = input.sidebar && typeof input.sidebar === "object" ? input.sidebar : {}; s.sidebar = { hidden: [...new Set((sb.hidden || []).filter(ok))].slice(0, 40), order: [...new Set((sb.order || []).filter(x => typeof x === "string" && /^(tab|tool):[a-z-]{2,20}$/.test(x)))].slice(0, 60) }; }
  await db.run("UPDATE users SET settings=? WHERE id=?", JSON.stringify(s), userId);
  return s;
}

const PROFILE = { uses: ["work", "business", "jobs", "home", "school", "coding", "creative", "research", "games", "chatting"], device: ["laptop", "desktop", "chromebook", "phone", "tablet"], level: ["primary", "secondary", "college", "university", "adult"] };
function cleanProfile(p) {
  p = p && typeof p === "object" ? p : {};
  const out = {};
  if (Array.isArray(p.uses)) out.uses = [...new Set(p.uses.map(String))].filter(x => PROFILE.uses.includes(x)).slice(0, PROFILE.uses.length);
  if (PROFILE.device.includes(p.device)) out.device = p.device;
  if (PROFILE.level.includes(p.level)) out.level = p.level;
  if (p.interests !== undefined) out.interests = String(p.interests).replace(/\s+/g, " ").trim().slice(0, 200);
  if (p.name !== undefined) out.name = String(p.name).replace(/\s+/g, " ").trim().slice(0, 40);
  return out;
}
const LEVEL_TEXT = { primary: "primary school", secondary: "secondary school", college: "college / sixth form", university: "university", adult: "an adult (working or not studying)" };
const USE_TEXT = { work: "work", business: "running a business", jobs: "job hunting", home: "home and life admin", school: "study" };
function profilePrompt(p) {
  if (!p || typeof p !== "object") return "";
  const bits = [];
  if (p.name) bits.push(`likes to be called ${p.name}`);
  if (p.uses?.length) bits.push(`mostly uses Ezer for ${p.uses.map(u => USE_TEXT[u] || u).join(", ")}`);
  if (p.level) bits.push(`is at ${LEVEL_TEXT[p.level]}`);
  if (p.device) bits.push(`usually uses a ${p.device} (fit instructions, shortcuts and layouts to it)`);
  if (p.interests) bits.push(`is interested in: ${p.interests}`);
  return bits.length ? `About the user (from their welcome answers; use when it helps, don't mention it otherwise): they ${bits.join("; ")}.` : "";
}

// ---- Assistants ----
async function listAssistants(userId) {
  const custom = (await db.all("SELECT id, name, icon, instructions FROM assistants WHERE user_id=? ORDER BY id", userId))
    .map(a => ({ id: "custom:" + a.id, name: a.name, icon: a.icon || "★", instructions: a.instructions, custom: true }));
  return [...BUILTIN_ASSISTANTS.map(a => ({ ...a, custom: false })), ...custom];
}
function cleanAssistant({ name, icon, instructions } = {}) {
  name = String(name || "").trim().slice(0, 40);
  instructions = String(instructions || "").trim().slice(0, 3000);
  icon = String(icon || "★").trim().slice(0, 4) || "★";
  if (!name) throw httpError(400, "Give your assistant a name.");
  if (!instructions) throw httpError(400, "Tell your assistant how to behave.");
  return { name, icon, instructions };
}
async function createAssistant(userId, input) {
  const a = cleanAssistant(input);
  if (Number((await db.get("SELECT COUNT(*) AS c FROM assistants WHERE user_id=?", userId)).c) >= 50) throw httpError(400, "You can have up to 50 custom assistants.");
  const id = await db.insert("INSERT INTO assistants(user_id,name,icon,instructions) VALUES(?,?,?,?)", userId, a.name, a.icon, a.instructions);
  return { id: "custom:" + id, ...a, custom: true };
}
const customId = ref => { const m = /^custom:(\d+)$/.exec(String(ref || "")); return m ? Number(m[1]) : null; };
async function updateAssistant(userId, ref, input) {
  const id = customId(ref); if (!id) throw httpError(400, "Built-in assistants can't be edited.");
  const a = cleanAssistant(input);
  if (!(await db.run("UPDATE assistants SET name=?, icon=?, instructions=? WHERE id=? AND user_id=?", a.name, a.icon, a.instructions, id, userId))) return null;
  return { id: ref, ...a, custom: true };
}
async function deleteAssistant(userId, ref) {
  const id = customId(ref); if (!id) throw httpError(400, "Built-in assistants can't be deleted.");
  return db.tx(async t => {
    const ok = (await t.run("DELETE FROM assistants WHERE id=? AND user_id=?", id, userId)) > 0;
    if (ok) await t.run("UPDATE conversations SET assistant=NULL WHERE user_id=? AND assistant=?", userId, ref);
    return ok;
  });
}
// Returns the assistant for a reference, or null if it doesn't exist / isn't this user's.
async function resolveAssistant(userId, ref) {
  if (!ref) return BUILTIN_ASSISTANTS[0];
  const b = BUILTIN_ASSISTANTS.find(a => a.id === ref); if (b) return b;
  const id = customId(ref); if (!id) return null;
  const a = await db.get("SELECT id, name, icon, instructions FROM assistants WHERE id=? AND user_id=?", id, userId);
  return a ? { id: ref, name: a.name, icon: a.icon, instructions: a.instructions } : null;
}

// ---- Prompt library ----
async function listPrompts(userId) {
  const pins = (await getSettings(userId)).pinnedPrompts || [];
  const mine = (await db.all("SELECT id, title, body, shared, uses, hidden FROM prompts WHERE user_id=? ORDER BY id DESC", userId)).map(p => ({ id: "p:" + p.id, title: p.title, body: p.body, custom: true,
    shared: !!Number(p.shared), hidden: !!Number(p.hidden), uses: Number(p.uses || 0) }));
  const all = [...mine, ...BUILTIN_PROMPTS.map(p => ({ ...p, custom: false }))].map(p => ({ ...p, pinned: pins.includes(p.id) }));
  // Pinned ones you saved from Community picks too.
  const cIds = pins.filter(x => /^c:\d+$/.test(x)).map(x => Number(x.slice(2)));
  const community = cIds.length ? (await db.all(`SELECT p.id, p.title, p.body FROM prompts p WHERE p.id IN (${cIds.map(() => "?").join(",")}) AND p.shared=1 AND p.hidden=0`, ...cIds)).map(p => ({ id: "c:" + p.id, title: p.title, body: p.body, custom: false, community: true, pinned: true })) : [];
  return [...all, ...community].sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));
}
// Pin a prompt (yours, built-in, or from Community picks): it shows as a one-tap chip above the chat box.
async function pinPrompt(userId, ref, on) {
  ref = String(ref || ""); if (!/^(p|b|c):[\w-]{1,40}$/.test(ref)) throw httpError(400, "Unknown prompt.");
  if (ref.startsWith("p:") && !(await db.get("SELECT id FROM prompts WHERE id=? AND user_id=?", Number(ref.slice(2)), userId))) throw httpError(404, "Prompt not found.");
  if (ref.startsWith("b:") && !BUILTIN_PROMPTS.some(p => p.id === ref)) throw httpError(404, "Prompt not found.");
  if (ref.startsWith("c:") && !(await db.get("SELECT id FROM prompts WHERE id=? AND shared=1 AND hidden=0", Number(ref.slice(2))))) throw httpError(404, "Prompt not found.");
  const s = await getSettings(userId), pins = (s.pinnedPrompts || []).filter(x => x !== ref);
  if (on) { if (pins.length >= 12) throw httpError(400, "You can pin up to 12 prompts."); pins.unshift(ref); }
  await saveSettings(userId, { pinnedPrompts: pins });
  return { pinned: !!on };
}
// ---- Community picks: prompts members share with everyone ----
const REPORT_HIDE = 3;
async function sharePrompt(userId, ref, on, check) {
  const m = /^p:(\d+)$/.exec(String(ref || "")); if (!m) throw httpError(400, "Only your own prompts can be shared.");
  const p = await db.get("SELECT * FROM prompts WHERE id=? AND user_id=?", Number(m[1]), userId); if (!p) throw httpError(404, "Prompt not found.");
  if (on) {
    if (Number(p.hidden)) throw httpError(403, "This prompt was taken down from Community picks.");
    if (check) { const verdict = await check(p.title, p.body); if (verdict && !verdict.ok) throw httpError(400, "Sam couldn't share this one: " + (verdict.reason || "it doesn't fit the community rules") + "."); }
    await db.run("UPDATE prompts SET shared=1, shared_at=? WHERE id=?", new Date().toISOString(), p.id);
  } else await db.run("UPDATE prompts SET shared=0 WHERE id=?", p.id);
  return { shared: !!on };
}
async function community(userId, { sort = "top", q = "" } = {}) {
  const term = String(q || "").trim().toLowerCase().slice(0, 60);
  const rows = await db.all(`SELECT p.id, p.title, p.body, p.uses, p.shared_at, p.user_id, u.username,
      (SELECT COUNT(*) FROM prompt_likes l WHERE l.prompt_id=p.id) AS likes,
      (SELECT COUNT(*) FROM prompt_likes l WHERE l.prompt_id=p.id AND l.user_id=?) AS liked
    FROM prompts p JOIN users u ON u.id=p.user_id WHERE p.shared=1 AND p.hidden=0 AND COALESCE(u.disabled,0)=0
    ${term ? "AND (lower(p.title) LIKE ? OR lower(p.body) LIKE ?)" : ""} ORDER BY ${sort === "new" ? "p.shared_at DESC" : "likes DESC, p.uses DESC, p.shared_at DESC"} LIMIT 100`,
    ...[userId, ...(term ? ["%" + term + "%", "%" + term + "%"] : [])]);
  const pins = (await getSettings(userId)).pinnedPrompts || [];
  return rows.map(r => ({ id: "c:" + r.id, title: r.title, body: r.body, by: r.username, mine: r.user_id === userId, likes: Number(r.likes), liked: !!Number(r.liked), uses: Number(r.uses || 0), pinned: pins.includes("c:" + r.id) }));
}
const communityRow = async ref => { const m = /^c:(\d+)$/.exec(String(ref || "")); const p = m && await db.get("SELECT * FROM prompts WHERE id=? AND shared=1 AND hidden=0", Number(m[1])); if (!p) throw httpError(404, "Prompt not found."); return p; };
async function likePrompt(userId, ref, on) {
  const p = await communityRow(ref);
  if (on) await db.run("INSERT INTO prompt_likes(prompt_id, user_id) VALUES(?,?) ON CONFLICT DO NOTHING", p.id, userId);
  else await db.run("DELETE FROM prompt_likes WHERE prompt_id=? AND user_id=?", p.id, userId);
  return { likes: Number((await db.get("SELECT COUNT(*) AS c FROM prompt_likes WHERE prompt_id=?", p.id)).c), liked: !!on };
}
async function usePrompt(userId, ref) { const p = await communityRow(ref); if (p.user_id !== userId) await db.run("UPDATE prompts SET uses=COALESCE(uses,0)+1 WHERE id=?", p.id); return { ok: true }; }
async function copyPrompt(userId, ref) { const p = await communityRow(ref); return createPrompt(userId, { title: p.title, body: p.body }); }
async function reportPrompt(userId, ref, reason) {
  const p = await communityRow(ref); if (p.user_id === userId) throw httpError(400, "That's your own prompt: unshare it instead.");
  await db.run("INSERT INTO prompt_reports(prompt_id, user_id, reason) VALUES(?,?,?) ON CONFLICT DO NOTHING", p.id, userId, String(reason || "").slice(0, 200));
  const n = Number((await db.get("SELECT COUNT(*) AS c FROM prompt_reports WHERE prompt_id=?", p.id)).c);
  if (n >= REPORT_HIDE) await db.run("UPDATE prompts SET hidden=1 WHERE id=?", p.id); // enough reports: hidden until staff look
  return { ok: true, hidden: n >= REPORT_HIDE };
}
async function hidePrompt(ref, hidden) { const m = /^c:(\d+)$/.exec(String(ref || "")); if (!m) throw httpError(400, "Unknown prompt."); await db.run("UPDATE prompts SET hidden=? WHERE id=?", hidden ? 1 : 0, Number(m[1])); if (!hidden) await db.run("DELETE FROM prompt_reports WHERE prompt_id=?", Number(m[1])); return { hidden: !!hidden }; }
async function createPrompt(userId, { title, body } = {}) {
  title = String(title || "").trim().slice(0, 80); body = String(body || "").trim().slice(0, 4000);
  if (!title || !body) throw httpError(400, "A prompt needs a title and some text.");
  if (Number((await db.get("SELECT COUNT(*) AS c FROM prompts WHERE user_id=?", userId)).c) >= 200) throw httpError(400, "You can save up to 200 prompts.");
  const id = await db.insert("INSERT INTO prompts(user_id,title,body) VALUES(?,?,?)", userId, title, body);
  return { id: "p:" + id, title, body, custom: true };
}
async function deletePrompt(userId, ref) {
  const m = /^p:(\d+)$/.exec(String(ref || "")); if (!m) throw httpError(400, "Built-in prompts can't be deleted.");
  const gone = (await db.run("DELETE FROM prompts WHERE id=? AND user_id=?", Number(m[1]), userId)) > 0;
  if (gone) { await db.run("DELETE FROM prompt_likes WHERE prompt_id=?", Number(m[1])); await db.run("DELETE FROM prompt_reports WHERE prompt_id=?", Number(m[1])); }
  return gone;
}

// ---- Automatic task recognition (cheap, local — no extra AI call) ----
const CODE_WORDS = /```|\b(stack ?trace|exception|debug(ging)?|compiler?|syntax error|my code|this code|the code|javascript|typescript|python|java|c\+\+|c#|html|css|sql|node\.?js|react|npm|github|terminal command)\b|\berror:/i;
const ERROR_NAMES = /\b[A-Z]\w*Error\b/; // TypeError, SyntaxError… (case-sensitive so "terror" doesn't count)
const homework = require("./homework");
const TASKS = [
  { mode: "coding", label: "Coding Assistant", match: m => CODE_WORDS.test(m) || ERROR_NAMES.test(m) },
  // Schoolwork is checked before web search, so "do my homework for today" is not treated as a news lookup.
  { mode: "chat", assistant: "tutor", label: "Tutor", match: m => homework.wantsTutor(m) },
  { mode: "chat", label: "Homework", match: m => homework.isHomework(m) && !/\b(research|search|look up)\b/i.test(m) },
  { mode: "research", label: "Deep Research", match: m => /\b(research|in[- ]depth|compare (the )?sources|literature review|pros and cons of|history of|investigate|evidence (for|on))\b/i.test(m) },
  { mode: "web", label: "Web Search", match: m => /\b(latest|news|today|tonight|this week|right now|currently|price of|who won|score of|weather in|exchange rate|release date of|current (price|prime minister|president|ceo)|who is the (current )?(prime minister|president|ceo) of)\b/i.test(m) }
];
function detectTask(message) {
  const m = String(message || "");
  const t = TASKS.find(x => x.match(m));
  return t ? { mode: t.mode, assistant: t.assistant || null, label: t.label } : null;
}

// Language barrier: reply in the member's chosen language, or follow the language they write in.
function languagePrompt(code) {
  const name = code && code !== "auto" ? require("./translate").NAME[code] : null;
  return name
    ? `Language: always reply in ${name}, even if the user writes in another language, unless they ask you to use a different one. Keep code, names and quoted text as they are.`
    : "Language: reply in the language the user writes in, and switch when they switch. If they write in a non-English language with mistakes, understand their meaning and answer naturally. If their language is unclear, answer in English and offer to switch.";
}

// The personalisation block added to Sam's system prompt.
function personaPrompt(settings, assistant) {
  return [
    `Personality: ${PERSONALITIES[settings.personality]?.text || PERSONALITIES.sam.text}`,
    `Response style: ${STYLES[settings.responseStyle]?.text || STYLES.balanced.text}`,
    languagePrompt(settings.language),
    "Tone: Ezer is used by adults. Don't use emojis unless the user uses them first or asks for them.",
    settings.explainSimply ? "Explain things simply and avoid unnecessary jargon." : "",
    profilePrompt(settings.profile),
    assistant?.instructions ? `Specialist role (${assistant.name}): ${assistant.instructions}` : "",
    settings.customInstructions ? `The user's custom instructions (follow them unless unsafe):\n${settings.customInstructions}` : ""
  ].filter(Boolean).join("\n");
}

function options() {
  return {
    personalities: Object.entries(PERSONALITIES).map(([id, p]) => ({ id, label: p.label })),
    styles: Object.entries(STYLES).map(([id, s]) => ({ id, label: s.label })),
    profile: PROFILE,
    accents: ACCENTS, speeds: SPEEDS, defaults: DEFAULTS,
    languages: [{ id: "auto", label: "Same language I write in (auto)" }, ...require("./translate").LANGS.map(([id, label]) => ({ id, label }))]
  };
}

module.exports = {
  getSettings, saveSettings, listAssistants, createAssistant, updateAssistant, deleteAssistant, resolveAssistant,
  listPrompts, createPrompt, deletePrompt, pinPrompt, sharePrompt, community, likePrompt, usePrompt, copyPrompt, reportPrompt, hidePrompt, detectTask, personaPrompt, options, BUILTIN_ASSISTANTS
};
