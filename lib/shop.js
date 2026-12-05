// 🎨 Ezer shop (v6.22): spend Ezer Credits on themes for Ezer and looks for Sam. Items are yours for good.
// Max members get everything included; admins and the Creator too. Every purchase is a visible ledger row.
const { db } = require("./db");
const credits = require("./credits");
const httpError = (status, message, code) => Object.assign(new Error(message), { status, code });

// Themes: full colour sets (the page applies them with body[data-skin=…]). "Midnight" is Ezer's normal look.
const THEMES = {
  midnight: { name: "Midnight", price: 0, swatch: ["#0a0e16", "#5ad1ee", "#a78bfa"], blurb: "Ezer's classic dark look." },
  slate: { name: "Professional", price: 0, swatch: ["#111418", "#8fb4d9", "#a4adb8"], blurb: "Calm greys and soft blue, for work." },
  ocean: { name: "Ocean", price: 150, swatch: ["#061a2b", "#22d3ee", "#3b82f6"], blurb: "Deep sea blues and bright teal." },
  sunset: { name: "Sunset", price: 150, swatch: ["#1c0f1f", "#fb923c", "#f43f5e"], blurb: "Warm purples, orange and pink." },
  forest: { name: "Forest", price: 150, swatch: ["#0b1710", "#4ade80", "#a3e635"], blurb: "Calm greens, easy on the eyes." },
  rose: { name: "Rose", price: 150, swatch: ["#1d0d16", "#f472b6", "#fda4af"], blurb: "Soft pinks on dark plum." },
  galaxy: { name: "Galaxy", price: 250, swatch: ["#0b0820", "#c084fc", "#60a5fa"], blurb: "Purple space with a starfield." },
  neon: { name: "Neon Arcade", price: 250, swatch: ["#07060d", "#f0abfc", "#22d3ee"], blurb: "Black with neon pink and cyan." },
  paper: { name: "Paper", price: 150, swatch: ["#f7f3ea", "#b45309", "#1f2937"], blurb: "A warm, light, paper-like look." }
};
// Sam's look: shown on his messages and the home screen.
const AVATARS = {
  classic: { name: "Classic", price: 0, emoji: "S" }, robot: { name: "Robot", price: 100, emoji: "🤖" }, fox: { name: "Fox", price: 100, emoji: "🦊" },
  cat: { name: "Cat", price: 100, emoji: "🐱" }, owl: { name: "Owl", price: 100, emoji: "🦉" }, alien: { name: "Alien", price: 100, emoji: "👽" },
  wizard: { name: "Wizard", price: 150, emoji: "🧙" }, dragon: { name: "Dragon", price: 200, emoji: "🐉" }, unicorn: { name: "Unicorn", price: 200, emoji: "🦄" }
};
const itemOf = key => { const [kind, id] = String(key || "").split(":"); const list = kind === "theme" ? THEMES : kind === "avatar" ? AVATARS : null; return list && list[id] ? { kind, id, key: `${kind}:${id}`, ...list[id] } : null; };

async function owned(userId) { return (await db.all("SELECT item FROM shop_owned WHERE user_id=?", userId)).map(r => r.item); }
async function plan(userId) { return credits.planOf(userId); }
// Everything, with whether you have it. Included = Max/admin get it without paying.
async function catalog(userId) {
  const mine = new Set(await owned(userId)), p = await plan(userId), included = !!p.unlimited;
  const list = (kind, obj) => Object.entries(obj).map(([id, x]) => ({ key: `${kind}:${id}`, id, kind, ...x, owned: x.price === 0 || included || mine.has(`${kind}:${id}`) }));
  return { themes: list("theme", THEMES), avatars: list("avatar", AVATARS), included, planLabel: p.label };
}
async function has(userId, key) { const it = itemOf(key); if (!it) return false; if (it.price === 0) return true; if ((await plan(userId)).unlimited) return true; return !!(await db.get("SELECT 1 AS x FROM shop_owned WHERE user_id=? AND item=?", userId, it.key)); }
async function buy(userId, key) {
  const it = itemOf(key); if (!it) throw httpError(404, "That item isn't in the shop.");
  if (await has(userId, key)) return { ok: true, already: true, key: it.key };
  const r = await credits.spend(userId, it.price, `Shop: ${it.kind === "theme" ? "theme" : "Sam look"} "${it.name}"`);
  await db.run("INSERT INTO shop_owned(user_id, item, created_at) VALUES(?,?,?) ON CONFLICT DO NOTHING", userId, it.key, new Date().toISOString());
  return { ok: true, key: it.key, ...r };
}
module.exports = { THEMES, AVATARS, itemOf, catalog, owned, has, buy };
