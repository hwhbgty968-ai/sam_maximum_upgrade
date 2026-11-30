// Ezer Tab Guide. When you ask, it takes a screenshot of the visible tab and its text (only this tab, only now),
// sends them to Ezer with your question, and shows Sam's answer as a conversation. Uses your Ezer login in this
// browser; if Chrome doesn't share it, a connect key from Ezer's Settings works instead.
const EZER = "__EZER__";
const $ = id => document.getElementById(id);
let tab = null, convId = null, thread = [], busy = false, quoted = "";
const LABEL = { answer: "💬", solve: "🎯 Answer the question on screen", guide: "🧭 Guide me", explain: "💡 Explain this page", summarise: "📝 Summarise", check: "✅ Check my work" };
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
function md(t) { // small, safe markdown: escape first, then **bold**, `code`, lists, headings, paragraphs
  const lines = esc(t).split("\n"); let html = "", list = null;
  const inline = s => s.replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/`([^`]+)`/g, "<code>$1</code>");
  for (const l of lines) {
    const ol = l.match(/^\s*\d+[.)]\s+(.*)/), ul = l.match(/^\s*[-*•]\s+(.*)/), h = l.match(/^#{1,4}\s+(.*)/);
    const kind = ol ? "ol" : ul ? "ul" : null;
    if (list && kind !== list) { html += `</${list}>`; list = null; }
    if (kind) { if (!list) { html += `<${kind}>`; list = kind; } html += `<li>${inline((ol || ul)[1])}</li>`; }
    else if (h) html += `<p><b>${inline(h[1])}</b></p>`; else if (l.trim()) html += `<p>${inline(l)}</p>`;
  }
  return html + (list ? `</${list}>` : "");
}
const key = async () => (await chrome.storage.local.get("ezerKey")).ezerKey || "";
// The conversation for this tab is kept for 30 minutes, so closing and reopening the popup doesn't lose it.
const store = () => chrome.storage.session.set({ ["t" + tab.id]: { convId, thread: thread.slice(-12), at: Date.now() } });
async function restore() { const s = (await chrome.storage.session.get("t" + tab.id))["t" + tab.id]; if (s && Date.now() - s.at < 30 * 60000) { convId = s.convId; thread = s.thread || []; } }

function render() {
  const box = $("thread"); box.innerHTML = "";
  for (const m of thread) {
    const d = document.createElement("div"); d.className = "msg " + (m.role === "me" ? "me" : "sam");
    if (m.role === "me") d.textContent = m.text;
    else if (m.pending) d.innerHTML = '<span class="muted dots">Sam is looking at your tab</span>';
    else if (m.error) d.innerHTML = '<span class="err">' + esc(m.text) + "</span>";
    else {
      d.innerHTML = md(m.text);
      const tools = document.createElement("div"); tools.className = "tools";
      const copy = document.createElement("button"); copy.textContent = "Copy"; copy.onclick = async () => { await navigator.clipboard.writeText(m.text); copy.textContent = "Copied ✓"; setTimeout(() => copy.textContent = "Copy", 1500); };
      tools.append(copy); d.append(tools);
    }
    box.append(d);
  }
  box.scrollTop = box.scrollHeight;
  $("cont").classList.toggle("hidden", !convId); if (convId) $("cont").href = EZER + "/?chat=" + encodeURIComponent(convId);
}
async function pageText() {
  try { const [r] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => { const s = window.getSelection()?.toString() || ""; return { selected: s.slice(0, 4000), text: (document.body?.innerText || "").replace(/\n{3,}/g, "\n\n").slice(0, 14000) }; } }); return r?.result || {}; }
  catch { return {}; } // e.g. chrome:// pages can't be read
}
async function ask(action) {
  if (busy) return;
  const q = $("q").value.trim();
  if ((action === "answer" || action === "guide") && !q && !quoted) { $("q").focus(); $("q").placeholder = action === "guide" ? "Type what you're trying to do first 🙂" : "Type your question first 🙂"; return; }
  busy = true; document.querySelectorAll("button").forEach(b => b.disabled = true);
  const shown = (action === "answer" ? "" : LABEL[action] + (q ? ": " : "")) + (q || "") + (quoted ? `\n“${quoted.slice(0, 140)}${quoted.length > 140 ? "…" : ""}”` : "");
  thread.push({ role: "me", text: shown || LABEL[action] }, { role: "sam", pending: true }); render();
  try {
    let screenshot = null;
    if ($("shot").checked) { try { screenshot = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "jpeg", quality: 60 }); } catch {} }
    const page = $("text").checked ? await pageText() : {};
    const k = await key();
    const r = await fetch(EZER + "/api/extension/ask", { method: "POST", credentials: "include", headers: { "Content-Type": "application/json", ...(k ? { Authorization: "Bearer " + k } : {}) },
      body: JSON.stringify({ action, question: q, url: tab.url, title: tab.title, screenshot, text: page.text || "", selected: quoted || page.selected || "", conversationId: convId }) });
    const d = await r.json().catch(() => ({}));
    if (r.status === 401) { thread.splice(-2); render(); $("pair").classList.remove("hidden"); $("ask").classList.add("hidden"); return; }
    if (!r.ok) throw new Error(d.error || "Ezer said no (" + r.status + ")");
    convId = d.conversationId; thread[thread.length - 1] = { role: "sam", text: d.answer || "" };
    $("q").value = ""; $("q").placeholder = "Ask a follow-up…"; quoted = ""; $("quote").classList.add("hidden");
  } catch (e) { thread[thread.length - 1] = { role: "sam", error: true, text: e.message || String(e) }; }
  finally { busy = false; document.querySelectorAll("button").forEach(b => b.disabled = false); render(); store(); $("q").focus(); }
}
(async () => {
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  $("tab").textContent = tab?.title || tab?.url || "This tab";
  $("openEzer").href = EZER + "/"; $("loginLink").href = EZER + "/";
  chrome.action.setBadgeText({ text: "", tabId: tab?.id }).catch(() => {});
  await restore(); render();
  $("send").onclick = () => ask("answer");
  document.querySelectorAll("[data-a]").forEach(b => b.onclick = () => ask(b.dataset.a));
  $("q").addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ask("answer"); } });
  $("clear").onclick = () => { convId = null; thread = []; quoted = ""; $("quote").classList.add("hidden"); render(); store(); $("q").placeholder = "Ask Sam anything about this page… (Enter to send)"; $("q").focus(); };
  $("saveKey").onclick = async () => { const v = $("key").value.trim(); if (!/^ezk_[A-Za-z0-9_-]{20,}$/.test(v)) { $("key").style.borderColor = "#f39a9a"; return; } await chrome.storage.local.set({ ezerKey: v }); $("pair").classList.add("hidden"); $("ask").classList.remove("hidden"); $("forget").classList.remove("hidden"); };
  if (await key()) $("forget").classList.remove("hidden");
  $("forget").onclick = async e => { e.preventDefault(); await chrome.storage.local.remove("ezerKey"); $("forget").textContent = "Disconnected"; };
  // Right-click → "Ask Sam about …": the selected text arrives here, ready to ask about.
  const { pending } = await chrome.storage.session.get("pending");
  if (pending && Date.now() - pending.at < 60000 && (!pending.tabId || pending.tabId === tab.id)) {
    await chrome.storage.session.remove("pending");
    if (pending.page) ask("explain");
    else if (pending.text) { quoted = pending.text; $("quote").textContent = "“" + pending.text.slice(0, 300) + "”"; $("quote").classList.remove("hidden"); $("q").placeholder = "What about it? (or just press Ask)"; $("send").onclick = () => { if (!$("q").value.trim()) $("q").value = "Explain this"; ask("answer"); }; }
  }
  $("q").focus();
})();
