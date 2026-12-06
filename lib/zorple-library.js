// A member's own Zorple: their quick links and saved pages. Kept per account, in their export and removed with the account.
const { db } = require("./db");
const page = require("./zorple-page");
const { cleanPlace } = require("./zorple-tools");
const MAX_LINKS = 16, MAX_SAVED = 100, MAX_HIDDEN = 30;
const key = userId => `zorple_user:${Number(userId)}`;
const error = message => Object.assign(new Error(message), { status: 400 });

// A web address, or a path on Ezer itself. Anything else (javascript:, data:, //other.site) is refused.
function address(value) {
  const s = String(value || "").trim();
  if (!s || s.length > 500) return "";
  if (/^\/(?![\/\\])[^\s\\]*$/.test(s)) return s;
  try { const u = new URL(s); return /^https?:$/.test(u.protocol) && /^https?:\/\//i.test(s) && !u.username && !u.password ? s : ""; } catch { return ""; }
}
const title = (value, url) => String(value || "").replace(/\s+/g, " ").trim().slice(0, 80) || url.replace(/^https?:\/\/(www\.)?/, "").split("/")[0] || "Page";
// Only links Zorple itself handed out may be opened inside Zorple; "ok" remembers that this one was.
const proven = (url, k) => page.allowed(url, k);

// A site is kept as its bare domain, whatever was typed ("https://www.Example.com/page" → "example.com").
function domain(value) {
  const s = String(value || "").trim().toLowerCase();
  try { const h = new URL(/^[a-z]+:\/\//.test(s) ? s : "https://" + s).hostname.replace(/^www\./, "").replace(/\.$/, ""); return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(h) && h.length <= 100 ? h : ""; } catch { return ""; }
}
const KINDS = ["web", "news", "images", "videos", "shopping"];
const prefsOf = p => ({ uk: p?.uk === true, hidden: Array.isArray(p?.hidden) ? p.hidden.filter(x => typeof x === "string").slice(0, MAX_HIDDEN) : [], town: typeof p?.town === "string" ? p.town : "", answers: p?.answers !== false, newTabs: p?.newTabs === true, kind: KINDS.includes(p?.kind) ? p.kind : "web" });
async function read(userId) {
  try { const v = JSON.parse((await db.get("SELECT value FROM app_settings WHERE key=?", key(userId)))?.value || "{}"); return { links: Array.isArray(v.links) ? v.links : null, saved: Array.isArray(v.saved) ? v.saved : [], prefs: prefsOf(v.prefs) }; }
  catch { return { links: null, saved: [], prefs: prefsOf() }; }
}
const write = (userId, v) => db.run("INSERT INTO app_settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", key(userId), JSON.stringify(v));
// One change at a time for each member, so two quick taps can't undo each other.
const queue = new Map();
function change(userId, edit) {
  const run = (queue.get(userId) || Promise.resolve()).catch(() => {}).then(async () => { const v = await read(userId); edit(v); await write(userId, v); return view(v); });
  queue.set(userId, run);
  run.finally(() => { if (queue.get(userId) === run) queue.delete(userId); }).catch(() => {});
  return run;
}
const out = x => ({ url: x.url, title: x.title, k: x.ok ? page.sign(x.url) : "" });
const view = v => ({ links: v.links && v.links.map(out), saved: v.saved.map(out), prefs: v.prefs });

const get = async userId => view(await read(userId));
// null puts the standard quick links back.
function setLinks(userId, links) {
  if (links !== null && (!Array.isArray(links) || links.length > MAX_LINKS)) throw error(`You can have up to ${MAX_LINKS} quick links.`);
  return change(userId, v => {
    const before = v.links || [];
    v.links = links && links.map(x => {
      const url = address(x?.url);
      if (!url) throw error("That doesn't look like a web address.");
      return { url, title: title(x.title, url).slice(0, 40), ok: proven(url, x.k) || before.some(b => b.url === url && b.ok) };
    });
  });
}
function save(userId, item) {
  const url = address(item?.url);
  if (!url) throw error("That page can't be saved.");
  return change(userId, v => {
    const had = v.saved.find(x => x.url === url);
    if (!had && v.saved.length >= MAX_SAVED) throw error(`You have ${MAX_SAVED} saved pages. Remove one first.`);
    v.saved = [{ url, title: title(item.title, url), ok: proven(url, item.k) || !!had?.ok }, ...v.saved.filter(x => x.url !== url)];
  });
}
const unsave = (userId, url) => change(userId, v => { v.saved = v.saved.filter(x => x.url !== address(url)); });
// Search settings and the weather town. Only the fields that are sent change.
function setPrefs(userId, patch) {
  const p = patch || {};
  let hidden = null;
  if (p.hidden !== undefined) {
    if (!Array.isArray(p.hidden) || p.hidden.length > MAX_HIDDEN) throw error(`You can hide up to ${MAX_HIDDEN} sites.`);
    hidden = [...new Set(p.hidden.map(x => { const d = domain(x); if (!d) throw error("That doesn't look like a website, e.g. example.com."); return d; }))];
  }
  return change(userId, v => {
    if (p.uk !== undefined) v.prefs.uk = p.uk === true;
    if (hidden) v.prefs.hidden = hidden;
    if (p.town !== undefined) v.prefs.town = cleanPlace(p.town);
    if (p.answers !== undefined) v.prefs.answers = p.answers === true;
    if (p.newTabs !== undefined) v.prefs.newTabs = p.newTabs === true;
    if (p.kind !== undefined) { if (!KINDS.includes(p.kind)) throw error("Unknown results type."); v.prefs.kind = p.kind; }
  });
}
const clear = userId => db.run("DELETE FROM app_settings WHERE key=?", key(userId));

module.exports = { MAX_LINKS, MAX_SAVED, MAX_HIDDEN, address, domain, get, setPrefs, setLinks, save, unsave, clear };
