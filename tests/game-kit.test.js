"use strict";
const test = require("node:test");
const assert = require("node:assert");
const vm = require("vm");
const kit = require("../lib/game-kit");
const appCheck = require("../lib/app-check");

const SAMPLE = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>T</title></head><body>
<script src="ezer-kit.js"></script><script>const g=Ezer.game({title:"T"});g.init=()=>{};g.update=()=>{};g.draw=()=>{};g.run();</script></body></html>`;

test("isGamePrompt spots games and ignores non-games", () => {
  for (const t of ["make a snake game", "make me a good skiing game", "downhill snowboard", "space shooter with power ups", "flappy bird clone", "endless runner", "a tower defense"]) assert.ok(kit.isGamePrompt(t), t);
  for (const t of ["todo list app", "game plan for my business", "invoice generator", "game schedule tracker", "ski trip planner"]) assert.ok(!kit.isGamePrompt(t), t);
});

test("engine source is valid JS and uses no network", () => {
  const src = kit.kitSource();
  new vm.Script(src);
  assert.ok(!/https?:\/\//.test(src.replace(/\/\/.*$/gm, "")), "no URLs");
  assert.ok(!/\bfetch\(|XMLHttpRequest|WebSocket/.test(src));
  assert.ok(/try\s*\{[^}]*localStorage/.test(src), "storage is guarded");
});

test("inject swaps the placeholder for the engine, once, and passes the app audit", () => {
  const out = kit.inject(SAMPLE);
  assert.ok(out.includes("EZERKIT:START") && !out.includes('src="ezer-kit.js"'));
  assert.strictEqual(kit.inject(out), out, "idempotent");
  const a = appCheck.check(out);
  assert.deepStrictEqual(a.problems, []);
});

test("inject adds the engine even when the model dropped the script tag", () => {
  const out = kit.inject(SAMPLE.replace('<script src="ezer-kit.js"></script>', ""));
  assert.ok(out.includes("EZERKIT:START"));
});

test("inject leaves non-games alone; collapse reverses inject", () => {
  const plain = "<!doctype html><html><body>hi</body></html>";
  assert.strictEqual(kit.inject(plain), plain);
  assert.strictEqual(kit.collapse(kit.inject(SAMPLE)), SAMPLE.replace('<script src="ezer-kit.js"></script><script>', '<script src="ezer-kit.js"></script><script>'));
});

test("gameSpec builds a full brief from a tiny prompt", () => {
  assert.match(kit.gameSpec("snake"), /Neon Serpent/);
  assert.match(kit.gameSpec("make me a good skiing game"), /Glacier Peak/);
  assert.match(kit.gameSpec("a game about cats"), /Arcade Rush/);
});

test("GAME_SYSTEM documents the API the engine really provides", () => {
  const src = kit.kitSource();
  for (const name of ["burst", "shake", "sound", "addScore", "gameOver", "circleHit", "emoji", "floatText", "tween", "project", "drawSkyAndMountains", "drawSlope", "trail", "speedLines", "callout", "hitStop", "art"]) {
    assert.ok(kit.GAME_SYSTEM.includes("g." + name), "docs " + name);
    assert.ok(new RegExp("(g\\." + name + "\\s*=|\\b" + name + ":)").test(src), "engine has " + name);
  }
});
