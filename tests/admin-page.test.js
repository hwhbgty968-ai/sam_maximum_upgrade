// The admin page's structure. Every tab must open its own section, and the sections must sit side by side:
// one missing </section> once nested eleven tabs inside the Investors one, so clicking them showed nothing.
const assert = require("assert");
const fs = require("fs");
const path = require("path");
console.log("Running admin page structure tests...");
const html = fs.readFileSync(path.join(__dirname, "..", "public", "admin.html"), "utf8");
// Scripts are taken out first (the Backups tab has a small one of its own), then everything inside <main> from #app on is read.
const noScripts = html.replace(/<script[\s\S]*?<\/script>/g, "");
const markup = noScripts.slice(noScripts.indexOf('<div id="app"'), noScripts.indexOf("</main>"));

// Walk the tags, checking each one closes what it opened.
const stack = [], parentOf = {}, tabs = [];
for (const m of markup.matchAll(/<(\/?)(section|div|nav|table|ul|select)\b([^>]*)>/g)) {
  const [tag, closing, name, attrs] = [m[0], m[1], m[2], m[3]];
  if (tag.endsWith("/>")) continue;
  const line = markup.slice(0, m.index).split("\n").length;
  if (!closing) {
    const id = /\bid="([^"]+)"/.exec(attrs)?.[1];
    if (name === "section" && id) parentOf[id] = stack.length ? stack[stack.length - 1].id || stack[stack.length - 1].name : "(top)";
    stack.push({ name, id, line });
  } else {
    const top = stack.pop();
    assert(top && top.name === name, `</${name}> on admin.html body line ${line} doesn't match the <${top && top.name}> opened on line ${top && top.line}`);
  }
}
assert.deepStrictEqual(stack.map(t => `<${t.name} ${t.id || ""}> line ${t.line}`), [], "left open: " + stack.map(t => `<${t.name} ${t.id || ""}> line ${t.line}`).join(", "));
console.log("  ✅ admin.html tags are balanced");

// All the sections are siblings inside #app: a nested one disappears whenever its parent isn't the open tab.
const sections = Object.keys(parentOf).filter(id => id.startsWith("s-"));
assert(sections.length >= 12, "expected the admin sections, found " + sections.length);
for (const id of sections) assert.strictEqual(parentOf[id], "app", `#${id} must be a direct child of #app, but sits inside #${parentOf[id]}`);
console.log(`  ✅ all ${sections.length} tab sections sit directly in #app`);

// Every tab button has a section and a loader.
for (const m of markup.matchAll(/<button class="tab[^"]*" data-s="([a-z]+)"/g)) tabs.push(m[1]);
assert(tabs.length >= 12, "expected the tab buttons");
const loaders = /const loaders = \{([^}]*)\}/.exec(html)[1];
for (const t of tabs) {
  assert(parentOf["s-" + t], `tab "${t}" has no <section id="s-${t}">`);
  assert(new RegExp(`\\b${t}\\s*:`).test(loaders), `tab "${t}" has no entry in the loaders list`);
}
for (const id of sections) assert(tabs.includes(id.slice(2)), `${id} has no tab button`);
console.log(`  ✅ all ${tabs.length} tabs have a section and a loader`);
console.log("Admin page structure tests passed successfully.");
