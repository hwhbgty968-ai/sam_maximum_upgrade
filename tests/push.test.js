// Push notifications: standard encryption (RFC 8291 example), VAPID signatures, only real push services,
// per-device choices, message previews, dead devices removed, "Ezer updated" sent once per version.
const assert = require("node:assert/strict"), crypto = require("crypto");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("push");
const { db, init } = require(repo + "/lib/db.js");
const P = require(repo + "/lib/push.js"), N = require(repo + "/lib/notifications.js");
const b64u = b => Buffer.from(b).toString("base64url"), unb = s => Buffer.from(s, "base64url");
// A pretend device: its own key pair, and a decrypt that follows RFC 8291 from the receiving side.
function device() {
  const ec = crypto.createECDH("prime256v1"); ec.generateKeys(); const auth = crypto.randomBytes(16);
  return { keys: { p256dh: b64u(ec.getPublicKey()), auth: b64u(auth) }, decrypt(body) {
    const salt = body.subarray(0, 16), rs = body.readUInt32BE(16), idlen = body[20], asPub = body.subarray(21, 21 + idlen), ct = body.subarray(21 + idlen);
    assert.equal(rs, 4096); const shared = ec.computeSecret(asPub);
    const ikm = Buffer.from(crypto.hkdfSync("sha256", shared, auth, Buffer.concat([Buffer.from("WebPush: info\0"), ec.getPublicKey(), asPub]), 32));
    const cek = Buffer.from(crypto.hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16)), nonce = Buffer.from(crypto.hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12));
    const d = crypto.createDecipheriv("aes-128-gcm", cek, nonce); d.setAuthTag(ct.subarray(ct.length - 16));
    const pt = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]); assert.equal(pt[pt.length - 1], 2);
    return JSON.parse(pt.subarray(0, pt.length - 1).toString()); } };
}
(async () => {
  await init();
  const a = await db.insert("INSERT INTO users(username,password_hash,plan,role) VALUES('pa','h','free','user')");
  const b = await db.insert("INSERT INTO users(username,password_hash,plan,role) VALUES('pb','h','free','owner')");
  const sent = []; let status = 201;
  P.setFetch(async (url, o) => { sent.push({ url, headers: o.headers, body: o.body }); return { status: typeof status === "function" ? status(url) : status }; });
  await t("encryption matches the RFC 8291 worked example byte for byte", () => {
    const out = P.encrypt("When I grow up, I want to be a watermelon", "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", "BTBZMqHH6r4Tts7J_aSIgg", { asPrivate: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw", salt: "DGv6ra1nlYgDCS1FRnbzlw" });
    assert.equal(out.toString("base64url"), "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN");
  });
  await t("VAPID: keys made once and kept; JWT signed for the push service's origin and verifies", async () => {
    const k1 = await P.vapidKeys(); P.resetKeyCache(); const k2 = await P.vapidKeys();
    assert.equal(k1.publicKey, k2.publicKey); assert.equal(unb(k1.publicKey).length, 65);
    const h = P.vapidAuth("https://fcm.googleapis.com/fcm/send/abc", k1), m = h.match(/^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/);
    const claims = JSON.parse(unb(m[2]).toString()); assert.equal(claims.aud, "https://fcm.googleapis.com"); assert.ok(claims.exp > Date.now() / 1000);
    const pub = unb(k1.publicKey), key = crypto.createPublicKey({ key: { kty: "EC", crv: "P-256", x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33)) }, format: "jwk" });
    assert.ok(crypto.verify("sha256", Buffer.from(m[1] + "." + m[2]), { key, dsaEncoding: "ieee-p1363" }, unb(m[3]))); assert.equal(m[4], k1.publicKey);
  });
  const d1 = device(), d2 = device();
  await t("only real push services are accepted (no sending to any other server); bad keys refused", async () => {
    for (const e of ["http://fcm.googleapis.com/x", "https://evil.example/fcm.googleapis.com", "https://127.0.0.1/push", "https://fcm.googleapis.com.evil.com/x"])
      await assert.rejects(P.subscribe(a, { endpoint: e, keys: d1.keys }), /isn't supported/, e);
    await assert.rejects(P.subscribe(a, { endpoint: "https://fcm.googleapis.com/fcm/send/x", keys: { p256dh: "AAAA", auth: d1.keys.auth } }), /isn't valid/);
    for (const e of ["https://fcm.googleapis.com/fcm/send/1", "https://updates.push.services.mozilla.com/wpush/v2/1", "https://web.push.apple.com/Q1", "https://wns2-par02p.notify.windows.com/w/?token=1"]) assert.ok(P.validEndpoint(e), e);
  });
  await t("a device signs up with all kinds on; a test push decrypts on the device", async () => {
    const dev = await P.subscribe(a, { endpoint: "https://fcm.googleapis.com/fcm/send/dev1", keys: d1.keys }, { ua: "Mozilla/5.0 (Windows NT 10.0) Chrome/140.0" });
    assert.equal(dev.name, "Chrome on Windows"); assert.deepEqual(dev.prefs, P.DEFAULT_PREFS);
    const r = await P.toUser(a, null, { title: "Hi", body: "Test", url: "/x", tag: "t1" }); assert.equal(r.ok, 1);
    const s = sent.at(-1); assert.equal(s.headers["Content-Encoding"], "aes128gcm"); assert.equal(s.headers.Topic, undefined); assert.match(s.headers.Authorization, /^vapid t=/);
    assert.deepEqual(d1.decrypt(s.body), { title: "Hi", body: "Test", url: "/x", tag: "t1" });
  });
  await t("choices per device: 'messages' off → no message pushes; previews off → no text", async () => {
    await P.subscribe(a, { endpoint: "https://updates.push.services.mozilla.com/wpush/v2/dev2", keys: d2.keys }, { ua: "Firefox/140 Android" });
    await P.setPrefs(a, "https://fcm.googleapis.com/fcm/send/dev1", { previews: false });
    await P.setPrefs(a, "https://updates.push.services.mozilla.com/wpush/v2/dev2", { messages: false });
    sent.length = 0; const r = await P.toUserMessage(a, { title: "pb", preview: "secret plans", url: "/?dm=1", tag: "dm-1" });
    assert.equal(r.ok, 1); assert.equal(r.skipped, 1); assert.equal(d1.decrypt(sent[0].body).body, "New message"); assert.equal(sent[0].headers.Urgency, "high");
    await P.setPrefs(a, "https://fcm.googleapis.com/fcm/send/dev1", { previews: true }); sent.length = 0;
    await P.toUserMessage(a, { title: "pb", preview: "hello", url: "/", tag: "dm-1" }); assert.equal(d1.decrypt(sent[0].body).body, "hello");
  });
  await t("a device that's gone (410) is removed; one that keeps failing is counted", async () => {
    status = u => /mozilla/.test(u) ? 410 : 500; await P.setPrefs(a, "https://updates.push.services.mozilla.com/wpush/v2/dev2", { messages: true });
    const r = await P.toUser(a, "messages", { title: "x" }); assert.equal(r.gone, 1); assert.equal(r.failed, 1);
    assert.equal((await P.devices(a)).length, 1); assert.equal(Number((await db.get("SELECT fails FROM push_subs WHERE user_id=?", a)).fails), 1); status = 201;
  });
  await t("the same browser signing in as someone else moves to them; delete works", async () => {
    await P.subscribe(b, { endpoint: "https://fcm.googleapis.com/fcm/send/dev1", keys: d1.keys });
    assert.equal((await P.devices(a)).length, 0); assert.equal((await P.devices(b)).length, 1);
    await P.subscribe(a, { endpoint: "https://fcm.googleapis.com/fcm/send/dev1", keys: d1.keys });
  });
  await t("bell notifications also push to devices that want alerts", async () => {
    N.onSend = (uid, n) => P.toUser(uid, "alerts", { title: n.title, body: n.body, tag: "ezer-alert" });
    sent.length = 0; await N.send(a, { title: "Friend request", body: "pb wants to be friends" }); await new Promise(r => setTimeout(r, 300));
    assert.equal(sent.length, 1); assert.equal(d1.decrypt(sent[0].body).title, "Friend request"); N.onSend = null;
  });
  await t("broadcast to staff only; 'Ezer updated' goes out once per version, only with a note", async () => {
    const d3 = device(); await P.subscribe(b, { endpoint: "https://web.push.apple.com/b1", keys: d3.keys });
    sent.length = 0; const r = await P.broadcast("updates", { title: "Admins" }, { audience: "staff" }); assert.equal(r.devices, 1); assert.match(sent[0].url, /apple/);
    assert.equal(await P.announceVersion("9.9.9", null), null);
    sent.length = 0; const x = await P.announceVersion("9.9.9", { title: "New stuff", body: "Lessons" }); assert.equal(x.ok, 2);
    assert.equal(await P.announceVersion("9.9.9", { title: "New stuff" }), null); assert.equal(sent.length, 2);
    await P.setPrefs(b, "https://web.push.apple.com/b1", { updates: false }); sent.length = 0;
    assert.equal((await P.announceVersion("9.9.10", { title: "More" })).skipped, 1);
  });
  await t("re-registering keeps the device's choices; failures are logged with the reason", async () => {
    const dv = device(), ep = "https://fcm.googleapis.com/fcm/send/keep1";
    await P.subscribe(a, { endpoint: ep, keys: dv.keys }, { prefs: { updates: false } });
    await P.subscribe(a, { endpoint: ep, keys: dv.keys }); assert.equal((await P.device(a, ep)).prefs.updates, false);
    status = 403; const r = await P.toUser(a, null, { title: "x" }); assert.ok(r.failed >= 1);
    assert.ok((await P.lastErrors(a)).some(e => /403/.test(e))); status = 201;
    await P.toUser(a, null, { title: "y" }); assert.equal((await P.lastErrors(a)).length, 0);
  });
  done("push");
  await db.close();
})();
