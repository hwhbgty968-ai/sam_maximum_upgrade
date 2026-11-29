// Ezer Tab Guide. When you press a button it takes a screenshot of the visible tab and its text (only this tab,
// only now), sends them to Ezer with your question, and shows Sam's answer. Uses your Ezer login in this browser;
// if Chrome doesn't share it, a connect key from Ezer's Settings works instead.
const EZER = "__EZER__";
const $ = id => document.getElementById(id);
let tab = null, convId = null;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
function md(t) { // small, safe markdown: escape first, then **bold**, `code`, lists, paragraphs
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
async function key() { return (await chrome.storage.local.get("ezerKey")).ezerKey || ""; }
async function pageText() {
  try { const [r] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => { const s = window.getSelection()?.toString() || ""; return { selected: s.slice(0, 4000), text: (document.body?.innerText || "").replace(/\n{3,}/g, "\n\n").slice(0, 14000) }; } }); return r?.result || {}; }
  catch { return {}; } // e.g. chrome:// pages can't be read
}
async function ask(action) {
  const q = $("q").value.trim();
  if (action === "guide" && !q) { $("q").focus(); $("q").placeholder = "Type what you're trying to do first 🙂"; return; }
  document.querySelectorAll("button").forEach(b => b.disabled = true);
  $("out").classList.remove("hidden"); $("ans").innerHTML = '<span class="muted dots">Sam is looking at your tab</span>';
  try {
    let screenshot = null;
    if ($("shot").checked) { try { screenshot = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "jpeg", quality: 60 }); } catch {} }
    const page = $("text").checked ? await pageText() : {};
    const k = await key();
    const r = await fetch(EZER + "/api/extension/ask", { method: "POST", credentials: "include", headers: { "Content-Type": "application/json", ...(k ? { Authorization: "Bearer " + k } : {}) },
      body: JSON.stringify({ action, question: q, url: tab.url, title: tab.title, screenshot, text: page.text || "", selected: page.selected || "", conversationId: convId }) });
    const d = await r.json().catch(() => ({}));
    if (r.status === 401) { $("pair").classList.remove("hidden"); $("ask").classList.add("hidden"); $("out").classList.add("hidden"); return; }
    if (!r.ok) throw new Error(d.error || "Ezer said no (" + r.status + ")");
    convId = d.conversationId; $("ans").innerHTML = md(d.answer || "");
    $("cont").href = EZER + "/?chat=" + encodeURIComponent(convId); $("q").value = ""; $("q").placeholder = "Ask a follow-up…";
  } catch (e) { $("ans").innerHTML = '<span class="err">' + esc(e.message || e) + "</span>"; }
  finally { document.querySelectorAll("button").forEach(b => b.disabled = false); }
}
(async () => {
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  $("tab").textContent = tab?.title || tab?.url || "This tab";
  $("openEzer").href = EZER + "/?settings=tabguide";
  $("guide").onclick = () => ask("guide");
  document.querySelectorAll("[data-a]").forEach(b => b.onclick = () => ask(b.dataset.a));
  $("q").addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ask("guide"); } });
  $("saveKey").onclick = async () => { const v = $("key").value.trim(); if (!/^ezk_[A-Za-z0-9_-]{20,}$/.test(v)) { $("key").style.borderColor = "#f39a9a"; return; } await chrome.storage.local.set({ ezerKey: v }); $("pair").classList.add("hidden"); $("ask").classList.remove("hidden"); };
  $("forget").onclick = async e => { e.preventDefault(); await chrome.storage.local.remove("ezerKey"); $("forget").textContent = "Disconnected"; };
  $("q").focus();
})();
