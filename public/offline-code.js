/* Ezer Offline Mode: Code tab (runner, dev toolbox, snippet library, cheat sheets).
   Everything runs on this device. JavaScript runs in a throwaway Web Worker (no page access, killed after 8 s);
   Python (experimental) runs in a Worker too, using Pyodide from the CDN, cached by the service worker after first use. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  var SN_KEY = "ezer_offline_snippets_v1", LAST_KEY = "ezer_offline_code_last_v1";

  // ---------------------------------------------------------------- sub tabs
  document.querySelectorAll("#codePane .sub button").forEach(function (b) {
    b.addEventListener("click", function () {
      document.querySelectorAll("#codePane .sub button").forEach(function (x) { x.classList.toggle("on", x === b); });
      document.querySelectorAll("#codePane .sp").forEach(function (p) { p.classList.toggle("hidden", p.id !== b.dataset.sub); });
    });
  });
  function showSub(id) { var b = document.querySelector('#codePane .sub button[data-sub="' + id + '"]'); if (b) b.click(); }
  function showCodeTab() { var t = document.querySelector('.tabs button[data-pane="codePane"]'); if (t) t.click(); }

  // ---------------------------------------------------------------- runner
  var worker = null, killTimer = null, pyWorker = null;
  function out(text, cls) {
    var o = $("cdOut"), line = el("div", cls || "", text);
    o.appendChild(line); o.scrollTop = o.scrollHeight;
  }
  function stopRun(msg) {
    if (killTimer) { clearTimeout(killTimer); killTimer = null; }
    if (worker) { worker.terminate(); worker = null; }
    $("cdRun").disabled = false; $("cdStop").classList.add("hidden");
    if (msg) out(msg, "cd-dim");
  }
  function fmt(v) {
    if (typeof v === "string") return v;
    try { return JSON.stringify(v, null, 2); } catch (e) { return String(v); }
  }
  function runJs(code) {
    // The user's code IS the worker script (wrapped in an async function so await works): no eval needed.
    var src = "var __p=function(t,a){try{postMessage({t:t,a:a})}catch(e){postMessage({t:t,a:[String(a)]})}};" +
      "var __f=function(v){if(typeof v==='string')return v;if(v instanceof Error)return v.stack||String(v);try{var c=JSON.stringify(v);return c.length<=80?c:JSON.stringify(v,null,2)}catch(e){return String(v)}};" +
      "['log','info','warn','error','debug'].forEach(function(k){console[k]=function(){__p(k,[].slice.call(arguments).map(__f))}});" +
      "self.onerror=function(m){__p('error',[String(m)]);__p('done',[]);return true};" +
      "self.onunhandledrejection=function(e){__p('error',['Unhandled: '+__f(e.reason)]);__p('done',[])};\n" +
      "(async function(){\n" + code + "\n})().then(function(){__p('done',[])},function(e){__p('error',[__f(e)]);__p('done',[])});";
    var url = URL.createObjectURL(new Blob([src], { type: "text/javascript" }));
    worker = new Worker(url);
    URL.revokeObjectURL(url);
    worker.onmessage = function (e) {
      var d = e.data || {};
      if (d.t === "done") { stopRun("Finished."); return; }
      out((d.a || []).join(" "), d.t === "error" ? "cd-err" : d.t === "warn" ? "cd-warn" : "");
    };
    worker.onerror = function (e) { out(e.message || "Script error", "cd-err"); stopRun(); };
    killTimer = setTimeout(function () { stopRun("Stopped after 8 seconds (possible endless loop)."); }, 8000);
  }
  var PY_WORKER = "importScripts('https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide.js');" +
    "var ready=loadPyodide({indexURL:'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/'});" +
    "onmessage=async function(e){try{var py=await ready;py.setStdout({batched:function(s){postMessage({t:'log',a:[s]})}});py.setStderr({batched:function(s){postMessage({t:'error',a:[s]})}});" +
    "var r=await py.runPythonAsync(e.data.code);if(r!==undefined&&r!==null)postMessage({t:'log',a:[String(r)]})}catch(err){postMessage({t:'error',a:[String(err&&err.message||err)]})}postMessage({t:'done',a:[]})};";
  function runPy(code) {
    if (!pyWorker) {
      var url = URL.createObjectURL(new Blob([PY_WORKER], { type: "text/javascript" }));
      pyWorker = new Worker(url); URL.revokeObjectURL(url);
      pyWorker.onmessage = function (e) {
        var d = e.data || {};
        if (d.t === "done") { $("cdRun").disabled = false; $("cdStop").classList.add("hidden"); out("Finished.", "cd-dim"); return; }
        out((d.a || []).join(" "), d.t === "error" ? "cd-err" : "");
      };
      pyWorker.onerror = function (e) { out("Python couldn't start: " + (e.message || "failed to load Pyodide (first run needs Wi-Fi)"), "cd-err"); $("cdRun").disabled = false; $("cdStop").classList.add("hidden"); pyWorker = null; };
      out("Loading Python (first time needs Wi-Fi, then it's cached)…", "cd-dim");
    }
    pyWorker.postMessage({ code: code });
  }
  function run(lang, code) {
    if (!String(code || "").trim()) return;
    $("cdOut").textContent = ""; $("cdRun").disabled = true; $("cdStop").classList.remove("hidden");
    try { localStorage.setItem(LAST_KEY, JSON.stringify({ lang: lang, code: code })); } catch (e) {}
    if (lang === "py") runPy(code); else runJs(code);
  }
  $("cdRun").addEventListener("click", function () { run($("cdLang").value, $("cdSrc").value); });
  $("cdStop").addEventListener("click", function () {
    if ($("cdLang").value === "py" && pyWorker) { pyWorker.terminate(); pyWorker = null; $("cdRun").disabled = false; $("cdStop").classList.add("hidden"); out("Stopped.", "cd-dim"); }
    else stopRun("Stopped.");
  });
  $("cdSrc").addEventListener("keydown", function (e) {
    if (e.key === "Tab") { e.preventDefault(); var s = this.selectionStart; this.value = this.value.slice(0, s) + "  " + this.value.slice(this.selectionEnd); this.selectionStart = this.selectionEnd = s + 2; }
    else if ((e.metaKey || e.ctrlKey) && e.key === "Enter") { e.preventDefault(); $("cdRun").click(); }
  });
  try { var last = JSON.parse(localStorage.getItem(LAST_KEY) || "null"); if (last && last.code) { $("cdSrc").value = last.code; $("cdLang").value = last.lang === "py" ? "py" : "js"; } } catch (e) {}
  if (!$("cdSrc").value) $("cdSrc").value = "// Press Run (or Ctrl/Cmd+Enter)\nconst nums = [3, 1, 2];\nconsole.log(nums.sort(), nums.map(n => n * n));";

  // ---------------------------------------------------------------- snippets
  var snippets = [];
  try { var sv = JSON.parse(localStorage.getItem(SN_KEY) || "[]"); if (Array.isArray(sv)) snippets = sv; } catch (e) {}
  function saveSnips() { try { localStorage.setItem(SN_KEY, JSON.stringify(snippets.slice(0, 300))); } catch (e) {} }
  function addSnippet(code, lang, title) {
    code = String(code || "").trim(); if (!code) return false;
    snippets.unshift({ id: "s" + Date.now() + Math.floor(Math.random() * 1e3), title: (title || code.split("\n")[0]).slice(0, 60), lang: lang || "js", code: code.slice(0, 20000), ts: Date.now() });
    saveSnips(); drawSnips(); return true;
  }
  function drawSnips() {
    var q = ($("snQ").value || "").toLowerCase(), list = $("snList"); list.textContent = "";
    var shown = snippets.filter(function (s) { return !q || (s.title + " " + s.code + " " + s.lang).toLowerCase().indexOf(q) >= 0; });
    $("snCount").textContent = snippets.length + " saved";
    if (!shown.length) { list.appendChild(el("div", "cd-dim", snippets.length ? "No matches." : "Nothing saved yet.")); return; }
    shown.forEach(function (s) {
      var card = el("div", "sn-card"), head = el("div", "sn-head");
      head.appendChild(el("strong", "", s.title)); head.appendChild(el("span", "pill", s.lang === "py" ? "Python" : s.lang === "js" ? "JavaScript" : s.lang));
      card.appendChild(head); card.appendChild(el("pre", "sn-code", s.code.slice(0, 400) + (s.code.length > 400 ? "…" : "")));
      var row = el("div", "row");
      [["Open in runner", function () { $("cdSrc").value = s.code; $("cdLang").value = s.lang === "py" ? "py" : "js"; showSub("cdRunPane"); }],
       ["Copy", function (b) { if (navigator.clipboard) navigator.clipboard.writeText(s.code).then(function () { b.textContent = "Copied!"; setTimeout(function () { b.textContent = "Copy"; }, 1100); }); }],
       ["Delete", function () { snippets = snippets.filter(function (x) { return x.id !== s.id; }); saveSnips(); drawSnips(); }]].forEach(function (a) {
        var b = el("button", "btn", a[0]); b.type = "button"; b.addEventListener("click", function () { a[1](b); }); row.appendChild(b);
      });
      card.appendChild(row); list.appendChild(card);
    });
  }
  $("snQ").addEventListener("input", drawSnips);
  $("cdSave").addEventListener("click", function () { var ok = addSnippet($("cdSrc").value, $("cdLang").value); $("cdSave").textContent = ok ? "Saved ✓" : "Nothing to save"; setTimeout(function () { $("cdSave").textContent = "Save snippet"; }, 1200); });
  $("snExport").addEventListener("click", function () { var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(snippets, null, 1)], { type: "application/json" })); a.download = "ezer-snippets.json"; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 1500); });
  $("snImport").addEventListener("click", function () { $("snFile").click(); });
  $("snFile").addEventListener("change", function () {
    var f = this.files && this.files[0]; this.value = ""; if (!f || f.size > 3e6) return;
    f.text().then(function (t) { var a = JSON.parse(t); if (!Array.isArray(a)) return; a.forEach(function (s) { if (s && typeof s.code === "string") addSnippet(s.code, s.lang, s.title); }); }).catch(function () {});
  });
  drawSnips();

  // ---------------------------------------------------------------- toolbox
  function b64enc(s) { var b = new TextEncoder().encode(s), r = ""; for (var i = 0; i < b.length; i++) r += String.fromCharCode(b[i]); return btoa(r); }
  function b64dec(s) { var r = atob(s.replace(/\s+/g, "")), b = new Uint8Array(r.length); for (var i = 0; i < r.length; i++) b[i] = r.charCodeAt(i); return new TextDecoder().decode(b); }
  function hex(buf) { return Array.prototype.map.call(new Uint8Array(buf), function (x) { return ("0" + x.toString(16)).slice(-2); }).join(""); }
  function hash(algo, s) { return crypto.subtle.digest(algo, new TextEncoder().encode(s)).then(hex); }
  function words(s) { return s.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_\-]+/g, " ").trim().split(/\s+/).filter(Boolean).map(function (w) { return w.toLowerCase(); }); }
  function cap(w) { return w.charAt(0).toUpperCase() + w.slice(1); }
  function lineDiff(a, b) {
    var A = a.split("\n"), B = b.split("\n"), n = A.length, m = B.length, i, j;
    if (n * m > 4e6) return "Too large to compare (keep each side under about 2000 lines).";
    var L = []; for (i = 0; i <= n; i++) { L.push(new Array(m + 1).fill(0)); }
    for (i = n - 1; i >= 0; i--) for (j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    var o = []; i = 0; j = 0;
    while (i < n && j < m) { if (A[i] === B[j]) { o.push("  " + A[i]); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) { o.push("- " + A[i]); i++; } else { o.push("+ " + B[j]); j++; } }
    while (i < n) o.push("- " + A[i++]); while (j < m) o.push("+ " + B[j++]);
    return o.join("\n");
  }
  function hsl(r, g, b) { r /= 255; g /= 255; b /= 255; var mx = Math.max(r, g, b), mn = Math.min(r, g, b), h = 0, s = 0, l = (mx + mn) / 2, d = mx - mn; if (d) { s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; } return "hsl(" + Math.round(h) + ", " + Math.round(s * 100) + "%, " + Math.round(l * 100) + "%)"; }
  var TOOLS = {
    "JSON format": function (s) { return JSON.stringify(JSON.parse(s), null, 2); },
    "JSON minify": function (s) { return JSON.stringify(JSON.parse(s)); },
    "Base64 encode": function (s) { return b64enc(s); },
    "Base64 decode": function (s) { return b64dec(s); },
    "URL encode": function (s) { return encodeURIComponent(s); },
    "URL decode": function (s) { return decodeURIComponent(s); },
    "HTML escape": function (s) { return s.replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); },
    "HTML unescape": function (s) { return s.replace(/&(amp|lt|gt|quot|#39);/g, function (m, c) { return { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" }[c]; }); },
    "SHA-256": function (s) { return hash("SHA-256", s); },
    "SHA-1": function (s) { return hash("SHA-1", s); },
    "SHA-512": function (s) { return hash("SHA-512", s); },
    "UUID (new)": function () { return crypto.randomUUID ? crypto.randomUUID() : "Not supported in this browser"; },
    "Timestamp": function (s) { s = s.trim(); if (!s) return "Now: " + Math.floor(Date.now() / 1000) + "  =  " + new Date().toISOString(); var n = Number(s); var d = isFinite(n) && s !== "" ? new Date(n < 1e12 ? n * 1000 : n) : new Date(s); if (isNaN(d)) throw new Error("Enter a unix time or a date"); return "Unix: " + Math.floor(d / 1000) + "\nMillis: " + d.getTime() + "\nISO: " + d.toISOString() + "\nLocal: " + d.toString(); },
    "Colour (hex ↔ rgb ↔ hsl)": function (s) { var m = s.trim().replace("#", ""); if (/^[0-9a-f]{3}$/i.test(m)) m = m.split("").map(function (c) { return c + c; }).join(""); if (!/^[0-9a-f]{6}$/i.test(m)) throw new Error("Enter a hex colour like #3b82f6"); var r = parseInt(m.slice(0, 2), 16), g = parseInt(m.slice(2, 4), 16), b = parseInt(m.slice(4, 6), 16); return "#" + m.toLowerCase() + "\nrgb(" + r + ", " + g + ", " + b + ")\n" + hsl(r, g, b); },
    "camelCase": function (s) { return words(s).map(function (w, i) { return i ? cap(w) : w; }).join(""); },
    "snake_case": function (s) { return words(s).join("_"); },
    "kebab-case": function (s) { return words(s).join("-"); },
    "Title Case": function (s) { return words(s).map(cap).join(" "); },
    "Count words & lines": function (s) { return (s.match(/\S+/g) || []).length + " words · " + s.length + " characters · " + (s ? s.split("\n").length : 0) + " lines"; },
    "Sort lines": function (s) { return s.split("\n").sort().join("\n"); },
    "Remove duplicate lines": function (s) { var seen = {}; return s.split("\n").filter(function (l) { return seen[l] ? false : (seen[l] = 1); }).join("\n"); }
  };
  var tsel = $("tbTool"); Object.keys(TOOLS).forEach(function (k) { var o = el("option", "", k); o.value = k; tsel.appendChild(o); });
  function tbRun() {
    var s = $("tbIn").value, out = $("tbOut"); out.classList.remove("cd-err");
    try { var r = TOOLS[tsel.value](s); Promise.resolve(r).then(function (v) { out.textContent = String(v); }).catch(function (e) { out.classList.add("cd-err"); out.textContent = e.message || String(e); }); }
    catch (e) { out.classList.add("cd-err"); out.textContent = e.message || String(e); }
  }
  $("tbGo").addEventListener("click", tbRun);
  $("tbIn").addEventListener("keydown", function (e) { if ((e.metaKey || e.ctrlKey) && e.key === "Enter") { e.preventDefault(); tbRun(); } });
  $("tbCopy").addEventListener("click", function () { if (navigator.clipboard) navigator.clipboard.writeText($("tbOut").textContent).then(function () { $("tbCopy").textContent = "Copied!"; setTimeout(function () { $("tbCopy").textContent = "Copy result"; }, 1100); }); });
  // regex tester + diff
  function reRun() {
    var o = $("reOut"); o.classList.remove("cd-err");
    try {
      var re = new RegExp($("rePat").value, $("reFlags").value.replace(/[^dgimsuvy]/g, "")), t = $("reText").value, ms = [], m;
      if (!$("rePat").value) { o.textContent = ""; return; }
      if (re.global) { while ((m = re.exec(t)) && ms.length < 200) { ms.push(m); if (m[0] === "") re.lastIndex++; } } else { m = re.exec(t); if (m) ms.push(m); }
      o.textContent = ms.length ? ms.length + " match" + (ms.length === 1 ? "" : "es") + "\n" + ms.map(function (x, i) { return (i + 1) + ". \"" + x[0] + "\" at " + x.index + (x.length > 1 ? "  groups: " + JSON.stringify(x.slice(1)) : ""); }).join("\n") : "No matches";
    } catch (e) { o.classList.add("cd-err"); o.textContent = e.message; }
  }
  ["rePat", "reFlags", "reText"].forEach(function (id) { $(id).addEventListener("input", reRun); });
  $("dfGo").addEventListener("click", function () { $("dfOut").textContent = lineDiff($("dfA").value, $("dfB").value); });

  // ---------------------------------------------------------------- cheat sheets
  var CHEATS = {
    "Git": ["git status — what changed", "git add -p — stage chunks", "git commit -m \"msg\" — save a commit", "git log --oneline --graph — history", "git switch -c name — new branch", "git switch name — change branch", "git merge name — merge into current", "git rebase main — replay on top of main", "git stash / git stash pop — park changes", "git restore file — undo edits to a file", "git restore --staged file — unstage", "git reset --soft HEAD~1 — undo last commit, keep changes", "git diff — unstaged changes", "git diff --staged — staged changes", "git remote -v — remotes", "git pull --rebase — update cleanly", "git push -u origin name — first push of a branch", "git cherry-pick <hash> — copy one commit", "git blame file — who changed each line", "git bisect start — hunt a bug by halving"],
    "Regex": [". any character (not newline)", "\\d digit   \\w word char   \\s whitespace", "\\D \\W \\S — the opposites", "^ start of line   $ end of line", "* zero or more   + one or more   ? optional", "{3} exactly 3   {2,5} between 2 and 5", "[abc] one of a, b, c   [^abc] none of them", "(abc) capture group   (?:abc) no capture", "a|b — a or b", "\\b word boundary", "(?=x) lookahead   (?!x) negative lookahead", "(?<=x) lookbehind   (?<!x) negative lookbehind", "Flags: g all matches, i ignore case, m multiline, s dot matches newline", "*? +? — lazy (shortest) versions"],
    "SQL": ["SELECT col FROM t WHERE x > 5 ORDER BY col DESC LIMIT 10;", "INSERT INTO t (a, b) VALUES (1, 'x');", "UPDATE t SET a = 2 WHERE id = 7;", "DELETE FROM t WHERE id = 7;", "SELECT a, COUNT(*) FROM t GROUP BY a HAVING COUNT(*) > 1;", "SELECT * FROM a JOIN b ON a.id = b.a_id;  (LEFT JOIN keeps all of a)", "SELECT DISTINCT col FROM t;", "col LIKE 'ab%'  — starts with ab", "col IN (1, 2, 3)   col BETWEEN 1 AND 5   col IS NULL", "CREATE TABLE t (id INTEGER PRIMARY KEY, name TEXT NOT NULL);", "CREATE INDEX idx ON t (col);", "BEGIN; … COMMIT;  (ROLLBACK to undo)", "SELECT COALESCE(a, 'default') FROM t;"],
    "JavaScript": ["const / let (not var)", "arr.map(f)  filter(f)  reduce(f, init)  find(f)  some(f)  every(f)", "[...a, ...b]   {...o, k: 1}   const {x, y} = obj", "`template ${value}`", "a ?? b — b only if a is null/undefined   a?.b — safe access", "async function f() { const r = await fetch(url); return r.json(); }", "Promise.all([p1, p2])", "JSON.stringify(o)   JSON.parse(s)", "arr.sort((a, b) => a - b)  — numeric sort", "new Set(arr)   new Map()", "try { … } catch (e) { … } finally { … }", "setTimeout(f, 1000)   setInterval(f, 1000)"],
    "Python": ["for i in range(5):   for x in items:", "[x * 2 for x in nums if x > 0]  — list comprehension", "{k: v for k, v in pairs}  — dict comprehension", "def f(a, b=2, *args, **kw): …", "with open('f.txt') as fh: text = fh.read()", "try: … except ValueError as e: … finally: …", "f\"hello {name}\"  — f-string", "sorted(items, key=lambda x: x[1], reverse=True)", "import json; json.dumps(o); json.loads(s)", "from collections import Counter, defaultdict", "enumerate(items)   zip(a, b)", "class A:  def __init__(self, x): self.x = x", "if __name__ == '__main__':"],
    "CSS": ["display: flex; gap: 8px; align-items: center; justify-content: space-between;", "display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px;", "position: absolute; inset: 0;   position: sticky; top: 0;", "margin: 0 auto;  — centre a block", "box-sizing: border-box;", "@media (max-width: 600px) { … }", "transition: all .2s ease;", "var(--name)  with  :root { --name: #3b82f6; }", "aspect-ratio: 16 / 9;", "overflow: hidden / auto;   text-overflow: ellipsis;", "border-radius: 12px;   box-shadow: 0 4px 12px rgba(0,0,0,.2);", "z-index needs a positioned element"],
    "Shell": ["ls -la — list all with details", "cd dir   cd ..   cd ~", "mkdir -p a/b   rm -r dir   cp -r a b   mv a b", "cat f   head -n 20 f   tail -f log", "grep -rn \"text\" .  — search in files", "find . -name \"*.js\"", "chmod +x script.sh", "cmd1 | cmd2   cmd > file   cmd >> file", "echo $PATH   export NAME=value", "ps aux | grep name   kill PID", "curl -I https://example.com", "ssh user@host   scp file user@host:path", "history | grep word   Ctrl+R — search history"]
  };
  var csel = $("chSheet"); Object.keys(CHEATS).forEach(function (k) { var o = el("option", "", k); o.value = k; csel.appendChild(o); });
  function drawCheats() {
    var q = ($("chQ").value || "").toLowerCase(), box = $("chList"); box.textContent = "";
    CHEATS[csel.value].filter(function (l) { return !q || l.toLowerCase().indexOf(q) >= 0; }).forEach(function (l) { box.appendChild(el("div", "ch-line", l)); });
    if (!box.firstChild) box.appendChild(el("div", "cd-dim", "No matches."));
  }
  csel.addEventListener("change", drawCheats); $("chQ").addEventListener("input", drawCheats); drawCheats();

  // ---------------------------------------------------------------- hooks for the chat
  window.EzerOfflineCode = {
    run: function (lang, code) { showCodeTab(); showSub("cdRunPane"); $("cdSrc").value = code; $("cdLang").value = lang === "py" ? "py" : "js"; run($("cdLang").value, code); },
    save: function (lang, code) { return addSnippet(code, lang === "py" ? "py" : lang === "js" ? "js" : lang || "js"); },
    _tools: TOOLS, _lineDiff: lineDiff
  };
})();
