// Ezer's service worker: makes ezer.uk installable and provides an offline-ready Ezer v1 chat page
// powered by Built-in Browser AI (Transformers.js WASM — works in Safari, Chrome, Firefox, phones) or local Ollama.
// Pages always come fresh from the network when online; icons, the offline page, the local AI helper,
// and the Transformers.js / ONNX WASM runtime are cached so offline chat works with zero Wi-Fi.
const CACHE = "ezer-shell-v4", OFFLINE = "/offline.html", ASSETS = [OFFLINE, "/ollama-local.js", "/icons/icon-192.png", "/icons/icon-512.png"];
const RUNTIME_HOSTS = new Set(["esm.run", "cdn.jsdelivr.net"]);
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const r = e.request; if (r.method !== "GET") return;
  const u = new URL(r.url);
  // Cache the Transformers.js + ONNX WASM runtime once loaded so Built-in Offline AI boots with zero Wi-Fi.
  if (RUNTIME_HOSTS.has(u.hostname) && /(transformers|onnxruntime|web-llm)/i.test(u.pathname)) {
    e.respondWith(caches.match(r).then(m => m || fetch(r).then(res => {
      if (res && (res.ok || res.type === "opaque")) {
        const cp = res.clone();
        caches.open(CACHE).then(c => c.put(r, cp)).catch(() => {});
      }
      return res;
    })));
    return;
  }
  if (u.origin !== location.origin || u.pathname.startsWith("/api/")) return;
  if (r.mode === "navigate") { e.respondWith(fetch(r).catch(() => caches.match(OFFLINE))); return; }
  if (u.pathname === "/ollama-local.js") { e.respondWith(fetch(r).then(res => { if (res.ok) { const cp = res.clone(); caches.open(CACHE).then(c => c.put(r, cp)).catch(() => {}); } return res; }).catch(() => caches.match(r))); return; }
  if (u.pathname.startsWith("/icons/")) e.respondWith(caches.match(r).then(m => m || fetch(r)));
});
// Push notifications (Settings → Notifications on this device). Open Ezer pages are told too (they refresh unread counts).
self.addEventListener("push", e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch { d = { title: "Ezer", body: e.data && e.data.text() }; }
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(ws => {
    // Always show it: Safari (and Chrome when Ezer isn't on screen) cancel a device's sign-up after pushes that
    // show nothing. Ezer's server already skips message pushes for the chat you're looking at.
    ws.forEach(w => { try { w.postMessage({ type: "push", tag: d.tag || "" }); } catch {} });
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
