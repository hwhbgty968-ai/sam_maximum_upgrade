// Ezer overlay: a small chat with Sam that opens from anywhere (Ctrl/Cmd+Shift+J in the desktop app) or inside Ezer.
(() => {
  const $ = id => document.getElementById(id);
  const D = window.ezerDesktop && window.ezerDesktop.overlay || null; // only the desktop app's overlay window has this
  const EMBED = /[?&]embed=1/.test(location.search);
  if (EMBED || !D) document.body.classList.add('embed');
  let convId = null, busy = false, ctrl = null, lastQ = '', clipText = '', shot = null, live = null, docs = []; // live = { id?, name, stream?, screen? } // shot = { blob, url, name }
  let zeroRetention = false, lastSentGrid = null, lastSentConv = null, voiceCoPilot = false, voiceRec = null;
  try { zeroRetention = localStorage.getItem('ezerOvZeroRet') === '1'; } catch {}
  async function frameGrid(blob) { // 8x5 block luminance grid (40 values) for fast change detection
    if (!blob || !window.createImageBitmap) return null;
    try {
      const bm = await createImageBitmap(blob), c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true });
      c.width = 32; c.height = 20; x.drawImage(bm, 0, 0, 32, 20); if (bm.close) bm.close();
      const d = x.getImageData(0, 0, 32, 20).data, out = new Uint8Array(40);
      for (let by = 0; by < 5; by++) for (let bx = 0; bx < 8; bx++) {
        let sum = 0;
        for (let py = by * 4; py < by * 4 + 4; py++) for (let px = bx * 4; px < bx * 4 + 4; px++) {
          const i = (py * 32 + px) * 4; sum += (d[i] * 3 + d[i + 1] * 6 + d[i + 2]) / 10;
        }
        out[by * 8 + bx] = Math.round(sum / 16);
      }
      return out;
    } catch { return null; }
  }
  function maxBlockDiff(a, b) {
    if (!a || !b || a.length !== b.length) return 255;
    let mx = 0; for (let i = 0; i < a.length; i++) { const d = Math.abs(a[i] - b[i]); if (d > mx) mx = d; }
    return mx;
  }
  async function maskNotifZone(blob) { // blur top-right macOS Notification Center banner zone on full-screen captures
    if (!blob || !window.createImageBitmap) return blob;
    try {
      const bm = await createImageBitmap(blob), c = document.createElement('canvas'), x = c.getContext('2d');
      c.width = bm.width; c.height = bm.height; x.drawImage(bm, 0, 0);
      const nw = Math.min(Math.round(bm.width * 0.24), 400), nh = Math.min(Math.round(bm.height * 0.14), 150);
      x.save(); x.filter = 'blur(18px)'; x.drawImage(bm, bm.width - nw, 0, nw, nh, bm.width - nw, 0, nw, nh); x.restore();
      if (bm.close) bm.close();
      return (await new Promise(r => c.toBlob(r, 'image/jpeg', 0.84))) || blob;
    } catch { return blob; }
  }
  function speakCoPilot(raw) {
    if (!voiceCoPilot || !window.speechSynthesis) return;
    try {
      window.speechSynthesis.cancel();
      const txt = texPlain(String(raw || '')).replace(/```[\s\S]*?```/g, 'code snippet').replace(/\*\*|__|`/g, '').replace(/\[(\d+)\]/g, '').trim().slice(0, 420);
      if (!txt) return;
      const u = new SpeechSynthesisUtterance(txt);
      u.rate = 1.06;
      window.speechSynthesis.speak(u);
    } catch {}
  }
  function setCompactSummary(raw) {
    speakCoPilot(raw);
    const el = $('compactAns'); if (!el) return;
    const clean = texPlain(String(raw || ''))
      .replace(/```[\s\S]*?```/g, '[code]')
      .replace(/\*\*|__|`/g, '')
      .split(/\n+/)
      .map(s => s.replace(/^(?:[-*•]\s+|#+\s*|\s+)/, '').trim())
      .filter(Boolean)[0] || '';
    if (!clean) { el.textContent = ''; el.classList.add('hidden'); return; }
    el.textContent = clean.length > 72 ? clean.slice(0, 72) + '…' : clean;
    el.classList.remove('hidden');
  }
  let liveMode = 'live', forceNextLive = false;
  try { if (localStorage.getItem('ezerOvLiveMode') === 'smart') liveMode = 'smart'; } catch {}
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const SUP = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '-': '⁻', 'n': 'ⁿ' };
  function texPlain(src) { // overlay shows plain text, so turn LaTeX like $$\frac{5y}{2}$$ into x = 5y/2
    const one = t => { let o = t;
      for (let i = 0; i < 4; i++) o = o.replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, (_, a, b) => (/^[\w.]+$/.test(a) ? a : '(' + a + ')') + '/' + (/^[\w.]+$/.test(b) ? b : '(' + b + ')'))
        .replace(/\\sqrt\s*\[([^\]]+)\]\s*\{([^{}]*)\}/g, (_, n, x) => {
          const ns = n.trim(), xs = x.trim();
          const idx = ns === '3' ? '∛' : (ns.split('').map(c => SUP[c] || c).join('') + '√');
          return idx + (/^(?:[a-zA-Z]|\d+(?:\.\d+)?)$/.test(xs) ? xs : '(' + xs + ')');
        })
        .replace(/\\sqrt\s*\{([^{}]*)\}/g, (_, x) => { const xs = x.trim(); return '√' + (/^(?:[a-zA-Z]|\d+(?:\.\d+)?)$/.test(xs) ? xs : '(' + xs + ')'); });
      return o.replace(/\\pm\b/g, '±').replace(/\\mp\b/g, '∓').replace(/\\infty\b/g, '∞').replace(/\\(times|cdot)\b/g, m => m === '\\times' ? '×' : '·').replace(/\\div\b/g, '÷').replace(/\\(le|leq)\b/g, '≤').replace(/\\(ge|geq)\b/g, '≥').replace(/\\neq?\b/g, '≠').replace(/\\pi\b/g, 'π').replace(/\\approx\b/g, '≈').replace(/\\(left|right)\b/g, '').replace(/\\[,;! ]/g, ' ')
        .replace(/\^\{?(-?\d+|n)\}?/g, (_, e) => e.split('').map(c => SUP[c] || c).join('')).replace(/[{}]/g, '').replace(/\\text\s*/g, '').replace(/\s+/g, ' ').trim(); };
    let res = String(src).replace(/\$\$([\s\S]+?)\$\$/g, (_, t) => '\n' + one(t) + '\n').replace(/\\\(([\s\S]+?)\\\)|\\\[([\s\S]+?)\\\]/g, (_, a, b) => one(a || b))
      .replace(/\$([^\s$](?:[^$\n]*?[^\s$])?)\$/g, (m, t) => /^[\d.,]+$/.test(t) ? m : one(t));
    // Also clean bare LaTeX commands (e.g. "x = \pm\sqrt{5y}" or "\sqrt[4]{y}") that weren't wrapped in $...$
    if (/\\(?:pm|mp|sqrt|[dt]?frac|times|cdot|div|leq?|geq?|neq?|pi|approx|infty)\b/.test(res)) {
      res = res.split('\n').map(l => /\\(?:pm|mp|sqrt|[dt]?frac|times|cdot|div|leq?|geq?|neq?|pi|approx|infty)\b/.test(l) ? one(l) : l).join('\n');
    }
    return res;
  }
  function md(src) { // small, safe markdown: code blocks, tables, inline code, bold, italics, links, bullets
    const blocks = [], stash = h => { blocks.push(h); return '\u0000' + (blocks.length - 1) + '\u0000'; };
    const inl = x => x.replace(/`([^`\n]+)`/g, '<code>$1</code>').replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>').replace(/(^|[^*\w])\*([^*\s][^*\n]*?)\*(?![*\w])/g, '$1<i>$2</i>')
      .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    let t = esc(texPlain(src)).replace(/```(\w*)\n?([\s\S]*?)```/g, (_, l, c) => stash('<pre><button class="cc" type="button">Copy</button><code>' + c.replace(/\n$/, '') + '</code></pre>'));
    // Tables: a "| a | b |" header line, then a "| --- | :---: |" line, then the rows.
    const SEP = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/, row = l => /^\s*\|/.test(l), cells = l => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim());
    const ls = t.split('\n'), out = [];
    for (let k = 0; k < ls.length; k++) {
      if (row(ls[k]) && k + 1 < ls.length && SEP.test(ls[k + 1]) && ls[k + 1].includes('-')) {
        const head = cells(ls[k]), al = cells(ls[k + 1]).map(c => /^:-+:$/.test(c) ? 'center' : /-:$/.test(c) ? 'right' : 'left'); let h = '<div class="tw"><table><thead><tr>';
        head.forEach((c, n) => { h += '<th style="text-align:' + (al[n] || 'left') + '">' + inl(c) + '</th>'; }); h += '</tr></thead><tbody>';
        k += 2; for (; k < ls.length && row(ls[k]); k++) { const cs = cells(ls[k]); h += '<tr>'; head.forEach((_, n) => { h += '<td style="text-align:' + (al[n] || 'left') + '">' + inl(cs[n] || '') + '</td>'; }); h += '</tr>'; }
        k--; out.push(stash(h + '</tbody></table></div>'));
      } else out.push(ls[k]);
    }
    t = inl(out.join('\n')).replace(/^#{1,3} +(.+)$/gm, '<b>$1</b>').replace(/^[ \t]*[-*] +/gm, '• ').replace(/\n/g, '<br>');
    return t.replace(/\u0000(\d+)\u0000/g, (_, i) => blocks[+i]);
  }
  function add(cls, html) { const d = document.createElement('div'); d.className = 'm ' + cls; d.innerHTML = html; const log = $('log'); log.querySelectorAll('.hint,.chips2').forEach(n => n.remove()); log.append(d); log.scrollTop = log.scrollHeight; return d; }
  function setBusy(b) { busy = b; $('send').textContent = b ? '■' : '↑'; $('send').title = b ? 'Stop' : 'Send (Enter)'; }
  async function ask(text, opts) {
    opts = opts || {};
    text = String(text || '').trim(); if (!text && shot) text = 'What is on my screen? Explain it and point out anything important or wrong.';
    if (!text || busy) return;
    // "play chess", "click ...", "open ...": offer to do it with Do it for me instead of a reply that says it can't click
    if (!opts.noAgent && !opts.reuse && D && D.agent && !$('agentBtn').classList.contains('hidden') && /^\s*(?:please\s+)?(?:(?:can|could|will|would) you\s+)?(?:play|click|open|type|press|scroll|drag|fill in|fill out|go to|navigate to|switch to|move)\b/i.test(text)) { $('in').value = ''; grow(); openAgent(text, true); return; }
    if (D && typeof D.openApp === 'function') {
      const om = text.match(/^(?:please\s+)?(?:open|launch|switch\s+to|start)\s+([a-z0-9][a-z0-9 ._-]{0,30}?)(?:\s+(?:for\s+me|app|please|now))?(?:\s+(?:and|then)\s+(.+))?[.!?]*$/i);
      if (om && om[1] && !/^(this|that|it|the|a|an|my\s+screen|a\s+new)/i.test(om[1].trim())) {
        const appQuery = om[1].trim(), rest = (om[2] || '').trim();
        lastQ = rest || text; $('in').value = ''; grow(); add('u', esc(text)); hideClip();
        const res = await D.openApp(appQuery).catch(err => ({ ok: false, error: err.message }));
        if (res && res.ok) {
          const opened = res.app || appQuery;
          if (rest) {
            $('in').value = rest; grow();
            add('s', '<b>Opened ' + esc(opened) + ' ✓</b><div class="hint" style="margin-top:4px">Ready for “' + esc(rest) + '” — press <strong>🤖 Do it for me</strong> to continue inside ' + esc(opened) + '.</div>');
          } else {
            add('s', '<b>Opened ' + esc(opened) + ' ✓</b>');
          }
          return;
        }
        if (res && res.error) { add('s err', esc(res.error)); return; }
      }
    }
    if (!shot && !live && NEEDS_SCREEN.test(text)) { const c = await askShare(text); if (c === 'cancel') return; }
    let sendText = text; if (docs.length) { sendText = docs.map(d => '[File: ' + d.name + ']\n' + d.text.slice(0, 12000)).join('\n\n') + '\n\n' + text; docs = []; }
    let pic = shot; const manualPic = !!pic; shot = null; renderShot(); closePicker();
    const shouldUseLive = !pic && !!live && (forceNextLive || liveMode === 'live' || NEEDS_SCREEN.test(text) || !!opts.factCheck);
    const forcedLive = forceNextLive;
    forceNextLive = false;
    if (live) renderLive();
    let skipRedundantImg = false;
    if (shouldUseLive) {
      const ls = opts.factCheck ? await liveShot(sendText, true) : await liveShot(sendText);
      // Never answer a screen question blind: with no picture Sam would guess (and get it wrong), so say so and keep the question.
      if (!ls && (forcedLive || liveMode === 'live' || NEEDS_SCREEN.test(text))) { add('s err', 'I couldn’t see your screen just now, so I won’t guess. Try again in a second, or press <b>Snip</b> / <b>Share screen or window</b>.'); $('in').value = text; try { grow(); } catch {} return; }
      if (ls) {
        // Performance & cost efficiency: if the screen hasn't changed at all since our last uploaded frame in this chat,
        // skip re-uploading the high-res image on pure follow-up questions (text-only /api/chat already has full memory!).
        if (!forcedLive && !opts.factCheck && !NEEDS_SCREEN.test(text) && convId && lastSentConv === convId && ls.grid && lastSentGrid && maxBlockDiff(ls.grid, lastSentGrid) < 6) {
          skipRedundantImg = true;
        } else {
          pic = ls.pic; sendText = ls.text; if (ls.grid) pic.grid = ls.grid;
        }
      }
    }
    lastQ = text; $('in').value = ''; grow(); if (!opts.reuse) add('u', (manualPic && pic ? '<img src="' + pic.url + '" alt="" style="max-width:100%;border-radius:8px;display:block;margin-bottom:6px">' : '') + esc(text)); hideClip();
    if (pic && !skipRedundantImg) return askAboutImage(sendText, pic, !manualPic, { factCheck: !!opts.factCheck });
    const el = add('s typing', '<span class="ov-work"><span class="wlbl">Working</span></span>'); let answer = '', needScreen = false; setBusy(true); ctrl = new AbortController();
    try {
      const r = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctrl.signal, credentials: 'same-origin',
        body: JSON.stringify({ message: sendText, conversationId: convId || undefined, speed: $('speed').value, mode: 'chat', screenAware: !opts.noScreenAI }) });
      if (r.status === 401) { el.className = 'm s err'; el.innerHTML = 'You need to sign in to Ezer first. <button id="signin" class="ib">Open Ezer</button>'; $('signin').onclick = () => D ? D.openMain() : window.open('/', '_blank'); return; }
      if (!r.ok || !r.body) { const d = await r.json().catch(() => ({})); throw new Error(d.error || 'Sam couldn’t answer just now.'); }
      const reader = r.body.getReader(), dec = new TextDecoder(); let buf = '';
      for (;;) {
        const { value, done } = await reader.read(); if (done) break;
        buf += dec.decode(value, { stream: true }); const evs = buf.split('\n\n'); buf = evs.pop();
        for (const ev of evs) {
          if (!ev.startsWith('data: ')) continue; let d; try { d = JSON.parse(ev.slice(6)); } catch { continue; }
          if (d.error) throw new Error(d.error);
          if (d.conversationId) { convId = d.conversationId; saveConv(); }
          if (d.needScreen) needScreen = true;
          if (d.status && !answer) el.innerHTML = '<span class="hint">' + esc(d.status) + '</span>';
          if (d.final != null) { answer = d.final; if (!/^\s*\[\[/.test(answer)) el.innerHTML = md(answer); }
          if (d.delta) { answer += d.delta; if (!/^\s*\[\[/.test(answer)) el.innerHTML = md(answer.replace(/\[\[SAM-UPGRADE:[\s\S]*$/, '')); $('log').scrollTop = $('log').scrollHeight; }
        }
      }
      if (needScreen || /\[\[NEED_SCREEN\]\]/.test(answer)) { // Sam decided it needs to see the screen: use live stream right away if active, else ask permission
        el.remove(); setBusy(false); ctrl = null;
        if (live) { const ls = await liveShot(text); if (ls) return askAboutImage(ls.text, ls.pic, true); }
        const c = await askShare(text); if (c === 'cancel') return;
        if (live) { const ls = await liveShot(text); if (ls) return askAboutImage(ls.text, ls.pic, true); }
        return ask(text, { reuse: true, noScreenAI: true });
      }
      el.classList.remove('typing');
      setCompactSummary(answer);
      const a = document.createElement('div'); a.className = 'acts';
      const cp = document.createElement('button'); cp.textContent = 'Copy'; cp.onclick = () => { navigator.clipboard.writeText(answer).then(() => { cp.textContent = 'Copied'; setTimeout(() => cp.textContent = 'Copy', 1200); }).catch(() => {}); };
      const rg = document.createElement('button'); rg.textContent = 'Ask again'; rg.onclick = () => ask(text);
      a.append(cp, rg); addInsertBtn(a, answer); el.append(a);
    } catch (e) {
      if (e.name === 'AbortError') { el.classList.remove('typing'); if (!answer) el.remove(); else el.innerHTML = md(answer + '\n\n_(stopped)_'); }
      else { el.className = 'm s err'; el.textContent = e.message || 'Something went wrong.'; }
    } finally { el.classList?.remove('typing'); setBusy(false); ctrl = null; $('in').focus(); }
  }

  // ---- let Sam see a window or the whole screen (with SSE progress, live citations, and zero-retention support)
  function linkInlineCites(html, sources) {
    if (!sources || !sources.length) return html;
    const byN = new Map(sources.map(s => [String(s.n), s]));
    return html.replace(/\[(\d{1,2})\]/g, (m, n) => {
      const s = byN.get(n);
      if (!s || !/^https?:\/\//i.test(s.url)) return m;
      return '<a class="cite-inline" href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer" title="' + esc(s.title) + '">[' + n + ']</a>';
    });
  }
  async function askAboutImage(text, pic, silentLive, opts) {
    opts = opts || {};
    const el = add('s typing', '<span class="ov-work"><span class="wlbl">' + (silentLive ? 'Working' : ('Looking at ' + esc(pic.name || 'your screen') + '…')) + '</span></span>'); setBusy(true); ctrl = new AbortController();
    try {
      const uploadBlob = pic.screen ? await maskNotifZone(pic.blob) : pic.blob;
      const fd = new FormData();
      fd.append('image', uploadBlob, 'screen.jpg');
      fd.append('message', text);
      fd.append('screen', '1');
      fd.append('stream', '1');
      fd.append('speed', $('speed').value);
      if (opts.factCheck) fd.append('factCheck', '1');
      if (zeroRetention) fd.append('zeroRetention', '1');
      if (convId && !zeroRetention) fd.append('conversationId', convId);
      const r = await fetch('/api/analyse-image', { method: 'POST', body: fd, signal: ctrl.signal, credentials: 'same-origin', headers: { Accept: 'text/event-stream' } });
      if (r.status === 401) { el.className = 'm s err'; el.textContent = 'Sign in to Ezer first.'; return; }
      let d = {};
      if (r.ok && /text\/event-stream/i.test(r.headers.get('content-type') || '') && r.body) {
        const reader = r.body.getReader(), dec = new TextDecoder(); let buf = '';
        for (;;) {
          const { value, done } = await reader.read(); if (done) break;
          buf += dec.decode(value, { stream: true }); const evs = buf.split('\n\n'); buf = evs.pop();
          for (const ev of evs) {
            if (!ev.startsWith('data: ')) continue; let msg; try { msg = JSON.parse(ev.slice(6)); } catch { continue; }
            if (msg.error) throw new Error(msg.error);
            if (msg.conversationId) { convId = msg.conversationId; saveConv(); }
            if (msg.status && !msg.final) el.innerHTML = '<span class="hint">' + esc(msg.status) + '</span>';
            if (msg.final != null || msg.done) d = { ...d, ...msg, answer: msg.final != null ? msg.final : msg.answer };
          }
        }
      } else {
        d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || 'Sam couldn\u2019t read that image.');
      }
      if (d.conversationId) { convId = d.conversationId; saveConv(); }
      if (pic.grid && convId && !zeroRetention) { lastSentGrid = pic.grid; lastSentConv = convId; }
      el.classList.remove('typing');
      const ans = d.answer || '';
      el.innerHTML = linkInlineCites(md(ans), d.sources);
      setCompactSummary(ans);
      if (Array.isArray(d.sources) && d.sources.length) {
        const cbox = document.createElement('div'); cbox.className = 'cites';
        d.sources.forEach(s => {
          if (!/^https?:\/\//i.test(s.url || '')) return;
          const a = document.createElement('a'); a.href = s.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.title = s.title || s.url;
          a.innerHTML = '<b>[' + esc(String(s.n)) + ']</b> ' + esc(s.host || s.title || 'Source');
          cbox.append(a);
        });
        if (cbox.childElementCount) el.append(cbox);
      }
      if (d.ephemeral) {
        const tag = document.createElement('div'); tag.className = 'ephem-tag'; tag.textContent = '🛡️ Private screen mode — frame not saved';
        el.append(tag);
      }
      const a = document.createElement('div'); a.className = 'acts';
      const cp = document.createElement('button'); cp.textContent = 'Copy'; cp.onclick = () => { navigator.clipboard.writeText(ans).then(() => { cp.textContent = 'Copied'; setTimeout(() => cp.textContent = 'Copy', 1200); }).catch(() => {}); };
      const rg = document.createElement('button'); rg.textContent = 'Ask again'; rg.onclick = () => ask(text, { factCheck: !!opts.factCheck });
      a.append(cp, rg); addInsertBtn(a, ans); el.append(a);
      $('log').scrollTop = $('log').scrollHeight;
    } catch (e) { if (e.name === 'AbortError') el.remove(); else { el.className = 'm s err'; el.textContent = e.message || 'Something went wrong.'; } }
    finally { el.classList?.remove('typing'); setBusy(false); ctrl = null; $('in').focus(); }
  }
  function addInsertBtn(actsEl, answerText) {
    if (!D || typeof D.insertText !== 'function' || !answerText) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = 'Insert into window…';
    btn.onclick = async () => {
      const pk = $('picker');
      pk.innerHTML = '<h4>Choose which window to paste into (asks confirmation every time)</h4><div class="hint">Loading open windows…</div>';
      pk.classList.remove('hidden');
      const res = await D.listApps().catch(() => ({ apps: [] }));
      const apps = res.apps || [];
      if (!apps.length) { pk.innerHTML = '<div class="hint">No other open apps found.</div>'; return; }
      pk.innerHTML = '<h4>Choose target window (asks confirmation every time)</h4><div class="chips2"></div>';
      const box = pk.querySelector('.chips2');
      apps.forEach(name => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = name;
        b.onclick = async () => {
          closePicker();
          const r = await D.insertText(name, answerText).catch(err => ({ ok: false, error: err.message }));
          if (r && r.ok) { btn.textContent = 'Inserted ✓'; setTimeout(() => btn.textContent = 'Insert into window…', 1600); }
          else if (r && !r.cancelled && r.error) add('s err', esc(r.error));
        };
        box.append(b);
      });
      const cancel = document.createElement('button'); cancel.type = 'button'; cancel.textContent = 'Cancel'; cancel.onclick = closePicker;
      box.append(cancel);
    };
    actsEl.append(btn);
  }
  function renderSmartChips() {
    const box = $('smartChips'); if (!box) return;
    const ctxName = (shot && shot.name) || (live && live.name) || '';
    if (!ctxName) { box.classList.add('hidden'); box.innerHTML = ''; return; }
    let chips;
    if (/\b(code|visual studio|cursor|xcode|terminal|iterm|github|gitlab|stack overflow|console)\b/i.test(ctxName)) {
      chips = [
        ['Explain error', 'Explain the error or code on my screen and how to fix it.', false],
        ['Optimise code', 'Review the code on my screen and suggest concrete improvements.', false],
        ['Fact-check', 'Fact-check the technical claim or docs on my screen with live sources.', true]
      ];
    } else if (/\b(frost|sparx|mymaths|seneca|quizlet|khan|pdf|preview|notes|docs|notion|slides|wikipedia)\b/i.test(ctxName)) {
      chips = [
        ['Fact-check this', 'Fact-check the main claim on my screen with live sources.', true],
        ['Summarise', 'Summarise what is on my screen in clear bullet points.', false],
        ['Turn into flashcards', 'Turn the key concepts on my screen into 5 concise Q&A study flashcards.', false]
      ];
    } else {
      chips = [
        ['Fact-check this', 'Fact-check the main claim on my screen with live sources.', true],
        ['Summarise page', 'Summarise what is on my screen in clear bullet points.', false],
        ['Turn into flashcards', 'Turn the key points on my screen into concise Q&A study flashcards.', false]
      ];
    }
    box.innerHTML = '';
    chips.forEach(([label, prompt, fc]) => {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = label;
      b.onclick = () => ask(prompt, { factCheck: fc });
      box.append(b);
    });
    box.classList.remove('hidden');
  }
  function renderShot() {
    const b = $('shotbar'); b.innerHTML = ''; if (!shot && !docs.length) { b.classList.add('hidden'); renderSmartChips(); return; }
    if (shot) { const i = document.createElement('img'); i.src = shot.url; i.alt = ''; b.append(i); }
    const t = document.createElement('span'); t.textContent = 'Sam will see: ' + [shot ? (shot.name || 'your screen') : '', ...docs.map(d => d.name)].filter(Boolean).join(', ');
    const x = document.createElement('button'); x.className = 'ib'; x.textContent = '✕'; x.title = 'Remove'; x.onclick = () => { shot = null; docs = []; renderShot(); };
    b.append(t, x); b.classList.remove('hidden'); renderSmartChips();
  }

  // ---- live watching: pick a window/screen once; Sam sees a fresh view every time you ask (the preview updates every few seconds)
  let liveTimer = null, ringTimer = null;
  // Motion: while live, a small frame is kept every second (last ~6s). When you ask, Sam gets a fresh sharp picture of the screen
  // plus a strip of those earlier moments (oldest left), so he can tell what you just scrolled, clicked or changed.
  const RING_MAX = 12, RING_MS = 500, STRIP_FRAMES = 8; // two small frames a second: the strip covers the last ~4s in half-second steps
  function stripLayout(count, width, ar) { const n = Math.max(1, count), tw = Math.floor(width / n), th = Math.round(tw * (ar || 0.625)); return { n, tw, th, label: 18 }; }
  async function tickRing() {
    if (!live || document.hidden || capBusy) return; const l = live, f = await liveFrame(false); if (!f || live !== l) return;
    const g = await frameGrid(f.blob);
    const r = l.ring || (l.ring = []);
    const changed = !l.lastRingGrid || !g || maxBlockDiff(g, l.lastRingGrid) >= 4;
    if (changed || !r.length) {
      l.lastRingGrid = g;
      r.push({ t: Date.now(), blob: f.blob }); while (r.length > RING_MAX || (r.length && Date.now() - r[0].t > 8000)) r.shift();
      renderLive(f.url);
    }
    if (l.lastUrl && /^blob:/.test(l.lastUrl)) URL.revokeObjectURL(l.lastUrl); l.lastUrl = f.url; // don't leak a picture every half second
  }
  async function withMotion(f) { // f = the sharp current frame; returns { pic, note }
    const ring = live && live.ring ? live.ring.slice(-STRIP_FRAMES) : [];
    if (ring.length < 2 || !f.blob || !window.createImageBitmap) return { pic: f, note: '' };
    try {
      const main = await createImageBitmap(f.blob), W = main.width, L = stripLayout(ring.length, W, main.height / main.width), c = document.createElement('canvas'), x = c.getContext('2d');
      c.width = W; c.height = main.height + L.th + L.label; x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height); x.drawImage(main, 0, 0);
      x.font = '12px sans-serif'; x.textBaseline = 'middle'; const now = Date.now();
      for (let i = 0; i < ring.length; i++) {
        const im = await createImageBitmap(ring[i].blob), px = i * L.tw; x.drawImage(im, px, main.height + L.label, L.tw - 2, L.th);
        x.fillStyle = '#fff'; x.fillText(((now - ring[i].t) / 1000).toFixed(1) + 's ago', px + 4, main.height + L.label / 2);
      }
      const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.82));
      return { pic: { blob, url: f.url, name: f.name, screen: f.screen }, note: '[Live view: the big picture is the screen right now. The small row under it shows the last few seconds before, oldest on the left, so you can tell what the user just scrolled, clicked or changed. Answer about the big picture unless they ask about movement or what just happened.]\n' };
    } catch { return { pic: f, note: '' }; }
  }
  async function liveShot(text, noMotion) { // fresh frame + recent motion for a live question
    const f = (await liveFrame(true)) || (live && live.frame); if (!f) return null;
    const grid = await frameGrid(f.blob);
    if (noMotion) return { pic: f, text, grid };
    const m = await withMotion(f); return { pic: m.pic, text: m.note + text, grid };
  }
  let capBusy = 0; // a capture is running: the half-second ticks wait so they never collide with it
  async function liveFrame(full, quiet) {
    if (!live) return null;
    capBusy++;
    try {
      if (live.stream) { const v = live.video, c = document.createElement('canvas'), sc = Math.min(1, (full ? 1600 : 320) / (v.videoWidth || 1)); c.width = Math.max(1, v.videoWidth * sc); c.height = Math.max(1, v.videoHeight * sc);
        c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', full ? 0.82 : 0.6)); return { blob, url: URL.createObjectURL(blob), name: live.name, screen: !!live.screen }; }
      const c = await D.capture(live.id, { live: true, width: full ? 1600 : 320 });
      if (c.needsPermission) { stopLive(); add('s err', 'Turn on Screen Recording for Ezer in System Settings, then reopen Ezer.'); return null; }
      if (c.error || !c.jpeg) { if (full && !quiet) add('s err', esc(c.error || 'Couldn\u2019t see that window any more. Pick it again.')); return null; }
      return { blob: dataUrlToBlob(c.jpeg), url: c.jpeg, name: live.name, screen: !!c.screen || !!live.screen };
    } catch { return null; }
    finally { capBusy--; }
  }
  function renderLive(thumb) {
    const b = $('livebar'); if (!live) { b.classList.add('hidden'); b.innerHTML = ''; return; }
    if (!b.firstChild) {
      const d = document.createElement('span'); d.className = 'dot'; const i = document.createElement('img'); i.id = 'liveimg'; i.alt = '';
      const t = document.createElement('span'); t.id = 'livetxt';
      const once = document.createElement('button'); once.type = 'button'; once.id = 'liveonce'; once.className = 'ib';
      once.onclick = () => { forceNextLive = !forceNextLive; renderLive(); $('in').focus(); };
      const modeBtn = document.createElement('button'); modeBtn.type = 'button'; modeBtn.id = 'livemode'; modeBtn.className = 'ib';
      modeBtn.onclick = () => {
        liveMode = liveMode === 'live' ? 'smart' : 'live';
        try { localStorage.setItem('ezerOvLiveMode', liveMode); } catch {}
        renderLive(); $('in').focus();
      };
      const x = document.createElement('button'); x.type = 'button'; x.className = 'ib'; x.textContent = '✕'; x.title = 'Stop watching'; x.onclick = stopLive;
      b.append(d, i, t, once, modeBtn, x); b.classList.remove('hidden');
    }
    const lt = $('livetxt');
    if (lt) lt.textContent = (liveMode === 'live' ? 'Live (silent): ' : 'Smart (on demand): ') + live.name;
    const ob = $('liveonce');
    if (ob) {
      ob.textContent = forceNextLive ? '👁 Next: ON' : '👁 See next';
      ob.title = 'Let Sam silently look at the screen on your next question';
      ob.classList.toggle('on', forceNextLive);
      ob.style.display = liveMode === 'live' ? 'none' : '';
    }
    const mb = $('livemode');
    if (mb) {
      mb.textContent = liveMode === 'live' ? 'Live' : 'Smart';
      mb.title = liveMode === 'live' ? 'Live: Sam silently sees your screen and answers (no photo posted in chat). Click for Smart mode.' : 'Smart: only checks your screen when your question mentions it. Click for Live mode.';
      mb.classList.toggle('on', liveMode === 'live');
    }
    if (thumb && $('liveimg')) $('liveimg').src = thumb;
  }
  async function tickLive() { if (!live || document.hidden || busy) return; const f = await liveFrame(true, true); if (f && live) { live.frame = f; renderLive(f.url); } }
  function startLive(src) { stopLive(); live = src; live.ring = []; forceNextLive = false; renderLive(); renderSmartChips(); tickLive(); liveTimer = setInterval(tickLive, 6000); ringTimer = setInterval(tickRing, RING_MS); if (D) D.sharing(true); }
  function stopLive() { if (liveTimer) clearInterval(liveTimer); liveTimer = null; if (ringTimer) clearInterval(ringTimer); ringTimer = null; if (live) live.ring = []; forceNextLive = false; if (live && live.stream) live.stream.getTracks().forEach(t => t.stop()); live = null; renderLive(); renderSmartChips(); if (D) D.sharing(false); }

  // ---- "Sam wants to look at your screen": asked only when your question is about what you're seeing; Esc stops it any time
  const NEEDS_SCREEN = /\b(my screen|the screen|on screen|on my display|this (page|window|tab|app|error|code|screen|image|site|website|chart|email|message|file|document|question|problem|bug)|what('s| is| am i) (this|that|wrong|happening|on|looking)|what does this say|look(ing)? at (this|that|my|the)|(can|do) you see|take a look|see (this|what)|screenshot|(explain|fix|solve|read|check|summarize|summarise|translate|help with) (this|that|it)|what('s| is| are) the (answer|solution|result|mistake|issue)s?(?! to (life|everything|the universe))|(give me|tell me|show me|what's) the (answer|solution)s?|next (one|question|problem)|(answer|solve|do) (it|that|them|the (next )?(question|problem))|my (next )?questions?)\b|^\s*(solve|answer|fix|explain|read|check|translate|summari[sz]e|continue|next|go)\W*$/i;
  function askShare(text) {
    return new Promise(resolve => {
      const el = add('s', 'To answer that, Sam needs to see your screen. <span class="hint">Sharing stays on until you press <kbd>Esc</kbd>.</span><div class="acts" style="margin-top:8px"></div>'), a = el.querySelector('.acts');
      const mk = (label, fn) => { const b = document.createElement('button'); b.textContent = label; b.onclick = async () => { el.remove(); resolve(await fn()); }; a.append(b); };
      mk('Share my screen', async () => {
        if (!D) { try { const st = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false }), v = document.createElement('video'); v.srcObject = st; v.muted = true; await v.play();
          st.getVideoTracks()[0].onended = stopLive; startLive({ stream: st, video: v, name: 'the shared window' }); return 'ok'; } catch { return 'cancel'; } }
        const r = await D.sources().catch(() => ({ sources: [] })); const scr = (r.sources || []).find(x => x.screen);
        if (r.needsPermission) { add('s err', 'Turn on Screen Recording for Ezer in System Settings (it opens when you press the button below), then reopen Ezer.'); D.screenSettings(); $('in').value = text; grow(); return 'cancel'; }
        if (!scr) { add('s err', 'I couldn\u2019t find a screen to share.'); return 'cancel'; }
        startLive({ id: scr.id, name: scr.name || 'your screen' }); return 'ok'; });
      mk('Pick a window…', async () => { $('in').value = text; grow(); pickScreen(); return 'cancel'; });
      mk('Answer without it', async () => 'ok');
      $('log').scrollTop = $('log').scrollHeight;
    });
  }

  // ---- "Quickly share content with Ezer" row: screenshots + files, each only after you click
  const shareStatus = t => { $('shareStatus').textContent = t; };
  let screenOn = !D; // web: the browser asks every time; desktop: depends on the Mac's Screen Recording switch
  async function refreshShareRow() {
    if (D) { try { screenOn = !!(await D.screenStatus()).granted; } catch { screenOn = false; } }
    $('cam').textContent = screenOn ? 'Share screen or window' : 'Turn on screenshots'; $('cam').classList.toggle('on', screenOn);
    $('files').textContent = filesUsed ? 'Add a file' : 'Turn on file sharing';
    shareStatus(screenOn ? 'Sam only sees what you pick · Esc stops sharing' : 'Needs additional permission');
  }
  let filesUsed = false; try { filesUsed = localStorage.getItem('ezerOvFiles') === '1'; } catch {}
  $('files').onclick = () => $('fileInput').click();
  $('fileInput').onchange = () => { const l = [...$('fileInput').files]; $('fileInput').value = ''; handleFiles(l); };
  async function handleFiles(list) {
    if (!list.length) return;
    try { localStorage.setItem('ezerOvFiles', '1'); filesUsed = true; } catch {} refreshShareRow();
    for (const f of list.slice(0, 5)) {
      if (/^image\//.test(f.type)) { setShot(f, f.name); continue; }
      try { const fd = new FormData(); fd.append('file', f); const r = await fetch('/api/documents/text', { method: 'POST', body: fd, credentials: 'same-origin' }); const d = await r.json().catch(() => ({}));
        if (!r.ok || !d.text) throw new Error(d.error || 'No readable text in ' + f.name); docs.push({ name: f.name, text: d.text }); renderShot(); }
      catch (e) { add('s err', esc(e.message || 'Couldn\u2019t read that file.')); }
    }
    $('in').focus();
  }
  function closePicker() { $('picker').classList.add('hidden'); $('picker').innerHTML = ''; }
  function setShot(blob, name) { shot = { blob, url: URL.createObjectURL(blob), name }; renderShot(); closePicker(); $('in').focus(); }
  const dataUrlToBlob = u => { const [h, b] = u.split(','), m = /:(.*?);/.exec(h)[1], bin = atob(b), a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return new Blob([a], { type: m }); };
  const confirmLiveWeb = () => window.confirm('Keep watching it live?\n\nOK = Sam sees a fresh view every time you ask.\nCancel = just one screenshot.');
  async function pickScreen() {
    const pk = $('picker'); if (!pk.classList.contains('hidden')) { closePicker(); return; }
    const wantLive = () => !!(pk.querySelector('#liveopt') && pk.querySelector('#liveopt').checked);
    if (!D) { // in the browser: the normal "share a window or tab" chooser; the stream stays open so Sam can watch it live
      try {
        const st = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false }), v = document.createElement('video'); v.srcObject = st; v.muted = true; await v.play();
        if (confirmLiveWeb()) { st.getVideoTracks()[0].onended = stopLive; startLive({ stream: st, video: v, name: 'the shared window' }); return; }
        await new Promise(r => setTimeout(r, 250)); const c = document.createElement('canvas'), sc = Math.min(1, 1600 / v.videoWidth); c.width = v.videoWidth * sc; c.height = v.videoHeight * sc;
        c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); st.getTracks().forEach(t => t.stop());
        const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.82)); setShot(blob, 'the shared window');
      } catch (e) { if (e.name !== 'NotAllowedError') add('s err', esc(e.message || 'Couldn\u2019t share the screen.')); }
      return;
    }
    pk.classList.remove('hidden'); pk.textContent = 'Finding windows…';
    const r = await D.sources().catch(() => ({ sources: [] })); pk.innerHTML = '';
    if (r.needsPermission) { const p = document.createElement('div'); p.className = 'perm'; p.innerHTML = 'Mac needs your OK first: turn on <b>Ezer</b> under Screen Recording, then reopen Ezer. '; const b = document.createElement('button'); b.textContent = 'Open settings'; b.onclick = () => D.screenSettings(); p.append(b); pk.append(p); }
    if (!r.sources || !r.sources.length) { pk.append('Nothing to show.'); return; }
    { const lo = document.createElement('label'); lo.className = 'live-opt'; lo.innerHTML = '<input type="checkbox" id="liveopt" checked> Watch it live (Sam sees a fresh view each time you ask)'; pk.append(lo); }
    const mk = (title, list) => { if (!list.length) return; const h = document.createElement('h4'); h.textContent = title; const g = document.createElement('div'); g.className = 'grid';
      list.forEach(s => { const b = document.createElement('button'); b.className = 'it' + (s.sensitive ? ' sens' : ''); b.type = 'button'; if (s.thumb) { const im = document.createElement('img'); im.src = s.thumb; im.alt = ''; b.append(im); } const sp = document.createElement('span'); sp.textContent = s.name; b.append(sp);
        if (s.sensitive) { const tg = document.createElement('span'); tg.className = 'sens-tag'; tg.textContent = '🔒 Sensitive window'; b.append(tg); }
        b.onclick = async () => {
          if (s.sensitive && !window.confirm('“' + s.name + '” may contain private or sensitive information. Share it with Ezer anyway?')) return;
          const lv = wantLive(); if (lv) { closePicker(); startLive({ id: s.id, name: s.name, screen: !!s.screen }); $('in').focus(); return; } pk.textContent = 'Capturing…'; const c = await D.capture(s.id).catch(e => ({ error: e.message }));
          if (c.needsPermission) { closePicker(); add('s err', 'Turn on Screen Recording for Ezer in System Settings, then reopen Ezer.'); return; }
          if (c.error || !c.jpeg) { closePicker(); add('s err', esc(c.error || 'Couldn\u2019t capture that.')); return; }
          setShot(dataUrlToBlob(c.jpeg), c.name || s.name); }; g.append(b); }); pk.append(h, g); };
    // Privacy-first: show individual windows first, whole screen below (with notifications blurred).
    mk('Windows (recommended)', r.sources.filter(s => !s.screen)); mk('Whole screen (notifications auto-blurred)', r.sources.filter(s => s.screen));
  }
  $('cam').onclick = async () => { if (D && !screenOn) { await D.requestScreen().catch(() => {}); await refreshShareRow(); if (!screenOn) { shareStatus('Turn on Ezer under Screen Recording, then reopen Ezer'); return; } } pickScreen(); };

  // ---- empty state: suggestions, and pick up the last chat if it was recent
  const SUGGEST = [['What\u2019s on my screen?', 'What is on my screen? Explain it and point out anything important or wrong.'], ['Summarize my clipboard', null], ['Explain this error', 'Explain the error on my screen and how to fix it.'], ['Write a reply', null], ['Plan my day', 'Help me plan my day. Ask me what I have on first.']];
  function showStart(resumed) {
    const log = $('log'); log.innerHTML = '';
    const h = document.createElement('div'); h.className = 'hint';
    h.textContent = resumed ? 'Continuing your last chat \u00b7 press New to start fresh' : 'Enter sends \u00b7 Shift+Enter new line \u00b7 \u2191 repeats your last question \u00b7 Esc stops sharing, then hides';
    log.append(h);
    if (!resumed) { const row = document.createElement('div'); row.className = 'chips2';
      SUGGEST.forEach(([label, prompt]) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label;
        b.onclick = () => { if (prompt) ask(prompt); else if (clipText) ask((label.startsWith('Summ') ? 'Summarize this in a few bullet points:' : 'Write a short, friendly reply to this message:') + '\n\n' + clipText.slice(0, 8000)); else { $('in').value = label.startsWith('Summ') ? 'Summarize: ' : 'Write a reply to: '; grow(); $('in').focus(); } };
        row.append(b); }); log.append(row); }
  }
  const saveConv = () => { try { if (convId) localStorage.setItem('ezerOvConv', JSON.stringify({ id: convId, t: Date.now() })); else localStorage.removeItem('ezerOvConv'); } catch {} };
  try { const r = JSON.parse(localStorage.getItem('ezerOvConv') || 'null'); if (r && r.id && Date.now() - r.t < 10 * 60 * 1000 && /^[A-Za-z0-9_-]{1,64}$/.test(String(r.id)) && !new URLSearchParams(location.search).get('c')) { convId = String(r.id); } } catch {}
  $('log').addEventListener('click', e => { const b = e.target.closest && e.target.closest('.cc'); if (!b) return; const c = b.parentElement.querySelector('code'); navigator.clipboard.writeText(c ? c.textContent : '').then(() => { b.textContent = 'Copied'; setTimeout(() => b.textContent = 'Copy', 1200); }).catch(() => {}); });
  // ---- clipboard shortcuts
  const ACTIONS = [['Explain', 'Explain this simply:'], ['Summarize', 'Summarize this in a few bullet points:'], ['Fix writing', 'Fix the spelling and grammar, keep my tone, and give only the corrected text:'], ['Translate', 'Translate this into English (or into Spanish if it is already English):'], ['Reply', 'Write a short, friendly reply to this message:']];
  // Whatever the desktop bridge hands back (string, {text}, even a stray Promise) becomes plain text, never "[object Promise]".
  async function clipText0(v) { try { v = await v; } catch { return ''; } if (v && typeof v === 'object') v = v.text != null ? v.text : ''; v = typeof v === 'string' ? v : ''; return /^\[object \w+\]$/.test(v.trim()) ? '' : v; }
  function showClip(t) {
    t = typeof t === 'string' ? t.trim() : ''; clipText = t; const box = $('clip'); box.innerHTML = '';
    if (!t || t.length < 2) { box.classList.add('hidden'); return; }
    const q = document.createElement('q'); q.textContent = 'Clipboard: ' + t.slice(0, 90).replace(/\s+/g, ' ') + (t.length > 90 ? '…' : ''); box.append(q);
    const ch = document.createElement('div'); ch.className = 'chips';
    ACTIONS.forEach(([n, p]) => { const b = document.createElement('button'); b.textContent = n; b.onclick = () => ask(p + '\n\n' + clipText.slice(0, 8000)); ch.append(b); });
    box.append(ch); box.classList.remove('hidden');
  }
  function hideClip() { $('clip').classList.add('hidden'); }
  async function refreshClip() { try { showClip(D && D.clipboard ? await clipText0(D.clipboard()) : ''); } catch { hideClip(); } }
  // ---- input
  function grow() { const t = $('in'); t.style.height = 'auto'; t.style.height = Math.min(140, t.scrollHeight) + 'px'; }
  $('in').addEventListener('input', grow);
  $('in').addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ask($('in').value); }
    else if (e.key === 'ArrowUp' && !$('in').value && lastQ) { e.preventDefault(); $('in').value = lastQ; grow(); }
  });
  $('in').addEventListener('paste', e => { const fl = [...(e.clipboardData && e.clipboardData.files || [])]; if (fl.length) { e.preventDefault(); handleFiles(fl); } });
  ['dragenter', 'dragover'].forEach(n => document.addEventListener(n, e => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); document.body.classList.add('drop'); } }));
  ['dragleave', 'drop'].forEach(n => document.addEventListener(n, e => { if (n === 'drop' || e.target === document.documentElement) document.body.classList.remove('drop'); }));
  document.addEventListener('drop', e => { if (e.dataTransfer && e.dataTransfer.files.length) { e.preventDefault(); handleFiles([...e.dataTransfer.files]); } });

  // ---------- Agent mode: "Do it for me" ----------
  // The user types a task, picks a window or the whole screen, ticks what Ezer may do, then presses Start. The desktop app
  // enforces all of that (and Esc ends it at once); this just runs the look → decide → act loop.
  let agentOn = false, agentCtrl = null;
  function agentStopUI(msg) { agentOn = false; try { agentCtrl && agentCtrl.abort(); } catch {} agentCtrl = null; setBusy(false); if (msg) add('s', '<span class="hint">' + esc(msg) + '</span>'); }
  async function withAgentGrid(dataUrl) { // draw a faint 0.1..0.9 coordinate grid for the AI model (never shown to the user)
    try {
      const blob = dataUrlToBlob(dataUrl);
      if (!window.createImageBitmap) return blob;
      const bm = await createImageBitmap(blob), c = document.createElement('canvas'), x = c.getContext('2d');
      c.width = bm.width; c.height = bm.height; x.drawImage(bm, 0, 0); if (bm.close) bm.close();
      x.save();
      x.strokeStyle = 'rgba(249,115,22,0.34)'; x.lineWidth = 1; x.setLineDash([4, 4]);
      x.font = 'bold 12px -apple-system,sans-serif'; x.textBaseline = 'middle';
      for (let k = 1; k <= 9; k++) {
        const f = k / 10, px = Math.round(c.width * f), py = Math.round(c.height * f), lbl = '0.' + k;
        x.beginPath(); x.moveTo(px, 0); x.lineTo(px, c.height); x.stroke();
        x.beginPath(); x.moveTo(0, py); x.lineTo(c.width, py); x.stroke();
        x.fillStyle = 'rgba(15,17,23,0.82)'; x.fillRect(px - 13, 2, 26, 15); x.fillRect(2, py - 8, 26, 15);
        x.fillStyle = '#fb923c'; x.textAlign = 'center'; x.fillText(lbl, px, 10); x.fillText(lbl, 15, py);
      }
      x.restore();
      return (await new Promise(r => c.toBlob(r, 'image/jpeg', 0.84))) || blob;
    } catch { return dataUrlToBlob(dataUrl); }
  }
  async function runAgent(task, cfg) {
    const st = await D.agent.start(cfg);
    if (!st || !st.ok) { if (!(st && st.cancelled)) add('s err', esc((st && st.error) || 'Couldn’t start.')); if (st && st.needsPermission) D.screenSettings(); return; }
    agentOn = true; setBusy(true); const history = []; let prevSig = '';
    const card = add('s', '<b>Working on it…</b><div class="agsteps"></div><span class="hint">Press <kbd>Esc</kbd> any time to stop and remove all access.</span>'), steps = card.querySelector('.agsteps');
    const line = t => { const d = document.createElement('div'); d.className = 'agline'; d.textContent = t; steps.append(d); $('log').scrollTop = $('log').scrollHeight; };
    try {
      for (let i = 0; i < 80 && agentOn; i++) {
        const sh = await D.agent.shot(); if (!agentOn) break; if (!sh || !sh.jpeg) { line('Couldn’t see the screen: ' + ((sh && sh.error) || 'unknown')); break; }
        const sig = sh.jpeg.length + ':' + [0.2, 0.4, 0.6, 0.8].map(f => sh.jpeg.substr(Math.floor(sh.jpeg.length * f), 40)).join('');
        if (prevSig && sig === prevSig && history.length) history[history.length - 1] += ' → NOTHING CHANGED on screen after this, so it probably did not work';
        prevSig = sig;
        const gridBlob = await withAgentGrid(sh.jpeg);
        const fd = new FormData(); fd.append('image', gridBlob, 'screen.jpg'); fd.append('task', task); fd.append('step', String(i)); fd.append('history', JSON.stringify(history));
        fd.append('speed', $('speed').value || 'fast'); fd.append('click', cfg.click ? '1' : '0'); fd.append('type', cfg.type ? '1' : '0'); agentCtrl = new AbortController();
        const r = await fetch('/api/agent/step', { method: 'POST', body: fd, signal: agentCtrl.signal, credentials: 'same-origin' });
        const d = await r.json().catch(() => ({})); if (!agentOn) break;
        if (!r.ok) { line(d.error || 'Something went wrong.'); break; }
        if (d.say) line(d.say);
        if (d.done || !d.action || d.action.type === 'done') break;
        const res = await D.agent.act(d.action); if (!agentOn) break;
        if (!res || !res.ok) { line((res && res.error) || 'Couldn’t do that.'); break; }
        const coords = d.action.x != null && d.action.y != null ? (' ' + Number(d.action.x).toFixed(2) + ',' + Number(d.action.y).toFixed(2)) : '';
        history.push((d.say || d.action.type) + ' [' + d.action.type + coords + ']'); await new Promise(r => setTimeout(r, 200));
      }
    } catch (e) { if (e.name !== 'AbortError') line('Stopped: ' + (e.message || 'error')); }
    finally { const was = agentOn; agentOn = false; try { await D.agent.stop(); } catch {} setBusy(false); card.querySelector('b').textContent = was ? 'Done.' : 'Stopped.'; }
  }
  async function openAgent(taskArg, fromChat) {
    const task = (typeof taskArg === 'string' && taskArg) || $('in').value.trim() || lastQ; if (busy) return;
    if (!task) { add('s', '<span class="hint">Type what you want Ezer to do first (for example “play chess as white against the computer”), then press <strong>🤖 Do it for me</strong>.</span>'); return; }
    const r = await D.listApps().catch(() => ({ apps: [] })), apps = r.apps || [];
    const lowTask = task.toLowerCase();
    const matchedApp = apps.find(a => lowTask.includes(a.toLowerCase())) || '';
    const el = add('s', '<b>Let Ezer do this?</b><div class="hint" style="margin:4px 0 8px">' + esc(task) + '</div>'
      + '<label class="agrow">Where may it work <select class="agscope"><option value="">My entire screen</option>' + apps.map(a => '<option' + (a === matchedApp ? ' selected' : '') + '>' + esc(a) + '</option>').join('') + '</select></label>'
      + '<label class="agrow"><input type="checkbox" class="agclick" checked> Click</label><label class="agrow"><input type="checkbox" class="agtype" checked> Type and press keys</label>'
      + '<div class="hint">It can only act inside that area and only do what’s ticked. Esc stops it instantly.</div><div class="acts"></div>');
    const a = el.querySelector('.acts'), mk = (t, fn) => { const b = document.createElement('button'); b.textContent = t; b.onclick = fn; a.append(b); };
    mk('Start', () => { const cfg = { app: el.querySelector('.agscope').value, click: el.querySelector('.agclick').checked, type: el.querySelector('.agtype').checked }; el.remove(); $('in').value = ''; grow(); runAgent(task, cfg); });
    mk('Cancel', () => { el.remove(); if (fromChat) ask(task, { noAgent: true }); }); // not an agent job after all: just answer it as a normal question
  }
  async function doSnip() {
    if (!D || typeof D.snip !== 'function' || busy) return;
    const res = await D.snip().catch(e => ({ error: e.message }));
    if (!res || res.cancelled) return;
    if (res.needsPermission) { add('s err', 'Turn on Screen Recording for Ezer in System Settings, then reopen Ezer.'); D.screenSettings(); return; }
    if (res.error || !res.jpeg) { add('s err', esc(res.error || 'Couldn\u2019t snip that region.')); return; }
    setShot(dataUrlToBlob(res.jpeg), res.name || 'Selected region');
  }
  if (D && typeof D.snip === 'function' && $('snipBtn')) { $('snipBtn').classList.remove('hidden'); $('snipBtn').onclick = doSnip; }
  function stopVoiceCoPilot() {
    voiceCoPilot = false;
    try { voiceRec && voiceRec.stop(); } catch {}
    voiceRec = null;
    try { window.speechSynthesis && window.speechSynthesis.cancel(); } catch {}
    if ($('voiceBtn')) { $('voiceBtn').classList.remove('on'); $('voiceBtn').textContent = '🎙️ Voice'; }
  }
  function toggleVoiceCoPilot() {
    if (voiceCoPilot) { stopVoiceCoPilot(); add('s', '<span class="hint">Voice Co-Pilot stopped.</span>'); return; }
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { add('s err', 'Voice recognition is not supported in this browser window.'); return; }
    voiceCoPilot = true;
    if ($('voiceBtn')) { $('voiceBtn').classList.add('on'); $('voiceBtn').textContent = '🎙️ Listening…'; }
    const r = new SR(); r.continuous = true; r.interimResults = false; r.lang = 'en-GB';
    r.onresult = ev => {
      const last = ev.results[ev.results.length - 1];
      if (!last || !last.isFinal) return;
      const said = String(last[0].transcript || '').trim();
      if (!said) return;
      try { window.speechSynthesis && window.speechSynthesis.cancel(); } catch {}
      if (!busy) ask(said);
    };
    r.onerror = ev => { if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') { stopVoiceCoPilot(); add('s err', 'Microphone permission is needed for Voice Co-Pilot.'); } };
    r.onend = () => { if (voiceCoPilot) { try { r.start(); } catch { stopVoiceCoPilot(); } } };
    voiceRec = r;
    try { r.start(); add('s', '<span class="hint">🎙️ Hands-free Voice Co-Pilot active — speak naturally while Ezer watches your screen.</span>'); }
    catch (e) { stopVoiceCoPilot(); add('s err', esc(e.message || 'Could not start microphone.')); }
  }
  if ($('voiceBtn')) $('voiceBtn').onclick = toggleVoiceCoPilot;
  function renderPriv() {
    const b = $('privBtn'); if (!b) return;
    b.classList.toggle('on', zeroRetention);
    b.title = zeroRetention ? 'Zero-retention Private Screen: ON (frames are never saved to history)' : 'Zero-retention Private Screen: OFF (click to enable)';
  }
  if ($('privBtn')) { $('privBtn').onclick = () => { zeroRetention = !zeroRetention; try { localStorage.setItem('ezerOvZeroRet', zeroRetention ? '1' : '0'); } catch {} renderPriv(); }; renderPriv(); }
  if (D && D.agent && D.platform !== 'win32' && /Mac/i.test(navigator.platform || navigator.userAgent)) { $('agentBtn').classList.remove('hidden'); $('agentBtn').onclick = openAgent; D.agent.onStopped(() => { if (agentOn) agentStopUI('Stopped (Esc). Ezer has no access to your computer now.'); }); }
  $('send').onclick = () => busy ? ctrl && ctrl.abort() : ask($('in').value);
  function reset() { if (ctrl) ctrl.abort(); convId = null; lastSentGrid = null; lastSentConv = null; saveConv(); setCompactSummary(''); showStart(false); $('in').focus(); }
  $('newc').onclick = reset;
  const POPUP = !D && window.parent === window && !!window.opener; // opened with window.open as a separate small window
  $('close').onclick = () => { if (D) D.hide(); else if (POPUP) window.close(); else parent.postMessage({ ezerOverlay: 'close' }, '*'); };
  $('openmain').onclick = () => {
    if (D) { D.openMain(convId); return; }
    if (POPUP) { try { window.opener.focus(); if (convId && typeof window.opener.openConversation === 'function') window.opener.openConversation(String(convId)); } catch {} window.close(); return; }
    parent.postMessage({ ezerOverlay: 'open', convId }, '*');
  };
  // Web app: "pop out" keeps the overlay floating above other apps (Chrome/Edge "picture-in-picture" window; a small separate window elsewhere).
  (function () {
    if (D || POPUP) return; let inPip = false; try { inPip = !!parent.document.body.dataset.pip; } catch {}
    if (inPip) return; $('pop').classList.remove('hidden');
    $('pop').onclick = () => parent.postMessage({ ezerOverlay: 'popout', convId }, '*');
  })();
  { const c = new URLSearchParams(location.search).get('c'); if (c && /^[A-Za-z0-9_-]{1,64}$/.test(c)) convId = c; } // continue the chat you popped out
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); if (live || shot) { stopLive(); shot = null; renderShot(); add('s', '<span class="hint">Stopped sharing your screen.</span>'); } else if (!$('picker').classList.contains('hidden')) closePicker(); else $('close').click(); }
    else if ((e.metaKey || e.ctrlKey) && (e.key === 'n' || e.key === 'N') && !e.shiftKey) { e.preventDefault(); reset(); }
    else if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); ask($('in').value); }
    else if ((e.metaKey || e.ctrlKey) && (e.key === 'l' || e.key === 'L')) { e.preventDefault(); $('in').focus(); $('in').select(); }
    else if ((e.metaKey || e.ctrlKey) && e.shiftKey && (e.key === 's' || e.key === 'S')) { e.preventDefault(); doSnip(); }
    else if ((e.metaKey || e.ctrlKey) && e.shiftKey && (e.key === 'c' || e.key === 'C')) { const a = [...document.querySelectorAll('.m.s:not(.err)')].pop(); if (a) { e.preventDefault(); navigator.clipboard.writeText(a.innerText.replace(/Copy\s*Ask again\s*$/, '').trim()).catch(() => {}); } }
  });
  if (D && window.ResizeObserver) new ResizeObserver(() => { const h = Math.ceil($('ov').getBoundingClientRect().height) + 14; D.resize(h); }).observe($('ov'));
  // ---- desktop-only extras: pin, hide-when-click-away, refresh clipboard each time it opens
  if (D) {
    D.getPrefs().then(p => { $('pin').classList.toggle('on', p.overlayPinned !== false); if (p.speed) $('speed').value = p.speed; }).catch(() => {});
    $('pin').onclick = () => { const on = !$('pin').classList.contains('on'); $('pin').classList.toggle('on', on); D.setPrefs({ overlayPinned: on }); };
    $('speed').onchange = () => D.setPrefs({ speed: $('speed').value });
    D.onStopShare(() => { stopLive(); shot = null; renderShot(); add('s', '<span class="hint">Stopped sharing your screen (Esc).</span>'); });
    D.onShown(() => { $('in').focus(); $('in').select(); refreshClip(); refreshShareRow(); });
    const tryExpand = () => { if (document.body.classList.contains('compact') && D.expand) D.expand(); };
    document.addEventListener('pointerdown', tryExpand, true);
    $('in').addEventListener('focus', tryExpand);
    refreshClip();
    window.addEventListener('focus', refreshShareRow);
  } else { $('pin').classList.add('hidden'); { const o = document.querySelector('.opts'); if (o) o.classList.add('hidden'); } $('in').focus(); }
  refreshShareRow();
  showStart(!!convId);
})();
