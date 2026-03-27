// QGX Service Worker — offline caching + push notifications
// Cache strategy:
//   Static shell (CSS/JS/fonts): cache-first, pre-cached on install
//   HTML navigation:             network-first, fallback to /pages/offline.html
//   API calls (/api/):           network-only (never cache API responses)
//   Everything else:             stale-while-revalidate

const CACHE_VERSION  = 'qgx-v3';
const OFFLINE_URL    = '/pages/offline.html';

// App shell — pre-cached on SW install
const SHELL_URLS = [
  '/',
  '/index.html',
  '/pages/offline.html',
  '/css/tokens.css',
  '/css/reset.css',
  '/css/typography.css',
  '/css/layout.css',
  '/css/components/button.css',
  '/css/components/toast.css',
  '/css/components/modal.css',
  '/css/components/badge.css',
  '/js/core.js',
  '/manifest.json',
];

// ── Install: pre-cache the app shell ─────────────────────────
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      .then((cache) => cache.addAll(SHELL_URLS).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

// ── Activate: prune stale caches ─────────────────────────────
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

// ── Fetch: routing strategy ───────────────────────────────────
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Skip non-GET and cross-origin requests
  if (request.method !== 'GET' || url.origin !== location.origin) return;

  // API calls: always network-only (never cache sensitive data)
  if (url.pathname.startsWith('/api/')) return;

  // HTML navigation: network-first, fall back to offline page
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          // Cache a fresh copy of the page for future offline use (only 200s)
          if (res.ok) {
            const clone = res.clone();
            caches.open(CACHE_VERSION).then((c) => c.put(request, clone));
          }
          return res;
        })
        .catch(() =>
          caches.match(request).then((cached) =>
            cached || caches.match(OFFLINE_URL)
          )
        )
    );
    return;
  }

  // Static assets (CSS/JS/images): stale-while-revalidate
  event.respondWith(
    caches.open(CACHE_VERSION).then((cache) =>
      cache.match(request).then((cached) => {
        const network = fetch(request).then((res) => {
          if (res.ok) cache.put(request, res.clone());
          return res;
        }).catch(() => cached);                // fallback to cached if offline
        return cached || network;              // serve cached instantly if available
      })
    )
  );
});

// ── Push Notifications ────────────────────────────────────────

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (_) {
    data = { title: 'QGX', body: event.data ? event.data.text() : 'New notification' };
  }

  const title = data.title || 'QGX Notification';
  const options = {
    body: data.body || '',
    icon: data.icon || '/icons/icon-192.png',
    badge: '/icons/icon-72.png',
    data: { url: data.url || '/' },
    requireInteraction: false,
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data && event.notification.data.url ? event.notification.data.url : '/';
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url === url && 'focus' in client) return client.focus();
      }
      if (clients.openWindow) return clients.openWindow(url);
    })
  );
});
