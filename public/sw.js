// gomii service worker: cache the shell, fonts and emoji; always revalidate pages.
const CACHE = "gomii-v8";
const PRECACHE = ["/offline.html", "/logo.svg", "/manifest.webmanifest", "/icons/wisp-192.png"];

// Google Fonts and the Noto animated emoji never change at a given URL.
const STATIC_HOSTS = ["fonts.gstatic.com", "fonts.googleapis.com"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  // Drops the old v1 cache, which held the pixel sprites.
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && !k.startsWith("gomii-ear")).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function cacheFirst(request) {
  return caches.match(request).then(
    (hit) =>
      hit ||
      fetch(request).then((res) => {
        if (res.ok || res.type === "opaque") {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(request, copy));
        }
        return res;
      })
  );
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);

  if (STATIC_HOSTS.includes(url.hostname)) {
    event.respondWith(cacheFirst(request));
    return;
  }

  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  // Miimii's ears look after their own storage.
  if (url.pathname.startsWith("/ear/") && !url.pathname.endsWith(".js")) return;

  // The on-device AI and "Hey Miimii" listener never changes at a given path.
  if (url.pathname.startsWith("/ai/") || url.pathname.startsWith("/hey/") || url.pathname.startsWith("/ear/") || url.pathname === "/ai-worker.js") {
    event.respondWith(cacheFirst(request));
    return;
  }

  if (/\.(png|svg|webp|woff2?|mp3)$/.test(url.pathname) || url.pathname.startsWith("/_next/static")) {
    event.respondWith(cacheFirst(request));
    return;
  }

  // Pages: network first so progress is never stale, cached shell as the fallback.
  event.respondWith(
    fetch(request)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(request, copy));
        return res;
      })
      .catch(() => caches.match(request).then((hit) => hit || caches.match("/offline.html")))
  );
});

// Reminders sent by the server (Web Push).
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "gomii", body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "gomii", {
      body: data.body || "",
      tag: data.tag || "gomii",
      icon: "/icons/wisp-192.png",
      badge: "/icons/wisp-badge.png",
      data: { url: data.url || "/today" },
    })
  );
});

// Tapping a reminder focuses gomii if it is open, or opens it.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/today";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((wins) => {
      for (const w of wins) {
        if (new URL(w.url).origin === self.location.origin) {
          w.focus();
          return w.navigate ? w.navigate(url) : undefined;
        }
      }
      return self.clients.openWindow(url);
    })
  );
});
