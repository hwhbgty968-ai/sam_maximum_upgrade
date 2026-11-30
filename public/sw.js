// Ezer's service worker: makes ezer.uk installable and shows a friendly page when you're offline.
// Pages always come fresh from the network when online (so updates are never stuck); only icons and the
// offline page are cached. API calls are never cached.
const CACHE = "ezer-shell-v1", OFFLINE = "/offline.html";
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll([OFFLINE, "/icons/icon-192.png", "/icons/icon-512.png"])).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const r = e.request; if (r.method !== "GET") return;
  const u = new URL(r.url); if (u.origin !== location.origin || u.pathname.startsWith("/api/")) return;
  if (r.mode === "navigate") { e.respondWith(fetch(r).catch(() => caches.match(OFFLINE))); return; }
  if (u.pathname.startsWith("/icons/")) e.respondWith(caches.match(r).then(m => m || fetch(r)));
});
// Push notifications (Settings → Notifications on this device). If you're already looking at Ezer, no pop-up:
// the open page is told instead (and refreshes its unread counts).
self.addEventListener("push", e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch { d = { title: "Ezer", body: e.data && e.data.text() }; }
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(ws => {
    const looking = ws.find(w => w.visibilityState === "visible" && w.focused);
    if (looking && d.tag !== "ezer-test") { looking.postMessage({ type: "push", tag: d.tag || "" }); return; }
    return self.registration.showNotification(d.title || "Ezer", { body: d.body || "", icon: "/icons/icon-192.png", badge: "/icons/icon-192.png",
      tag: d.tag || undefined, renotify: !!d.tag, data: { url: d.url || "/" } });
  }));
});
self.addEventListener("notificationclick", e => {
  e.notification.close(); const url = new URL((e.notification.data && e.notification.data.url) || "/", self.location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(ws => {
    for (const w of ws) if (new URL(w.url).origin === self.location.origin && "focus" in w) return w.navigate(url).then(x => (x || w).focus()).catch(() => w.focus());
    return self.clients.openWindow(url);
  }));
});
// The browser changed this device's push address: sign it up again (uses your Ezer login cookie).
self.addEventListener("pushsubscriptionchange", e => {
  e.waitUntil(fetch("/api/push/key").then(r => r.json()).then(k => {
    const raw = atob(k.publicKey.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - k.publicKey.length % 4) % 4));
    return self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from([...raw].map(c => c.charCodeAt(0))) });
  }).then(sub => fetch("/api/push/subscribe", { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ subscription: sub.toJSON() }) })).catch(() => {}));
});
