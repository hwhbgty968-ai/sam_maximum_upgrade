// Sam in Discord (v6.17): slash commands over Discord's "interactions endpoint" (plain HTTPS requests,
// no always-on connection, so it works on Render's free plan).
//   /ask <question>       Sam answers in the channel
//   /arcade               the Ezer Arcade games, with links
//   /leaderboard <game>   top scores for an Arcade game
//   /ezer                 what Ezer is
// Every request from Discord is checked with Discord's Ed25519 signature (DISCORD_PUBLIC_KEY).
// Setup (the Creator does it; keys never go in chat): DISCORD_APP_ID, DISCORD_PUBLIC_KEY, DISCORD_BOT_TOKEN.
const crypto = require("crypto"), fs = require("fs"), path = require("path");
const { db } = require("./db");

const API = "https://discord.com/api/v10";
const env = () => ({ appId: process.env.DISCORD_APP_ID || "", publicKey: process.env.DISCORD_PUBLIC_KEY || "", botToken: process.env.DISCORD_BOT_TOKEN || "" });
const configured = () => { const e = env(); return /^\d{15,25}$/.test(e.appId) && /^[0-9a-f]{64}$/i.test(e.publicKey); };
let fetchImpl = (...a) => fetch(...a);
const setFetch = f => { fetchImpl = f; };

// Daily limits for Sam answers in Discord (Ezer pays for these, so they're kept small).
const LIMITS = { user: Number(process.env.DISCORD_ASKS_PER_USER) || 10, server: Number(process.env.DISCORD_ASKS_PER_SERVER) || 150 };
const today = () => new Date().toISOString().slice(0, 10);
async function takeDaily(key, limit) {
  const row = await db.get("INSERT INTO daily_usage(user_id, day, tool, n) VALUES(0,?,?,1) ON CONFLICT(user_id, day, tool) DO UPDATE SET n = daily_usage.n + 1 WHERE daily_usage.n < ? RETURNING n",
    today(), key.slice(0, 60), limit);
  return !!row;
}

// ---------------------------------------------------------------- signature (Ed25519)
function verify(rawBody, signature, timestamp, publicKey = env().publicKey) {
  try {
    if (!rawBody || !/^[0-9a-f]{128}$/i.test(signature || "") || !/^\d{1,20}$/.test(timestamp || "") || !/^[0-9a-f]{64}$/i.test(publicKey || "")) return false;
    if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 600) return false; // replayed or very old
    const key = crypto.createPublicKey({ key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), Buffer.from(publicKey, "hex")]), format: "der", type: "spki" });
    return crypto.verify(null, Buffer.concat([Buffer.from(timestamp), Buffer.from(rawBody)]), key, Buffer.from(signature, "hex"));
  } catch { return false; }
}

// ---------------------------------------------------------------- the commands
function arcadeGames() {
  try { return JSON.parse(fs.readFileSync(path.join(__dirname, "..", "public", "games", "arcade.json"), "utf8")).games || []; } catch { return []; }
}
function commands() {
  const games = arcadeGames().slice(0, 25);
  return [
    { name: "ask", description: "Ask Sam, Ezer's AI assistant, anything", type: 1, integration_types: [0, 1], contexts: [0, 1, 2],
      options: [{ name: "question", description: "Your question", type: 3, required: true, max_length: 500 }] },
    { name: "arcade", description: "Play the Ezer Arcade: free browser games", type: 1, integration_types: [0, 1], contexts: [0, 1, 2] },
    { name: "leaderboard", description: "Top scores for an Ezer Arcade game", type: 1, integration_types: [0, 1], contexts: [0, 1, 2],
      options: [{ name: "game", description: "Which game", type: 3, required: true, choices: games.map(g => ({ name: String(g.title).slice(0, 100), value: g.id })) },
        { name: "today", description: "Only today's scores", type: 5, required: false }] },
    { name: "ezer", description: "What is Ezer?", type: 1, integration_types: [0, 1], contexts: [0, 1, 2] }
  ];
}
async function registerCommands() {
  const e = env();
  if (!configured() || !e.botToken) throw Object.assign(new Error("Add DISCORD_APP_ID, DISCORD_PUBLIC_KEY and DISCORD_BOT_TOKEN on Render first."), { status: 400 });
  const r = await fetchImpl(`${API}/applications/${e.appId}/commands`, { method: "PUT", headers: { Authorization: `Bot ${e.botToken}`, "Content-Type": "application/json" }, body: JSON.stringify(commands()), signal: AbortSignal.timeout(15000) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(`Discord said no (${r.status}): ${d.message || "check the bot token and app ID"}`), { status: 502 });
  return { registered: Array.isArray(d) ? d.map(c => c.name) : [] };
}
const inviteUrls = () => { const id = env().appId; return configured() ? {
  server: `https://discord.com/oauth2/authorize?client_id=${id}&scope=applications.commands&integration_type=0`,
  user: `https://discord.com/oauth2/authorize?client_id=${id}&scope=applications.commands&integration_type=1` } : null; };

// Replies never ping anyone, never exceed Discord's 2000 characters.
const reply = (content, { ephemeral = false, embeds } = {}) => ({ type: 4, data: { content: String(content || "").slice(0, 1990), allowed_mentions: { parse: [] }, ...(embeds ? { embeds } : {}), ...(ephemeral ? { flags: 64 } : {}) } });
const BASE = () => (process.env.PUBLIC_BASE_URL || "https://ezer.uk").replace(/\/+$/, "");

async function leaderboard(gameId, todayOnly) {
  const g = arcadeGames().find(x => x.id === gameId);
  if (!g) return reply("I don't know that game. Try `/arcade` to see them all.", { ephemeral: true });
  let rows = [];
  try {
    const mode = await db.get("SELECT mode, COUNT(*) AS c FROM arcade_scores WHERE game=? GROUP BY mode ORDER BY c DESC LIMIT 1", g.id);
    if (mode) rows = await db.all(`SELECT name, MAX(score) AS score FROM arcade_scores WHERE game=? AND mode=?${todayOnly ? " AND day=?" : ""} GROUP BY name ORDER BY score DESC LIMIT 10`, ...[g.id, mode.mode, ...(todayOnly ? [today()] : [])]);
  } catch { rows = []; }
  const medals = ["🥇", "🥈", "🥉"];
  const lines = rows.map((r, i) => `${medals[i] || `**${i + 1}.**`} ${String(r.name).replace(/[*_`~|>@]/g, "")}: ${Number(r.score).toLocaleString("en-GB")}`);
  return { type: 4, data: { allowed_mentions: { parse: [] }, embeds: [{ title: `🏆 ${g.title}${todayOnly ? " · today" : ""}`, url: `${BASE()}/games/${g.file}`, color: 0x5ad1ee,
    description: (lines.length ? lines.join("\n") : "No scores yet. Be the first!") + `\n\n[Play ${g.title} →](${BASE()}/games/${g.file})`, footer: { text: "Ezer Arcade · free, no download" } }] } };
}

// handle(interaction, { ask }) → the response body. ask(question, ctx) runs Sam (given by the server).
async function handle(i, { ask, after }) {
  if (i.type === 1) return { type: 1 }; // Discord's PING when you save the endpoint
  if (i.type !== 2) return reply("I don't know that one yet.", { ephemeral: true });
  const name = i.data?.name, opt = Object.fromEntries((i.data?.options || []).map(o => [o.name, o.value]));
  const userId = String(i.member?.user?.id || i.user?.id || "0"), guild = String(i.guild_id || "dm");
  if (name === "ezer") return reply("", { embeds: [{ title: "Ezer: one platform, endless possibilities", url: BASE(), color: 0xa78bfa,
    description: `**Sam** is Ezer's AI assistant: homework, research, code, ideas. Ezer also has **Messages**, an **App Builder**, **Lessons** (record a lesson, get notes) and the **Arcade**.\n\n[Try Ezer free →](${BASE()}/?source=discord)` }] });
  if (name === "arcade") {
    const list = arcadeGames().slice(0, 20).map(g => `🎮 [${g.title}](${BASE()}/games/${g.file}): ${g.tagline || ""}`).join("\n");
    return reply("", { embeds: [{ title: "🕹️ Ezer Arcade", url: `${BASE()}/games/`, color: 0xf97316, description: (list || "Games are coming.") + `\n\nTop scores: \`/leaderboard\`` }] });
  }
  if (name === "leaderboard") return leaderboard(String(opt.game || ""), !!opt.today);
  if (name === "ask") {
    const q = String(opt.question || "").trim().slice(0, 500);
    if (!q) return reply("Ask me something!", { ephemeral: true });
    if (!(await takeDaily("dc_u:" + userId, LIMITS.user))) return reply(`You've used today's ${LIMITS.user} questions to Sam here. More tomorrow, or chat with Sam free on Ezer: ${BASE()}/?source=discord`, { ephemeral: true });
    if (!(await takeDaily("dc_g:" + guild, LIMITS.server))) return reply(`This server has used today's ${LIMITS.server} questions to Sam. More tomorrow! Chat with Sam on Ezer: ${BASE()}/?source=discord`, { ephemeral: true });
    // Answer later (Discord allows 3 s for the first reply): "Sam is thinking…", then edit in the answer.
    after(async () => {
      let text;
      try { text = await ask(q, { userId, guild, username: i.member?.user?.username || i.user?.username || "someone" }); }
      catch (e) { text = "Sorry, I couldn't answer that right now. Try again in a minute."; }
      const body = `> ${q.replace(/\n/g, " ").slice(0, 200)}\n${String(text || "").trim()}`.slice(0, 1950) + `\n-# Sam on Ezer · ${BASE().replace(/^https?:\/\//, "")}`;
      await fetchImpl(`${API}/webhooks/${env().appId}/${i.token}/messages/@original`, { method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: body.slice(0, 2000), allowed_mentions: { parse: [] } }), signal: AbortSignal.timeout(15000) }).catch(() => {});
    });
    return { type: 5 };
  }
  return reply("I don't know that command yet.", { ephemeral: true });
}
const SYSTEM = "You are Sam, the AI assistant from Ezer (ezer.uk), answering a slash command in a Discord server. People there may be young gamers. " +
  "Answer helpfully in Discord markdown, short: usually under 120 words and never over 1600 characters. Be friendly and a bit playful. No @mentions. " +
  "Keep it safe for all ages; politely refuse anything harmful. If a question needs much more depth, give the gist and suggest continuing on ezer.uk.";

module.exports = { configured, env, verify, commands, registerCommands, inviteUrls, handle, leaderboard, setFetch, LIMITS, SYSTEM };
