// Ezer's keyboard shortcuts: one list drives both what the keys do and the help window (press ?).
// Used only by the main Ezer page. resolve() is pure so it can be tested in Node.
(function (root) {
  "use strict";

  // "g" then a letter: [letter, section or {tool}, label]
  const GO = [
    ["h", "chat", "Home"], ["y", "history", "Chat history"], ["m", "messages", "Messages"],
    ["i", "images", "Photo & Video Studio"], ["d", "docs", "Docs Studio"], ["x", "productivity", "Design Studio"],
    ["c", "code", "Coding"], ["q", "quiz", "Quiz Maker"], ["t", "translate", "Translate"], ["l", "lessons", "Lessons"],
    ["r", { tool: "research" }, "Research"], ["u", { tool: "study" }, "Study & learning"],
    ["e", "memory", "Memory"], ["n", "pinned", "Pinned"], ["k", "market", "Marketplace"], ["f", "mylib", "My Library"],
    ["p", "plans", "Plans"], ["s", "settings", "Settings"]
  ];

  const HELP = [
    ["Essentials", [
      [["Mod", "K"], "Search everything"], [["?"], "Show these shortcuts"], [["Mod", "/"], "Show these shortcuts (works while typing)"],
      [["/"], "Jump to the message box"], [["N"], "New chat"], [["Alt", "N"], "New chat (while typing)"], [["Mod", "Shift", "O"], "New chat"],
      [["Esc"], "Stop Sam's answer, or leave the box you're typing in"]
    ]],
    ["Chat", [
      [["Enter"], "Send"], [["Shift", "Enter"], "New line"], [["↑"], "Bring back your last message (empty box)"],
      [["C"], "Copy Sam's last answer"], [["Shift", "C"], "Copy the last code block"], [["Alt", "R"], "Ask Sam again (uses credits like any answer)"],
      [["Alt", "↑"], "Previous chat"], [["Alt", "↓"], "Next chat"]
    ]],
    ["Message box tools", [
      [["Alt", "E"], "Effort"], [["Alt", "G"], "Search engine"], [["Alt", "M"], "Speak"], [["Alt", "U"], "Attach a picture"]
    ]],
    ["Go to (press G, then the letter)", GO.map(g => [["G", g[0].toUpperCase()], g[2]])]
  ];
  HELP[0][1].push([["Mod", "Shift", "M"], "Messages"]);

  const ALT = { KeyN: "newChat", KeyR: "regenerate", KeyE: "effort", KeyG: "engine", KeyM: "mic", KeyU: "attach", ArrowUp: "prevChat", ArrowDown: "nextChat" };
  const GUEST = new Set(["help", "focus", "stop", "blur", "copyAnswer", "copyCode", "recall"]);

  const matches = (e, sc) => !!(sc && sc.key) && (e.ctrlKey || e.metaKey) === !!sc.ctrl && !!e.shiftKey === !!sc.shift && !!e.altKey === !!sc.alt &&
    (String(e.key).toLowerCase() === sc.key || e.code === "Key" + sc.key.toUpperCase());

  // e: a keydown event. c: what the page looks like right now.
  // Returns { action, arg } to run, { wait: true } after "g", or null to leave the key alone.
  function resolve(e, c) {
    const out = r => (r && c.guest && !GUEST.has(r.action) ? null : r);
    if (e.isComposing || e.defaultPrevented) return null;
    const mod = !!(e.ctrlKey || e.metaKey), key = String(e.key || ""), low = key.toLowerCase();

    // Search and help open and close from anywhere in the app.
    if (mod && !e.altKey && !e.shiftKey && low === "k") return out({ action: "search" });
    if (mod && !e.altKey && key === "/") return out({ action: "help" });
    if (c.blocked) return null; // a window is open on top: it owns the keyboard
    if (e.repeat) return null;

    const custom = c.custom || {};
    for (const [name, action] of [["newChat", "newChat"], ["search", "search"]]) {
      const sc = custom[name];
      if (matches(e, sc) && (sc.ctrl || sc.alt || !c.typing)) return out({ action });
    }
    if (mod && e.shiftKey && !e.altKey) {
      if (low === "o") return out({ action: "newChat" });
      if (low === "m") return out({ action: "go", arg: "messages" });
      return null;
    }
    // Alt shortcuts. AltGr arrives as Ctrl+Alt, so it never matches. On a Mac, Option types accents, so leave typing alone.
    if (e.altKey && !mod && !e.shiftKey) return ALT[e.code] && !(c.mac && c.typing) ? out({ action: ALT[e.code] }) : null;
    if (mod || e.altKey) return null;

    if (key === "Escape") {
      if (c.menuOpen) return null;
      if (c.generating) return out({ action: "stop" });
      return c.typing ? out({ action: "blur" }) : null;
    }
    if (key === "ArrowUp" && !e.shiftKey && c.emptyPrompt) return out({ action: "recall" });
    if (c.typing || !c.singles) return null;

    if (c.pending) {
      const g = GO.find(x => x[0] === low);
      return g ? out(typeof g[1] === "string" ? { action: "go", arg: g[1] } : { action: "tool", arg: g[1].tool }) : null;
    }
    if (key === "?") return out({ action: "help" });
    if (key === "/") return out({ action: "focus" });
    if (low === "g" && !e.shiftKey) return c.guest ? null : { wait: true };
    if (low === "n" && !e.shiftKey) return out({ action: "newChat" });
    if (low === "c") return out({ action: e.shiftKey ? "copyCode" : "copyAnswer" });
    return null;
  }

  const api = { GO, HELP, resolve };
  if (typeof module !== "undefined" && module.exports) { module.exports = api; return; }

  // ------------------------------------------------------------ in the browser
  const doc = root.document, el = id => doc.getElementById(id);
  const mac = /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);
  const SINGLE_KEY = "sam.singleKeys";
  const singles = () => { try { return localStorage.getItem(SINGLE_KEY) !== "off"; } catch { return true; } };
  const setSingles = on => { try { localStorage.setItem(SINGLE_KEY, on ? "on" : "off"); } catch {} };
  const shown = n => !!n && !n.classList.contains("hidden") && n.getClientRects().length > 0;
  const anyShown = sel => [...doc.querySelectorAll(sel)].some(shown);
  const guest = () => typeof guestMode !== "undefined" && !!guestMode;
  const inApp = () => el("appView") && !el("appView").classList.contains("hidden");
  const typingIn = n => !!n && (n.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(n.tagName));
  const inChat = () => el("chatSection")?.classList.contains("active");

  let pending = 0, hintBox = null, lastFocus = null;
  function toast(text, ms = 1600) {
    if (!hintBox) { hintBox = doc.createElement("div"); hintBox.className = "kb-toast"; hintBox.setAttribute("role", "status"); doc.body.append(hintBox); }
    hintBox.textContent = text; hintBox.hidden = false; clearTimeout(hintBox.t); hintBox.t = setTimeout(() => (hintBox.hidden = true), ms);
  }
  const endWait = () => { clearTimeout(pending); pending = 0; if (hintBox) hintBox.hidden = true; };

  const copy = async (text, what) => {
    if (!text) return toast("Nothing to copy yet");
    try { await navigator.clipboard.writeText(text); toast(what + " copied"); } catch { toast("Your browser blocked copying"); }
  };
  const lastOf = sel => [...doc.querySelectorAll(sel)].pop();
  const focusPrompt = () => { if (!inChat() && typeof showSection === "function") showSection("chat"); el("prompt")?.focus(); };
  function stepChat(by) {
    const list = typeof lastConvs !== "undefined" ? lastConvs : [];
    if (!list.length || typeof openConversation !== "function") return toast("No other chats yet");
    const at = list.findIndex(x => x.id === currentConversationId);
    const next = list[at < 0 ? 0 : at + by];
    if (!next) return toast(by < 0 ? "That's your newest chat" : "That's your oldest chat in the list");
    showSection("chat"); openConversation(next.id);
  }
  // Message box buttons only make sense on the chat screen, so go there first.
  const press = id => { if (!inChat()) showSection("chat"); const b = el(id); if (shown(b) && !b.disabled) b.click(); else toast("Not available here"); };

  const RUN = {
    search: () => (el("cmdk").classList.contains("hidden") ? (close(), cmdkOpen()) : cmdkClose()),
    help: () => (isOpen() ? close() : open()),
    focus: focusPrompt,
    newChat: () => { el("newChat")?.click(); setTimeout(() => el("prompt")?.focus(), 60); },
    go: name => showSection(name),
    tool: name => doc.querySelector(`.nav-item[data-tool="${name}"]`)?.click(),
    stop: () => el("stop")?.click(),
    blur: () => doc.activeElement?.blur(),
    recall: () => {
      const m = lastOf("#messages .msg.user"), text = m && (m._raw || m.textContent), box = el("prompt");
      if (!text) return;
      box.value = String(text).trim(); box.dispatchEvent(new Event("input")); box.setSelectionRange(box.value.length, box.value.length);
    },
    copyAnswer: () => { if (inChat()) { const m = lastOf("#messages .msg.sam"); copy(m && (m._raw || m.querySelector(".md")?.innerText), "Answer"); } },
    copyCode: () => { if (inChat()) { const b = lastOf("#messages .msg .copy"); copy(b?.nextElementSibling?.textContent, "Code"); } },
    regenerate: () => { const b = inChat() && !shown(el("stop")) && lastOf("#messages .msg.sam .msg-actions .regen"); if (b) b.click(); else toast("Nothing to ask again yet"); },
    effort: () => press("effortBtn"), engine: () => press("engineBtn"), mic: () => press("mic"), attach: () => press("attachImage"),
    prevChat: () => stepChat(-1), nextChat: () => stepChat(1)
  };

  // ------------------------------------------------------------ help window
  const isOpen = () => !!el("kbHelp") && !el("kbHelp").classList.contains("hidden");
  const keyName = k => (k === "Mod" ? (mac ? "⌘" : "Ctrl") : k === "Alt" && mac ? "⌥" : k);
  const node = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  function build() {
    const wrap = node("div", "code-modal hidden"); wrap.id = "kbHelp";
    wrap.setAttribute("role", "dialog"); wrap.setAttribute("aria-modal", "true"); wrap.setAttribute("aria-label", "Keyboard shortcuts");
    const card = node("div", "code-card kb-card"), head = node("div", "kb-head"), x = node("button", "secondary", "Close");
    x.type = "button"; x.onclick = close; head.append(node("h3", null, "⌨️ Keyboard shortcuts"), x);
    const find = node("input", "field"); find.type = "search"; find.placeholder = "Search shortcuts…"; find.setAttribute("aria-label", "Search shortcuts"); find.id = "kbFind";
    const grid = node("div", "kb-grid"), none = node("p", "muted", "No shortcut matches that."); none.hidden = true;
    for (const [title, rows] of HELP) {
      const box = node("section", "kb-group"); box.append(node("h4", null, title));
      for (const [keys, label] of rows) {
        const row = node("div", "kb-row"), k = node("span", "kb-keys"); keys.forEach(n => k.append(node("kbd", null, keyName(n))));
        row.append(node("span", null, label), k); row.dataset.q = (label + " " + keys.map(keyName).join(" ")).toLowerCase(); box.append(row);
      }
      grid.append(box);
    }
    find.oninput = () => {
      const q = find.value.trim().toLowerCase(); let any = false;
      grid.querySelectorAll(".kb-group").forEach(g => { let n = 0; g.querySelectorAll(".kb-row").forEach(r => { r.hidden = !r.dataset.q.includes(q); if (!r.hidden) n++; }); g.hidden = !n; any = any || n > 0; });
      none.hidden = any;
    };
    const foot = node("div", "kb-foot"), lab = node("label"), tick = node("input"); tick.type = "checkbox"; tick.id = "kbSingles";
    tick.onchange = () => setSingles(tick.checked);
    lab.append(tick, doc.createTextNode(" Single-key shortcuts (/, ?, N, C, G…)"));
    const tour = node("button", "secondary", "Take the tour"); tour.type = "button"; tour.id = "kbTour"; tour.onclick = () => { close(); if (typeof tourStart === "function") tourStart(true); };
    foot.append(lab, tour);
    card.append(head, find, grid, none, foot); wrap.append(card);
    wrap.addEventListener("click", ev => { if (ev.target === wrap) close(); });
    wrap.addEventListener("keydown", ev => {
      if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); close(); return; }
      if (ev.key !== "Tab") return; // keep Tab inside the window
      const f = [...wrap.querySelectorAll("button,input")].filter(shown), first = f[0], last = f[f.length - 1];
      if (ev.shiftKey && doc.activeElement === first) { ev.preventDefault(); last.focus(); }
      else if (!ev.shiftKey && doc.activeElement === last) { ev.preventDefault(); first.focus(); }
    });
    doc.body.append(wrap);
    return wrap;
  }
  function open() {
    const w = el("kbHelp") || build(); lastFocus = doc.activeElement; endWait();
    el("kbSingles").checked = singles(); el("kbTour").hidden = guest();
    el("kbFind").value = ""; el("kbFind").oninput(); w.classList.remove("hidden"); el("kbFind").focus();
  }
  function close() { if (!isOpen()) return; el("kbHelp").classList.add("hidden"); lastFocus?.focus?.(); }

  // Capture phase: we look at the page before other Escape handlers close their menus.
  doc.addEventListener("keydown", e => {
    if (!inApp() || (typeof TR !== "undefined" && TR.on)) return;
    const active = doc.activeElement, typing = typingIn(active);
    const ctx = {
      typing, mac, guest: guest(), singles: singles(), pending: !!pending,
      blocked: anyShown('[aria-modal="true"], .code-modal, .snap-modal, .fc-modal, .st-present'),
      menuOpen: anyShown(".auto-menu, .dm-menu, .lang-menu, .profile-menu, #bellPanel, #cmdk"),
      generating: inChat() && shown(el("stop")),
      emptyPrompt: active === el("prompt") && !el("prompt").value,
      custom: typeof userShortcuts !== "undefined" ? userShortcuts : null
    };
    const hit = resolve(e, ctx);
    if (pending && !["Shift", "Control", "Alt", "Meta"].includes(e.key)) { endWait(); if (!hit) return; }
    if (!hit) return;
    e.preventDefault();
    if (hit.wait) { toast("G then… H home · M messages · I photos & video · S settings · ? for all", 2000); pending = setTimeout(endWait, 2000); return; }
    if (hit.action !== "stop" && hit.action !== "blur") e.stopPropagation();
    RUN[hit.action](hit.arg);
  }, true);

  doc.addEventListener("click", e => { if (e.target.closest?.("#kbOpen")) open(); });
  root.ezerShortcuts = { open, close };
})(typeof window !== "undefined" ? window : globalThis);
