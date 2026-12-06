/*EZERUI:START*/
/* Ezer UI Kit: charts, tables, modals, toasts, CSV, formatting and confetti for App Builder apps. Self-contained, no network. */
(function () {
  "use strict";
  var W = window, D = document;
  var PALETTE = ["#6366f1", "#06b6d4", "#f59e0b", "#10b981", "#ef4444", "#8b5cf6", "#ec4899", "#14b8a6", "#f97316", "#64748b"];
  function el(tag, cls, text) { var e = D.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function pick(t) { return typeof t === "string" ? D.querySelector(t) : t; }
  function isDark() {
    try {
      var n = D.body;
      while (n) { var c = getComputedStyle(n).backgroundColor.match(/[\d.]+/g); if (c && (c.length < 4 || +c[3] > 0.5)) return (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) < 140; n = n.parentElement; }
      return !!(W.matchMedia && W.matchMedia("(prefers-color-scheme: dark)").matches && getComputedStyle(D.body).color.match(/\d+/)[0] > 140);
    } catch (e) { return false; }
  }
  var css = ".ez-toasts{position:fixed;right:16px;bottom:16px;display:flex;flex-direction:column;gap:8px;z-index:99999;max-width:min(92vw,360px)}" +
    ".ez-toast{padding:10px 14px;border-radius:10px;font:500 14px/1.35 system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.25);background:#0f172a;color:#fff;border-left:4px solid #6366f1;animation:ezIn .2s ease}" +
    ".ez-toast.success{border-color:#10b981}.ez-toast.error{border-color:#ef4444}.ez-toast.light{background:#fff;color:#0f172a}" +
    ".ez-back{position:fixed;inset:0;background:rgba(2,6,23,.55);display:flex;align-items:center;justify-content:center;z-index:99998;padding:16px;animation:ezFade .15s ease}" +
    ".ez-modal{width:min(94vw,440px);max-height:88vh;overflow:auto;border-radius:16px;padding:20px;background:#fff;color:#0f172a;box-shadow:0 24px 64px rgba(0,0,0,.4);font:14px/1.5 system-ui,sans-serif}" +
    ".ez-modal.dark{background:#111827;color:#f1f5f9}.ez-modal h3{margin:0 0 8px;font-size:17px}.ez-acts{display:flex;gap:8px;justify-content:flex-end;margin-top:16px;flex-wrap:wrap}" +
    ".ez-btn{padding:8px 14px;border-radius:10px;border:1px solid rgba(100,116,139,.45);background:transparent;color:inherit;font:600 13px system-ui,sans-serif;cursor:pointer}.ez-btn.primary{background:#6366f1;border-color:#6366f1;color:#fff}.ez-btn:focus-visible{outline:2px solid #6366f1;outline-offset:2px}" +
    ".ez-tw{width:100%;overflow:auto}.ez-tools{display:flex;gap:8px;align-items:center;margin-bottom:8px;flex-wrap:wrap}.ez-tools input{flex:1;min-width:140px;padding:8px 10px;border-radius:10px;border:1px solid rgba(100,116,139,.4);background:transparent;color:inherit;font:inherit}" +
    ".ez-table{width:100%;border-collapse:collapse;font:14px system-ui,sans-serif}.ez-table th,.ez-table td{padding:9px 10px;text-align:left;border-bottom:1px solid rgba(100,116,139,.25)}.ez-table th{font-weight:700;cursor:pointer;user-select:none;white-space:nowrap}.ez-table th[data-sort=asc]::after{content:' ▲';font-size:10px}.ez-table th[data-sort=desc]::after{content:' ▼';font-size:10px}.ez-table tbody tr:hover{background:rgba(99,102,241,.08)}.ez-table .num{text-align:right;font-variant-numeric:tabular-nums}" +
    ".ez-empty{padding:18px;text-align:center;opacity:.65}.ez-pg{display:flex;gap:8px;align-items:center;justify-content:flex-end;margin-top:8px;font:13px system-ui,sans-serif}" +
    ".ez-chart{position:relative;width:100%}.ez-chart canvas{display:block;width:100%}.ez-legend{display:flex;gap:12px;flex-wrap:wrap;font:12.5px system-ui,sans-serif;margin-top:6px}.ez-legend i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:5px;vertical-align:-1px}" +
    ".ez-tip{position:absolute;pointer-events:none;padding:6px 9px;border-radius:8px;background:#0f172a;color:#fff;font:12px/1.35 system-ui,sans-serif;white-space:nowrap;transform:translate(-50%,-110%);box-shadow:0 6px 16px rgba(0,0,0,.3);opacity:0;transition:opacity .1s;z-index:5}" +
    "@keyframes ezIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}@keyframes ezFade{from{opacity:0}to{opacity:1}}@media (prefers-reduced-motion:reduce){.ez-toast,.ez-back{animation:none}}";
  var styled = false;
  function ensureStyle() { if (styled) return; styled = true; var s = el("style"); s.textContent = css; (D.head || D.documentElement).appendChild(s); }

  // ---------------------------------------------------------------- formatting
  var fmt = {
    number: function (n, d) { n = Number(n); return isFinite(n) ? n.toLocaleString(undefined, { maximumFractionDigits: d == null ? 2 : d }) : "–"; },
    money: function (n, cur) { n = Number(n); try { return isFinite(n) ? n.toLocaleString(undefined, { style: "currency", currency: cur || "GBP" }) : "–"; } catch (e) { return String(n); } },
    percent: function (n, d) { n = Number(n); return isFinite(n) ? (n * (Math.abs(n) <= 1 ? 100 : 1)).toFixed(d == null ? 0 : d) + "%" : "–"; },
    date: function (v, opts) { var d = new Date(v); return isNaN(d) ? "–" : d.toLocaleDateString(undefined, opts || { day: "numeric", month: "short", year: "numeric" }); },
    relative: function (v) {
      var d = new Date(v); if (isNaN(d)) return "–"; var s = Math.round((Date.now() - d.getTime()) / 1000), a = Math.abs(s), u = a < 60 ? [a, "second"] : a < 3600 ? [Math.round(a / 60), "minute"] : a < 86400 ? [Math.round(a / 3600), "hour"] : [Math.round(a / 86400), "day"];
      var t = u[0] + " " + u[1] + (u[0] === 1 ? "" : "s"); return s >= 0 ? t + " ago" : "in " + t;
    },
    bytes: function (n) { n = Number(n) || 0; var u = ["B", "KB", "MB", "GB", "TB"], i = 0; while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; } return (i ? n.toFixed(1) : n) + " " + u[i]; }
  };

  // ---------------------------------------------------------------- toast / modal
  var toastBox = null;
  function toast(msg, opts) {
    ensureStyle(); opts = typeof opts === "string" ? { type: opts } : (opts || {});
    if (!toastBox || !toastBox.isConnected) { toastBox = el("div", "ez-toasts"); toastBox.setAttribute("role", "status"); toastBox.setAttribute("aria-live", "polite"); D.body.appendChild(toastBox); }
    var t = el("div", "ez-toast " + (opts.type || "info") + (isDark() ? "" : " light"), String(msg)); toastBox.appendChild(t);
    setTimeout(function () { t.style.transition = "opacity .25s"; t.style.opacity = "0"; setTimeout(function () { t.remove(); }, 260); }, opts.ms || 2600);
    return t;
  }
  function modal(o) {
    ensureStyle(); o = o || {};
    return new Promise(function (resolve) {
      var back = el("div", "ez-back"), box = el("div", "ez-modal" + (isDark() ? " dark" : "")), prev = D.activeElement;
      box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true");
      if (o.title) box.appendChild(el("h3", "", o.title));
      var body = el("div"); if (o.body && o.body.nodeType) body.appendChild(o.body); else body.textContent = o.body == null ? "" : String(o.body); box.appendChild(body);
      var acts = el("div", "ez-acts"), first = null;
      function close(v) { D.removeEventListener("keydown", onKey, true); back.remove(); try { prev && prev.focus && prev.focus(); } catch (e) {} resolve(v); }
      function onKey(e) { if (e.key === "Escape") { e.preventDefault(); close(null); } }
      (o.actions || [{ label: "OK", value: true, primary: true }]).forEach(function (a) { var b = el("button", "ez-btn" + (a.primary ? " primary" : ""), a.label); b.type = "button"; b.onclick = function () { close(a.value === undefined ? a.label : a.value); }; if (a.primary || !first) first = a.primary ? b : first || b; acts.appendChild(b); });
      box.appendChild(acts); back.appendChild(box); back.addEventListener("mousedown", function (e) { if (e.target === back) close(null); });
      D.addEventListener("keydown", onKey, true); D.body.appendChild(back); (first || box).focus && (first || box).focus();
    });
  }
  function confirmBox(msg, o) { o = o || {}; return modal({ title: o.title || "Are you sure?", body: msg, actions: [{ label: o.cancel || "Cancel", value: false }, { label: o.ok || "Yes", value: true, primary: true }] }).then(function (v) { return v === true; }); }

  // ---------------------------------------------------------------- charts
  function niceMax(v) { if (v <= 0) return 1; var p = Math.pow(10, Math.floor(Math.log10(v))), n = v / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p; }
  function chart(target, cfg) {
    ensureStyle(); var host = pick(target); if (!host) return null; cfg = cfg || {};
    host.textContent = ""; host.classList.add("ez-chart");
    var cv = el("canvas"); host.appendChild(cv); var tip = el("div", "ez-tip"); host.appendChild(tip); var legend = el("div", "ez-legend"); host.appendChild(legend);
    var H = cfg.height || 260, hits = [], progress = 0, raf = 0, hover = -1, cur = cfg;
    function norm(c) {
      var labels = c.labels || [], series = c.series;
      if (!series) series = [{ name: c.name || "Value", data: c.data || [] }];
      series = series.map(function (s, i) { return { name: s.name || "Series " + (i + 1), data: (s.data || []).map(Number), color: s.color || PALETTE[i % PALETTE.length] }; });
      return { labels: labels, series: series };
    }
    function draw() {
      var c = cur, n = norm(c), type = c.type || "bar", dark = isDark(), txt = dark ? "#cbd5e1" : "#475569", grid = dark ? "rgba(148,163,184,.18)" : "rgba(100,116,139,.2)";
      var w = Math.max(160, host.clientWidth || 320), dpr = W.devicePixelRatio || 1, ctx = cv.getContext("2d"), f = c.format || fmt.number;
      cv.width = Math.round(w * dpr); cv.height = Math.round(H * dpr); cv.style.height = H + "px"; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, H); hits = [];
      var count = n.labels.length || (n.series[0] ? n.series[0].data.length : 0);
      if (!count) { ctx.fillStyle = txt; ctx.font = "14px system-ui,sans-serif"; ctx.textAlign = "center"; ctx.fillText(c.empty || "No data yet", w / 2, H / 2); legend.textContent = ""; return; }
      var ease = 1 - Math.pow(1 - progress, 3);
      if (type === "pie" || type === "donut") {
        var vals = n.series[0].data, total = vals.reduce(function (a, b) { return a + Math.max(0, b); }, 0) || 1, cx = w / 2, cy = H / 2, r = Math.min(w, H) / 2 - 12, a0 = -Math.PI / 2;
        vals.forEach(function (v, i) {
          var ang = Math.max(0, v) / total * Math.PI * 2 * ease, col = (c.colors && c.colors[i]) || PALETTE[i % PALETTE.length];
          ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, r * (hover === i ? 1.04 : 1), a0, a0 + ang); ctx.closePath(); ctx.fillStyle = col; ctx.fill(); hits.push({ a0: a0, a1: a0 + ang, cx: cx, cy: cy, r: r, i: i, text: (n.labels[i] || "Item " + (i + 1)) + ": " + f(v) + " (" + Math.round(v / total * 100) + "%)" }); a0 += ang;
        });
        if (type === "donut") { ctx.globalCompositeOperation = "destination-out"; ctx.beginPath(); ctx.arc(cx, cy, r * 0.58, 0, Math.PI * 2); ctx.fill(); ctx.globalCompositeOperation = "source-over"; ctx.fillStyle = dark ? "#f1f5f9" : "#0f172a"; ctx.font = "700 20px system-ui,sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(c.centerText != null ? c.centerText : f(total), cx, cy); }
        legend.textContent = ""; vals.forEach(function (v, i) { var s = el("span"); var sw = el("i"); sw.style.background = (c.colors && c.colors[i]) || PALETTE[i % PALETTE.length]; s.appendChild(sw); s.appendChild(D.createTextNode(n.labels[i] || "Item " + (i + 1))); s.style.color = txt; legend.appendChild(s); });
        return;
      }
      var all = []; n.series.forEach(function (s) { all = all.concat(s.data); });
      var max = c.max != null ? c.max : niceMax(Math.max.apply(null, all.concat([0]))), min = c.min != null ? c.min : Math.min(0, Math.min.apply(null, all)), padL = 8, padB = 28, padT = 10, padR = 10;
      ctx.font = "11.5px system-ui,sans-serif"; var tickW = 0, ticks = 4; for (var t = 0; t <= ticks; t++) tickW = Math.max(tickW, ctx.measureText(f(min + (max - min) * t / ticks)).width); padL += tickW + 6;
      var pw = w - padL - padR, ph = H - padT - padB, y = function (v) { return padT + ph - (v - min) / ((max - min) || 1) * ph * ease; };
      ctx.strokeStyle = grid; ctx.fillStyle = txt; ctx.textAlign = "right"; ctx.textBaseline = "middle"; ctx.lineWidth = 1;
      for (t = 0; t <= ticks; t++) { var tv = min + (max - min) * t / ticks, ty = padT + ph - ph * t / ticks; ctx.beginPath(); ctx.moveTo(padL, ty); ctx.lineTo(w - padR, ty); ctx.stroke(); ctx.fillText(f(tv), padL - 6, ty); }
      var step = pw / count, skip = Math.ceil(ctx.measureText("0000000").width / step) || 1; ctx.textAlign = "center"; ctx.textBaseline = "top";
      for (var i = 0; i < count; i++) if (i % skip === 0) ctx.fillText(String(n.labels[i] == null ? i + 1 : n.labels[i]).slice(0, 12), padL + step * (i + 0.5), H - padB + 8);
      var base = y(Math.max(0, min));
      if (type === "line" || type === "area") {
        n.series.forEach(function (s) {
          ctx.beginPath(); s.data.forEach(function (v, i) { var px = padL + step * (i + 0.5), py = y(v); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); });
          ctx.strokeStyle = s.color; ctx.lineWidth = 2.5; ctx.lineJoin = "round"; ctx.stroke();
          if (type === "area") { ctx.lineTo(padL + step * (s.data.length - 0.5), base); ctx.lineTo(padL + step * 0.5, base); ctx.closePath(); ctx.globalAlpha = 0.15; ctx.fillStyle = s.color; ctx.fill(); ctx.globalAlpha = 1; }
          s.data.forEach(function (v, i) { var px = padL + step * (i + 0.5); ctx.beginPath(); ctx.arc(px, y(v), hover === i ? 5 : 3, 0, Math.PI * 2); ctx.fillStyle = s.color; ctx.fill(); });
        });
        for (i = 0; i < count; i++) hits.push({ x: padL + step * (i + 0.5), i: i, w: step, text: (n.labels[i] == null ? i + 1 : n.labels[i]) + "\n" + n.series.map(function (s) { return s.name + ": " + f(s.data[i]); }).join("\n") });
      } else {
        var group = n.series.length, bw = Math.min(46, step * 0.72 / group);
        n.series.forEach(function (s, si) {
          s.data.forEach(function (v, i) {
            var x0 = padL + step * (i + 0.5) - bw * group / 2 + si * bw, yy = y(v), top = Math.min(yy, base), hgt = Math.abs(base - yy);
            ctx.fillStyle = s.color; ctx.globalAlpha = hover === i ? 1 : 0.9; var rr = Math.min(5, bw / 2, hgt); ctx.beginPath(); ctx.moveTo(x0, top + hgt); ctx.lineTo(x0, top + rr); ctx.quadraticCurveTo(x0, top, x0 + rr, top); ctx.lineTo(x0 + bw - 1 - rr, top); ctx.quadraticCurveTo(x0 + bw - 1, top, x0 + bw - 1, top + rr); ctx.lineTo(x0 + bw - 1, top + hgt); ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1;
          });
        });
        for (i = 0; i < count; i++) hits.push({ x: padL + step * (i + 0.5), i: i, w: step, text: (n.labels[i] == null ? i + 1 : n.labels[i]) + "\n" + n.series.map(function (s) { return s.name + ": " + f(s.data[i]); }).join("\n") });
      }
      legend.textContent = ""; if (n.series.length > 1 || c.legend) n.series.forEach(function (s) { var sp = el("span"), sw = el("i"); sw.style.background = s.color; sp.appendChild(sw); sp.appendChild(D.createTextNode(s.name)); sp.style.color = txt; legend.appendChild(sp); });
    }
    function animate() { cancelAnimationFrame(raf); if (W.matchMedia && W.matchMedia("(prefers-reduced-motion: reduce)").matches) { progress = 1; draw(); return; } var t0 = performance.now(); (function tick(now) { progress = Math.min(1, (now - t0) / 450); draw(); if (progress < 1) raf = requestAnimationFrame(tick); })(t0); }
    function onMove(e) {
      var rect = cv.getBoundingClientRect(), mx = e.clientX - rect.left, my = e.clientY - rect.top, found = -1, text = "", tx = mx, ty = my;
      if (cur.type === "pie" || cur.type === "donut") {
        hits.forEach(function (h) { var dx = mx - h.cx, dy = my - h.cy, d = Math.sqrt(dx * dx + dy * dy), a = Math.atan2(dy, dx); if (a < -Math.PI / 2) a += Math.PI * 2; if (d <= h.r && d >= (cur.type === "donut" ? h.r * 0.58 : 0) && a >= h.a0 && a <= h.a1) { found = h.i; text = h.text; } });
      } else { hits.forEach(function (h) { if (Math.abs(mx - h.x) <= h.w / 2) { found = h.i; text = h.text; tx = h.x; ty = Math.max(24, my); } }); }
      if (found !== hover) { hover = found; draw(); }
      tip.style.opacity = found < 0 ? 0 : 1; if (found >= 0) { tip.textContent = ""; text.split("\n").forEach(function (l, i) { var d = el("div", "", l); if (!i && text.indexOf("\n") >= 0) d.style.fontWeight = "700"; tip.appendChild(d); }); tip.style.left = Math.min(Math.max(tx, 50), host.clientWidth - 50) + "px"; tip.style.top = ty + "px"; }
    }
    cv.addEventListener("mousemove", onMove); cv.addEventListener("touchstart", function (e) { if (e.touches[0]) onMove(e.touches[0]); }, { passive: true }); cv.addEventListener("mouseleave", function () { hover = -1; tip.style.opacity = 0; draw(); });
    cv.setAttribute("role", "img"); cv.setAttribute("aria-label", cfg.title || cfg.label || "Chart");
    var ro = null; try { ro = new ResizeObserver(function () { draw(); }); ro.observe(host); } catch (e) { W.addEventListener("resize", draw); }
    animate();
    return { update: function (c) { cur = Object.assign({}, cur, c || {}); progress = 1; draw(); }, destroy: function () { cancelAnimationFrame(raf); if (ro) ro.disconnect(); host.textContent = ""; } };
  }

  // ---------------------------------------------------------------- table
  function table(target, cfg) {
    ensureStyle(); var host = pick(target); if (!host) return null; cfg = cfg || {};
    var cols = cfg.columns || [], rows = (cfg.rows || []).slice(), q = "", sortKey = null, dir = "asc", page = 0, size = cfg.pageSize || 0;
    host.textContent = ""; var tools = el("div", "ez-tools"), wrap = el("div", "ez-tw"), pg = el("div", "ez-pg"), search = null;
    if (cfg.search !== false && rows.length > 5) { search = el("input"); search.type = "search"; search.placeholder = cfg.searchPlaceholder || "Search…"; search.setAttribute("aria-label", "Search table"); search.oninput = function () { q = search.value.toLowerCase(); page = 0; render(); }; tools.appendChild(search); host.appendChild(tools); }
    host.appendChild(wrap); host.appendChild(pg);
    function val(r, c) { return r[c.key]; }
    function render() {
      var data = rows.filter(function (r) { return !q || cols.some(function (c) { return String(val(r, c) == null ? "" : val(r, c)).toLowerCase().indexOf(q) >= 0; }); });
      if (sortKey) { var sc = cols.filter(function (c) { return c.key === sortKey; })[0]; data.sort(function (a, b) { var x = val(a, sc), y = val(b, sc); var r = typeof x === "number" && typeof y === "number" ? x - y : String(x == null ? "" : x).localeCompare(String(y == null ? "" : y), undefined, { numeric: true }); return dir === "asc" ? r : -r; }); }
      var pages = size ? Math.max(1, Math.ceil(data.length / size)) : 1; page = Math.min(page, pages - 1); var shown = size ? data.slice(page * size, page * size + size) : data;
      wrap.textContent = ""; if (!data.length) { wrap.appendChild(el("div", "ez-empty", cfg.empty || "Nothing to show yet.")); pg.textContent = ""; return; }
      var t = el("table", "ez-table"), thead = el("thead"), tr = el("tr");
      cols.forEach(function (c) { var th = el("th", c.align === "right" || c.type === "number" || c.type === "money" ? "num" : "", c.label || c.key); th.scope = "col"; if (c.sortable !== false) { th.tabIndex = 0; var go = function () { if (sortKey === c.key) dir = dir === "asc" ? "desc" : "asc"; else { sortKey = c.key; dir = "asc"; } render(); }; th.onclick = go; th.onkeydown = function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } }; if (sortKey === c.key) th.setAttribute("data-sort", dir); } tr.appendChild(th); });
      thead.appendChild(tr); t.appendChild(thead); var tb = el("tbody");
      shown.forEach(function (r) { var row = el("tr"); cols.forEach(function (c) { var v = val(r, c), td = el("td", c.align === "right" || c.type === "number" || c.type === "money" ? "num" : ""); var out = c.format ? c.format(v, r) : (c.type === "money" ? fmt.money(v) : c.type === "date" ? fmt.date(v) : c.type === "number" ? fmt.number(v) : v == null ? "" : v); if (out && out.nodeType) td.appendChild(out); else td.textContent = String(out); row.appendChild(td); }); if (cfg.onRowClick) { row.style.cursor = "pointer"; row.onclick = function () { cfg.onRowClick(r); }; } tb.appendChild(row); });
      t.appendChild(tb); wrap.appendChild(t);
      pg.textContent = ""; if (size && pages > 1) { var prev = el("button", "ez-btn", "‹"), nx = el("button", "ez-btn", "›"); prev.type = nx.type = "button"; prev.disabled = page === 0; nx.disabled = page >= pages - 1; prev.onclick = function () { page--; render(); }; nx.onclick = function () { page++; render(); }; pg.appendChild(prev); pg.appendChild(el("span", "", "Page " + (page + 1) + " of " + pages)); pg.appendChild(nx); }
    }
    render();
    return { setRows: function (r) { rows = (r || []).slice(); render(); }, refresh: render };
  }

  // ---------------------------------------------------------------- csv / store / confetti
  function csv(rows, name) {
    rows = rows || []; var keys = rows.length ? Object.keys(rows[0]) : [], esc = function (v) { v = v == null ? "" : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    var text = [keys.map(esc).join(",")].concat(rows.map(function (r) { return keys.map(function (k) { return esc(r[k]); }).join(","); })).join("\n");
    if (name) { try { var a = D.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: "text/csv" })); a.download = /\.csv$/i.test(name) ? name : name + ".csv"; D.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 1500); } catch (e) { toast("Download isn't available here", "error"); } }
    return text;
  }
  function store(key, def) {
    var mem = def, k = "ezui:" + key;
    return {
      get: function () { try { var v = localStorage.getItem(k); return v == null ? mem : JSON.parse(v); } catch (e) { return mem; } },
      set: function (v) { mem = v; try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} return v; }
    };
  }
  function confetti(o) {
    if (W.matchMedia && W.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    var cv = el("canvas"), ctx = cv.getContext("2d"), w = cv.width = W.innerWidth, h = cv.height = W.innerHeight, n = (o && o.count) || 120, ps = [], t0 = performance.now();
    cv.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:99997"; D.body.appendChild(cv);
    for (var i = 0; i < n; i++) ps.push({ x: w / 2, y: h * 0.35, vx: (Math.random() - 0.5) * 14, vy: -Math.random() * 12 - 3, r: Math.random() * 6 + 3, c: PALETTE[i % PALETTE.length], a: Math.random() * 6 });
    (function tick(now) { var e = now - t0; ctx.clearRect(0, 0, w, h); ps.forEach(function (p) { p.vy += 0.35; p.x += p.vx; p.y += p.vy; p.a += 0.2; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.fillStyle = p.c; ctx.globalAlpha = Math.max(0, 1 - e / 2200); ctx.fillRect(-p.r / 2, -p.r / 2, p.r, p.r * 0.6); ctx.restore(); }); if (e < 2200) requestAnimationFrame(tick); else cv.remove(); })(t0);
  }
  W.EzerUI = { toast: toast, modal: modal, confirm: confirmBox, chart: chart, table: table, csv: csv, store: store, confetti: confetti, fmt: fmt, palette: PALETTE, uid: function () { return Math.random().toString(36).slice(2, 10); } };
})();
/*EZERUI:END*/
