/*EZERKIT:START*/
/* Ezer Game Kit: a tiny, self-contained 2D game engine (canvas, no network). Made by Ezer. */
(function () {
  "use strict";
  var TAU = Math.PI * 2;
  var THEMES = {
    neon:   { bg: ["#0b1020", "#1b1140"], accent: "#38bdf8", accent2: "#f472b6", good: "#34d399", bad: "#fb7185", text: "#e8eefc", glow: 18, stars: true },
    sunset: { bg: ["#2b1055", "#ff7e5f"], accent: "#ffd166", accent2: "#ef476f", good: "#06d6a0", bad: "#ef476f", text: "#fff7ed", glow: 10, stars: true },
    forest: { bg: ["#062c20", "#1f6f50"], accent: "#fde68a", accent2: "#a3e635", good: "#4ade80", bad: "#f87171", text: "#ecfdf5", glow: 8, stars: false },
    ocean:  { bg: ["#021b3a", "#0e7490"], accent: "#67e8f9", accent2: "#fcd34d", good: "#5eead4", bad: "#fb7185", text: "#ecfeff", glow: 12, stars: true },
    candy:  { bg: ["#ffd1f0", "#a5b4fc"], accent: "#ec4899", accent2: "#6366f1", good: "#10b981", bad: "#ef4444", text: "#3b0764", glow: 0, stars: false },
    retro:  { bg: ["#101820", "#1d2b3a"], accent: "#f2aa4c", accent2: "#a8dadc", good: "#9bd770", bad: "#e4572e", text: "#fdf6e3", glow: 6, stars: false },
    space:  { bg: ["#02010a", "#120a2e"], accent: "#a78bfa", accent2: "#22d3ee", good: "#4ade80", bad: "#f43f5e", text: "#f5f3ff", glow: 16, stars: true }
  };
  var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  var lerp = function (a, b, t) { return a + (b - a) * t; };

  function safeStore() {
    try { var k = "__ezk"; window.localStorage.setItem(k, "1"); window.localStorage.removeItem(k); return window.localStorage; } catch (e) { return null; }
  }

  // Sound: tiny synth, created on the first tap or key (browsers require that). Never throws.
  function makeAudio() {
    var ctx = null, muted = false;
    function boot() { if (ctx || muted) return; try { var A = window.AudioContext || window.webkitAudioContext; if (A) ctx = new A(); } catch (e) { ctx = null; } }
    function tone(f0, f1, dur, type, vol, delay) {
      if (muted) return; boot(); if (!ctx) return;
      try {
        var t = ctx.currentTime + (delay || 0), o = ctx.createOscillator(), g = ctx.createGain();
        o.type = type || "square"; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
        g.gain.setValueAtTime(vol || 0.08, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + dur + 0.02);
      } catch (e) {}
    }
    function noise(dur, vol) {
      if (muted) return; boot(); if (!ctx) return;
      try {
        var n = Math.floor(ctx.sampleRate * dur), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0), i;
        for (i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
        var s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = b; g.gain.value = vol || 0.1; s.connect(g); g.connect(ctx.destination); s.start();
      } catch (e) {}
    }
    var bank = {
      jump:    function () { tone(300, 640, 0.14, "square", 0.07); },
      coin:    function () { tone(880, 1320, 0.08, "square", 0.07); tone(1320, 1760, 0.1, "square", 0.06, 0.07); },
      hit:     function () { tone(220, 70, 0.18, "sawtooth", 0.09); noise(0.12, 0.06); },
      shoot:   function () { tone(900, 200, 0.12, "sawtooth", 0.05); },
      explode: function () { noise(0.4, 0.14); tone(160, 40, 0.35, "sawtooth", 0.08); },
      powerup: function () { tone(400, 800, 0.1, "triangle", 0.09); tone(600, 1200, 0.12, "triangle", 0.09, 0.09); tone(900, 1600, 0.14, "triangle", 0.08, 0.18); },
      click:   function () { tone(500, 700, 0.05, "square", 0.05); },
      win:     function () { [523, 659, 784, 1046].forEach(function (f, i) { tone(f, f, 0.16, "triangle", 0.09, i * 0.11); }); },
      lose:    function () { [400, 330, 262, 196].forEach(function (f, i) { tone(f, f * 0.9, 0.22, "sawtooth", 0.07, i * 0.16); }); }
    };
    return { play: function (n) { (bank[n] || bank.click)(); }, boot: boot, setMuted: function (m) { muted = !!m; }, isMuted: function () { return muted; } };
  }

  function game(opts) {
    opts = opts || {};
    var W = opts.width || 480, H = opts.height || 720;
    var theme = THEMES[opts.theme] || THEMES.neon;
    if (opts.colors) { theme = Object.assign({}, theme, opts.colors); }
    var store = safeStore(), saveKey = "ezk:" + String(opts.title || "game").toLowerCase().replace(/[^a-z0-9]+/g, "-");

    document.documentElement.style.cssText = "height:100%;background:#000";
    document.body.style.cssText = "margin:0;height:100%;overflow:hidden;background:#000;display:flex;align-items:center;justify-content:center;touch-action:none;-webkit-user-select:none;user-select:none;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif";
    var wrap = document.createElement("div"); wrap.style.cssText = "position:relative;line-height:0"; document.body.appendChild(wrap);
    var cv = document.createElement("canvas"); cv.style.cssText = "display:block;border-radius:14px;box-shadow:0 10px 60px rgba(0,0,0,.6)"; wrap.appendChild(cv);
    var ctx = cv.getContext("2d");
    var scale = 1, dpr = 1;
    function fit() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      var s = Math.min(window.innerWidth / W, window.innerHeight / H); scale = Math.max(0.2, s);
      cv.style.width = Math.floor(W * scale) + "px"; cv.style.height = Math.floor(H * scale) + "px";
      cv.width = Math.floor(W * scale * dpr); cv.height = Math.floor(H * scale * dpr);
    }
    fit(); window.addEventListener("resize", fit);

    var audio = makeAudio();
    var g = {
      w: W, h: H, ctx: ctx, theme: theme, state: "menu", t: 0, frame: 0, score: 0, best: 0, lives: 3, level: 1,
      sound: audio.play, rand: function (a, b) { return b === undefined ? Math.random() * a : a + Math.random() * (b - a); },
      randInt: function (a, b) { return Math.floor(a + Math.random() * (b - a + 1)); }, pick: function (arr) { return arr[Math.floor(Math.random() * arr.length)]; },
      clamp: clamp, lerp: lerp, TAU: TAU,
      input: { left: false, right: false, up: false, down: false, action: false, actionPressed: false, pointer: { x: W / 2, y: H / 2, down: false, pressed: false }, keys: {} },
      shakeAmt: 0, particles: [], floaters: [], tweens: [], timeScale: 1, flash: 0
    };
    try { if (store) g.best = Number(store.getItem(saveKey)) || 0; } catch (e) {}

    // ---- input: keyboard, mouse/touch, and on-screen buttons on touch devices ----
    var map = { ArrowLeft: "left", a: "left", A: "left", ArrowRight: "right", d: "right", D: "right", ArrowUp: "up", w: "up", W: "up", ArrowDown: "down", s: "down", S: "down", " ": "action", Enter: "action", z: "action", Z: "action", x: "action", X: "action" };
    function key(e, down) {
      var k = e.key; g.input.keys[k] = down;
      if (k === "p" || k === "P" || k === "Escape") { if (down) g.togglePause(); return; }
      if (k === "m" || k === "M") { if (down) { audio.setMuted(!audio.isMuted()); } return; }
      var a = map[k]; if (!a) return;
      if (/^Arrow| /.test(k)) e.preventDefault();
      if (a === "action" && down && !g.input.action) g.input.actionPressed = true;
      g.input[a] = down; if (down) { audio.boot(); if (g.state === "menu" || g.state === "over") { if (a === "action") g.start(); } }
    }
    window.addEventListener("keydown", function (e) { key(e, true); }); window.addEventListener("keyup", function (e) { key(e, false); });
    function pos(e) { var r = cv.getBoundingClientRect(); var p = e.touches && e.touches[0] ? e.touches[0] : e; g.input.pointer.x = (p.clientX - r.left) / scale; g.input.pointer.y = (p.clientY - r.top) / scale; }
    function pdown(e) { pos(e); g.input.pointer.down = true; g.input.pointer.pressed = true; audio.boot(); if (g.state === "menu" || g.state === "over") g.start(); else if (g.state === "paused") g.togglePause(); }
    cv.addEventListener("pointerdown", function (e) { pdown(e); }); window.addEventListener("pointermove", function (e) { pos(e); }); window.addEventListener("pointerup", function () { g.input.pointer.down = false; });
    var touch = (opts.touch !== false) && (("ontouchstart" in window) || (navigator.maxTouchPoints > 0));
    var controls = opts.controls || "leftright"; // "leftright" | "fourway" | "tap" | "drag" | "none"
    if (touch && controls !== "none" && controls !== "drag") {
      var bar = document.createElement("div"); bar.style.cssText = "position:fixed;left:0;right:0;bottom:10px;display:flex;justify-content:space-between;padding:0 14px;pointer-events:none;line-height:1";
      var mk = function (label, name) {
        var b = document.createElement("button"); b.textContent = label; b.setAttribute("aria-label", name);
        b.style.cssText = "pointer-events:auto;width:68px;height:68px;border-radius:50%;border:2px solid rgba(255,255,255,.55);background:rgba(255,255,255,.16);color:#fff;font-size:26px;backdrop-filter:blur(4px)";
        var on = function (e) { e.preventDefault(); audio.boot(); if (name === "action" && !g.input.action) g.input.actionPressed = true; g.input[name] = true; if (g.state === "menu" || g.state === "over") g.start(); };
        var off = function (e) { e.preventDefault(); g.input[name] = false; };
        b.addEventListener("touchstart", on, { passive: false }); b.addEventListener("touchend", off, { passive: false }); b.addEventListener("touchcancel", off, { passive: false });
        b.addEventListener("mousedown", on); b.addEventListener("mouseup", off); b.addEventListener("mouseleave", off); return b;
      };
      var left = document.createElement("div"); left.style.cssText = "display:flex;gap:10px"; var right = document.createElement("div"); right.style.cssText = "display:flex;gap:10px";
      if (controls !== "tap") { left.appendChild(mk("◀", "left")); left.appendChild(mk("▶", "right")); if (controls === "fourway") { left.appendChild(mk("▲", "up")); left.appendChild(mk("▼", "down")); } }
      right.appendChild(mk("●", "action")); bar.appendChild(left); bar.appendChild(right); document.body.appendChild(bar);
    }

    // ---- effects ----
    g.shake = function (n) { g.shakeAmt = Math.max(g.shakeAmt, n || 8); };
    g.burst = function (x, y, o) {
      o = o || {}; var n = o.n || 18, i;
      for (i = 0; i < n; i++) { var a = Math.random() * TAU, sp = (o.speed || 160) * (0.3 + Math.random()); g.particles.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (o.up || 0), life: (o.life || 0.7) * (0.5 + Math.random() * 0.7), max: o.life || 0.7, size: (o.size || 4) * (0.5 + Math.random()), color: o.color || (Math.random() < 0.5 ? theme.accent : theme.accent2), grav: o.gravity === undefined ? 260 : o.gravity }); }
    };
    g.floatText = function (txt, x, y, color) { g.floaters.push({ txt: String(txt), x: x, y: y, life: 0.9, color: color || theme.accent }); };
    g.tween = function (obj, prop, to, dur, ease) { g.tweens.push({ obj: obj, prop: prop, from: obj[prop], to: to, t: 0, dur: dur || 0.4, ease: ease || function (t) { return t * t * (3 - 2 * t); } }); };
    g.flashScreen = function (c) { g.flash = 1; g.flashColor = c || "#fff"; };
    g.addScore = function (n, x, y) { g.score += n; if (g.score > g.best) { g.best = g.score; } if (x !== undefined) g.floatText("+" + n, x, y); };
    g.hit = function (a, b) { return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y; };         // boxes {x,y,w,h}
    g.circleHit = function (a, b) { var dx = a.x - b.x, dy = a.y - b.y, r = (a.r || 0) + (b.r || 0); return dx * dx + dy * dy < r * r; }; // circles {x,y,r}
    g.dist = function (a, b) { return Math.hypot(a.x - b.x, a.y - b.y); };

    // ---- drawing helpers ----
    g.text = function (s, x, y, o) {
      o = o || {}; ctx.save(); ctx.font = (o.weight || "800") + " " + (o.size || 24) + "px system-ui,-apple-system,Segoe UI,sans-serif"; ctx.textAlign = o.align || "center"; ctx.textBaseline = o.base || "middle";
      if (o.glow !== false && theme.glow) { ctx.shadowColor = o.color || theme.text; ctx.shadowBlur = o.glowSize || 8; }
      if (o.stroke) { ctx.lineWidth = o.stroke; ctx.strokeStyle = "rgba(0,0,0,.55)"; ctx.strokeText(String(s), x, y); }
      ctx.fillStyle = o.color || theme.text; ctx.globalAlpha = o.alpha === undefined ? 1 : o.alpha; ctx.fillText(String(s), x, y); ctx.restore();
    };
    g.rect = function (x, y, w, h, color, o) {
      o = o || {}; ctx.save(); if (theme.glow && o.glow !== false) { ctx.shadowColor = o.glowColor || color; ctx.shadowBlur = o.glowSize || theme.glow * 0.7; }
      var gr = null; if (o.gradient !== false) { gr = ctx.createLinearGradient(x, y, x, y + h); gr.addColorStop(0, o.top || shade(color, 28)); gr.addColorStop(1, color); }
      ctx.fillStyle = gr || color; var r = o.radius === undefined ? Math.min(8, w / 3, h / 3) : o.radius;
      ctx.beginPath(); if (ctx.roundRect && r > 0) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h); ctx.fill(); ctx.restore();
    };
    g.circle = function (x, y, r, color, o) {
      o = o || {}; ctx.save(); if (theme.glow && o.glow !== false) { ctx.shadowColor = o.glowColor || color; ctx.shadowBlur = o.glowSize || theme.glow; }
      var gr = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r); gr.addColorStop(0, shade(color, 45)); gr.addColorStop(1, color);
      ctx.fillStyle = o.flat ? color : gr; ctx.beginPath(); ctx.arc(x, y, Math.max(0.1, r), 0, TAU); ctx.fill(); ctx.restore();
    };
    g.line = function (x1, y1, x2, y2, color, w) { ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = w || 2; ctx.lineCap = "round"; if (theme.glow) { ctx.shadowColor = color; ctx.shadowBlur = theme.glow * 0.6; } ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); ctx.restore(); };
    g.emoji = function (e, x, y, size, rot) { ctx.save(); ctx.translate(x, y); if (rot) ctx.rotate(rot); ctx.font = (size || 32) + "px 'Apple Color Emoji','Segoe UI Emoji',sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(e, 0, 0); ctx.restore(); };
    g.bar = function (x, y, w, h, frac, color) { g.rect(x, y, w, h, "rgba(255,255,255,.14)", { glow: false, gradient: false, radius: h / 2 }); if (frac > 0.01) g.rect(x, y, w * clamp(frac, 0, 1), h, color || theme.good, { radius: h / 2 }); };
    function shade(hex, amt) {
      var m = /^#([0-9a-f]{6})$/i.exec(hex); if (!m) { var s3 = /^#([0-9a-f]{3})$/i.exec(hex); if (!s3) return hex; m = [0, s3[1].split("").map(function (c) { return c + c; }).join("")]; }
      var n = parseInt(m[1], 16), r = clamp((n >> 16) + amt, 0, 255), gg = clamp(((n >> 8) & 255) + amt, 0, 255), b = clamp((n & 255) + amt, 0, 255);
      return "rgb(" + r + "," + gg + "," + b + ")";
    }
    g.shade = shade;

    // ---- background: gradient sky, twinkling stars, drifting parallax shapes, vignette ----
    var stars = [], i0; for (i0 = 0; i0 < 70; i0++) stars.push({ x: Math.random() * W, y: Math.random() * H, z: 0.2 + Math.random() * 0.8, tw: Math.random() * TAU });
    var blobs = []; for (i0 = 0; i0 < 6; i0++) blobs.push({ x: Math.random() * W, y: Math.random() * H, r: 60 + Math.random() * 120, z: 0.1 + Math.random() * 0.25 });
    g.scroll = 0;
    g.drawBackground = function () {
      var gr = ctx.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, theme.bg[0]); gr.addColorStop(1, theme.bg[1]); ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
      ctx.save(); var i;
      for (i = 0; i < blobs.length; i++) { var b = blobs[i], bx = ((b.x - g.scroll * b.z * 0.3) % (W + 300) + W + 300) % (W + 300) - 150; var bg = ctx.createRadialGradient(bx, b.y, 0, bx, b.y, b.r); bg.addColorStop(0, theme.accent2); bg.addColorStop(1, "rgba(0,0,0,0)"); ctx.globalAlpha = 0.16; ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(bx, b.y, b.r, 0, TAU); ctx.fill(); }
      if (theme.stars) for (i = 0; i < stars.length; i++) { var s = stars[i], sy = ((s.y + g.scroll * s.z * 0.4) % H + H) % H; ctx.globalAlpha = 0.25 + 0.5 * Math.abs(Math.sin(g.t * 1.5 + s.tw)) * s.z; ctx.fillStyle = "#fff"; ctx.fillRect(s.x, sy, 1 + s.z * 1.6, 1 + s.z * 1.6); }
      ctx.restore();
    };
    function vignette() { var v = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.8); v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(0,0,0,.45)"); ctx.fillStyle = v; ctx.fillRect(0, 0, W, H); }

    // ---- HUD, menu, game over, pause ----
    g.hud = function () {
      g.text(String(g.score), W / 2, 40, { size: 38, stroke: 4 });
      g.text("BEST " + g.best, W - 14, 18, { size: 13, align: "right", color: theme.accent, weight: 700 });
      if (opts.lives !== false && g.lives !== null) { var i; for (i = 0; i < g.lives; i++) g.emoji("❤️", 22 + i * 26, 22, 20); }
    };
    function overlay(title, sub, sub2) {
      ctx.fillStyle = "rgba(0,0,0,.55)"; ctx.fillRect(0, 0, W, H);
      var pulse = 1 + Math.sin(g.t * 3) * 0.03;
      ctx.save(); ctx.translate(W / 2, H * 0.36); ctx.scale(pulse, pulse); g.text(title, 0, 0, { size: Math.min(54, W / (title.length * 0.55)), color: theme.accent, stroke: 6, glowSize: 22 }); ctx.restore();
      if (sub) g.text(sub, W / 2, H * 0.36 + 56, { size: 20, weight: 600 });
      if (sub2) g.text(sub2, W / 2, H * 0.36 + 92, { size: 15, weight: 600, color: theme.accent2 });
      g.text(touch ? "TAP TO PLAY" : "PRESS SPACE OR CLICK TO PLAY", W / 2, H * 0.72, { size: 17, alpha: 0.6 + 0.4 * Math.sin(g.t * 5) });
    }

    // ---- lifecycle ----
    g.start = function () {
      if (g.state === "play") return;
      g.score = 0; g.lives = opts.lives === false ? null : (opts.startLives || 3); g.level = 1; g.t0 = g.t; g.particles.length = 0; g.floaters.length = 0; g.tweens.length = 0; g.shakeAmt = 0;
      g.state = "play"; audio.boot(); if (typeof g.init === "function") g.init(g);
    };
    g.gameOver = function (msg) {
      if (g.state !== "play") return; g.state = "over"; g.overMsg = msg || ""; audio.play("lose"); g.shake(14); g.flashScreen(theme.bad);
      try { if (store && g.score >= g.best) store.setItem(saveKey, String(g.best)); } catch (e) {}
      if (typeof g.onOver === "function") g.onOver(g);
    };
    g.win = function (msg) { if (g.state !== "play") return; g.state = "over"; g.overMsg = msg || "You win!"; g.won = true; audio.play("win"); g.flashScreen(theme.good); try { if (store && g.score >= g.best) store.setItem(saveKey, String(g.best)); } catch (e) {} };
    g.togglePause = function () { if (g.state === "play") g.state = "paused"; else if (g.state === "paused") g.state = "play"; };

    var last = 0, acc = 0, STEP = 1 / 60;
    function frame(ts) {
      requestAnimationFrame(frame);
      var dt = Math.min(0.1, (ts - (last || ts)) / 1000); last = ts;
      acc += dt;
      while (acc >= STEP) { step(STEP); acc -= STEP; }
      render();
    }
    function step(dt) {
      g.t += dt; g.frame++;
      var i, p;
      if (g.state === "play") {
        var sdt = dt * g.timeScale;
        try { if (typeof g.update === "function") g.update(g, sdt); } catch (e) { fatal(e); }
        for (i = g.tweens.length - 1; i >= 0; i--) { var tw = g.tweens[i]; tw.t += sdt; var k = clamp(tw.t / tw.dur, 0, 1); tw.obj[tw.prop] = lerp(tw.from, tw.to, tw.ease(k)); if (k >= 1) g.tweens.splice(i, 1); }
      }
      for (i = g.particles.length - 1; i >= 0; i--) { p = g.particles[i]; p.life -= dt; if (p.life <= 0) { g.particles.splice(i, 1); continue; } p.vy += p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
      for (i = g.floaters.length - 1; i >= 0; i--) { var f = g.floaters[i]; f.life -= dt; f.y -= 34 * dt; if (f.life <= 0) g.floaters.splice(i, 1); }
      g.shakeAmt *= 0.88; if (g.shakeAmt < 0.3) g.shakeAmt = 0; if (g.flash > 0) g.flash = Math.max(0, g.flash - dt * 2.5);
      g.input.actionPressed = false; g.input.pointer.pressed = false;
    }
    var broken = null;
    function fatal(e) { broken = e; g.state = "paused"; if (window.console) console.error(e); }
    function render() {
      ctx.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
      ctx.save();
      if (g.shakeAmt) ctx.translate((Math.random() - 0.5) * g.shakeAmt, (Math.random() - 0.5) * g.shakeAmt);
      g.drawBackground();
      try {
        if (g.state === "play" || g.state === "paused" || g.state === "over") { if (typeof g.draw === "function") g.draw(g, ctx); }
        else if (typeof g.drawMenu === "function") g.drawMenu(g, ctx);
      } catch (e) { fatal(e); }
      var i, p, f;
      for (i = 0; i < g.particles.length; i++) { p = g.particles[i]; ctx.globalAlpha = clamp(p.life / p.max, 0, 1); ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (0.4 + 0.6 * p.life / p.max), 0, TAU); ctx.fill(); }
      ctx.globalAlpha = 1;
      for (i = 0; i < g.floaters.length; i++) { f = g.floaters[i]; g.text(f.txt, f.x, f.y, { size: 20, color: f.color, alpha: clamp(f.life * 1.6, 0, 1), stroke: 3 }); }
      ctx.restore(); ctx.save(); ctx.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
      vignette();
      if (g.state === "play" && opts.hud !== false) g.hud();
      if (g.flash > 0) { ctx.globalAlpha = g.flash * 0.35; ctx.fillStyle = g.flashColor || "#fff"; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
      if (g.state === "menu") overlay(opts.title || "Game", opts.tagline || "", g.best ? "Best: " + g.best : "");
      if (g.state === "over") overlay(g.won ? "YOU WIN!" : "GAME OVER", "Score " + g.score + (g.score >= g.best && g.score > 0 ? "  ·  NEW BEST!" : "  ·  Best " + g.best), g.overMsg);
      if (g.state === "paused") { if (broken) { ctx.fillStyle = "rgba(0,0,0,.7)"; ctx.fillRect(0, 0, W, H); g.text("Something went wrong", W / 2, H / 2 - 10, { size: 22, color: theme.bad }); g.text(String(broken && broken.message || broken).slice(0, 60), W / 2, H / 2 + 22, { size: 13, weight: 600 }); } else overlay("PAUSED", "Press P or tap to resume"); }
      if (audio.isMuted()) g.text("🔇", W - 20, H - 18, { size: 16, glow: false });
      ctx.restore();
    }
    g.go = function () { requestAnimationFrame(frame); };
    g.auto = function () { g.start(); }; // skip the menu (used by tests)
    // Convenience: make the game available to a tester and start the loop.
    window.__ezerGame = g;
    return g;
  }

  window.Ezer = window.Ezer || {}; window.Ezer.game = function (o) { var g = game(o); g.run = g.go; return g; }; window.Ezer.themes = THEMES;
  window.EzerKit = window.Ezer;
})();
/*EZERKIT:END*/
