// The free Ezer Arcade games shown on Zorple, most played first (plays from the last 30 days).
// Only titles and links leave the server: no play counts and nothing about who played.
const fs = require("node:fs");
const path = require("node:path");
const { FREE } = require("./arcade-access");

const SHOWN = 6, KEEP_MS = 10 * 60 * 1000, WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
const MANIFEST = path.join(__dirname, "..", "public", "games", "arcade.json");

function createPopular({ db, ensure, now = Date.now, manifest = MANIFEST }) {
  let held = null;
  return async function popular() {
    if (held && now() - held.at < KEEP_MS) return held.value;
    const games = JSON.parse(fs.readFileSync(manifest, "utf8")).games;
    let plays = {};
    try {
      await ensure();
      const rows = await db.all("SELECT game, COUNT(*) AS c FROM arcade_plays WHERE created_at >= ? GROUP BY game", new Date(now() - WINDOW_MS).toISOString());
      plays = Object.fromEntries(rows.map(r => [r.game, Number(r.c)]));
    } catch { /* no play counts: show the free games in their usual order */ }
    const free = FREE.map(id => games.find(g => g.id === id)).filter(g => g && /^[a-z0-9-]+\.html$/.test(g.file));
    const top = free.sort((a, b) => (plays[b.id] || 0) - (plays[a.id] || 0)).slice(0, SHOWN);
    const value = { ranked: top.some(g => plays[g.id] > 0), games: top.map(g => ({ title: g.title, tagline: g.tagline, link: "/games/" + g.file })) };
    held = { at: now(), value };
    return value;
  };
}

module.exports = { createPopular, SHOWN };
