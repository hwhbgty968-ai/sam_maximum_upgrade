const assert = require("node:assert/strict");
const fs = require("fs"), path = require("path");
const repo = process.argv[2] || path.join(__dirname, "..");
const K = require(path.join(repo, "public/shortcuts.js"));
const ev = (key, o = {}) => ({ key, code: o.code || (/^[a-z]$/i.test(key) ? "Key" + key.toUpperCase() : key), ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...o });
const ctx = (o = {}) => ({ typing: false, singles: true, guest: false, blocked: false, ...o });
const act = (e, c) => K.resolve(e, ctx(c))?.action || null;

// single keys work, but never while typing, when switched off, or with a window open
for (const [k, a] of [["/", "focus"], ["?", "help"], ["n", "newChat"], ["c", "copyAnswer"]]) {
  assert.equal(act(ev(k)), a);
  assert.equal(act(ev(k), { typing: true }), null);
  assert.equal(act(ev(k), { singles: false }), null);
  assert.equal(act(ev(k), { blocked: true }), null);
}
assert.equal(act(ev("C", { shiftKey: true })), "copyCode");
// browser shortcuts are left alone
for (const k of ["c", "n", "r", "t", "w", "f", "p"]) assert.equal(act(ev(k, { ctrlKey: true })), null, "ctrl+" + k);
// search and help open from anywhere, including while typing
assert.equal(act(ev("k", { ctrlKey: true }), { typing: true }), "search");
assert.equal(act(ev("k", { metaKey: true })), "search");
assert.equal(act(ev("/", { ctrlKey: true }), { typing: true }), "help");
// g then a letter
assert.deepEqual(K.resolve(ev("g"), ctx()), { wait: true });
assert.deepEqual(K.resolve(ev("s"), ctx({ pending: true })), { action: "go", arg: "settings" });
assert.deepEqual(K.resolve(ev("r"), ctx({ pending: true })), { action: "tool", arg: "research" });
assert.equal(K.resolve(ev("z"), ctx({ pending: true })), null);
assert.equal(new Set(K.GO.map(g => g[0])).size, K.GO.length, "no letter used twice");
assert.ok(!K.GO.some(g => /arcade|games/i.test(JSON.stringify(g))), "the Arcade is left alone");
// Alt shortcuts: fine while typing, but not on a Mac (Option types accents); AltGr never triggers
assert.equal(act(ev("n", { altKey: true }), { typing: true }), "newChat");
assert.equal(act(ev("Dead", { altKey: true, code: "KeyE" }), { typing: true, mac: true }), null);
assert.equal(act(ev("Dead", { altKey: true, code: "KeyE" }), { mac: true }), "effort");
assert.equal(act(ev("€", { altKey: true, ctrlKey: true, code: "KeyE" }), { typing: true }), null);
// Escape: close menus first, then stop, then leave the box
assert.equal(act(ev("Escape"), { menuOpen: true, generating: true }), null);
assert.equal(act(ev("Escape"), { generating: true, typing: true }), "stop");
assert.equal(act(ev("Escape"), { typing: true }), "blur");
assert.equal(act(ev("ArrowUp"), { typing: true, emptyPrompt: true }), "recall");
assert.equal(act(ev("ArrowUp"), { typing: true }), null);
// guests only get the harmless ones
assert.equal(act(ev("n"), { guest: true }), null);
assert.equal(act(ev("g"), { guest: true }), null);
assert.equal(act(ev("k", { ctrlKey: true }), { guest: true }), null);
assert.equal(act(ev("/"), { guest: true }), "focus");
// a held key or a half-typed character does nothing
assert.equal(act(ev("n", { repeat: true })), null);
assert.equal(act(ev("n", { isComposing: true })), null);
// the person's own bindings still work
const custom = { newChat: { ctrl: true, shift: true, alt: false, key: "y" }, search: { ctrl: false, shift: false, alt: false, key: "f" } };
assert.equal(act(ev("Y", { ctrlKey: true, shiftKey: true }), { custom, typing: true }), "newChat");
assert.equal(act(ev("f"), { custom }), "search");
assert.equal(act(ev("f"), { custom, typing: true }), null);
// every place "g" can go exists on the page, and the page loads the file once with no leftover handlers
const html = fs.readFileSync(path.join(repo, "public/index.html"), "utf8");
for (const [, to] of K.GO) assert.ok(typeof to === "string" ? html.includes(`id="${to}Section"`) : html.includes(`data-tool="${to.tool}"`), JSON.stringify(to));
for (const id of ["prompt", "stop", "newChat", "effortBtn", "engineBtn", "mic", "attachImage", "messages", "cmdk"]) assert.ok(html.includes(`id="${id}"`), id);
assert.equal(html.split('src="/shortcuts.js"').length, 2);
assert.ok(!html.includes("matchesShortcut(userShortcuts"));
console.log("shortcuts: all checks passed");
