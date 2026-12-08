"use strict";
// Game quality gate for the App Builder: a deterministic checklist of what makes a generated game feel finished
// (start screen, juice, audio, difficulty curve, touch controls, ...). The server uses `audit` to decide whether
// a freshly built game needs one more targeted improvement pass, and `fixPrompt` to tell the model exactly what is missing.

const count = (s, re) => (s.match(re) || []).length;

// Each check: id, label, ok(html, ctx) -> boolean, fix (what to tell the model), weight
const CHECKS_2D = [
  { id: "loop", w: 14, fix: "Define g.init (reset ALL state), g.update(g, dt), g.draw(g, ctx) and finish with g.run().", ok: h => /g\.init\s*=/.test(h) && /g\.update\s*=/.test(h) && /g\.draw\s*=/.test(h) && /g\.run\(\)/.test(h) },
  { id: "menu", w: 8, fix: "Add g.drawMenu so a live animated scene plays behind the title card.", ok: h => /g\.drawMenu\s*=/.test(h) },
  { id: "audio", w: 10, fix: "Play distinct sound effects with g.sound(...) for at least 4 different actions (collect, hit, jump/shoot, win/lose, combo).", ok: h => new Set((h.match(/g\.sound\(\s*["'](\w+)["']/g) || [])).size >= 4 },
  { id: "juice", w: 12, fix: "Add game feel: g.burst particles on collect/hit, g.shake and g.flashScreen on damage, g.hitStop on big impacts.", ok: h => /g\.burst\(/.test(h) && /g\.(shake|hitStop|flashScreen)\(/.test(h) },
  { id: "feedback", w: 8, fix: "Show feedback text: g.callout banners for combos/milestones and g.floatText or g.addScore popups for points.", ok: h => /g\.callout\(/.test(h) && /g\.(floatText|addScore)\(/.test(h) },
  { id: "difficulty", w: 10, fix: "Make difficulty ramp up over time or by level/wave (speed, spawn rate, enemy count) so the game never stays flat.", ok: h => /(g\.level|\blevel\b|\bwave\b|\bdifficulty\b|spawnRate|spawnEvery|speed\s*\+=|speed\s*=\s*Math\.min|\*=\s*1\.0\d)/i.test(h) },
  { id: "objective", w: 8, fix: "Give a clear objective and end states: a score, g.gameOver(...) on losing, and g.win(...) or a high-score chase.", ok: h => /g\.gameOver\(/.test(h) && /(g\.addScore\(|g\.score\s*[+=])/.test(h) },
  { id: "stats", w: 4, fix: "Fill g.stats with 3-4 summary lines (e.g. best combo, distance, collected) for the Game Over card.", ok: h => /g\.stats\s*=/.test(h) },
  { id: "variety", w: 10, fix: "Add at least 3 distinct entity types (e.g. enemy kinds, hazards, collectibles) and 1-2 power-ups, each both drawn AND with a gameplay effect.", ok: h => count(h, /type\s*:\s*["'][\w-]+["']/g) >= 3 || /powerup|power-up|shield|magnet|boost/i.test(h) && count(h, /type\s*:\s*["'][\w-]+["']/g) >= 2 },
  { id: "art", w: 8, fix: "Replace emoji-only/plain-rectangle visuals with shaded custom art: ctx gradients, g.art.* painters, glows, shadows and layered parallax.", ok: h => count(h, /createLinearGradient|createRadialGradient|g\.art\.|shadowBlur|g\.drawSky/g) >= 3 },
  { id: "input", w: 6, fix: "Support keyboard AND touch/pointer (controls option or g.input.pointer) and mention the controls in the tagline.", ok: h => /controls\s*:/.test(h) || /g\.input\./.test(h) },
  { id: "size", w: 2, fix: "Build out the game fully: it is too short to be a complete experience (aim for 250+ lines).", ok: h => h.split("\n").length >= 220 }
];

const CHECKS_3D = [
  { id: "three", w: 12, fix: "Use a real THREE.WebGLRenderer with a scene, camera and animation loop.", ok: h => /THREE\.WebGLRenderer/.test(h) && /requestAnimationFrame|setAnimationLoop/.test(h) },
  { id: "dt", w: 6, fix: "Clamp the frame delta (Math.min(dt, 0.05)) so physics stay stable.", ok: h => /Math\.min\([^)]*(getDelta\(\)|dt)[^)]*0?\.0\d+/.test(h) || /Math\.min\(\s*0?\.0\d+/.test(h) },
  { id: "lighting", w: 10, fix: "Add proper lighting: HemisphereLight + a shadow-casting DirectionalLight, and THREE.Fog.", ok: h => /Hemisphere|AmbientLight/.test(h) && /DirectionalLight/.test(h) && /THREE\.Fog/.test(h) },
  { id: "shadows", w: 6, fix: "Enable shadows: renderer.shadowMap.enabled = true, castShadow / receiveShadow.", ok: h => /shadowMap\.enabled\s*=\s*true/.test(h) && /castShadow|receiveShadow/.test(h) },
  { id: "audio", w: 10, fix: "Add procedural Web Audio sound effects (AudioContext) with a mute toggle.", ok: h => /AudioContext/.test(h) && /mute/i.test(h) },
  { id: "controls", w: 12, fix: "Support keyboard plus touch/pointer controls, clear held keys on blur, and show control hints.", ok: h => /keydown/.test(h) && /(pointer|touch)/i.test(h) },
  { id: "ui", w: 12, fix: "Add a start screen, HUD (score/best), pause (P/Esc), game-over screen with instant restart, and a best score saved in try/catch localStorage.", ok: h => /pause/i.test(h) && /(game ?over|wipeout|crash)/i.test(h) && /localStorage/.test(h) },
  { id: "world", w: 10, fix: "Build a real 3D world: several object types, spawning and culling ahead of the player, and a fair clear start area.", ok: h => count(h, /new THREE\.(Mesh|Group|Points)/g) >= 6 },
  { id: "juice", w: 10, fix: "Add game feel: particle effects, camera shake or FOV change on speed/impact, and floating event text.", ok: h => /Points|particle/i.test(h) && /(shake|fov)/i.test(h) },
  { id: "difficulty", w: 8, fix: "Ramp difficulty with distance/time so runs get harder.", ok: h => /(difficulty|speed\s*\+=|level|wave|spawnRate)/i.test(h) },
  { id: "size", w: 4, fix: "Build the game out fully (aim for 400+ lines).", ok: h => h.split("\n").length >= 300 }
];

function audit(html, { is3D = false } = {}) {
  const h = String(html || "");
  const checks = is3D ? CHECKS_3D : CHECKS_2D;
  const total = checks.reduce((a, c) => a + c.w, 0);
  let got = 0; const missing = [];
  for (const c of checks) { let ok = false; try { ok = !!c.ok(h); } catch (_) {} if (ok) got += c.w; else missing.push({ id: c.id, fix: c.fix, w: c.w }); }
  return { score: Math.round(got / total * 100), missing, lines: h.split("\n").length };
}

// A game needs the extra pass when it scores under the bar or misses the heavy hitters.
function needsPolish(a) { return a.score < 80 || (a.score < 90 && a.missing.some(m => m.w >= 10 && m.id !== "art")); }

function fixPrompt(a, { is3D = false } = {}) {
  const list = a.missing.sort((x, y) => y.w - x.w).slice(0, 8).map((m, i) => (i + 1) + ". " + m.fix).join("\n");
  return "You are a senior game director reviewing a freshly generated " + (is3D ? "3D WebGL" : "arcade") + " game. An automated check found it is missing the following, so add every one of them properly (working, not stubs), without removing anything that already works:\n" + list +
    "\n\nAlso check: the game is fun in the first 10 seconds, has a clear goal, is fair (no instant unavoidable deaths), and nothing throws errors. Keep ALL existing features and the same Ezer game-kit structure.";
}

module.exports = { audit, needsPolish, fixPrompt, CHECKS_2D, CHECKS_3D };
