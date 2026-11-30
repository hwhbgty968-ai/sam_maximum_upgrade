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
// Notifications sent by Ezer (see Settings → Notifications): show them and open the right page when tapped.
self.addEventListener("push", e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch { d = { title: "Ezer", body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || "Ezer", { body: d.body || "", icon: "/icons/icon-192.png", badge: "/icons/icon-192.png", tag: d.tag || undefined, data: { url: d.url || "/" } }));
});
self.addEventListener("notificationclick", e => {
  e.notification.close(); const url = (e.notification.data && e.notification.data.url) || "/";
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(ws => { for (const w of ws) if ("focus" in w) { w.navigate(url).catch(() => {}); return w.focus(); } return self.clients.openWindow(url); }));
});
