"use strict";
// Ezer Game Kit: lets the App Builder (Ezer 44) turn even a one-line prompt into an Arcade-grade 2D/2.5D game.
// The model writes the game rules, depth-sorted world & polish against Ezer.game(); the engine (lib/game-kit/ezer-kit.js) is inlined on the server.
const fs = require("fs");
const path = require("path");

let KIT = null;
function kitSource() { if (KIT === null) KIT = fs.readFileSync(path.join(__dirname, "ezer-kit.js"), "utf8"); return KIT; }

const GAME_WORDS = /\b(game|games|arcade|platformer|shooter|shoot ?'?em ?up|runner|endless runner|flappy|snake|pong|breakout|brick ?breaker|tetris|puzzle game|maze|racing|racer|skiing|ski|snowboard(ing)?|slalom|skate(board)?|surf(ing)?|space invaders|asteroids|pac-?man|tower defen[cs]e|survival|dodge|catch|jumper|clicker|whack|memory game|match[- ]?3|dungeon|roguelike|top-?down|side-?scroller|fighter|battle game|bubble shooter|2d game|3d game)\b/i;
const NOT_GAME = /\b(game plan|game theory|game day|stat(s|istics)? (page|dashboard)|fantasy (football|league) (tracker|dashboard)|game (schedule|tracker|log|library|collection|store|review)|ski (trip|resort|packing|budget|weather|forecast|rental) (planner|app|tracker|list|guide))\b/i;
const THREE_D_WORDS = /\b(3d|three\.?js|webgl|first[- ]?person|third[- ]?person|voxel|minecraft|fps|flight sim|low[- ]?poly)\b/i;

function isGamePrompt(text) {
  const t = String(text || "");
  return GAME_WORDS.test(t) && !NOT_GAME.test(t);
}

function is3DGamePrompt(text) {
  const t = String(text || "");
  return isGamePrompt(t) && THREE_D_WORDS.test(t);
}

const GAME_3D_SYSTEM = `
REAL 3D WEBGL GAME MODE (Three.js — Studio-Grade 3D Quality, NEVER flat 2D Canvas!):
The user explicitly requested a **3D game**. Do NOT use 2D Canvas pseudo-3D or ezer-kit.js!
Build a **genuine, full-viewport Three.js WebGL 3D game** in one self-contained HTML file using the UMD Three.js build allowed by the sandbox:
<script src="https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.min.js"></script>
(This exposes global window.THREE — use classic <script>, NEVER ES module imports!)

STUDIO-GRADE 3D ENGINEERING & VISUAL BAR (Quality matters above everything — take your time and build every system completely):
1. **True 3D WebGL Renderer & Lighting**:
   - THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }) sized to 100vw x 100vh with setPixelRatio(Math.min(window.devicePixelRatio, 2)), shadowMap.enabled = true, shadowMap.type = THREE.PCFSoftShadowMap, toneMapping = THREE.ACESFilmicToneMapping.
   - Atmospheric lighting: THREE.HemisphereLight + shadow-casting THREE.DirectionalLight that follows the player + THREE.Fog matching the sky background.
   - Include **3 switchable lighting/weather conditions** on the title screen (e.g., Bluebird Day, Golden Sunset, and Night Mode with a working THREE.SpotLight headlamp on the player!).
2. **Real 3D Procedural World & Horizon**:
   - Build a genuine scrolling 3D terrain mesh (THREE.PlaneGeometry displaced by a deterministic getTerrainHeight(x, z) function with vertex colors, computeVertexNormals(), and receiveShadow = true) that snaps seamlessly to grid steps ahead of the player so it never swims or jitters.
   - Add a distant 3D mountain/scenery ring on the horizon that moves with the player so the vista always feels epic.
   - Keep the opening 120m center corridor clear of obstacles so every run starts fairly and smoothly.
3. **Articulated 3D Player Character & Responsive Physics**:
   - Build a multi-part stylized 3D player model (e.g., for skiing: twin carving skis with upturned tips, boots, legs, jacket torso, backpack, fluttering scarf, helmet & reflective goggles, arms with ski poles).
   - Smooth physics with clamped dt = Math.min(clock.getDelta(), 0.05), banking/leaning into turns, aerodynamic tuck boost, braking, and mid-air 360° spins / frontflips / backflips when jumping off 3D kickers/ramps!
   - Align the player smoothly to the 3D terrain normal via quaternion slerp.
4. **Rich 3D Course Elements, Particles & Fair Hitboxes**:
   - Spawn & cleanly cull chunks ahead/behind the player using shared geometries/materials: multi-tier snow-capped 3D pine trees (with **trunk-sized forgiving hitboxes**, never wide canopy hitboxes!), faceted 3D boulders, glowing slalom gates (building a x2..x10 combo multiplier + speed boost), extruded 3D jump ramps, spinning 3D gold coins, and once-per-obstacle CLOSE CALL bonuses.
   - Add ambient 3D snowfall/atmosphere (THREE.Points), a pooled 3D snow/spark spray particle system on hard turns/landings, and persistent 3D twin tracks/trails (THREE.Line) hugging the terrain!
5. **Dynamic 3D Camera & Game Feel**:
   - Live cinematic 3D camera orbit around the player behind the start overlay.
   - Smooth trailing chase camera with subtle carve roll, dynamic FOV widening at high speed + CSS edge speed-lines vignette, zoom-out on big air, and impact screen shake on crash.
6. **Procedural Web Audio Synthesizer (Zero External Files)**:
   - Synthesize speed-reactive wind rush (bandpass noise), carving snow hiss (highpass noise), jump whoosh, gate/coin/trick chimes, close-call zip, and crash thud via Web Audio API, with a mute toggle (M).
7. **Glassmorphic Modern UI & Bulletproof Controls**:
   - Sleek dark glassmorphic start screen (title, 3 condition pills, DROP IN / PLAY button, clean horizontal control hints, personal best wrapped in try/catch localStorage).
   - Non-overlapping HUD: Score + Combo bar, Distance/Gates/Best pills, Speedometer (KM/H + bar), floating animated trick/event callouts, Pause (P/Esc), and Wipeout summary screen with instant Retry (R).
   - **Always-working controls**: Keyboard (WASD / Arrows / Space), click-and-drag steering directly on the 3D canvas, AND always-visible compact bottom-left on-screen buttons (◀ / JUMP / ▶). Always blur focused buttons on game start so Space never re-clicks UI buttons, and clear held keys on window blur.
8. **Modular Multi-File Structure (Optional IDE Tabs)**:
   - You may split clean subsystems into labeled inline script tags like <script data-file="src/audio.js">, <script data-file="src/world.js">, and <script data-file="src/main.js"> — Ezer 44 automatically renders each data-file script as its own editable tab in the IDE!
9. **Game Design Core**: the first 10 seconds must be fun and self-explanatory (fading control hints), challenge rises with distance/time but is always fair (no unavoidable hits, brief invulnerability after a hit), every action has sound + particles + floating text, there is a combo/multiplier and a best score, 3+ obstacle/collectible types with different behaviour, 1-2 power-ups with timers, and a clear game-over with instant retry.
`;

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
- State: g.score, g.best, g.lives, g.level, g.combo, g.distance, g.stats ([{label,value},...] shown on Game Over card!), g.w, g.h, g.t (seconds).
  g.addScore(n,x,y) adds score + floating +n; g.gameOver("reason"); g.win("message").
- Juice, Weather & Callouts (use generously!):
  - g.burst(x,y,{n,color,speed,gravity,size,life,angle,spread,up})
  - g.shake(amount), g.hitStop(seconds), g.flashScreen(color), g.floatText(text,x,y,color), g.tween(obj,"prop",to,seconds), g.timeScale
  - g.callout(title, sub, badgeColor) — big animated center-screen arcade banner (e.g. "360 INDY GRAB", "PERFECT STOMP +600", "COMBO x4", "NEAR MISS!", "ACHIEVEMENT UNLOCKED").
  - g.trail(pointsArray, color, width, alpha) — smooth tapering ribbon trail (ALWAYS call inside g.draw(), NEVER inside g.update()!).
  - g.speedLines(intensity0to1, color) — radial edge speed lines at high velocity or rocket boost.
  - g.weather("snow"|"rain"|"embers"|"stars", intensity0to1) — live atmospheric particles drawn in g.draw()!
- Sounds (16 synthesized SFX): g.sound("jump"|"coin"|"hit"|"shoot"|"explode"|"powerup"|"click"|"win"|"lose"|"carve"|"whoosh"|"trick"|"stomp"|"combo"|"boost"|"rail").
- 2.5D / Pseudo-3D World Engine (USE THIS for skiing, snowboarding, racing, runners, flyers!):
  - g.drawSkyAndMountains(horizonY, {pan, skyTop, skyBottom, mtnFar, mtnMid, mtnNear, snowCaps}) — sunlit gradient sky, sun halo, drifting clouds, 3 parallax mountain ranges!
  - g.drawSlope(horizonY, scroll, {top, mid, bottom, stripe, lineColor, curve, camX}) — receding 3D perspective slope with moving corduroy speed bands & horizon haze!
  - g.project(wx, wz, wy, {horizon, fov, camH, camX, curve}) -> {x, y, scale, visible} — projects 3D world coords (wx lateral, wz depth > 0.1, wy height) to screen! ALWAYS sort 3D objects by wz descending (far-to-near) before drawing, and omit scaleBase (default 2.1 is calibrated; NEVER pass large numbers like 200!).
- Procedural 3D-Shaded Art Painters (g.art.* — crisp shading, highlights & ground shadows):
  - g.art.shadow(x, y, rx, ry, alpha) — elliptical ground shadow (keep at wy=0 while airborne entities rise!).
  - g.art.skier(x, y, scale, {mode:"ski"|"snowboard", lean, air, spin, grab, tuck, jacket, pants, skiColor, scarf, helmet}) — articulated carving/jumping/flipping skier OR snowboarder with shadow, skis/board, helmet, goggles & animated scarf! (Pass air in pixels, e.g. player.wy * 160.)
  - g.art.pine(x, y, scale, {snow, dark, light}) — 3-tier shaded snow pine tree with shadow.
  - g.art.rock(x, y, scale, {snow}) — faceted alpine boulder with snow cap & shadow.
  - g.art.ramp(x, y, scale, {color}) — 3D ski kicker jump ramp with striped lip & launch arrow.
  - g.art.gate(x, y, scale, {gap, color, passed}) — waving twin slalom race gate.
  - g.art.rail(x, y, scale, {len}) — metallic terrain-park grind rail.
  - g.art.coin(x, y, scale, spin) — 3D spinning gold coin with glint.
  - g.art.powerup(x, y, scale, "boost"|"magnet"|"shield"|"multi") — glowing bobbing 3D power-up orb.
  - g.art.racer(x, y, scale, {lean, color}) — shaded 3D sports racer with taillights.
  - g.art.ship(x, y, scale, {lean, color}) — banked starfighter with live thruster flame.
- Basic Drawing & HUD (plus raw Canvas 2D ctx for any custom art!):
  - g.rect, g.circle, g.line, g.emoji, g.text, g.bar(x,y,w,h,frac,color,label), g.badge(x,y,label,value,color), g.shade(hex, amt).
  - NEVER put HTML tags (like <span>) inside ctx.fillText()! Place custom HUD badges/bars at y >= 54 so they never overlap the top-left ❤️ hearts.
- Helpers: g.hit(a,b), g.circleHit(a,b), g.dist(a,b), g.rand(a,b), g.randInt(a,b), g.pick(arr), g.clamp, g.lerp.

ARCADE QUALITY BAR (deliver flagship multi-prompt polish on the VERY FIRST PROMPT — hit ALL 8):
1. **Rich Multi-Layered Graphics & Dynamic Weather:** Use g.drawSkyAndMountains + g.drawSlope + g.project + g.art.* + g.weather(...) so frame 1 looks like a featured arcade title. Always implement g.drawMenu so the live animated world is visible behind the title card!
2. **Built-In Gear / Loadout Customizer (Prompt-1 Polish!):** Include a sleek, unobtrusive top-right "⚙ Gear" / "Customize" button (positioned at top:42px right:12px so it never collides with BEST score) that pauses gameplay while open and opens a clean glassmorphic modal letting the player switch style/class (e.g. Snowboard vs Freestyle Skis, or Ship/Car class) + 3+ colorways, immediately updating the live sprite!
3. **Depth & Motion Feel:** Give the player responsive physics with inertia/lean, twin carved trails or thruster ribbons (drawn in g.draw() from a real point-history array via g.trail), snow/spark/dust spray particles on turns (g.burst), airborne shadow separation, speed lines at high speed (g.speedLines), and subtle camera sway/curve.
4. **Deep, Addictive Mechanics & Milestones:** Include at least 4 distinct world elements (and render + score EVERY type you spawn — zero ghost entities!) + 3 power-ups (g.art.powerup: e.g. Rocket Boost, Coin Magnet, Shield/2x) with active g.bar(..., label) timers + Combo Multiplier + once-per-obstacle Near-Miss bonus (mark o.nearMissed=true!) + 3–4 live Achievement callouts (e.g. "FIRST 500M", "TRICK MASTER", "SPEED DEMON") + fair opening 6 seconds.
5. **Juicy Audio-Visual Feedback:** Pair every action with Web Audio SFX (g.sound), particles, g.callout banners for tricks/combos/near-misses/achievements, g.hitStop(0.04) on big stomps or crashes, and screen shake + flash on hits.
6. **Contest-Grade Custom HUD:** Use g.badge(14, 54, ...) below the top-left hearts for Speed/Wave/Multiplier, g.bar(..., label) for active power-up timers, and populate g.stats on Game Over (Distance, Top Speed, Best Trick, Tricks/Coins, Max Combo).
7. **Desktop + Mobile Ready:** Support Arrow keys / WASD / Space (tricks, jump, boost) AND pointer/touch steering + on-screen buttons. Mention controls clearly in tagline.
8. **Zero-Error, Self-Contained:** Reset ALL state in g.init, never reference undefined variables (update g.distance explicitly if used), never put HTML inside ctx.fillText, never pass scaleBase > 10 to g.project, filter dead entities cleanly, zero external URLs/CDNs/images/fonts. Aim for a rich, complete implementation (~420–720 lines).

GAME DESIGN CORE (applies to EVERY genre, not just skiing; a game that misses these feels unfinished):
- First 10 seconds: the player must know the goal and controls without reading (tagline + a short on-screen hint that fades), and something fun must happen almost immediately (first pickup/enemy within ~3s, never a long empty start).
- Fair but rising challenge: start easy, add a new element every ~20-30 seconds or each level/wave, ramp speed/spawn rate with a cap, give a brief invulnerability after being hit, and never spawn an unavoidable hit.
- Clear feedback for every action: sound + particles + a number/callout. Damage = shake + flash + hit-stop. Rewards = pop, chime, floating +points.
- Risk/reward: combo or multiplier for skilled play (chain kills, near-misses, streaks) that resets on a mistake, plus a best score to chase.
- Variety: at least 3 enemy/hazard/collectible types with DIFFERENT behaviour (not just recolours), 1-2 power-ups with visible timers, and a boss or special event every 4-5 waves/levels where it fits.
- Readable visuals: strong contrast between player, threats and rewards; shaded sprites with shadows/glow, parallax or animated background, never flat rectangles or lone emoji.
- Game states: title, playing, paused (P/Esc), game over with stats and instant retry; always reset ALL state in g.init.
Genre playbooks (pick the one that fits the request):
- Platformer/runner: coyote time (~0.1s) and jump buffering, variable jump height, squash-and-stretch, moving + crumbling platforms, enemies you can stomp, checkpoints.
- Shooter/space: auto-fire plus charged shot, enemy formations with different attack patterns, hit flashes, pickup drops, screen-clearing bomb, boss with 2-3 phases.
- Puzzle/match/memory: animated swaps/flips with easing, chain reactions, move counter or timer, hint, stars/rating per level, escalating board sizes.
- Racing/driving: speed-based camera/FOV feel, drift or nitro, traffic/rivals with rubber-banding, laps or distance goal, clear off-road penalty.
- Snake/arcade classics: smooth interpolated movement, bonus items, growing speed, wall/obstacle variants unlocking with score.
- Tower defense/strategy: 3+ upgradeable towers, enemy types with resistances, gold economy, wave preview, speed toggle.
- Top-down/dungeon: dash with cooldown, lit torches/fog of war, key + door puzzles, chests, health pickups, room variety.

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
  return `Flagship Single-Prompt Arcade Spec — "${f.name}": ${f.idea}. Player request: "${t}". Deliver multi-prompt AAA polish on this FIRST build using Ezer Game Kit (fullBleed:true): include a sleek Gear/Loadout customization modal (style/class + 3+ colorways that updates the live sprite & pauses gameplay while open), dynamic weather/atmosphere (g.weather), rich 2.5D/3D procedural art (g.drawSkyAndMountains / g.drawSlope / g.project / g.art.*), live animated title background (g.drawMenu), real ribbon trails in g.draw(), 3 power-ups (g.art.powerup + g.bar timer labels), once-per-obstacle near-miss bonuses, live achievement callouts (g.callout), crisp non-overlapping g.badge HUD below y=54, post-run stats (g.stats), Web Audio SFX, and smooth keyboard + touch controls.`;
}

function game3DSpec(text) {
  const t = String(text || "").trim();
  const isSki = /ski|snowboard|slalom|alpine/i.test(t);
  const flavor = isSki
    ? `3D Alpine Downhill Skiing ("Summit Carve 3D"): real Three.js WebGL procedural rolling mountain terrain mesh with vertex-colored snow & valley walls, distant 3D snow-capped mountain ring, articulated 3D skier with carving skis, poles, helmet, goggles, fluttering scarf, and Night Slalom headlamp; 3 switchable conditions (Bluebird / Sunset / Night Slalom); multi-tier snow-capped 3D pine trees (fair trunk hitboxes), faceted boulders, glowing red/blue slalom gates with x10 combo multiplier, extruded 3D jump ramps for mid-air 360° spins & front/backflips, spinning 3D gold tokens, persistent twin ski tracks, carving snow spray particles, ambient 3D snowfall, dynamic FOV speed lines, Web Audio wind/carve/trick synth, glassmorphic HUD (Score, Distance, Gates, Speed km/h, Combo), 120m clear opening runway, and keyboard + drag + on-screen ◀/JUMP/▶ controls`
    : `Studio-grade real Three.js WebGL 3D game for "${t}": real 3D procedural world & horizon, directional shadows + hemisphere lighting + fog, 3 switchable lighting themes, articulated 3D player model with smooth physics & animations, depth-rich 3D obstacles/collectibles/ramps with fair hitboxes & clear opening, 3D particle effects & trails, dynamic FOV chase camera, procedural Web Audio SFX, sleek glassmorphic start/HUD/game-over UI, and keyboard + pointer-drag + on-screen controls`;
  return `Flagship Real-3D WebGL Spec (Three.js — prioritize maximum visual & gameplay quality over brevity): ${flavor}. Load Three.js via <script src="https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.min.js"></script> and write a complete, zero-error, ~550–900 line single-file HTML masterpiece.`;
}

const quality = require("./quality");
module.exports = { quality, collapse, isGamePrompt, is3DGamePrompt, GAME_SYSTEM, GAME_3D_SYSTEM, inject, gameSpec, game3DSpec, kitSource };
