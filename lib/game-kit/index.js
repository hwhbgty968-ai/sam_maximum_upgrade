"use strict";
// Ezer Game Kit: lets the App Builder (Ezer 44) turn even a one-line prompt into an Arcade-grade 2D/2.5D game.
// The model writes the game rules, depth-sorted world & polish against Ezer.game(); the engine (lib/game-kit/ezer-kit.js) is inlined on the server.
const fs = require("fs");
const path = require("path");

let KIT = null;
function kitSource() { if (KIT === null) KIT = fs.readFileSync(path.join(__dirname, "ezer-kit.js"), "utf8"); return KIT; }

const GAME_WORDS = /\b(game|games|arcade|platformer|shooter|shoot ?'?em ?up|runner|endless runner|flappy|snake|pong|breakout|brick ?breaker|tetris|puzzle game|maze|racing|racer|skiing|ski|snowboard(ing)?|slalom|skate(board)?|surf(ing)?|space invaders|asteroids|pac-?man|tower defen[cs]e|survival|dodge|catch|jumper|clicker|whack|memory game|match[- ]?3|dungeon|roguelike|top-?down|side-?scroller|fighter|battle game|bubble shooter|2d game|3d game)\b/i;
const NOT_GAME = /\b(game plan|game theory|game day|stat(s|istics)? (page|dashboard)|fantasy (football|league) (tracker|dashboard)|game (schedule|tracker|log|library|collection|store|review)|ski (trip|resort|packing|budget|weather|forecast|rental) (planner|app|tracker|list|guide))\b/i;

function isGamePrompt(text) {
  const t = String(text || "");
  return GAME_WORDS.test(t) && !NOT_GAME.test(t);
}

const GAME_SYSTEM = `
GAME MODE: the user wants an ARCADE-GRADE GAME (think Cock Peak, Alto's Adventure, Wipeout, Geometry Wars — NEVER flat stick figures, plain rectangles, or lazy emoji-only boxes).
Build it on the built-in Ezer Game Kit, which gives you a 60fps 2D/2.5D engine for free
(pseudo-3D projection, parallax sunlit sky & snow mountains, receding 3D slopes, procedural 3D-shaded sprites, ribbon trails, speed lines, particles, screen shake, hit-stop, trick callouts, synthesized Web Audio SFX, sleek card menu / game-over with stats / pause, touch buttons, best score).
You write the gameplay, depth-sorted world, custom details, and game feel. Do NOT write your own requestAnimationFrame loop, resize boilerplate, or Web Audio boilerplate.

Required skeleton (keep the script tag exactly as written; the server replaces it with the engine):
<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"><title>Game name</title></head><body>
<script src="ezer-kit.js"></script>
<script>
const g = Ezer.game({ title:"NAME", tagline:"one-line controls & hook", theme:"alpine", width:720, height:520, fullBleed:true, controls:"leftright" });
// state lives in plain variables; init() runs at the start of every round
g.init = () => { /* reset ALL game state */ };
g.update = (g, dt) => { /* physics, spawning, tricks, collisions; dt is seconds */ };
g.draw = (g, ctx) => { /* draw sky/mountains/slope, depth-sorted 3D world, trails, player, speed lines */ };
g.drawMenu = (g, ctx) => { /* render a live animated scenic preview behind the title card! */ };
g.run();
</script></body></html>

Kit API (all on g):
- Config:
  - theme: "alpine" (glacier blue sky, signal red, snow, gold) | "cyber" | "desert" | "neon" | "sunset" | "forest" | "ocean" | "candy" | "retro" | "space"
  - fullBleed: true (RECOMMENDED for showcase arcade games — fills the whole viewport cleanly! Read g.w and g.h dynamically instead of hardcoding 480/720).
  - controls: "leftright" | "fourway" | "tap" | "drag" | "none"; lives:false hides hearts; startLives:3; colors:{accent,accent2,good,bad,text,bg:[top,bottom]}.
- Input: g.input.left/right/up/down/action (held), g.input.actionPressed (true only on press frame), g.input.pointer {x,y,down,pressed} (mouse/touch in game coords).
- State: g.score, g.best, g.lives, g.level, g.combo, g.stats ([{label,value},...] shown on Game Over card!), g.w, g.h, g.t (seconds).
  g.addScore(n,x,y) adds score + floating +n; g.gameOver("reason"); g.win("message").
- Juice & Callouts (use generously!):
  - g.burst(x,y,{n,color,speed,gravity,size,life,angle,spread,up})
  - g.shake(amount), g.hitStop(seconds), g.flashScreen(color), g.floatText(text,x,y,color), g.tween(obj,"prop",to,seconds), g.timeScale
  - g.callout(title, sub, badgeColor) — big animated center-screen arcade banner (e.g. "360 INDY GRAB", "PERFECT STOMP +600", "COMBO x4", "NEAR MISS!").
  - g.trail(pointsArray, color, width, alpha) — smooth tapering ribbon trail (carved ski tracks, skid marks, jet trails).
  - g.speedLines(intensity0to1, color) — radial edge speed lines at high velocity or rocket boost.
- Sounds (16 synthesized SFX): g.sound("jump"|"coin"|"hit"|"shoot"|"explode"|"powerup"|"click"|"win"|"lose"|"carve"|"whoosh"|"trick"|"stomp"|"combo"|"boost"|"rail").
- 2.5D / Pseudo-3D World Engine (USE THIS for skiing, snowboarding, racing, runners, flyers!):
  - g.drawSkyAndMountains(horizonY, {pan, skyTop, skyBottom, mtnFar, mtnMid, mtnNear, snowCaps}) — sunlit gradient sky, sun halo, drifting clouds, 3 parallax mountain ranges!
  - g.drawSlope(horizonY, scroll, {top, mid, bottom, stripe, lineColor, curve, camX}) — receding 3D perspective slope with moving corduroy speed bands & horizon haze!
  - g.project(wx, wz, wy, {horizon, fov, camH, camX, curve, scaleBase}) -> {x, y, scale, visible} — projects 3D world coords (wx lateral, wz depth > 0.1, wy height) to screen! ALWAYS sort 3D objects by wz descending (far-to-near) before drawing!
- Procedural 3D-Shaded Art Painters (g.art.* — crisp shading, highlights & ground shadows):
  - g.art.shadow(x, y, rx, ry, alpha) — elliptical ground shadow (keep at wy=0 while airborne entities rise!).
  - g.art.skier(x, y, scale, {lean, air, spin, grab, tuck, jacket, pants, skiColor, scarf, helmet}) — articulated carving/jumping/flipping freeski athlete with shadow, twin skis, poles, helmet, goggles & animated scarf!
  - g.art.pine(x, y, scale, {snow, dark, light}) — 3-tier shaded snow pine tree with shadow.
  - g.art.rock(x, y, scale, {snow}) — faceted alpine boulder with snow cap & shadow.
  - g.art.ramp(x, y, scale, {color}) — 3D ski kicker jump ramp with striped lip & launch arrow.
  - g.art.gate(x, y, scale, {gap, color, passed}) — waving twin slalom race gate.
  - g.art.rail(x, y, scale, {len}) — metallic terrain-park grind rail.
  - g.art.coin(x, y, scale, spin) — 3D spinning gold coin with glint.
  - g.art.racer(x, y, scale, {lean, color}) — shaded 3D sports racer with taillights.
  - g.art.ship(x, y, scale, {lean, color}) — banked starfighter with live thruster flame.
- Basic Drawing (plus raw Canvas 2D ctx for any custom art!): g.rect, g.circle, g.line, g.emoji, g.text, g.bar, g.shade(hex, amt).
- Helpers: g.hit(a,b), g.circleHit(a,b), g.dist(a,b), g.rand(a,b), g.randInt(a,b), g.pick(arr), g.clamp, g.lerp.

ARCADE QUALITY BAR (every game MUST hit ALL 7):
1. **Rich Multi-Layered Graphics (NO lazy placeholders):** Use g.drawSkyAndMountains + g.drawSlope + g.project + g.art.* (or rich custom Canvas 2D gradients, drop shadows, parallax layers, and animated sprites) so the very first frame looks like a featured arcade title. Always implement g.drawMenu so the live animated world is visible behind the title card!
2. **Depth & Motion Feel:** Give the player responsive physics with inertia/lean, twin carved trails or thruster ribbons (g.trail), snow/spark/dust spray particles on turns (g.burst), airborne shadow separation, speed lines at high speed (g.speedLines), and subtle camera sway/curve.
3. **Deep, Addictive Mechanics:** Include at least 3 distinct world elements (e.g. for skiing: pine trees & rocks to carve around, kicker ramps for big-air tricks/spins/grabs with landing ratings PERFECT/STOMP/SKETCHY, grind rails, slalom gates, and spinning coins) + 2–3 power-ups (e.g. Rocket Boost, Coin Magnet, 2x Score / Shield) + a Combo Multiplier + escalating speed/difficulty with a fair opening 8 seconds.
4. **Juicy Audio-Visual Feedback:** Pair every action with Web Audio SFX (g.sound), particles, g.callout banners for tricks/combos/near-misses, g.hitStop(0.04) on big stomps or crashes, and screen shake + flash on hits.
5. **Contest-Grade Custom HUD:** Draw a crisp HUD showing Score, Combo multiplier, Speed/Altitude or Wave/Timer, active Power-up timers (using g.bar), and Best score. Populate g.stats on Game Over (e.g. Distance, Best Trick, Coins, Max Combo, Top Speed).
6. **Desktop + Mobile Ready:** Support Arrow keys / WASD / Space (tricks, jump, boost) AND pointer/touch steering (dragging/tapping left/right + on-screen buttons). Mention the controls clearly in tagline.
7. **Zero-Error, Self-Contained:** Reset ALL state in g.init, never reference undefined variables, filter dead entities cleanly, zero external URLs/CDNs/images/fonts. Aim for a rich, complete implementation (~350–650 lines).

DOWNHILL SKIING / SNOWBOARDING BLUEPRINT (when user asks for a skiing/snowboarding game):
- Use theme:"alpine", fullBleed:true, controls:"leftright".
- World: 3D perspective slope with g.drawSkyAndMountains(hz, {pan}) + g.drawSlope(hz, slopeScroll, {curve, camX}).
- Entities in 3D space {type:"pine"|"rock"|"ramp"|"gate"|"rail"|"coin"|"powerup", wx, wz, ...}, sorted by wz descending and projected with g.project(e.wx, e.wz, 0, {horizon:hz, camX:player.wx*0.45, curve}).
- Player skier at bottom-center with smooth carving velocity (vx), lean, carved twin snow tracks (g.trail), snow spray when carving hard (g.burst + g.sound("carve")), Tuck/Boost (Down or Shift), and Jump/Tricks (Space/Up/Action): hitting a kicker ramp launches big air (wy > 0); pressing Space/Left/Right mid-air performs named tricks ("360 SPIN", "INDY GRAB", "BACKFLIP", "720 RODEO") with spin animation & g.sound("trick"); landing upright triggers "PERFECT STOMP!" + combo++ + g.hitStop(0.03) + g.sound("stomp"), while hitting obstacles knocks a life (unless Shield/Boost is active) with g.shake(14) + g.sound("hit").
- Power-ups: Rocket Boost (blazing speed + invulnerability + g.speedLines), Coin Magnet (pulls nearby coins), 2x Multiplier.
- Near-miss bonus: carving closely past a tree/rock at high speed awards "NEAR MISS +150" + g.sound("combo")!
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

// Deterministic Arcade-grade design specs so even a 4-word prompt becomes a rich showcase brief.
const FLAVORS = [
  { re: /ski|snowboard|slalom|alpine/i, name: "Glacier Peak", idea: "full-bleed 3D-perspective alpine freeski park with sunlit parallax snow mountains, receding groomed slope, articulated carving skier with twin snow tracks and snow spray, kicker ramps with big-air spins & grabs (360, Backflip, Indy Grab) and PERFECT STOMP landing ratings, metallic grind rails, slalom gates, near-miss bonuses, spinning gold coins, Rocket Boost / Coin Magnet / 2x power-ups, speed km/h & combo HUD, and post-run stats" },
  { re: /snake/i, name: "Neon Serpent", idea: "glowing cyber grid snake with smooth interpolated body segments, trailing neon particles, combo speed-eating streaks, golden timed bonus fruit, shield & slow-mo power-ups, and progressive arena speed" },
  { re: /flappy|flap/i, name: "Wing Dash", idea: "parallax sunset sky flyer with animated banking wings, wind-ribbon trail, coins inside pipe gaps, shield & magnet power-ups, near-miss sparks, and shrinking gaps" },
  { re: /pong|paddle/i, name: "Glow Pong", idea: "cyber arcade paddle duel vs smart reactive AI, curved spin shots, glowing energy ball trail, hit-stop on smashes, and mid-court power-up orbs (wide paddle, multi-ball, fire shot)" },
  { re: /breakout|brick/i, name: "Brick Blaster", idea: "juicy neon brick breaker with multi-hit armored bricks, laser paddle, multi-ball & wide-paddle drops, combo multipliers, screen shake, and escalating stage patterns" },
  { re: /invader|shooter|shoot|space|asteroid/i, name: "Star Siege", idea: "banking starfighter with thruster trails, auto-fire & charged plasma shot, distinct enemy wave formations, multi-phase boss every 5th wave, weapon/shield power-ups, and combo multiplier" },
  { re: /run|jump|platform/i, name: "Sky Sprint", idea: "high-speed parallax runner with jump, double-jump & dash, glowing ribbon trails, ramps, coins, magnet & shield power-ups, near-miss callouts, and escalating tempo" },
  { re: /race|car|drift/i, name: "Turbo Ridge", idea: "3D-perspective highway/alpine racer with sunlit parallax horizon, curving perspective road, shaded sports cars, drift trails, nitro boost with speed lines, near-miss overtake combos, and lap/distance HUD" },
  { re: /memory|match/i, name: "Flip Match", idea: "tactile 3D-flip card memory arcade with animated flips, streak combo multiplier, bonus time, hint power-up, and escalating grid tiers" },
  { re: /whack|mole|catch|click/i, name: "Pop Rush", idea: "fast-paced arcade target rush with animated pop-ups, golden fever targets, decoy bombs, combo multiplier, slow-mo power-up, and high-score chase" },
  { re: /maze|dungeon|roguelike|top-?down/i, name: "Deep Crawl", idea: "atmospheric top-down dungeon crawler with torch lighting, patrolling monsters, dash attack, keys, treasure chests, health/relic pickups, and procedural floors" },
  { re: /tower/i, name: "Hold the Line", idea: "tactical lane tower defense with 3 upgradeable tower types, glowing projectiles, elemental slows, boss waves, gold economy, and wave speed toggle" }
];
function gameSpec(text) {
  const t = String(text || "").trim();
  const f = FLAVORS.find(x => x.re.test(t)) || { name: "Arcade Rush", idea: "high-craft 2.5D arcade action game with layered parallax scenery, custom shaded sprites, ribbon trails, power-ups, combo multipliers, callout banners, and escalating speed" };
  return `Arcade Showcase Spec — "${f.name}": ${f.idea}. Player request: "${t}". Build with Ezer Game Kit (fullBleed:true), rich procedural 2.5D/3D art (g.drawSkyAndMountains / g.drawSlope / g.project / g.art.* where fitting), live animated title background (g.drawMenu), carving/motion trails, particles, hit-stop, screen shake, trick/combo callouts (g.callout), Web Audio SFX, contest HUD, post-run stats (g.stats), best score, and smooth keyboard + touch controls.`;
}

module.exports = { collapse, isGamePrompt, GAME_SYSTEM, inject, gameSpec, kitSource };
