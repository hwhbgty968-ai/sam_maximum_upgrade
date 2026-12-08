// Ezer's service worker: makes ezer.uk installable and provides offline Ezer v1 support.
// - By default, caches /offline.html, /ollama-local.js, and icons so offline users still get Offline Ezer v1.
// - When a user explicitly clicks "Allow Offline Mode" in Ezer, caches the full Ezer web app shell (/) in
//   ezer-webapp-v1 so opening ezer.uk with zero Wi-Fi launches the full Ezer web app in Offline Mode.
// - Pages always come fresh from the network when online (and silently refresh the offline shell if allowed).
const CACHE = "ezer-shell-v45", APP_CACHE = "ezer-webapp-v26", OFFLINE = "/offline.html";
const ASSETS = [OFFLINE, "/ollama-local.js", "/offline-worker.js", "/offline-code.js", "/offline-facts.js", "/offline-facts-everyday.js", "/offline-facts-culture.js", "/offline-facts-science.js", "/offline-facts-history.js", "/offline-facts-geo.js", "/icons/icon-192.png", "/icons/icon-512.png"];
const APP_SHELL = ["/", "/vendor/three.min.js", "/ollama-local.js", "/offline-worker.js", "/offline-code.js", "/offline-facts.js", "/offline-facts-everyday.js", "/offline-facts-culture.js", "/offline-facts-science.js", "/offline-facts-history.js", "/offline-facts-geo.js", "/command-centre.js", "/shortcuts.js", "/voice-text.js", "/work-tools.js", "/creator-confirm.js", "/manifest.webmanifest", "/fonts/space-grotesk.woff2", "/icons/icon-192.png", "/icons/icon-512.png"];
const RUNTIME_HOSTS = new Set(["esm.run", "cdn.jsdelivr.net", "esm.sh"]);

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(
    ks.filter(k => k !== CACHE && k !== APP_CACHE).map(k => caches.delete(k))
  )).then(() => self.clients.claim()));
});

self.addEventListener("message", e => {
  const d = e.data || {};
  if (d.type === "ezer-offline-allow") {
    e.waitUntil((async () => {
      try {
        const c = await caches.open(APP_CACHE);
        await Promise.all(APP_SHELL.map(async u => {
          try {
            const res = await fetch(u, { credentials: "same-origin", cache: "no-cache" });
            if (res && res.ok) await c.put(u, res.clone());
          } catch {}
        }));
        if (e.ports && e.ports[0]) e.ports[0].postMessage({ ok: true });
      } catch (err) {
        if (e.ports && e.ports[0]) e.ports[0].postMessage({ ok: false, error: String(err && err.message || err) });
      }
    })());
  } else if (d.type === "ezer-offline-revoke") {
    e.waitUntil(caches.delete(APP_CACHE).then(() => {
      if (e.ports && e.ports[0]) e.ports[0].postMessage({ ok: true });
    }));
  }
});

self.addEventListener("fetch", e => {
  const r = e.request; if (r.method !== "GET") return;
  const u = new URL(r.url);
  // Cache the Transformers.js + ONNX WASM runtime once loaded so Built-in Offline AI boots with zero Wi-Fi.
  if (RUNTIME_HOSTS.has(u.hostname) && /(transformers|onnxruntime|web-llm|web-txt2img|pyodide)/i.test(u.pathname)) {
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
  if (r.mode === "navigate") {
    e.respondWith(fetch(r).then(res => {
      // Keep the opted-in offline web app shell fresh whenever online.
      if (res && res.ok && (u.pathname === "/" || u.pathname === "/index.html")) {
        const cp = res.clone();
        caches.has(APP_CACHE).then(has => { if (has) caches.open(APP_CACHE).then(c => c.put("/", cp)).catch(() => {}); }).catch(() => {});
      }
      return res;
    }).catch(async () => {
      const appHit = await caches.open(APP_CACHE).then(c => c.match("/")).catch(() => null);
      if (appHit) return appHit;
      return caches.match(OFFLINE);
    }));
    return;
  }
  if (APP_SHELL.includes(u.pathname)) {
    e.respondWith(fetch(r).then(res => {
      if (res && res.ok) {
        const cp = res.clone();
        caches.open(u.pathname === "/ollama-local.js" || u.pathname === "/offline-worker.js" || u.pathname === "/offline-code.js" || u.pathname === "/offline-facts.js" || u.pathname === "/offline-facts-geo.js" ? CACHE : APP_CACHE).then(c => c.put(u.pathname, cp)).catch(() => {});
      }
      return res;
    }).catch(() => caches.match(u.pathname).then(m => m || caches.match(r))));
    return;
  }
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
