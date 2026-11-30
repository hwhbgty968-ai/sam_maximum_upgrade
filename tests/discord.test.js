// Sam in Discord: only correctly signed requests, PING, /ask answers later by editing the reply (no pings),
// daily caps per person and per server, leaderboards from the Arcade, command registration.
const assert = require("node:assert/strict"), crypto = require("crypto");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("discord");
const { generateKeyPairSync } = crypto;
const kp = generateKeyPairSync("ed25519"), pubHex = kp.publicKey.export({ format: "der", type: "spki" }).subarray(12).toString("hex");
Object.assign(process.env, { DISCORD_APP_ID: "123456789012345678", DISCORD_PUBLIC_KEY: pubHex, DISCORD_BOT_TOKEN: "test-token", DISCORD_ASKS_PER_USER: "2", DISCORD_ASKS_PER_SERVER: "3", PUBLIC_BASE_URL: "https://ezer.uk" });
const { db, init } = require(repo + "/lib/db.js");
const D = require(repo + "/lib/discord.js"), AS = require(repo + "/lib/arcade-scores.js");
const sign = (body, ts = String(Math.floor(Date.now() / 1000))) => ({ ts, sig: crypto.sign(null, Buffer.from(ts + body), kp.privateKey).toString("hex") });
(async () => {
  await init();
  const calls = []; D.setFetch(async (url, o) => { calls.push({ url, o }); return { ok: true, status: 200, json: async () => JSON.parse(o.body || "[]").map?.(c => ({ name: c.name })) ?? {} }; });
  await t("signatures: real ones pass; tampered, wrong key, replayed or missing fail", () => {
    const body = JSON.stringify({ type: 1 }), s = sign(body);
    assert.ok(D.verify(Buffer.from(body), s.sig, s.ts));
    assert.ok(!D.verify(Buffer.from(body + " "), s.sig, s.ts));
    const other = generateKeyPairSync("ed25519"); assert.ok(!D.verify(Buffer.from(body), crypto.sign(null, Buffer.from(s.ts + body), other.privateKey).toString("hex"), s.ts));
    const old = sign(body, String(Math.floor(Date.now() / 1000) - 3600)); assert.ok(!D.verify(Buffer.from(body), old.sig, old.ts));
    assert.ok(!D.verify(Buffer.from(body), "", s.ts)); assert.ok(!D.verify(Buffer.from(body), "zz", s.ts));
  });
  const run = async i => { const jobs = []; const out = await D.handle(i, { ask: async q => "Photosynthesis makes glucose! @everyone", after: f => jobs.push(f) }); for (const j of jobs) await j(); return out; };
  const ask = (q, user = "u1", guild = "g1") => run({ type: 2, token: "tok", guild_id: guild, member: { user: { id: user, username: "kid" } }, data: { name: "ask", options: [{ name: "question", value: q }] } });
  await t("PING → PONG", async () => assert.deepEqual(await run({ type: 1 }), { type: 1 }));
  await t("/ask: 'thinking' first, then the answer is edited in (quoted question, no pings, Ezer link)", async () => {
    calls.length = 0; const r = await ask("what is photosynthesis?");
    assert.equal(r.type, 5); const c = calls.find(x => /webhooks\/123456789012345678\/tok\/messages\/@original/.test(x.url));
    assert.ok(c); assert.equal(c.o.method, "PATCH"); const b = JSON.parse(c.o.body);
    assert.match(b.content, /^> what is photosynthesis\?/); assert.match(b.content, /Photosynthesis makes glucose/); assert.match(b.content, /ezer\.uk/); assert.deepEqual(b.allowed_mentions, { parse: [] }); assert.ok(b.content.length <= 2000);
  });
  await t("daily caps: per person and per server (only that person sees the 'used up' note)", async () => {
    assert.equal((await ask("2nd")).type, 5);
    const r = await ask("3rd"); assert.equal(r.type, 4); assert.equal(r.data.flags, 64); assert.match(r.data.content, /today's 2 questions/);
    assert.equal((await ask("x", "u2")).type, 5);
    const g = await ask("y", "u3"); assert.match(g.data.content, /This server has used today's 3/);
    assert.equal((await ask("z", "u3", "g2")).type, 5);
  });
  await t("/arcade lists the games with links; /ezer explains Ezer", async () => {
    const a = await run({ type: 2, data: { name: "arcade" } }); assert.match(a.data.embeds[0].description, /https:\/\/ezer\.uk\/games\/.+\.html/);
    const e = await run({ type: 2, data: { name: "ezer" } }); assert.match(e.data.embeds[0].description, /\?source=discord/);
  });
  await t("/leaderboard: medals, top scores, names can't ping or format; unknown game handled", async () => {
    const g = JSON.parse(require("fs").readFileSync(repo + "/public/games/arcade.json", "utf8")).games[0];
    await AS._ensure();
    for (const [n, sc] of [["Ryder", 900], ["@everyone", 500], ["Amy", 700], ["Ryder", 300]]) await db.run("INSERT INTO arcade_scores(game, mode, name, score, day, who, created_at) VALUES(?,?,?,?,?,?,?)", g.id, "main", n, sc, new Date().toISOString().slice(0, 10), "x", new Date().toISOString()).catch(e => { throw e; });
    const r = await run({ type: 2, data: { name: "leaderboard", options: [{ name: "game", value: g.id }] } }), d = r.data.embeds[0].description;
    assert.match(d, /🥇 Ryder: 900/); assert.match(d, /🥈 Amy: 700/); assert.match(d, /🥉 everyone: 500/); assert.ok(!/@everyone/.test(d));
    assert.equal((await run({ type: 2, data: { name: "leaderboard", options: [{ name: "game", value: "nope" }] } })).data.flags, 64);
  });
  await t("registering sends all 4 commands with the bot token; leaderboard has the game choices", async () => {
    calls.length = 0; const r = await D.registerCommands();
    assert.deepEqual(r.registered, ["ask", "arcade", "leaderboard", "ezer"]); assert.equal(calls[0].o.method, "PUT"); assert.equal(calls[0].o.headers.Authorization, "Bot test-token");
    assert.ok(D.commands()[2].options[0].choices.length >= 5); assert.match(D.inviteUrls().server, /client_id=123456789012345678&scope=applications\.commands/);
  });
  done("discord");
  await db.close();
})();
