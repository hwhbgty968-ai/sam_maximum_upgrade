// Push notifications to phones and computers, even when Ezer is closed (v6.15).
// Standard Web Push, built only on Node's crypto (no extra packages):
//   - VAPID (RFC 8292): Ezer signs each push so the browser's push service knows it's really Ezer.
//   - aes128gcm (RFC 8291 / 8188): the notification is encrypted so only that device can read it.
// The VAPID key pair is made by the server the first time it's needed and kept in the database
// (or set VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY). It's never shown to anyone except the public half.
// Pushes only ever go to the real browser push services (Google, Mozilla, Apple, Microsoft).
const crypto = require("crypto");
const { db } = require("./db");

const b64u = buf => Buffer.from(buf).toString("base64url");
const unb64u = s => Buffer.from(String(s || ""), "base64url");
const httpError = (status, message) => Object.assign(new Error(message), { status });

// What a device can choose to get.
const KINDS = {
  messages: "New messages from friends and groups",
  previews: "Show message text in the notification",
  sam: "Sam: your notes are ready, your app is built",
  alerts: "Friend requests, invites and messages from the Creator",
  updates: "Ezer updates: new features"
};
const DEFAULT_PREFS = { messages: true, previews: true, sam: true, alerts: true, updates: true };
const PUSH_HOSTS = /^(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9.-]+\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)$/i;
const MAX_DEVICES = 10;

// ---------------------------------------------------------------- VAPID keys
let keyCache = null;
async function vapidKeys() {
  if (keyCache) return keyCache;
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) return (keyCache = { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY });
  const saved = await db.get("SELECT value FROM app_settings WHERE key='vapid_keys'").catch(() => null);
  if (saved) { try { return (keyCache = JSON.parse(saved.value)); } catch {} }
  const ecdh = crypto.createECDH("prime256v1"); ecdh.generateKeys();
  const k = { publicKey: b64u(ecdh.getPublicKey()), privateKey: b64u(ecdh.getPrivateKey()) };
  // ON CONFLICT DO NOTHING: if two requests race, both then read the one that won.
  await db.run("INSERT INTO app_settings(key,value) VALUES('vapid_keys',?) ON CONFLICT(key) DO NOTHING", JSON.stringify(k));
  const row = await db.get("SELECT value FROM app_settings WHERE key='vapid_keys'");
  return (keyCache = JSON.parse(row.value));
}
const resetKeyCache = () => { keyCache = null; };
function privateKeyObject(pub, priv) {
  const p = unb64u(pub);
  return crypto.createPrivateKey({ key: { kty: "EC", crv: "P-256", x: b64u(p.subarray(1, 33)), y: b64u(p.subarray(33, 65)), d: priv }, format: "jwk" });
}
// "Authorization: vapid t=<JWT>, k=<public key>" for one push service.
function vapidAuth(endpoint, keys, subject = process.env.VAPID_SUBJECT || "https://ezer.uk") {
  const aud = new URL(endpoint).origin;
  const head = b64u(JSON.stringify({ typ: "JWT", alg: "ES256" }));
  const body = b64u(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject }));
  const sig = crypto.sign("sha256", Buffer.from(head + "." + body), { key: privateKeyObject(keys.publicKey, keys.privateKey), dsaEncoding: "ieee-p1363" });
  return `vapid t=${head}.${body}.${b64u(sig)}, k=${keys.publicKey}`;
}

// ---------------------------------------------------------------- encryption (RFC 8291, aes128gcm)
// test: { asPrivate, salt } fix the random parts so the RFC's worked example can be checked exactly.
function encrypt(payload, p256dh, auth, test = {}) {
  const uaPublic = unb64u(p256dh), authSecret = unb64u(auth);
  if (uaPublic.length !== 65 || uaPublic[0] !== 4) throw httpError(400, "That device's push key isn't valid.");
  if (authSecret.length !== 16) throw httpError(400, "That device's push secret isn't valid.");
  const as = crypto.createECDH("prime256v1");
  if (test.asPrivate) as.setPrivateKey(unb64u(test.asPrivate)); else as.generateKeys();
  const asPublic = as.getPublicKey(), shared = as.computeSecret(uaPublic);
  const ikm = Buffer.from(crypto.hkdfSync("sha256", shared, authSecret, Buffer.concat([Buffer.from("WebPush: info\0"), uaPublic, asPublic]), 32));
  const salt = test.salt ? unb64u(test.salt) : crypto.randomBytes(16);
  const cek = Buffer.from(crypto.hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16));
  const nonce = Buffer.from(crypto.hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12));
  const c = crypto.createCipheriv("aes-128-gcm", cek, nonce);
  const ct = Buffer.concat([c.update(Buffer.concat([Buffer.from(payload), Buffer.from([2])])), c.final(), c.getAuthTag()]);
  const head = Buffer.alloc(21); salt.copy(head, 0); head.writeUInt32BE(4096, 16); head[20] = asPublic.length;
  return Buffer.concat([head, asPublic, ct]);
}

// ---------------------------------------------------------------- devices
const validEndpoint = e => { try { const u = new URL(e); return u.protocol === "https:" && PUSH_HOSTS.test(u.hostname) && e.length < 1000; } catch { return false; } };
const cleanPrefs = p => Object.fromEntries(Object.keys(DEFAULT_PREFS).map(k => [k, p && p[k] !== undefined ? !!p[k] : DEFAULT_PREFS[k]]));
const deviceName = ua => { ua = String(ua || ""); const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /CrOS/.test(ua) ? "Chromebook" : /Windows/.test(ua) ? "Windows" : /Mac OS X|Macintosh/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "Device";
  const br = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "browser"; return `${br} on ${os}`; };

async function subscribe(userId, sub, { prefs, ua } = {}) {
  const endpoint = String(sub?.endpoint || ""), p256dh = String(sub?.keys?.p256dh || ""), auth = String(sub?.keys?.auth || "");
  if (!validEndpoint(endpoint)) throw httpError(400, "This browser's push service isn't supported.");
  encrypt("check", p256dh, auth); // throws if the keys are bad
  const name = deviceName(ua), now = new Date().toISOString();
  const existing = await db.get("SELECT id, user_id, prefs FROM push_subs WHERE endpoint=?", endpoint);
  // Re-registering the same device (e.g. Ezer checking in on page load) keeps its choices unless new ones are given.
  const pr = JSON.stringify(cleanPrefs(prefs || (existing && existing.user_id === userId ? JSON.parse(existing.prefs || "{}") : null)));
  if (existing) await db.run("UPDATE push_subs SET user_id=?, p256dh=?, auth=?, prefs=?, name=?, fails=0, last_error=NULL WHERE id=?", userId, p256dh, auth, pr, name, existing.id);
  else await db.run("INSERT INTO push_subs(user_id, endpoint, p256dh, auth, prefs, name, created_at, fails) VALUES(?,?,?,?,?,?,?,0)", userId, endpoint, p256dh, auth, pr, name, now);
  // Keep the newest few devices per member.
  const all = await db.all("SELECT id FROM push_subs WHERE user_id=? ORDER BY id DESC", userId);
  for (const old of all.slice(MAX_DEVICES)) await db.run("DELETE FROM push_subs WHERE id=?", old.id);
  return device(userId, endpoint);
}
async function device(userId, endpoint) {
  const r = await db.get("SELECT * FROM push_subs WHERE user_id=? AND endpoint=?", userId, String(endpoint || ""));
  return r ? { id: r.id, name: r.name, prefs: cleanPrefs(JSON.parse(r.prefs || "{}")), createdAt: r.created_at, lastSentAt: r.last_ok_at } : null;
}
async function lastErrors(userId) { return (await db.all("SELECT name, last_error FROM push_subs WHERE user_id=? AND last_error IS NOT NULL", userId)).map(r => `${r.name}: ${r.last_error}`); }
async function devices(userId) {
  return (await db.all("SELECT id, name, prefs, created_at, last_ok_at FROM push_subs WHERE user_id=? ORDER BY id DESC", userId))
    .map(r => ({ id: r.id, name: r.name, prefs: cleanPrefs(JSON.parse(r.prefs || "{}")), createdAt: r.created_at, lastSentAt: r.last_ok_at }));
}
async function setPrefs(userId, endpoint, prefs) {
  const r = await db.get("SELECT id, prefs FROM push_subs WHERE user_id=? AND endpoint=?", userId, String(endpoint || ""));
  if (!r) throw httpError(404, "This device isn't set up for notifications.");
  await db.run("UPDATE push_subs SET prefs=? WHERE id=?", JSON.stringify(cleanPrefs({ ...JSON.parse(r.prefs || "{}"), ...prefs })), r.id);
  return device(userId, endpoint);
}
async function unsubscribe(userId, { endpoint, id } = {}) {
  if (id) await db.run("DELETE FROM push_subs WHERE user_id=? AND id=?", userId, Number(id) || 0);
  else await db.run("DELETE FROM push_subs WHERE user_id=? AND endpoint=?", userId, String(endpoint || ""));
  return { ok: true };
}

// ---------------------------------------------------------------- sending
let fetchImpl = (...a) => fetch(...a);
const setFetch = f => { fetchImpl = f; };
// One device. Returns "ok" | "gone" (deleted) | "failed".
async function sendTo(row, message, { urgency = "normal", ttl = 86400 } = {}) {
  try {
    if (!validEndpoint(row.endpoint)) { await db.run("DELETE FROM push_subs WHERE id=?", row.id); return "gone"; }
    const keys = await vapidKeys();
    const payload = JSON.stringify(message).slice(0, 3000);
    const r = await fetchImpl(row.endpoint, { method: "POST", signal: AbortSignal.timeout(10000), headers: {
      TTL: String(ttl), Urgency: urgency, "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream",
      Authorization: vapidAuth(row.endpoint, keys), ...(message.tag ? { Topic: String(message.tag).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32) } : {}) },
      body: encrypt(payload, row.p256dh, row.auth) });
    if (r.status >= 200 && r.status < 300) { await db.run("UPDATE push_subs SET last_ok_at=?, fails=0, last_error=NULL WHERE id=?", new Date().toISOString(), row.id); return "ok"; }
    const why = String(typeof r.text === "function" ? await r.text().catch(() => "") : "").slice(0, 200);
    console.warn(`[ezer] push to ${new URL(row.endpoint).host} (device ${row.id}, member ${row.user_id}) failed: ${r.status} ${why}`);
    if (r.status === 404 || r.status === 410) { await db.run("DELETE FROM push_subs WHERE id=?", row.id); return "gone"; }
    throw new Error(`push service said ${r.status}${why ? ": " + why : ""}`);
  } catch (e) {
    if (!/push service said/.test(e.message)) console.warn(`[ezer] push to device ${row.id} failed: ${e.message}`);
    await db.run("UPDATE push_subs SET fails=fails+1, last_error=? WHERE id=?", String(e.message).slice(0, 200), row.id).catch(() => {});
    await db.run("DELETE FROM push_subs WHERE id=? AND fails>=20", row.id).catch(() => {}); // long dead: drop it
    return "failed";
  }
}
// Everyone's devices that want this kind. message: { title, body, url, tag }
async function toUser(userId, kind, message, opts) {
  const rows = await db.all("SELECT * FROM push_subs WHERE user_id=?", userId);
  return deliver(rows, kind, message, opts);
}
async function deliver(rows, kind, message, opts) {
  const out = { ok: 0, gone: 0, failed: 0, skipped: 0 };
  const wanted = rows.filter(r => { const p = cleanPrefs(JSON.parse(r.prefs || "{}")); return !KINDS[kind] || p[kind]; });
  out.skipped = rows.length - wanted.length;
  for (let i = 0; i < wanted.length; i += 20) // 20 at a time
    for (const s of await Promise.all(wanted.slice(i, i + 20).map(r => sendTo(r, message, opts)))) out[s]++;
  return out;
}
// A message preview that respects the device's "show message text" choice.
async function toUserMessage(userId, { title, preview, url, tag }) {
  const rows = await db.all("SELECT * FROM push_subs WHERE user_id=?", userId);
  const withText = [], without = [];
  for (const r of rows) (cleanPrefs(JSON.parse(r.prefs || "{}")).previews ? withText : without).push(r);
  const a = await deliver(withText, "messages", { title, body: preview, url, tag }, { urgency: "high", ttl: 3 * 86400 });
  const b = await deliver(without, "messages", { title, body: "New message", url, tag }, { urgency: "high", ttl: 3 * 86400 });
  return { ok: a.ok + b.ok, gone: a.gone + b.gone, failed: a.failed + b.failed, skipped: a.skipped + b.skipped };
}
// Everyone (who wants this kind), e.g. "Ezer updated". audience: "all" | "max" | "staff".
async function broadcast(kind, message, { audience = "all" } = {}) {
  const where = audience === "staff" ? "JOIN users u ON u.id=s.user_id WHERE u.role IN ('admin','owner')"
    : audience === "max" ? "JOIN users u ON u.id=s.user_id WHERE u.plan='max' OR u.role IN ('admin','owner','investor')" : "";
  const rows = await db.all(`SELECT s.* FROM push_subs s ${where}`);
  return { devices: rows.length, ...(await deliver(rows, kind, message, { ttl: 7 * 86400 })) };
}
async function stats() {
  const r = await db.get("SELECT COUNT(*) AS devices, COUNT(DISTINCT user_id) AS members FROM push_subs");
  return { devices: Number(r?.devices || 0), members: Number(r?.members || 0) };
}

// "Ezer updated": once per new version, if there's a note for it. Returns what was sent, or null.
async function announceVersion(version, note) {
  if (!note) return null;
  const done = await db.get("SELECT value FROM app_settings WHERE key='push_announced_version'");
  if (done?.value === version) return null;
  await db.run("INSERT INTO app_settings(key,value) VALUES('push_announced_version',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", version);
  return broadcast("updates", { title: note.title, body: note.body, url: note.url || "/", tag: "ezer-update" });
}

module.exports = { lastErrors, KINDS, DEFAULT_PREFS, vapidKeys, resetKeyCache, vapidAuth, encrypt, validEndpoint, deviceName, subscribe, device, devices, setPrefs, unsubscribe,
  sendTo, toUser, toUserMessage, broadcast, stats, announceVersion, setFetch, cleanPrefs };
