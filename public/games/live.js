// Live play for Arcade games. A game loads this file, then:
//   EzerLive.send({x, y, a, vx, vy, body, roof, mode})   every frame (it sends ~10 times a second)
//   EzerLive.draw(g, X, Y, Z, drawCar, W, H)            after drawing the world (draws the other party members)
//   EzerLive.seed()                                      a number every party member shares, or null (use it to build the same world)
// Only party members who are in the same game (the one the party leader picked) ever show up.
(function () {
  if (location.protocol === "file:" || window.EzerLive) return;
  var game = ((location.pathname.match(/\/([a-z0-9-]+)\.html/) || [])[1]) || "";
  if (!game || typeof EventSource === "undefined") return;
  var L = window.EzerLive = { active: false, peers: [], names: [], _seed: null, seed: function () { return L._seed; } };
  var badge = null, lastSend = 0, rx = [];
  function ui() {
    if (!badge) { badge = document.createElement("div"); badge.style.cssText = "position:fixed;left:max(10px,env(safe-area-inset-left));bottom:max(10px,env(safe-area-inset-bottom));z-index:60;background:rgba(8,10,20,.78);color:#fff;border:1px solid rgba(255,255,255,.25);border-radius:999px;padding:6px 12px;font:700 12px system-ui,sans-serif;pointer-events:none;display:none"; document.body.appendChild(badge); }
    if (!L.active) { badge.style.display = "none"; return; }
    var n = L.peers.length; badge.style.display = "block";
    badge.textContent = n ? "🟢 LIVE with " + L.peers.map(function (p) { return "@" + p.n; }).join(", ") : "🟡 Live party: waiting for friends to join…";
  }
  function connect() {
    var es = new EventSource("/api/arcade/live/stream?game=" + encodeURIComponent(game));
    es.addEventListener("hello", function (e) { try { var d = JSON.parse(e.data); L.active = !!d.active; L._seed = d.active ? d.seed : null; L.names = d.members || []; ui(); } catch (_) {} });
    es.addEventListener("peers", function (e) { try { var now = performance.now(); rx = JSON.parse(e.data).map(function (p) { p._at = now - (p.age || 0); return p; }); L.peers = rx; ui(); } catch (_) {} });
    es.onerror = function () { /* the browser reconnects by itself; guests (not signed in) get a 401 and simply stay offline */ };
  }
  connect();
  L.send = function (s) {
    if (!L.active) return; var t = performance.now(); if (t - lastSend < 90) return; lastSend = t;
    s.game = game; try { fetch("/api/arcade/live/pos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(s), keepalive: true }).catch(function () {}); } catch (_) {}
  };
  L.draw = function (g, X, Y, Z, drawCar, W, H) {
    if (!L.active || !rx.length) return;
    var now = performance.now();
    for (var i = 0; i < rx.length; i++) {
      var p = rx[i], dt = Math.min(0.4, (now - p._at) / 1000), x = p.x + (p.vx || 0) * dt, y = p.y + (p.vy || 0) * dt, sx = X(x), sy = Y(y);
      var off = sx < 20 || sx > W - 20 || sy < 20 || sy > H - 20;
      if (!off && drawCar) { g.save(); g.translate(sx, sy); g.rotate(p.a || 0); try { drawCar(g, p, p.body || "#4aa3ff", p.roof || "rgba(0,0,0,.35)", Z, false, 0); } catch (_) {} g.restore(); }
      g.save(); g.font = "800 " + Math.max(11, Z * 1.6) + "px system-ui,sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
      if (!off) { var tx = sx, ty = sy - Z * 3.2; g.lineWidth = 4; g.strokeStyle = "rgba(0,0,0,.75)"; g.strokeText("@" + p.n, tx, ty); g.fillStyle = "#7dffb0"; g.fillText("@" + p.n, tx, ty); }
      else { var cx = W / 2, cy = H / 2, dx = sx - cx, dy = sy - cy, k = Math.min((W / 2 - 46) / Math.abs(dx || 1e-6), (H / 2 - 46) / Math.abs(dy || 1e-6)), ex = cx + dx * k, ey = cy + dy * k, an = Math.atan2(dy, dx);
        g.translate(ex, ey); g.rotate(an); g.fillStyle = "#7dffb0"; g.beginPath(); g.moveTo(16, 0); g.lineTo(-8, -10); g.lineTo(-8, 10); g.closePath(); g.fill(); g.rotate(-an);
        g.lineWidth = 4; g.strokeStyle = "rgba(0,0,0,.75)"; var lab = "@" + p.n + " " + Math.round(Math.hypot(dx, dy) / Z) + "m"; g.strokeText(lab, 0, -20); g.fillStyle = "#7dffb0"; g.fillText(lab, 0, -20); }
      g.restore();
    }
  };
})();
