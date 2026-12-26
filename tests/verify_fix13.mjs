import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { repoDir, indexHtml, combinedChekiSource } from './_cheki_bundle.mjs';

// 1. Zero online Tailwind CDN / unpkg Leaflet URLs
assert.equal(/cdn\.tailwindcss\.com/i.test(indexHtml), false, 'index.html must not load cdn.tailwindcss.com');
assert.equal(/unpkg\.com\/leaflet/i.test(indexHtml), false, 'index.html must not load unpkg.com/leaflet');
assert.equal(/cdn\.tailwindcss\.com|unpkg\.com\/leaflet/i.test(combinedChekiSource), false, 'JS modules must not reference Tailwind/unpkg CDNs');

assert.ok(indexHtml.includes('./assets/tailwind.css'), 'index.html must link ./assets/tailwind.css');
assert.ok(indexHtml.includes('./assets/vendor/leaflet/leaflet.css'), 'index.html must link local leaflet.css');
assert.ok(indexHtml.includes('./assets/vendor/leaflet/leaflet.js'), 'index.html must load local leaflet.js');
assert.ok(indexHtml.includes('./manifest.json'), 'index.html must link ./manifest.json');
assert.ok(combinedChekiSource.includes('./sw.js'), 'cheki-core.js must register ./sw.js');

// 2. Compiled assets/tailwind.css contains critical classes
const twPath = path.join(repoDir, 'assets/tailwind.css');
assert.ok(fs.existsSync(twPath), 'assets/tailwind.css missing');
const twCss = fs.readFileSync(twPath, 'utf8');
assert.ok(twCss.length > 20000, `assets/tailwind.css unexpectedly small (${twCss.length} bytes)`);
for (const cls of [
  'bg-cheki-accent',
  'bg-cheki-surface',
  'border-cheki-dark',
  'font-marker',
  'aspect-\\[3\\/4\\]',
  'line-clamp-4',
  'sticky',
  'top-0',
  'backdrop-blur',
  'bg-zinc-200\\/80',
]) {
  assert.ok(twCss.includes(cls), `assets/tailwind.css missing utility: ${cls}`);
}

// 3. All 7 local Leaflet files exist
for (const rel of [
  'assets/vendor/leaflet/leaflet.css',
  'assets/vendor/leaflet/leaflet.js',
  'assets/vendor/leaflet/images/layers.png',
  'assets/vendor/leaflet/images/layers-2x.png',
  'assets/vendor/leaflet/images/marker-icon.png',
  'assets/vendor/leaflet/images/marker-icon-2x.png',
  'assets/vendor/leaflet/images/marker-shadow.png',
]) {
  const full = path.join(repoDir, rel);
  assert.ok(fs.existsSync(full) && fs.statSync(full).size > 100, `Missing/empty Leaflet asset: ${rel}`);
}

// 4. manifest.json & icons
const manifestPath = path.join(repoDir, 'manifest.json');
assert.ok(fs.existsSync(manifestPath), 'manifest.json missing');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
assert.equal(manifest.start_url, './index.html');
assert.equal(manifest.scope, './');
assert.equal(manifest.display, 'standalone');
assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 3, 'Expected SVG + 192 + 512 PNG icons in manifest.json');
for (const ic of manifest.icons) {
  const iconFull = path.join(repoDir, ic.src.replace(/^\.\//, ''));
  assert.ok(fs.existsSync(iconFull) && fs.statSync(iconFull).size > 100, `Missing manifest icon: ${ic.src}`);
}

// 5. Service Worker sw.js precache completeness & fetch routing behavior
const swPath = path.join(repoDir, 'sw.js');
assert.ok(fs.existsSync(swPath), 'sw.js missing');
const swCode = fs.readFileSync(swPath, 'utf8');
const precacheMatch = swCode.match(/const PRECACHE_URLS\s*=\s*(\[[\s\S]*?\]);/);
assert.ok(precacheMatch, 'PRECACHE_URLS not found in sw.js');
const precacheUrls = vm.runInNewContext(precacheMatch[1]);
assert.equal(precacheUrls.length, 25, `Expected 25 precache URLs, got ${precacheUrls.length}`);
for (const u of precacheUrls) {
  if (u === './') continue;
  const full = path.join(repoDir, u.replace(/^\.\//, ''));
  assert.ok(fs.existsSync(full), `sw.js PRECACHE_URLS missing on disk: ${u}`);
}

// Execute sw.js in mock ServiceWorkerGlobalScope and verify external APIs are NOT intercepted
const listeners = {};
const cachedStore = new Map([
  ['./index.html', { clone: () => ({ status: 200, text: 'CACHED_INDEX' }), status: 200, text: 'CACHED_INDEX' }],
  ['./assets/tailwind.css', { clone: () => ({ status: 200 }), status: 200 }],
]);
const swSandbox = {
  URL,
  Request: class { constructor(u) { this.url = u; } },
  Response: class { constructor(b, o = {}) { this.body = b; this.status = o.status || 200; this.headers = o.headers || {}; } },
  console,
  location: { origin: 'http://localhost:8080' },
  self: {
    location: { origin: 'http://localhost:8080' },
    skipWaiting: () => Promise.resolve(),
    clients: { claim: () => Promise.resolve() },
    addEventListener: (type, fn) => { listeners[type] = fn; },
  },
  caches: {
    open: async () => ({
      add: async () => {},
      match: async (req) => cachedStore.get(typeof req === 'string' ? req : req.url.replace('http://localhost:8080/', './')) || null,
      put: async () => {},
    }),
    keys: async () => [],
    delete: async () => true,
  },
  fetch: async () => { throw new Error('Network offline'); },
};
swSandbox.self.addEventListener = (t, fn) => { listeners[t] = fn; };
vm.runInNewContext(swCode, swSandbox);
assert.equal(typeof listeners.fetch, 'function', 'sw.js must attach fetch listener');

for (const extUrl of [
  'https://www.googleapis.com/drive/v3/files',
  'https://accounts.google.com/gsi/client',
  'https://nominatim.openstreetmap.org/search?q=tokyo',
  'https://a.tile.openstreetmap.org/10/1/2.png',
]) {
  let calledRespondWith = false;
  listeners.fetch({
    request: { method: 'GET', url: extUrl, mode: 'cors' },
    respondWith: () => { calledRespondWith = true; },
    waitUntil: () => {},
  });
  assert.equal(calledRespondWith, false, `sw.js must NOT intercept external API URL: ${extUrl}`);
}

let navPromise = null;
listeners.fetch({
  request: { method: 'GET', url: 'http://localhost:8080/', mode: 'navigate' },
  respondWith: (p) => { navPromise = p; },
  waitUntil: () => {},
});
assert.ok(navPromise, 'sw.js must handle navigation requests');
const offlineNavRes = await navPromise;
assert.equal(offlineNavRes.text, 'CACHED_INDEX', 'Offline navigation must fall back to cached ./index.html');

// 6. Privacy policy updated with user-initiated external services disclosure
const uiPro = fs.readFileSync(path.join(repoDir, 'js/cheki-ui-pro.js'), 'utf8');
assert.ok(uiPro.includes('chekiPrivacyPolicyBox'), 'Updated Privacy Policy box missing');
for (const term of ['Google Drive', 'OpenStreetMap', 'Gemini API', 'Service Worker']) {
  assert.ok(combinedChekiSource.includes(term), `Updated Privacy Policy must mention ${term}`);
}

console.log('ALL_FIX13_NODE_ASSERTIONS_PASSED');
