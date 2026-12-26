/* ChekiPocket Offline Service Worker (GitHub Pages & Localhost compatible) */
const CACHE_NAME = 'chekipocket-offline-v11';

const PRECACHE_URLS = [
  './',
  './index.html',
  './privacy.html',
  './manifest.json',
  './photocard.js',
  './oshi-showcase.js',
  './js/cheki-i18n.js',
  './js/cheki-core.js',
  './js/cheki-native-bridge.js',
  './js/cheki-cheer-tags.js',
  './js/cheki-remaster-poster.js',
  './js/cheki-ui-pro.js',
  './js/cheki-stats-batch.js',
  './js/cheki-sync-ledger.js',
  './assets/tailwind.css',
  './assets/icon.svg',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/vendor/leaflet/leaflet.css',
  './assets/vendor/leaflet/leaflet.js',
  './assets/vendor/leaflet/images/layers.png',
  './assets/vendor/leaflet/images/layers-2x.png',
  './assets/vendor/leaflet/images/marker-icon.png',
  './assets/vendor/leaflet/images/marker-icon-2x.png',
  './assets/vendor/leaflet/images/marker-shadow.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return Promise.all(
        PRECACHE_URLS.map((url) =>
          cache.add(new Request(url, { cache: 'reload' })).catch((err) => {
            console.warn('[ChekiPocket SW] Precache skipped:', url, err);
          })
        )
      );
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith('chekipocket-offline-') && k !== CACHE_NAME)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (!req || req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch (_) {
    return;
  }

  const host = url.hostname.toLowerCase();

  // Optional Google Fonts: Cache-First with offline fallback so offline boots never hang
  if (host === 'fonts.googleapis.com' || host === 'fonts.gstatic.com') {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached) return cached;
        try {
          const networkRes = await fetch(req);
          if (networkRes && networkRes.ok) {
            cache.put(req, networkRes.clone()).catch(() => {});
          }
          return networkRes;
        } catch (_) {
          if (host === 'fonts.googleapis.com') {
            return new Response('/* offline font fallback */', {
              status: 200,
              headers: { 'Content-Type': 'text/css; charset=utf-8' }
            });
          }
          return new Response('', { status: 504, statusText: 'Offline' });
        }
      })
    );
    return;
  }

  // Never intercept external API / Auth / Map tile hosts
  if (
    host === 'googleapis.com' ||
    host.endsWith('.googleapis.com') ||
    host === 'accounts.google.com' ||
    host === 'nominatim.openstreetmap.org' ||
    host.endsWith('.tile.openstreetmap.org') ||
    host === 'tile.openstreetmap.org'
  ) {
    return;
  }

  // Only manage same-origin app shell & assets
  if (url.origin !== self.location.origin) return;

  // Navigation requests: Network-First, fall back to cached ./index.html
  if (req.mode === 'navigate') {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        try {
          const networkRes = await fetch(req);
          if (networkRes && networkRes.ok) {
            cache.put('./index.html', networkRes.clone()).catch(() => {});
          }
          return networkRes;
        } catch (_) {
          return (
            (await cache.match(req)) ||
            (await cache.match('./index.html')) ||
            (await cache.match('./')) ||
            new Response('Offline', { status: 503, statusText: 'Offline' })
          );
        }
      })
    );
    return;
  }

  // Static app assets: Stale-While-Revalidate
  event.respondWith(
    caches.open(CACHE_NAME).then((cache) =>
      cache.match(req).then((cached) => {
        const networkFetch = fetch(req)
          .then((networkRes) => {
            if (networkRes && networkRes.ok) {
              cache.put(req, networkRes.clone()).catch(() => {});
            }
            return networkRes;
          })
          .catch(() => cached || new Response('Offline', { status: 503, statusText: 'Offline' }));

        if (cached) {
          event.waitUntil(networkFetch.catch(() => {}));
          return cached;
        }
        return networkFetch;
      })
    )
  );
});
