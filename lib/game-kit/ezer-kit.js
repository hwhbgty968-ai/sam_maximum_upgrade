/*EZERKIT:START*/
/* Ezer Game Kit: self-contained 2D/2.5D Arcade Game Engine (canvas, procedural art, Web Audio, no network). Made by Ezer. */
(function () {
  "use strict";
  var TAU = Math.PI * 2;
  // Safari/WebKit throws "SyntaxError: The string did not match the expected pattern." if any game or helper
  // passes undefined/invalid color strings or out-of-range offsets to CanvasGradient.addColorStop.
  try {
    if (typeof CanvasGradient !== "undefined" && CanvasGradient.prototype && !CanvasGradient.prototype.__ezSafe) {
      var _origStop = CanvasGradient.prototype.addColorStop;
      CanvasGradient.prototype.addColorStop = function (offset, color) {
        var o = Number(offset);
        if (!isFinite(o)) o = 0;
        if (o < 0) o = 0; else if (o > 1) o = 1;
        var c = (typeof color === "string" && color.trim() && color !== "undefined" && color !== "null") ? color.trim() : "#38bdf8";
        try { return _origStop.call(this, o, c); }
        catch (_) { try { return _origStop.call(this, o, "#38bdf8"); } catch (_2) {} }
      };
      CanvasGradient.prototype.__ezSafe = true;
    }
  } catch (_) {}
  var THEMES = {
    neon:   { bg: ["#0b1020", "#1b1140"], accent: "#38bdf8", accent2: "#f472b6", good: "#34d399", bad: "#fb7185", text: "#e8eefc", glow: 18, stars: true },
    sunset: { bg: ["#2b1055", "#ff7e5f"], accent: "#ffd166", accent2: "#ef476f", good: "#06d6a0", bad: "#ef476f", text: "#fff7ed", glow: 10, stars: true },
    forest: { bg: ["#062c20", "#1f6f50"], accent: "#fde68a", accent2: "#a3e635", good: "#4ade80", bad: "#f87171", text: "#ecfdf5", glow: 8, stars: false },
    ocean:  { bg: ["#021b3a", "#0e7490"], accent: "#67e8f9", accent2: "#fcd34d", good: "#5eead4", bad: "#fb7185", text: "#ecfeff", glow: 12, stars: true },
    candy:  { bg: ["#ffd1f0", "#a5b4fc"], accent: "#ec4899", accent2: "#6366f1", good: "#10b981", bad: "#ef4444", text: "#3b0764", glow: 0, stars: false },
    retro:  { bg: ["#101820", "#1d2b3a"], accent: "#f2aa4c", accent2: "#a8dadc", good: "#9bd770", bad: "#e4572e", text: "#fdf6e3", glow: 6, stars: false },
    space:  { bg: ["#02010a", "#120a2e"], accent: "#a78bfa", accent2: "#22d3ee", good: "#4ade80", bad: "#f43f5e", text: "#f5f3ff", glow: 16, stars: true },
    alpine: { bg: ["#1d78c1", "#cfeaff"], accent: "#ff4a24", accent2: "#ffd23f", good: "#2fd67b", bad: "#ef4444", text: "#ffffff", glow: 4, stars: false, dark: "#10283c" },
    cyber:  { bg: ["#050714", "#180b36"], accent: "#00f5ff", accent2: "#ff2bd6", good: "#39ff14", bad: "#ff3864", text: "#eef6ff", glow: 20, stars: true },
    desert: { bg: ["#c2410c", "#fde68a"], accent: "#fef08a", accent2: "#0d9488", good: "#22c55e", bad: "#dc2626", text: "#fffbeb", glow: 6, stars: false }
  };
  var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  var lerp = function (a, b, t) { return a + (b - a) * t; };

  function safeStore() {
    try { var k = "__ezk"; window.localStorage.setItem(k, "1"); window.localStorage.removeItem(k); return window.localStorage; } catch (e) { return null; }
  }

  // Sound: procedural Web Audio synth created on first tap/key. Never throws.
  function makeAudio() {
    var ctx = null, muted = false;
    function boot() { if (ctx || muted) return; try { var A = window.AudioContext || window.webkitAudioContext; if (A) ctx = new A(); } catch (e) { ctx = null; } }
    function tone(f0, f1, dur, type, vol, delay) {
      if (muted) return; boot(); if (!ctx) return;
      try {
        var t = ctx.currentTime + (delay || 0), o = ctx.createOscillator(), g = ctx.createGain();
        o.type = type || "square"; o.frequency.setValueAtTime(Math.max(30, f0), t); o.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
        g.gain.setValueAtTime(vol || 0.08, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + dur + 0.02);
      } catch (e) {}
    }
    function noise(dur, vol, freq, q) {
      if (muted) return; boot(); if (!ctx) return;
      try {
        var n = Math.floor(ctx.sampleRate * dur), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0), i;
        for (i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
        var s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = b; g.gain.value = vol || 0.1;
        if (freq && ctx.createBiquadFilter) {
          var fl = ctx.createBiquadFilter(); fl.type = "bandpass"; fl.frequency.value = freq; fl.Q.value = q || 1.2;
          s.connect(fl); fl.connect(g);
        } else { s.connect(g); }
        g.connect(ctx.destination); s.start();
      } catch (e) {}
    }
    var bank = {
      jump:    function () { tone(260, 680, 0.16, "triangle", 0.09); noise(0.08, 0.04, 1800, 1.5); },
      coin:    function () { tone(987, 1318, 0.07, "triangle", 0.08); tone(1318, 1975, 0.11, "sine", 0.07, 0.06); },
      hit:     function () { tone(200, 62, 0.2, "sawtooth", 0.1); noise(0.14, 0.08, 420, 0.8); },
      shoot:   function () { tone(920, 190, 0.11, "sawtooth", 0.05); },
      explode: function () { noise(0.42, 0.15, 280, 0.6); tone(150, 38, 0.36, "sawtooth", 0.09); },
      powerup: function () { [440, 554, 659, 880].forEach(function (f, i) { tone(f, f * 1.15, 0.11, "triangle", 0.08, i * 0.065); }); },
      click:   function () { tone(520, 740, 0.045, "triangle", 0.05); },
      win:     function () { [523, 659, 784, 1046].forEach(function (f, i) { tone(f, f, 0.16, "triangle", 0.09, i * 0.1); }); },
      lose:    function () { [392, 330, 262, 196].forEach(function (f, i) { tone(f, f * 0.88, 0.22, "sawtooth", 0.07, i * 0.15); }); },
      carve:   function () { noise(0.12, 0.06, 2200, 2.0); },
      whoosh:  function () { noise(0.22, 0.07, 900, 1.0); tone(320, 520, 0.18, "sine", 0.04); },
      trick:   function () { [587, 880, 1174].forEach(function (f, i) { tone(f, f * 1.08, 0.1, "triangle", 0.08, i * 0.05); }); },
      stomp:   function () { tone(180, 75, 0.12, "sine", 0.12); noise(0.1, 0.08, 1200, 1.2); tone(660, 990, 0.12, "triangle", 0.07, 0.04); },
      combo:   function () { tone(740, 1110, 0.08, "triangle", 0.08); tone(1110, 1480, 0.12, "sine", 0.07, 0.05); },
      boost:   function () { tone(220, 880, 0.32, "sawtooth", 0.06); noise(0.32, 0.09, 1400, 1.1); },
      rail:    function () { tone(1400, 1680, 0.09, "square", 0.04); noise(0.11, 0.06, 3600, 3.0); }
    };
    return { play: function (n) { (bank[n] || bank.click)(); }, boot: boot, setMuted: function (m) { muted = !!m; }, isMuted: function () { return muted; } };
  }

  function game(opts) {
    opts = opts || {};
    var W = opts.width || 480, H = opts.height || 720;
    var theme = THEMES[opts.theme] || THEMES.neon;
    if (opts.colors) { theme = Object.assign({}, theme, opts.colors); }
    var store = safeStore(), saveKey = "ezk:" + String(opts.title || "game").toLowerCase().replace(/[^a-z0-9]+/g, "-");
    var bgPage = theme.dark || theme.bg[0] || "#080c18";

    document.documentElement.style.cssText = "height:100%;background:" + bgPage;
    document.body.style.cssText = "margin:0;height:100%;overflow:hidden;background:" + bgPage + ";display:flex;align-items:center;justify-content:center;touch-action:none;-webkit-user-select:none;user-select:none;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif";
    var wrap = document.createElement("div"); wrap.style.cssText = "position:relative;line-height:0"; document.body.appendChild(wrap);
    var cv = document.createElement("canvas"); cv.style.cssText = "display:block;border-radius:" + (opts.fullBleed ? "0" : "14px") + ";box-shadow:0 12px 60px rgba(0,0,0,.55)"; wrap.appendChild(cv);
    var ctx = cv.getContext("2d");
    var scale = 1, dpr = 1;
    function fit() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (opts.fullBleed) {
        W = Math.max(320, Math.round(window.innerWidth));
        H = Math.max(320, Math.round(window.innerHeight));
        if (g) { g.w = W; g.h = H; }
        scale = 1;
      } else {
        var s = Math.min(window.innerWidth / W, window.innerHeight / H); scale = Math.max(0.2, s);
      }
      cv.style.width = Math.floor(W * scale) + "px"; cv.style.height = Math.floor(H * scale) + "px";
      cv.width = Math.floor(W * scale * dpr); cv.height = Math.floor(H * scale * dpr);
    }

    var audio = makeAudio();
    var g = {
      w: W, h: H, ctx: ctx, theme: theme, state: "menu", t: 0, frame: 0, score: 0, best: 0, lives: 3, level: 1,
      combo: 0, distance: 0, stats: null,
      sound: audio.play, rand: function (a, b) { return b === undefined ? Math.random() * a : a + Math.random() * (b - a); },
      randInt: function (a, b) { return Math.floor(a + Math.random() * (b - a + 1)); }, pick: function (arr) { return arr[Math.floor(Math.random() * arr.length)]; },
      clamp: clamp, lerp: lerp, TAU: TAU,
      input: { left: false, right: false, up: false, down: false, action: false, actionPressed: false, pointer: { x: W / 2, y: H / 2, down: false, pressed: false }, keys: {} },
      shakeAmt: 0, particles: [], floaters: [], callouts: [], tweens: [], timeScale: 1, flash: 0, freezeTimer: 0
    };
    fit(); window.addEventListener("resize", fit);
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
      var bar = document.createElement("div"); bar.style.cssText = "position:fixed;left:0;right:0;bottom:10px;display:flex;justify-content:space-between;padding:0 14px;pointer-events:none;line-height:1;z-index:5";
      var mk = function (label, name) {
        var b = document.createElement("button"); b.textContent = label; b.setAttribute("aria-label", name);
        b.style.cssText = "pointer-events:auto;width:64px;height:64px;border-radius:18px;border:2px solid rgba(255,255,255,.55);background:rgba(16,40,60,.45);color:#fff;font-size:24px;font-weight:800;backdrop-filter:blur(4px)";
        var on = function (e) { e.preventDefault(); audio.boot(); if (name === "action" && !g.input.action) g.input.actionPressed = true; g.input[name] = true; if (g.state === "menu" || g.state === "over") g.start(); };
        var off = function (e) { e.preventDefault(); g.input[name] = false; };
        b.addEventListener("touchstart", on, { passive: false }); b.addEventListener("touchend", off, { passive: false }); b.addEventListener("touchcancel", off, { passive: false });
        b.addEventListener("mousedown", on); b.addEventListener("mouseup", off); b.addEventListener("mouseleave", off); return b;
      };
      var left = document.createElement("div"); left.style.cssText = "display:flex;gap:10px"; var right = document.createElement("div"); right.style.cssText = "display:flex;gap:10px";
      if (controls !== "tap") { left.appendChild(mk("◀", "left")); left.appendChild(mk("▶", "right")); if (controls === "fourway") { left.appendChild(mk("▲", "up")); left.appendChild(mk("▼", "down")); } }
      right.appendChild(mk("★", "action")); bar.appendChild(left); bar.appendChild(right); document.body.appendChild(bar);
    }

    // ---- effects & game feel ----
    g.shake = function (n) { g.shakeAmt = Math.max(g.shakeAmt, n || 8); };
    g.hitStop = function (sec) { g.freezeTimer = Math.max(g.freezeTimer, sec || 0.05); };
    g.burst = function (x, y, o) {
      o = o || {}; var n = o.n || 18, i;
      for (i = 0; i < n; i++) {
        var a = o.angle !== undefined ? o.angle + (Math.random() - 0.5) * (o.spread || 1.2) : Math.random() * TAU;
        var sp = (o.speed || 160) * (0.3 + Math.random());
        g.particles.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (o.up || 0), life: (o.life || 0.7) * (0.5 + Math.random() * 0.7), max: o.life || 0.7, size: (o.size || 4) * (0.5 + Math.random()), color: o.color || (Math.random() < 0.5 ? theme.accent : theme.accent2), grav: o.gravity === undefined ? 260 : o.gravity });
      }
    };
    g.floatText = function (txt, x, y, color) { g.floaters.push({ txt: String(txt), x: x, y: y, life: 0.95, color: color || theme.accent }); };
    g.callout = function (title, sub, badgeColor) {
      g.callouts.push({ title: String(title || ""), sub: String(sub || ""), color: badgeColor || theme.accent2, life: 1.35, max: 1.35 });
      if (g.callouts.length > 3) g.callouts.shift();
    };
    g.tween = function (obj, prop, to, dur, ease) { g.tweens.push({ obj: obj, prop: prop, from: obj[prop], to: to, t: 0, dur: dur || 0.4, ease: ease || function (t) { return t * t * (3 - 2 * t); } }); };
    g.flashScreen = function (c) { g.flash = 1; g.flashColor = c || "#fff"; };
    g.addScore = function (n, x, y) { g.score += Math.round(n); if (g.score > g.best) { g.best = g.score; } if (x !== undefined) g.floatText("+" + Math.round(n), x, y); };
    g.hit = function (a, b) { return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y; };
    g.circleHit = function (a, b) { var dx = a.x - b.x, dy = a.y - b.y, r = (a.r || 0) + (b.r || 0); return dx * dx + dy * dy < r * r; };
    g.dist = function (a, b) { return Math.hypot(a.x - b.x, a.y - b.y); };

    // ---- basic drawing helpers ----
    g.text = function (s, x, y, o) {
      o = o || {}; ctx.save(); ctx.font = (o.weight || "800") + " " + (o.size || 24) + "px system-ui,-apple-system,Segoe UI,sans-serif"; ctx.textAlign = o.align || "center"; ctx.textBaseline = o.base || "middle";
      if (o.glow !== false && theme.glow) { ctx.shadowColor = o.color || theme.text; ctx.shadowBlur = o.glowSize || 8; }
      if (o.stroke) { ctx.lineWidth = o.stroke; ctx.strokeStyle = o.strokeColor || "rgba(10,20,36,.65)"; ctx.lineJoin = "round"; ctx.strokeText(String(s), x, y); }
      ctx.fillStyle = o.color || theme.text; ctx.globalAlpha = o.alpha === undefined ? 1 : o.alpha; ctx.fillText(String(s), x, y); ctx.restore();
    };
    g.rect = function (x, y, w, h, color, o) {
      o = o || {}; var col = (typeof color === "string" && color.trim()) ? color : (theme.accent || "#38bdf8");
      if (!isFinite(x) || !isFinite(y) || !isFinite(w) || !isFinite(h)) return;
      ctx.save(); if (theme.glow && o.glow !== false) { ctx.shadowColor = o.glowColor || col; ctx.shadowBlur = o.glowSize || theme.glow * 0.7; }
      var gr = null; if (o.gradient !== false && h > 0) { gr = ctx.createLinearGradient(x, y, x, y + h); gr.addColorStop(0, o.top || shade(col, 28)); gr.addColorStop(1, col); }
      ctx.fillStyle = gr || col; var r = o.radius === undefined ? Math.min(8, w / 3, h / 3) : o.radius;
      ctx.beginPath(); if (ctx.roundRect && r > 0) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h); ctx.fill(); ctx.restore();
    };
    g.circle = function (x, y, r, color, o) {
      o = o || {}; var col = (typeof color === "string" && color.trim()) ? color : (theme.accent || "#38bdf8");
      var rr = Math.max(0.5, Number(r) || 0.5);
      if (!isFinite(x) || !isFinite(y)) return;
      ctx.save(); if (theme.glow && o.glow !== false) { ctx.shadowColor = o.glowColor || col; ctx.shadowBlur = o.glowSize || theme.glow; }
      var gr = ctx.createRadialGradient(x - rr * 0.35, y - rr * 0.35, rr * 0.1, x, y, rr); gr.addColorStop(0, shade(col, 45)); gr.addColorStop(1, col);
      ctx.fillStyle = o.flat ? col : gr; ctx.beginPath(); ctx.arc(x, y, rr, 0, TAU); ctx.fill(); ctx.restore();
    };
    g.line = function (x1, y1, x2, y2, color, w) { ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = w || 2; ctx.lineCap = "round"; if (theme.glow) { ctx.shadowColor = color; ctx.shadowBlur = theme.glow * 0.6; } ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); ctx.restore(); };
    g.emoji = function (e, x, y, size, rot) { ctx.save(); ctx.translate(x, y); if (rot) ctx.rotate(rot); ctx.font = (size || 32) + "px 'Apple Color Emoji','Segoe UI Emoji',sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(e, 0, 0); ctx.restore(); };
    g.bar = function (x, y, w, h, frac, color, label) {
      if (label) g.text(String(label), x, y - 9, { size: 10.5, align: "left", weight: 800, color: color || "#e2e8f0", stroke: 3, glow: false });
      g.rect(x, y, w, h, "rgba(16,40,60,.52)", { glow: false, gradient: false, radius: h / 2 });
      if (frac > 0.01) g.rect(x, y, w * clamp(frac, 0, 1), h, color || theme.good, { radius: h / 2, glow: false });
    };
    g.badge = function (x, y, label, value, color) {
      var w = Math.max(122, String(value || "").length * 11 + 36), h = 46;
      ctx.save();
      ctx.fillStyle = "rgba(12,24,42,.74)"; ctx.strokeStyle = "rgba(255,255,255,.16)"; ctx.lineWidth = 1.2;
      ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, 11); else ctx.rect(x, y, w, h); ctx.fill(); ctx.stroke();
      ctx.restore();
      g.text(String(label || "").toUpperCase(), x + 12, y + 13, { size: 10, align: "left", weight: 700, color: "rgba(203,213,225,.85)", glow: false });
      g.text(String(value || ""), x + 12, y + 31, { size: 17, align: "left", weight: 800, color: color || theme.accent, glow: false });
    };
    function shade(hex, amt) {
      if (typeof hex !== "string" || !hex.trim()) return "#38bdf8";
      var m = /^#([0-9a-f]{6})$/i.exec(hex.trim()); if (!m) { var s3 = /^#([0-9a-f]{3})$/i.exec(hex.trim()); if (!s3) return hex.trim(); m = [0, s3[1].split("").map(function (c) { return c + c; }).join("")]; }
      var n = parseInt(m[1], 16), r = clamp((n >> 16) + amt, 0, 255), gg = clamp(((n >> 8) & 255) + amt, 0, 255), b = clamp((n & 255) + amt, 0, 255);
      return "rgb(" + r + "," + gg + "," + b + ")";
    }
    g.shade = shade;

    // ---- 2.5D / pseudo-3D projection, environments & trails ----
    // World space: wx = lateral (-1..1+ road/slope units), wz = depth ahead (0.1..maxZ), wy = height above ground (0+)
    g.project = function (wx, wz, wy, o) {
      o = o || {};
      var hz = o.horizon !== undefined ? o.horizon : g.h * 0.30;
      var fov = o.fov || g.w * 0.92;
      var camH = o.camH || 1.35;
      var camX = o.camX || 0;
      var curve = o.curve || 0;
      var z = wz;
      if (z <= 0.08) return { x: g.w / 2, y: g.h + 200, scale: 0, visible: false };
      var inv = 1 / z;
      var sx = g.w * 0.5 + ((wx - camX) + curve * z * z * 0.04) * fov * inv;
      var sy = hz + (camH - (wy || 0)) * (g.h - hz) * 0.52 * inv;
      var sb = (o.scaleBase && o.scaleBase > 0 && o.scaleBase <= 20) ? o.scaleBase : 2.1;
      var sc = clamp(inv * sb, 0.03, 5.5);
      return { x: sx, y: sy, scale: sc, visible: sy >= hz - 140 && sy <= g.h + 220 };
    };

    // Multi-layered sunlit sky, sun halo, drifting clouds & 3 parallax alpine mountain ranges
    g.drawSkyAndMountains = function (horizonY, o) {
      o = o || {};
      var hz = horizonY !== undefined ? horizonY : g.h * 0.30;
      var pan = o.pan || 0;
      var sky = ctx.createLinearGradient(0, 0, 0, hz + 20);
      sky.addColorStop(0, o.skyTop || theme.bg[0] || "#1a72bd");
      sky.addColorStop(1, o.skyBottom || theme.bg[1] || "#d7eeff");
      ctx.fillStyle = sky; ctx.fillRect(0, 0, g.w, hz + 20);

      // Sun or moon with atmospheric bloom
      var sunX = g.w * (o.sunX !== undefined ? o.sunX : 0.76), sunY = hz * (o.sunY !== undefined ? o.sunY : 0.34);
      var sunR = Math.min(g.w, g.h) * 0.065;
      var halo = ctx.createRadialGradient(sunX, sunY, sunR * 0.2, sunX, sunY, sunR * 3.8);
      halo.addColorStop(0, "rgba(255,250,220,.95)"); halo.addColorStop(0.35, "rgba(255,235,175,.38)"); halo.addColorStop(1, "rgba(255,235,175,0)");
      ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(sunX, sunY, sunR * 3.8, 0, TAU); ctx.fill();
      ctx.fillStyle = o.sunColor || "#fffbeb"; ctx.beginPath(); ctx.arc(sunX, sunY, sunR, 0, TAU); ctx.fill();

      // Soft drifting clouds
      ctx.save(); ctx.fillStyle = "rgba(255,255,255,.78)";
      for (var c = 0; c < 5; c++) {
        var cx = ((c * 190 + g.t * (8 + c * 2) - pan * 14) % (g.w + 180) + g.w + 180) % (g.w + 180) - 90;
        var cy = hz * (0.18 + (c % 3) * 0.19);
        var cr = 18 + (c % 3) * 8;
        ctx.beginPath(); ctx.arc(cx, cy, cr, 0, TAU); ctx.arc(cx + cr * 0.85, cy - cr * 0.2, cr * 0.78, 0, TAU); ctx.arc(cx + cr * 1.55, cy + cr * 0.05, cr * 0.62, 0, TAU); ctx.fill();
      }
      ctx.restore();

      // 3 parallax mountain ranges with snow caps & sunlit ridges
      var layers = [
        { col: o.mtnFar || "#6ca3d4", snow: "#eef7ff", amp: hz * 0.56, freq: 0.0085, spd: 12, base: hz + 6 },
        { col: o.mtnMid || "#4479ad", snow: "#f4faff", amp: hz * 0.44, freq: 0.013, spd: 26, base: hz + 10 },
        { col: o.mtnNear || "#264e78", snow: "#ffffff", amp: hz * 0.28, freq: 0.019, spd: 46, base: hz + 14 }
      ];
      for (var li = 0; li < layers.length; li++) {
        var L = layers[li], step = 28;
        ctx.beginPath(); ctx.moveTo(-10, L.base);
        for (var x = -10; x <= g.w + step; x += step) {
          var n = Math.sin((x + pan * L.spd) * L.freq + li * 2.1) * 0.55 + Math.cos((x + pan * L.spd) * L.freq * 2.3 + li) * 0.45;
          var py = L.base - Math.abs(n) * L.amp - 12;
          ctx.lineTo(x, py);
        }
        ctx.lineTo(g.w + step, L.base); ctx.closePath();
        ctx.fillStyle = L.col; ctx.fill();

        // Snow caps on upper peaks
        if (o.snowCaps !== false) {
          ctx.save(); ctx.clip();
          var sg = ctx.createLinearGradient(0, L.base - L.amp - 14, 0, L.base - L.amp * 0.35);
          sg.addColorStop(0, L.snow); sg.addColorStop(0.65, "rgba(255,255,255,.78)"); sg.addColorStop(1, "rgba(255,255,255,0)");
          ctx.fillStyle = sg; ctx.fillRect(0, 0, g.w, L.base);
          ctx.restore();
        }
      }
    };

    // 3D receding snow/road/grass slope with perspective corduroy stripes & sparkle glints
    g.drawSlope = function (horizonY, scroll, o) {
      o = o || {};
      var hz = horizonY !== undefined ? horizonY : g.h * 0.30;
      var sc = scroll || 0;
      var gr = ctx.createLinearGradient(0, hz, 0, g.h);
      gr.addColorStop(0, o.top || "#dbeeff");
      gr.addColorStop(0.22, o.mid || "#f3f9ff");
      gr.addColorStop(1, o.bottom || "#ffffff");
      ctx.fillStyle = gr; ctx.fillRect(0, hz, g.w, g.h - hz);

      // Perspective horizontal snow/ground bands moving toward camera
      var bands = 14, i;
      for (i = 0; i < bands; i++) {
        var frac = ((i + (sc % 1)) / bands);
        var t1 = frac * frac, t2 = Math.min(1, ((i + 0.5 + (sc % 1)) / bands)); t2 = t2 * t2;
        var y1 = hz + t1 * (g.h - hz), y2 = hz + t2 * (g.h - hz);
        ctx.fillStyle = o.stripe || "rgba(180,214,242,.22)";
        ctx.fillRect(0, y1, g.w, Math.max(1, y2 - y1));
      }

      // Subtle groomed perspective lane lines converging to vanishing point
      var vx = g.w * 0.5 + (o.curve || 0) * 60;
      ctx.save(); ctx.strokeStyle = o.lineColor || "rgba(148,194,232,.32)"; ctx.lineWidth = 1.5;
      for (var k = -3; k <= 3; k++) {
        ctx.beginPath(); ctx.moveTo(vx + k * 8, hz); ctx.lineTo(g.w * 0.5 + k * g.w * 0.28 - (o.camX || 0) * g.w * 0.18, g.h); ctx.stroke();
      }
      ctx.restore();

      // Horizon atmospheric haze seam
      var fog = ctx.createLinearGradient(0, hz - 12, 0, hz + 28);
      fog.addColorStop(0, "rgba(225,243,255,0)"); fog.addColorStop(0.45, o.fog || "rgba(225,243,255,.72)"); fog.addColorStop(1, "rgba(225,243,255,0)");
      ctx.fillStyle = fog; ctx.fillRect(0, hz - 12, g.w, 40);
    };

    // Smooth tapering ribbon trail (carved ski tracks, skid marks, jet streams)
    g.trail = function (pts, color, width, alpha) {
      if (!pts || pts.length < 2) return;
      ctx.save(); ctx.lineCap = "round"; ctx.lineJoin = "round";
      for (var i = 1; i < pts.length; i++) {
        var a = pts[i - 1], b = pts[i], f = i / pts.length;
        ctx.globalAlpha = (alpha === undefined ? 0.55 : alpha) * f;
        ctx.strokeStyle = color || "rgba(120,168,210,.55)";
        ctx.lineWidth = Math.max(1, (width || 6) * f);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
      ctx.restore();
    };

    // Radial arcade speed lines around edges during boosts / high speed
    g.speedLines = function (intensity, color) {
      var k = clamp(intensity || 0, 0, 1); if (k <= 0.02) return;
      ctx.save(); ctx.strokeStyle = color || "#ffffff"; ctx.lineCap = "round";
      var cx = g.w * 0.5, cy = g.h * 0.42, count = Math.floor(14 + k * 18);
      for (var i = 0; i < count; i++) {
        var ang = (i / count) * TAU + Math.sin(g.t * 14 + i) * 0.04;
        var r1 = Math.min(g.w, g.h) * (0.36 + ((i * 37 + g.frame * 7) % 100) * 0.0025);
        var r2 = r1 + 36 + k * 75;
        ctx.globalAlpha = (0.14 + (i % 3) * 0.08) * k;
        ctx.lineWidth = 1.5 + k * 2;
        ctx.beginPath(); ctx.moveTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1); ctx.lineTo(cx + Math.cos(ang) * r2, cy + Math.sin(ang) * r2); ctx.stroke();
      }
      ctx.restore();
    };

    // Atmospheric weather layer ("snow" | "rain" | "embers" | "stars") with zero per-frame allocations
    var wDrops = []; for (var wi = 0; wi < 75; wi++) wDrops.push({ x: Math.random(), y: Math.random(), z: 0.35 + Math.random() * 0.9, ph: Math.random() * TAU });
    g.weather = function (kind, intensity) {
      var k = clamp(intensity === undefined ? 0.7 : intensity, 0, 1); if (k <= 0.02) return;
      var count = Math.floor(wDrops.length * k), i, d, px, py;
      ctx.save();
      for (i = 0; i < count; i++) {
        d = wDrops[i];
        if (kind === "rain") {
          px = ((d.x * g.w - g.t * 140 * d.z) % g.w + g.w) % g.w;
          py = ((d.y * g.h + g.t * 520 * d.z) % g.h + g.h) % g.h;
          ctx.strokeStyle = "rgba(186,230,253," + (0.28 * d.z) + ")"; ctx.lineWidth = 1.2;
          ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px - 6, py + 18 * d.z); ctx.stroke();
        } else if (kind === "embers") {
          px = ((d.x * g.w + Math.sin(g.t * 2 + d.ph) * 28) % g.w + g.w) % g.w;
          py = ((d.y * g.h - g.t * 75 * d.z) % g.h + g.h) % g.h;
          ctx.fillStyle = "rgba(251,146,60," + (0.45 + 0.35 * Math.sin(g.t * 5 + d.ph)) + ")";
          ctx.beginPath(); ctx.arc(px, py, 1.5 + d.z * 2, 0, TAU); ctx.fill();
        } else {
          px = ((d.x * g.w + Math.sin(g.t * 1.4 + d.ph) * 26 - g.t * 36 * d.z) % g.w + g.w) % g.w;
          py = ((d.y * g.h + g.t * 95 * d.z) % g.h + g.h) % g.h;
          ctx.fillStyle = "rgba(255,255,255," + (0.35 + 0.45 * d.z) + ")";
          ctx.beginPath(); ctx.arc(px, py, 1.2 + d.z * 2.2, 0, TAU); ctx.fill();
        }
      }
      ctx.restore();
    };

    // ---- procedural 3D-shaded art painters (g.art.*) ----
    g.art = {
      shadow: function (x, y, rx, ry, alpha) {
        ctx.save(); ctx.fillStyle = "rgba(16,40,60," + (alpha === undefined ? 0.24 : alpha) + ")";
        ctx.beginPath(); ctx.ellipse(x, y, Math.max(1, rx), Math.max(1, ry), 0, 0, TAU); ctx.fill(); ctx.restore();
      },
      pine: function (x, y, sc, o) {
        o = o || {}; var s = sc || 1;
        ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
        g.art.shadow(6, 2, 24, 7, 0.22);
        // Trunk
        ctx.fillStyle = "#5c3a21"; ctx.fillRect(-5, -18, 10, 20);
        // 3 shaded evergreen tiers with snow highlights
        var tiers = [{ y: -14, w: 32, h: 30 }, { y: -34, w: 25, h: 28 }, { y: -52, w: 17, h: 24 }];
        for (var i = 0; i < tiers.length; i++) {
          var T = tiers[i];
          ctx.fillStyle = o.dark || "#144937";
          ctx.beginPath(); ctx.moveTo(0, T.y - T.h); ctx.lineTo(-T.w, T.y); ctx.lineTo(0, T.y + 4); ctx.closePath(); ctx.fill();
          ctx.fillStyle = o.light || "#1e6e52";
          ctx.beginPath(); ctx.moveTo(0, T.y - T.h); ctx.lineTo(T.w, T.y); ctx.lineTo(0, T.y + 4); ctx.closePath(); ctx.fill();
          if (o.snow !== false) {
            ctx.fillStyle = "#f4faff";
            ctx.beginPath(); ctx.moveTo(0, T.y - T.h); ctx.lineTo(T.w * 0.56, T.y - T.h * 0.42); ctx.lineTo(0, T.y - T.h * 0.55); ctx.lineTo(-T.w * 0.44, T.y - T.h * 0.48); ctx.closePath(); ctx.fill();
          }
        }
        ctx.restore();
      },
      rock: function (x, y, sc, o) {
        o = o || {}; var s = sc || 1;
        ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
        g.art.shadow(4, 3, 28, 8, 0.25);
        ctx.fillStyle = "#4b5e73";
        ctx.beginPath(); ctx.moveTo(-28, 2); ctx.lineTo(-18, -22); ctx.lineTo(4, -30); ctx.lineTo(26, -12); ctx.lineTo(28, 4); ctx.closePath(); ctx.fill();
        ctx.fillStyle = "#7a90a6";
        ctx.beginPath(); ctx.moveTo(-18, -22); ctx.lineTo(4, -30); ctx.lineTo(14, -8); ctx.lineTo(-8, -6); ctx.closePath(); ctx.fill();
        if (o.snow !== false) {
          ctx.fillStyle = "#f2f8ff";
          ctx.beginPath(); ctx.moveTo(-15, -21); ctx.lineTo(4, -30); ctx.lineTo(18, -17); ctx.lineTo(2, -14); ctx.closePath(); ctx.fill();
        }
        ctx.restore();
      },
      ramp: function (x, y, sc, o) {
        o = o || {}; var s = sc || 1;
        ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
        g.art.shadow(0, 6, 36, 9, 0.22);
        // Wooden/steel side struts
        ctx.fillStyle = "#2b4257"; ctx.fillRect(-30, -14, 6, 16); ctx.fillRect(24, -14, 6, 16);
        // Snowy kicker surface
        var rg = ctx.createLinearGradient(0, -24, 0, 6);
        rg.addColorStop(0, "#ffffff"); rg.addColorStop(1, "#bfe0ff");
        ctx.fillStyle = rg;
        ctx.beginPath(); ctx.moveTo(-34, 6); ctx.lineTo(-26, -22); ctx.lineTo(26, -22); ctx.lineTo(34, 6); ctx.closePath(); ctx.fill();
        // Signal red/gold lip chevrons
        ctx.fillStyle = o.color || "#ff4a24";
        ctx.fillRect(-26, -24, 52, 6);
        ctx.fillStyle = "#ffd23f";
        for (var i = -18; i <= 14; i += 14) ctx.fillRect(i, -24, 6, 6);
        // Upward launch arrow painted on ramp
        ctx.fillStyle = "rgba(255,74,36,.75)";
        ctx.beginPath(); ctx.moveTo(0, -14); ctx.lineTo(9, -3); ctx.lineTo(3, -3); ctx.lineTo(3, 3); ctx.lineTo(-3, 3); ctx.lineTo(-3, -3); ctx.lineTo(-9, -3); ctx.closePath(); ctx.fill();
        ctx.restore();
      },
      gate: function (x, y, sc, o) {
        o = o || {}; var s = sc || 1, gap = (o.gap || 46), col = o.color || "#ff4a24";
        ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
        var wave = Math.sin(g.t * 8 + x * 0.05) * 4;
        // Twin poles + flags
        [-gap, gap].forEach(function (px, idx) {
          g.art.shadow(px, 2, 7, 3, 0.22);
          ctx.fillStyle = col; ctx.fillRect(px - 2.5, -52, 5, 54);
          ctx.fillStyle = "#ffffff"; ctx.fillRect(px - 2.5, -36, 5, 8);
          ctx.fillStyle = col;
          ctx.beginPath(); ctx.moveTo(px + (idx === 0 ? 2 : -2), -52);
          ctx.lineTo(px + (idx === 0 ? 22 : -22), -46 + wave);
          ctx.lineTo(px + (idx === 0 ? 2 : -2), -38); ctx.closePath(); ctx.fill();
        });
        // Glowing pass line on snow
        ctx.strokeStyle = o.passed ? "rgba(47,214,123,.75)" : "rgba(255,210,63,.55)"; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(-gap, 0); ctx.lineTo(gap, 0); ctx.stroke();
        ctx.restore();
      },
      rail: function (x, y, sc, o) {
        o = o || {}; var s = sc || 1, len = o.len || 56;
        ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
        g.art.shadow(0, 4, 16, 18, 0.2);
        ctx.fillStyle = "#334155"; ctx.fillRect(-3, -16, 6, 18); ctx.fillRect(-3, -len + 4, 6, 16);
        var mg = ctx.createLinearGradient(-5, 0, 5, 0);
        mg.addColorStop(0, "#fbbf24"); mg.addColorStop(0.5, "#fef08a"); mg.addColorStop(1, "#d97706");
        ctx.fillStyle = mg; ctx.fillRect(-4, -len, 8, len - 8);
        ctx.restore();
      },
      coin: function (x, y, sc, spin) {
        var s = sc || 1, w = Math.max(0.22, Math.abs(Math.cos(spin !== undefined ? spin : g.t * 4.5)));
        ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
        g.art.shadow(0, 16, 12 * w, 4, 0.22);
        ctx.save(); ctx.scale(w, 1);
        var cg = ctx.createRadialGradient(-4, -4, 2, 0, 0, 14);
        cg.addColorStop(0, "#fff8c5"); cg.addColorStop(0.5, "#ffd23f"); cg.addColorStop(1, "#c88600");
        ctx.fillStyle = cg; ctx.beginPath(); ctx.arc(0, 0, 13, 0, TAU); ctx.fill();
        ctx.strokeStyle = "#fff3b0"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 9, 0, TAU); ctx.stroke();
        ctx.restore(); ctx.restore();
      },
      skier: function (x, y, sc, st) {
        st = st || {}; var s = sc || 1;
        var lean = clamp(st.lean || 0, -1, 1);
        var air = Math.max(0, st.air || 0);
        var spin = st.spin || 0;
        var tuck = st.tuck ? 0.86 : 1;
        var jacket = st.jacket || "#ff4a24";
        var pants = st.pants || "#10283c";
        var skiCol = st.skiColor || "#ffd23f";

        // Ground shadow stays on slope beneath airborne skier
        var shScale = clamp(1 - air / 180, 0.32, 1);
        g.art.shadow(x + lean * 8, y + 6, 22 * s * shScale, 7 * s * shScale, 0.28 * shScale);

        ctx.save();
        ctx.translate(x, y - air);
        ctx.scale(s, s * tuck);
        ctx.rotate(lean * 0.34 + spin);

        // Snowboard or twin skis angled into the carve
        ctx.save(); ctx.fillStyle = skiCol; ctx.strokeStyle = "#10283c"; ctx.lineWidth = 1.5;
        if (st.board || st.mode === "snowboard") {
          ctx.save(); ctx.translate(0, 4); ctx.rotate(lean * 0.28 + 0.22);
          ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-22, -7, 44, 14, 7) : ctx.rect(-22, -7, 44, 14);
          ctx.fill(); ctx.stroke();
          ctx.fillStyle = "rgba(255,255,255,.45)"; ctx.fillRect(-10, -5, 20, 4);
          ctx.restore();
        } else {
          [-8, 8].forEach(function (sx) {
            ctx.save(); ctx.translate(sx, 2); ctx.rotate(lean * 0.22);
            ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-3.5, -18, 7, 34, 3) : ctx.rect(-3.5, -18, 7, 34);
            ctx.fill(); ctx.stroke(); ctx.restore();
          });
        }
        ctx.restore();

        // Ski poles (skiers only)
        if (!(st.board || st.mode === "snowboard")) {
          ctx.strokeStyle = "#e2e8f0"; ctx.lineWidth = 2; ctx.lineCap = "round";
          ctx.beginPath(); ctx.moveTo(-13, -18); ctx.lineTo(-22 - lean * 4, 2); ctx.moveTo(13, -18); ctx.lineTo(22 - lean * 4, 2); ctx.stroke();
        }

        // Legs / ski pants
        ctx.fillStyle = pants;
        ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-11, -18, 9, 18, 4) : ctx.rect(-11, -18, 9, 18); ctx.fill();
        ctx.beginPath(); ctx.roundRect ? ctx.roundRect(2, -18, 9, 18, 4) : ctx.rect(2, -18, 9, 18); ctx.fill();

        // Jacket torso with highlight stripe
        var jg = ctx.createLinearGradient(-14, -40, 14, -14);
        jg.addColorStop(0, shade(jacket, 34)); jg.addColorStop(1, jacket);
        ctx.fillStyle = jg;
        ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-14, -39, 28, 25, 8) : ctx.rect(-14, -39, 28, 25); ctx.fill();
        ctx.fillStyle = "#ffffff"; ctx.fillRect(-13, -29, 26, 4);

        // Flowing animated scarf
        var sw = Math.sin(g.t * 14) * 5;
        ctx.strokeStyle = st.scarf || "#ffd23f"; ctx.lineWidth = 4.5; ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(4, -37); ctx.quadraticCurveTo(16 - lean * 12, -39 + sw, 26 - lean * 16, -32 - sw); ctx.stroke();

        // Helmet & reflective goggles
        ctx.fillStyle = st.helmet || "#ffffff";
        ctx.beginPath(); ctx.arc(0, -47, 11, 0, TAU); ctx.fill();
        ctx.fillStyle = "#0ea5e9";
        ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-8 + lean * 2, -50, 16, 6, 3) : ctx.rect(-8 + lean * 2, -50, 16, 6); ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,.65)"; ctx.fillRect(-5 + lean * 2, -49, 6, 2);

        // Grab highlight if performing mid-air grab
        if (st.grab && air > 8) {
          ctx.strokeStyle = "#ffd23f"; ctx.lineWidth = 2.5;
          ctx.beginPath(); ctx.arc(0, -18, 24, 0, TAU); ctx.stroke();
        }
        ctx.restore();
      },
      racer: function (x, y, sc, st) {
        st = st || {}; var s = sc || 1, lean = clamp(st.lean || 0, -1, 1), col = st.color || theme.accent;
        ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.rotate(lean * 0.14);
        g.art.shadow(0, 6, 26, 9, 0.32);
        // Wheels
        ctx.fillStyle = "#0f172a";
        ctx.fillRect(-25, -12, 8, 16); ctx.fillRect(17, -12, 8, 16);
        ctx.fillRect(-24, -34, 7, 13); ctx.fillRect(17, -34, 7, 13);
        // Body
        var bg = ctx.createLinearGradient(0, -42, 0, 8);
        bg.addColorStop(0, shade(col, 40)); bg.addColorStop(1, col);
        ctx.fillStyle = bg;
        ctx.beginPath(); ctx.moveTo(-16, -40); ctx.lineTo(16, -40); ctx.lineTo(22, -6); ctx.lineTo(20, 6); ctx.lineTo(-20, 6); ctx.lineTo(-22, -6); ctx.closePath(); ctx.fill();
        // Windshield & glowing taillights
        ctx.fillStyle = "#bae6fd"; ctx.beginPath(); ctx.moveTo(-12, -28); ctx.lineTo(12, -28); ctx.lineTo(15, -15); ctx.lineTo(-15, -15); ctx.closePath(); ctx.fill();
        ctx.fillStyle = "#ff2e63"; ctx.fillRect(-18, 1, 10, 4); ctx.fillRect(8, 1, 10, 4);
        ctx.restore();
      },
      ship: function (x, y, sc, st) {
        st = st || {}; var s = sc || 1, lean = clamp(st.lean || 0, -1, 1), col = st.color || theme.accent;
        ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.rotate(lean * 0.25);
        // Thruster flame
        var fl = 14 + Math.sin(g.t * 40) * 5;
        ctx.fillStyle = "#fb923c"; ctx.beginPath(); ctx.moveTo(-6, 14); ctx.lineTo(6, 14); ctx.lineTo(0, 14 + fl); ctx.closePath(); ctx.fill();
        // Wings + fuselage
        ctx.fillStyle = shade(col, -25); ctx.beginPath(); ctx.moveTo(0, -24); ctx.lineTo(-26, 14); ctx.lineTo(0, 6); ctx.lineTo(26, 14); ctx.closePath(); ctx.fill();
        ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, -28); ctx.lineTo(-10, 14); ctx.lineTo(10, 14); ctx.closePath(); ctx.fill();
        ctx.fillStyle = "#e0f2fe"; ctx.beginPath(); ctx.ellipse(0, -6, 4.5, 9, 0, 0, TAU); ctx.fill();
        ctx.restore();
      },
      powerup: function (x, y, sc, kind) {
        var s = sc || 1, bob = Math.sin(g.t * 5 + x * 0.05) * 4 * s;
        var map = { boost: { col: "#38bdf8", ic: "⚡" }, magnet: { col: "#fbbf24", ic: "🧲" }, shield: { col: "#34d399", ic: "🛡️" }, multi: { col: "#f472b6", ic: "2×" } };
        var cfg = map[kind] || map.boost;
        ctx.save(); ctx.translate(x, y - 16 * s + bob); ctx.scale(s, s);
        g.art.shadow(0, 18 - bob / Math.max(0.2, s), 14, 5, 0.24);
        var halo = ctx.createRadialGradient(0, 0, 4, 0, 0, 26);
        halo.addColorStop(0, cfg.col); halo.addColorStop(1, "rgba(0,0,0,0)");
        ctx.globalAlpha = 0.55; ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(0, 0, 26, 0, TAU); ctx.fill();
        ctx.globalAlpha = 1; ctx.fillStyle = cfg.col; ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(0, 0, 15, 0, TAU); ctx.fill(); ctx.stroke();
        ctx.fillStyle = "#0f172a"; ctx.font = "800 13px system-ui,sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText(cfg.ic, 0, 1);
        ctx.restore();
      }
    };

    // ---- background: gradient sky, twinkling stars, drifting parallax shapes, vignette ----
    var stars = [], i0; for (i0 = 0; i0 < 70; i0++) stars.push({ x: Math.random() * W, y: Math.random() * H, z: 0.2 + Math.random() * 0.8, tw: Math.random() * TAU });
    var blobs = []; for (i0 = 0; i0 < 6; i0++) blobs.push({ x: Math.random() * W, y: Math.random() * H, r: 60 + Math.random() * 120, z: 0.1 + Math.random() * 0.25 });
    g.scroll = 0;
    g.drawBackground = function () {
      var gr = ctx.createLinearGradient(0, 0, 0, g.h); gr.addColorStop(0, theme.bg[0]); gr.addColorStop(1, theme.bg[1]); ctx.fillStyle = gr; ctx.fillRect(0, 0, g.w, g.h);
      ctx.save(); var i;
      for (i = 0; i < blobs.length; i++) { var b = blobs[i], bx = ((b.x - g.scroll * b.z * 0.3) % (g.w + 300) + g.w + 300) % (g.w + 300) - 150; var bg = ctx.createRadialGradient(bx, b.y, 0, bx, b.y, b.r); bg.addColorStop(0, theme.accent2); bg.addColorStop(1, "rgba(0,0,0,0)"); ctx.globalAlpha = 0.14; ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(bx, b.y, b.r, 0, TAU); ctx.fill(); }
      if (theme.stars) for (i = 0; i < stars.length; i++) { var s = stars[i], sy = ((s.y + g.scroll * s.z * 0.4) % g.h + g.h) % g.h; ctx.globalAlpha = 0.25 + 0.5 * Math.abs(Math.sin(g.t * 1.5 + s.tw)) * s.z; ctx.fillStyle = "#fff"; ctx.fillRect(s.x % g.w, sy, 1 + s.z * 1.6, 1 + s.z * 1.6); }
      ctx.restore();
    };
    function vignette() { var v = ctx.createRadialGradient(g.w / 2, g.h / 2, Math.min(g.w, g.h) * 0.38, g.w / 2, g.h / 2, Math.max(g.w, g.h) * 0.82); v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(0,0,0,.32)"); ctx.fillStyle = v; ctx.fillRect(0, 0, g.w, g.h); }

    // ---- HUD, menu, game over, pause ----
    g.hud = function () {
      g.text(String(g.score), g.w / 2, 38, { size: 36, stroke: 5 });
      g.text("BEST " + g.best, g.w - 14, 18, { size: 13, align: "right", color: theme.accent2 || theme.accent, weight: 800, stroke: 3 });
      if (g.combo > 1) g.text("COMBO x" + g.combo, g.w / 2, 70, { size: 16, color: "#ffd23f", stroke: 4 });
      if (opts.lives !== false && g.lives !== null) { var i; for (i = 0; i < g.lives; i++) g.emoji("❤️", 22 + i * 26, 22, 20); }
    };
    function overlay(title, sub, sub2, stats) {
      ctx.fillStyle = "rgba(8,18,32,.52)"; ctx.fillRect(0, 0, g.w, g.h);
      var cw = Math.min(g.w - 32, 380), ch = stats && stats.length ? 260 + stats.length * 24 : 210;
      var cx = (g.w - cw) / 2, cy = (g.h - ch) / 2 - 12;
      ctx.save();
      ctx.fillStyle = "rgba(12,24,42,.82)"; ctx.strokeStyle = "rgba(255,255,255,.18)"; ctx.lineWidth = 1.5;
      ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(cx, cy, cw, ch, 18); else ctx.rect(cx, cy, cw, ch); ctx.fill(); ctx.stroke();
      ctx.fillStyle = theme.accent;
      ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(cx, cy, cw, 6, [18, 18, 0, 0]); else ctx.rect(cx, cy, cw, 6); ctx.fill();
      ctx.restore();

      var pulse = 1 + Math.sin(g.t * 3.2) * 0.025;
      ctx.save(); ctx.translate(g.w / 2, cy + 56); ctx.scale(pulse, pulse);
      g.text(title, 0, 0, { size: Math.min(44, (cw - 28) / Math.max(4, title.length * 0.56)), color: theme.accent, stroke: 5, glowSize: 16 });
      ctx.restore();
      if (sub) g.text(sub, g.w / 2, cy + 104, { size: 16, weight: 700, color: "#ffffff", stroke: 2 });
      if (sub2) g.text(sub2, g.w / 2, cy + 132, { size: 14, weight: 700, color: theme.accent2 || "#ffd23f" });
      if (stats && stats.length) {
        for (var i = 0; i < stats.length; i++) {
          var sy = cy + 162 + i * 24;
          g.text(String(stats[i].label || ""), cx + 24, sy, { size: 13, align: "left", weight: 700, color: "rgba(255,255,255,.72)", glow: false });
          g.text(String(stats[i].value || ""), cx + cw - 24, sy, { size: 14, align: "right", weight: 800, color: "#ffffff", glow: false });
        }
      }
      var btnY = cy + ch - 34;
      g.rect(g.w / 2 - 115, btnY - 20, 230, 40, theme.accent, { radius: 12, glow: false });
      g.text(touch ? "TAP TO PLAY" : "PRESS SPACE OR CLICK", g.w / 2, btnY, { size: 14, weight: 800, color: "#ffffff", glow: false, alpha: 0.85 + 0.15 * Math.sin(g.t * 5) });
    }

    // ---- lifecycle ----
    g.start = function () {
      if (g.state === "play") return;
      g.score = 0; g.combo = 0; g.distance = 0; g.stats = null; g.won = false;
      g.lives = opts.lives === false ? null : (opts.startLives || 3);
      g.level = 1; g.t0 = g.t; g.particles.length = 0; g.floaters.length = 0; g.callouts.length = 0; g.tweens.length = 0; g.shakeAmt = 0; g.freezeTimer = 0;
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
      if (g.freezeTimer > 0) { g.freezeTimer = Math.max(0, g.freezeTimer - dt); return; }
      var i, p;
      if (g.state === "play") {
        var sdt = dt * g.timeScale;
        try { if (typeof g.update === "function") g.update(g, sdt); } catch (e) { fatal(e); }
        for (i = g.tweens.length - 1; i >= 0; i--) { var tw = g.tweens[i]; tw.t += sdt; var k = clamp(tw.t / tw.dur, 0, 1); tw.obj[tw.prop] = lerp(tw.from, tw.to, tw.ease(k)); if (k >= 1) g.tweens.splice(i, 1); }
      }
      for (i = g.particles.length - 1; i >= 0; i--) { p = g.particles[i]; p.life -= dt; if (p.life <= 0) { g.particles.splice(i, 1); continue; } p.vy += p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
      for (i = g.floaters.length - 1; i >= 0; i--) { var f = g.floaters[i]; f.life -= dt; f.y -= 36 * dt; if (f.life <= 0) g.floaters.splice(i, 1); }
      for (i = g.callouts.length - 1; i >= 0; i--) { g.callouts[i].life -= dt; if (g.callouts[i].life <= 0) g.callouts.splice(i, 1); }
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
      var i, p, f, c;
      for (i = 0; i < g.particles.length; i++) { p = g.particles[i]; ctx.globalAlpha = clamp(p.life / p.max, 0, 1); ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (0.4 + 0.6 * p.life / p.max), 0, TAU); ctx.fill(); }
      ctx.globalAlpha = 1;
      for (i = 0; i < g.floaters.length; i++) { f = g.floaters[i]; g.text(f.txt, f.x, f.y, { size: 20, color: f.color, alpha: clamp(f.life * 1.6, 0, 1), stroke: 4 }); }
      for (i = 0; i < g.callouts.length; i++) {
        c = g.callouts[i];
        var prog = 1 - c.life / c.max;
        var sc = prog < 0.14 ? lerp(0.55, 1.08, prog / 0.14) : prog < 0.25 ? lerp(1.08, 1, (prog - 0.14) / 0.11) : 1;
        var al = prog > 0.72 ? clamp((1 - prog) / 0.28, 0, 1) : 1;
        var cy = g.h * 0.23 - prog * 26 + i * 38;
        ctx.save(); ctx.translate(g.w / 2, cy); ctx.scale(sc, sc); ctx.globalAlpha = al;
        g.text(c.title, 0, 0, { size: 24, color: c.color, stroke: 5 });
        if (c.sub) g.text(c.sub, 0, 24, { size: 14, color: "#ffffff", stroke: 3 });
        ctx.restore();
      }
      ctx.restore(); ctx.save(); ctx.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
      vignette();
      if (g.state === "play" && opts.hud !== false) g.hud();
      if (g.flash > 0) { ctx.globalAlpha = g.flash * 0.35; ctx.fillStyle = g.flashColor || "#fff"; ctx.fillRect(0, 0, g.w, g.h); ctx.globalAlpha = 1; }
      if (g.state === "menu") overlay(opts.title || "Game", opts.tagline || "", g.best ? "Best: " + g.best : "");
      if (g.state === "over") overlay(g.won ? "YOU WIN!" : "RUN COMPLETE", "Score " + g.score + (g.score >= g.best && g.score > 0 ? "  ·  NEW BEST!" : "  ·  Best " + g.best), g.overMsg, g.stats);
      if (g.state === "paused") { if (broken) { ctx.fillStyle = "rgba(0,0,0,.7)"; ctx.fillRect(0, 0, g.w, g.h); g.text("Something went wrong", g.w / 2, g.h / 2 - 10, { size: 22, color: theme.bad }); g.text(String(broken && broken.message || broken).slice(0, 60), g.w / 2, g.h / 2 + 22, { size: 13, weight: 600 }); } else overlay("PAUSED", "Press P or tap to resume"); }
      if (audio.isMuted()) g.text("🔇", g.w - 20, g.h - 18, { size: 16, glow: false });
      ctx.restore();
    }
    g.go = function () { requestAnimationFrame(frame); };
    g.auto = function () { g.start(); };
    window.__ezerGame = g;
    return g;
  }

  window.Ezer = window.Ezer || {}; window.Ezer.game = function (o) { var g = game(o); g.run = g.go; return g; }; window.Ezer.themes = THEMES;
  window.EzerKit = window.Ezer;
})();
/*EZERKIT:END*/
