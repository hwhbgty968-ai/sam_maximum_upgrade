"use strict";
// Ezer Game Kit: lets the App Builder (Ezer 44) turn even a one-line prompt into a polished 2D game.
// The model writes only the game rules against a small API; the engine (lib/game-kit/ezer-kit.js) is inlined on the server.
const fs = require("fs");
const path = require("path");

let KIT = null;
function kitSource() { if (KIT === null) KIT = fs.readFileSync(path.join(__dirname, "ezer-kit.js"), "utf8"); return KIT; }

const GAME_WORDS = /\b(game|games|arcade|platformer|shooter|shoot ?'?em ?up|runner|endless runner|flappy|snake|pong|breakout|brick ?breaker|tetris|puzzle game|maze|racing|racer|space invaders|asteroids|pac-?man|tower defen[cs]e|survival|dodge|catch|jumper|clicker|whack|memory game|match[- ]?3|dungeon|roguelike|top-?down|side-?scroller|fighter|battle game|bubble shooter|2d game)\b/i;
const NOT_GAME = /\b(game plan|game theory|game day|stat(s|istics)? (page|dashboard)|fantasy (football|league) (tracker|dashboard)|game (schedule|tracker|log|library|collection|store|review))\b/i;

function isGamePrompt(text) {
  const t = String(text || "");
  return GAME_WORDS.test(t) && !NOT_GAME.test(t);
}

const GAME_SYSTEM = `
GAME MODE: the user wants a GAME. Build it on the built-in Ezer Game Kit, which gives you a polished engine for free
(gradient/parallax background, glow, particles, screen shake, sounds, menu / game-over / pause screens, touch buttons, best score).
You only write the game rules and the art. Do NOT write your own game loop, menu, audio or resize code.

Required skeleton (keep the script tag exactly as written; the server replaces it with the engine):
<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"><title>Game name</title></head><body>
<script src="ezer-kit.js"></script>
<script>
const g = Ezer.game({ title:"NAME", tagline:"one-line hint on how to play", theme:"neon", width:480, height:720, controls:"leftright" });
// state lives in plain variables; init() runs at the start of every round
let player, things;
g.init = () => { player = {x:g.w/2, y:g.h-90, w:40, h:40}; things = []; };
g.update = (g, dt) => { /* movement, spawning, collisions; dt is seconds */ };
g.draw = (g, ctx) => { /* draw the world with g.rect/g.circle/g.emoji/g.text/g.line */ };
g.run();
</script></body></html>

Kit API (all on g):
- Config: theme "neon"|"sunset"|"forest"|"ocean"|"candy"|"retro"|"space" (pick one that suits the idea); width/height (portrait 480x720 default, use 720x480 for side-scrollers);
  controls "leftright" (default) | "fourway" | "tap" | "drag" | "none"; lives:false hides hearts; colors:{accent,accent2,good,bad,text,bg:[top,bottom]}.
- Input: g.input.left/right/up/down/action (held), g.input.actionPressed (true only on the frame pressed), g.input.pointer {x,y,down,pressed} (mouse/touch in game coordinates; use it for drag or tap games).
- State: g.score, g.best, g.lives, g.level, g.w, g.h, g.t (seconds). g.addScore(n,x,y) shows floating +n. g.gameOver("reason"), g.win("message"). Losing a life: g.lives--; if(g.lives<=0) g.gameOver().
- Juice (use it generously, it is what makes games feel good): g.burst(x,y,{n,color,speed,gravity,size,life}), g.shake(amount), g.flashScreen(color), g.floatText(text,x,y,color), g.tween(obj,"prop",to,seconds), g.timeScale (slow-mo).
- Sounds: g.sound("jump"|"coin"|"hit"|"shoot"|"explode"|"powerup"|"click"|"win"|"lose").
- Drawing: g.rect(x,y,w,h,color,{radius}), g.circle(x,y,r,color), g.line(x1,y1,x2,y2,color,width), g.emoji("🚀",x,y,size,rotation), g.text(str,x,y,{size,color,align}), g.bar(x,y,w,h,fraction,color). g.scroll += speed*dt moves the parallax background (use it for runners/shooters).
  Colors: use g.theme.accent, accent2, good, bad, text. Gradients and glow are automatic.
- Helpers: g.hit(a,b) box overlap for {x,y,w,h} (top-left origin); g.circleHit(a,b) for {x,y,r}; g.dist(a,b); g.rand(a,b); g.randInt(a,b); g.pick(arr); g.clamp; g.lerp.
- Optional hooks: g.drawMenu(g,ctx) (extra art behind the title), g.onOver(g).

Quality bar for every game:
1. Easy to start, hard to master: ramp difficulty with g.level or g.t (faster spawns, higher speeds) and give the player a fair first 10 seconds.
2. Real fun mechanics: at least one pickup or power-up, one hazard type, and a reason to chase a high score (combos, streaks or multipliers). Tell the player the controls in "tagline".
3. Great look without images: use emoji for characters/items (g.emoji), glowing shapes, trails (g.burst each frame with small n), squash/stretch via size changes, and a background that scrolls.
4. Feedback on every event: sound + particles + float text on score, shake + flash on damage.
5. Must work with keyboard AND touch (arrows/WASD/space, buttons appear on phones). For drag/tap games read g.input.pointer.
6. Correct by construction: never reference undefined variables, reset ALL state inside g.init, keep objects inside arrays and filter dead ones, no external files, fonts, images or network.
Keep the whole file under about 450 lines. Think of a distinct name and a tiny story for the game. If the user wrote only a few words, invent the details (enemies, power-ups, theme) yourself so it feels like a finished arcade game.
`;

// Replace the placeholder script tag (or add the engine if the model used Ezer.* without it).
function inject(html) {
  const s = String(html || "");
  if (!/Ezer\.game|ezer-kit\.js/.test(s)) return s;
  if (/EZERKIT:START/.test(s)) return s;
  const tag = "<script>" + kitSource() + "</script>";
  const ph = /<script[^>]*\bsrc\s*=\s*["'][^"']*ezer-kit(\.min)?\.js["'][^>]*>\s*<\/script>/i;
  if (ph.test(s)) return s.replace(ph, () => tag);
  if (/<\/head>/i.test(s)) return s.replace(/<\/head>/i, () => tag + "</head>");
  return s.replace(/<body[^>]*>/i, m => m + tag);
}

// The model never needs to see the engine: swap it back to the placeholder before editing, inject again after.
function collapse(html) {
  return String(html || "").replace(/<script>\s*\/\*EZERKIT:START\*\/[\s\S]*?\/\*EZERKIT:END\*\/\s*<\/script>/, '<script src="ezer-kit.js"></script>');
}

// A deterministic spec so even a very short prompt becomes a complete brief (used when no AI enhancer is available, and appended as a hint otherwise).
const FLAVORS = [
  { re: /snake/i, name: "Neon Serpent", idea: "grid snake that grows on glowing fruit, speeds up each level, with golden bonus fruit that times out and a wrap-around wall option" },
  { re: /flappy|flap/i, name: "Wing Dash", idea: "tap to flap through gaps, with coins between pipes, a shield power-up and slowly shrinking gaps" },
  { re: /pong|paddle/i, name: "Glow Pong", idea: "player paddle vs a smart-but-fair AI, ball speeds up on every hit, power-ups drop in the middle" },
  { re: /breakout|brick/i, name: "Brick Blaster", idea: "paddle and ball with coloured bricks, multi-hit bricks, falling power-ups (wide paddle, multi-ball) and lives" },
  { re: /invader|shooter|shoot|space|asteroid/i, name: "Star Siege", idea: "ship that auto-fires, waves of enemies with different patterns, boss every 5th wave, power-ups and a combo multiplier" },
  { re: /run|jump|platform/i, name: "Sky Sprint", idea: "endless runner with jump and double jump, obstacles, coins, speed ramp and a magnet power-up" },
  { re: /race|car/i, name: "Turbo Lane", idea: "top-down lane racer, dodge traffic, collect fuel and nitro, speed ramps up" },
  { re: /memory|match/i, name: "Flip Match", idea: "flip-card memory with emoji pairs, move counter, timer, combos and growing grids" },
  { re: /whack|mole|catch|click/i, name: "Pop Rush", idea: "targets pop up faster and faster, tap them for points, avoid bombs, combo multiplier and a timer" },
  { re: /maze|dungeon|roguelike|top-?down/i, name: "Deep Crawl", idea: "top-down dungeon with monsters, keys, treasure, health pickups and a new layout each floor" },
  { re: /tower/i, name: "Hold the Line", idea: "place towers on tap, waves of creeps, upgrades and a gold economy" }
];
function gameSpec(text) {
  const t = String(text || "").trim();
  const f = FLAVORS.find(x => x.re.test(t)) || { name: "Arcade Rush", idea: "dodge hazards and collect glowing pickups, with power-ups, combos and increasing difficulty" };
  return `Game: "${f.name}" — ${f.idea}. Player request: ${t}. Use the Ezer Game Kit, pick a fitting theme, add menu/pause/game over, sound, particles, screen shake, a combo or multiplier, difficulty that ramps up, a best score, keyboard + touch controls.`;
}

module.exports = { collapse, isGamePrompt, GAME_SYSTEM, inject, gameSpec, kitSource };
