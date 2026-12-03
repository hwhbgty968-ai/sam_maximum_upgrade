// Fathom (the trivia dive) learns from its players.
//  1) What people answer: every answer is counted per question and per option, so the game can tell which questions
//     really are hard (few people get them right) and show "62% of players get this right" and the popular wrong answer.
//  2) What the player is into: the welcome answers they gave when they made their account (interests, what they use Ezer
//     for) are turned into topics, and the game picks more questions from those topics. Only topic names ever leave the
//     server, never the text they typed.
const { db, engine } = require("./db");

const TOPICS = ["science", "geo", "history", "nature", "sea", "space", "sport", "music", "arts", "tech", "food", "games", "film"];
const WORDS = {
  sport: /sport|football|soccer|basketball|nba|tennis|golf|rugby|cricket|baseball|hockey|f1|formula|athletic|running|gym|fitness|swim|cycling|boxing|ufc|mma|olympic|skate|\bski(ing)?\b|snowboard|gaming sports|fifa/,
  games: /game|gaming|gamer|minecraft|fortnite|roblox|xbox|playstation|ps5|nintendo|pokemon|mario|zelda|steam|esport|among us|valorant|call of duty|apex|gta/,
  music: /music|guitar|piano|drum|\bsing(ing|er)?\b|\bband\b|rap|hip.?hop|song|dj|producer|violin|concert|spotify|k-?pop|rock|pop\b/,
  film: /film|movie|cinema|tv\b|series|netflix|anime|manga|disney|marvel|star wars|youtube|streaming|actor|acting/,
  tech: /cod(e|ing)|program|tech|computer|\bpc\b|robot|\bai\b|software|app dev|web ?dev|electronic|hacking|cyber|engineer|python|javascript|3d print|raspberry/,
  food: /food|\bcook(ing)?\b|\bbak(e|ing)\b|chef|recipe|restaurant|pizza|sushi|coffee|baking|vegan|foodie/,
  space: /space|astronom|planet|nasa|rocket|\bstars?\b|galaxy|telescope|cosmos|physics/,
  nature: /animal|pet|dog|cat\b|horse|bird|wildlife|nature|zoo|garden|plant|farm|insect|dinosaur|hik(e|ing)|camping/,
  sea: /ocean|sea\b|diving|scuba|fishing|boat|sail|marine|submarine|whale|shark|surf|navy|ship/,
  history: /history|war\b|ancient|roman|viking|medieval|castle|museum|\bkings?\b|\bqueens?\b|empire|archaeolog/,
  geo: /geograph|travel|countr|map|flag|\bcity\b|cities|explor|holiday|abroad|capital/,
  arts: /art\b|draw|paint|read(ing)?\b|book|novel|writ(e|ing)|poet|design|photograph|fashion|theatre|drama|literature|sketch/,
  science: /science|chemi|biolog|maths?|math|medicine|doctor|experiment|lab\b|quantum|engineering|anatomy|geology/ };
const USES = { coding: ["tech"], games: ["games"], creative: ["arts", "music", "film"], research: ["science", "history"], school: ["science", "geo", "history"] };

function topicsFromProfile(p) {
  p = p && typeof p === "object" ? p : {};
  const out = new Set(), text = String(p.interests || "").toLowerCase();
  if (text) for (const t of TOPICS) if (WORDS[t] && WORDS[t].test(text)) out.add(t);
  for (const u of Array.isArray(p.uses) ? p.uses : []) for (const t of USES[u] || []) out.add(t);
  return [...out];
}
async function topicsFor(userId) {
  if (!userId) return [];
  const row = await db.get("SELECT settings FROM users WHERE id=?", userId);
  let s = {}; try { s = JSON.parse((row && row.settings) || "{}") || {}; } catch { s = {}; }
  return topicsFromProfile(s.profile);
}

let ready = null;
function ensure() {
  if (!ready) ready = db.run("CREATE TABLE IF NOT EXISTS arcade_trivia (qid TEXT PRIMARY KEY, shown INTEGER NOT NULL DEFAULT 0, p0 INTEGER NOT NULL DEFAULT 0, p1 INTEGER NOT NULL DEFAULT 0, p2 INTEGER NOT NULL DEFAULT 0, p3 INTEGER NOT NULL DEFAULT 0, timeouts INTEGER NOT NULL DEFAULT 0)").catch(e => { ready = null; throw e; });
  return ready;
}
let cache = { at: 0, v: {} };
// qid -> [answered, right, wrongA, wrongB, wrongC, timeouts]; only questions with enough answers to mean something
async function stats() {
  if (Date.now() - cache.at < 60000) return cache.v;
  await ensure();
  const rows = await db.all("SELECT qid, shown, p0, p1, p2, p3, timeouts FROM arcade_trivia WHERE shown >= 8");
  const v = {}; for (const r of rows) v[r.qid] = [Number(r.shown), Number(r.p0), Number(r.p1), Number(r.p2), Number(r.p3), Number(r.timeouts)];
  cache = { at: Date.now(), v };
  return v;
}
let queue = Promise.resolve();
// answers: [{q:"abc12", p:0..3 | -1}] where p is the option's ORIGINAL position (0 = the right answer), -1 = ran out of time
async function report(answers) {
  const list = (Array.isArray(answers) ? answers : []).slice(0, 40).filter(a => a && typeof a.q === "string" && /^[a-z0-9]{3,12}$/.test(a.q) && Number.isInteger(a.p) && a.p >= -1 && a.p <= 3);
  if (!list.length) return { ok: true, counted: 0 };
  await ensure();
  const run = queue.catch(() => {}).then(async () => {
    for (const a of list) {
      const col = a.p === -1 ? "timeouts" : "p" + a.p;
      const had = await db.get("SELECT qid FROM arcade_trivia WHERE qid=?", a.q);
      if (!had) await db.run("INSERT INTO arcade_trivia(qid, shown) VALUES(?, 0)", a.q);
      await db.run(`UPDATE arcade_trivia SET shown = shown + 1, ${col} = ${col} + 1 WHERE qid=?`, a.q);
    }
  });
  queue = run; await run; cache.at = 0;
  return { ok: true, counted: list.length };
}
module.exports = { TOPICS, topicsFromProfile, topicsFor, stats, report, ensure };
