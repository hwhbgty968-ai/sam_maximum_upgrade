// Ezer overlay: a small chat with Sam that opens from anywhere (Ctrl/Cmd+Shift+J in the desktop app) or inside Ezer.
(() => {
  const $ = id => document.getElementById(id);
  const D = window.ezerDesktop && window.ezerDesktop.overlay || null; // only the desktop app's overlay window has this
  const EMBED = /[?&]embed=1/.test(location.search);
  if (EMBED || !D) document.body.classList.add('embed');
  let convId = null, busy = false, ctrl = null, lastQ = '', clipText = '';
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function md(src) { // small, safe markdown: code blocks, inline code, bold, links, bullets
    const blocks = []; let t = esc(src).replace(/```(\w*)\n?([\s\S]*?)```/g, (_, l, c) => { blocks.push('<pre><code>' + c.replace(/\n$/, '') + '</code></pre>'); return '\u0000' + (blocks.length - 1) + '\u0000'; });
    t = t.replace(/`([^`\n]+)`/g, '<code>$1</code>').replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>')
      .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
      .replace(/^[ \t]*[-*] +/gm, '• ').replace(/\n/g, '<br>');
    return t.replace(/\u0000(\d+)\u0000/g, (_, i) => blocks[+i]);
  }
  function add(cls, html) { const d = document.createElement('div'); d.className = 'm ' + cls; d.innerHTML = html; const log = $('log'); log.querySelector('.hint')?.remove(); log.append(d); log.scrollTop = log.scrollHeight; return d; }
  function setBusy(b) { busy = b; $('send').textContent = b ? 'Stop' : 'Send'; }
  async function ask(text) {
    text = String(text || '').trim(); if (!text || busy) return;
    lastQ = text; $('in').value = ''; grow(); add('u', esc(text)); hideClip();
    const el = add('s typing', '…'); let answer = ''; setBusy(true); ctrl = new AbortController();
    try {
      const r = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctrl.signal, credentials: 'same-origin',
        body: JSON.stringify({ message: text, conversationId: convId || undefined, speed: $('speed').value, mode: 'chat' }) });
      if (r.status === 401) { el.className = 'm s err'; el.innerHTML = 'You need to sign in to Ezer first. <button id="signin" class="ib">Open Ezer</button>'; $('signin').onclick = () => D ? D.openMain() : window.open('/', '_blank'); return; }
      if (!r.ok || !r.body) { const d = await r.json().catch(() => ({})); throw new Error(d.error || 'Sam couldn’t answer just now.'); }
      const reader = r.body.getReader(), dec = new TextDecoder(); let buf = '';
      for (;;) {
        const { value, done } = await reader.read(); if (done) break;
        buf += dec.decode(value, { stream: true }); const evs = buf.split('\n\n'); buf = evs.pop();
        for (const ev of evs) {
          if (!ev.startsWith('data: ')) continue; let d; try { d = JSON.parse(ev.slice(6)); } catch { continue; }
          if (d.error) throw new Error(d.error);
          if (d.conversationId) convId = d.conversationId;
          if (d.final != null) { answer = d.final; el.innerHTML = md(answer); }
          if (d.delta) { answer += d.delta; el.innerHTML = md(answer.replace(/\[\[SAM-UPGRADE:[\s\S]*$/, '')); $('log').scrollTop = $('log').scrollHeight; }
        }
      }
      el.classList.remove('typing');
      const a = document.createElement('div'); a.className = 'acts';
      const cp = document.createElement('button'); cp.textContent = 'Copy'; cp.onclick = () => { navigator.clipboard.writeText(answer).then(() => { cp.textContent = 'Copied'; setTimeout(() => cp.textContent = 'Copy', 1200); }).catch(() => {}); };
      const rg = document.createElement('button'); rg.textContent = 'Ask again'; rg.onclick = () => ask(text);
      a.append(cp, rg); el.append(a);
    } catch (e) {
      if (e.name === 'AbortError') { el.classList.remove('typing'); if (!answer) el.remove(); else el.innerHTML = md(answer + '\n\n_(stopped)_'); }
      else { el.className = 'm s err'; el.textContent = e.message || 'Something went wrong.'; }
    } finally { el.classList?.remove('typing'); setBusy(false); ctrl = null; $('in').focus(); }
  }
  // ---- clipboard shortcuts
  const ACTIONS = [['Explain', 'Explain this simply:'], ['Summarize', 'Summarize this in a few bullet points:'], ['Fix writing', 'Fix the spelling and grammar, keep my tone, and give only the corrected text:'], ['Translate', 'Translate this into English (or into Spanish if it is already English):'], ['Reply', 'Write a short, friendly reply to this message:']];
  function showClip(t) {
    t = String(t || '').trim(); clipText = t; const box = $('clip'); box.innerHTML = '';
    if (!t || t.length < 2) { box.classList.add('hidden'); return; }
    const q = document.createElement('q'); q.textContent = 'Clipboard: ' + t.slice(0, 90).replace(/\s+/g, ' ') + (t.length > 90 ? '…' : ''); box.append(q);
    const ch = document.createElement('div'); ch.className = 'chips';
    ACTIONS.forEach(([n, p]) => { const b = document.createElement('button'); b.textContent = n; b.onclick = () => ask(p + '\n\n' + clipText.slice(0, 8000)); ch.append(b); });
    box.append(ch); box.classList.remove('hidden');
  }
  function hideClip() { $('clip').classList.add('hidden'); }
  async function refreshClip() { try { showClip(D ? await D.clipboard() : ''); } catch { hideClip(); } }
  // ---- input
  function grow() { const t = $('in'); t.style.height = 'auto'; t.style.height = Math.min(140, t.scrollHeight) + 'px'; }
  $('in').addEventListener('input', grow);
  $('in').addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ask($('in').value); }
    else if (e.key === 'ArrowUp' && !$('in').value && lastQ) { e.preventDefault(); $('in').value = lastQ; grow(); }
  });
  $('send').onclick = () => busy ? ctrl && ctrl.abort() : ask($('in').value);
  function reset() { if (ctrl) ctrl.abort(); convId = null; $('log').innerHTML = '<div class="hint">New chat. Ask Sam anything.</div>'; $('in').focus(); }
  $('newc').onclick = reset;
  $('close').onclick = () => D ? D.hide() : parent.postMessage({ ezerOverlay: 'close' }, '*');
  $('openmain').onclick = () => { if (D) { D.openMain(convId); } else parent.postMessage({ ezerOverlay: 'open', convId }, '*'); };
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); $('close').click(); }
    else if ((e.metaKey || e.ctrlKey) && (e.key === 'n' || e.key === 'N') && !e.shiftKey) { e.preventDefault(); reset(); }
    else if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); ask($('in').value); }
  });
  // ---- desktop-only extras: pin, hide-when-click-away, refresh clipboard each time it opens
  if (D) {
    D.getPrefs().then(p => { $('blurhide').checked = !!p.overlayBlurHide; $('pin').classList.toggle('on', p.overlayPinned !== false); if (p.speed) $('speed').value = p.speed; }).catch(() => {});
    $('blurhide').onchange = () => D.setPrefs({ overlayBlurHide: $('blurhide').checked });
    $('pin').onclick = () => { const on = !$('pin').classList.contains('on'); $('pin').classList.toggle('on', on); D.setPrefs({ overlayPinned: on }); };
    $('speed').onchange = () => D.setPrefs({ speed: $('speed').value });
    D.onShown(() => { $('in').focus(); $('in').select(); refreshClip(); });
    refreshClip();
  } else { $('pin').classList.add('hidden'); document.querySelector('.opts').classList.add('hidden'); $('in').focus(); }
})();
