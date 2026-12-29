/* Relddo service worker: makes Relddo installable and lets it open offline.
   Change VERSION whenever you upload a new index.html, so everyone gets the update. */
const VERSION = 'relddo-2026-12-28';
const CORE = ['./', './index.html', './error.html', './manifest.webmanifest', './icon-192.png', './icon-512.png',
  './icon-maskable-192.png', './icon-maskable-512.png', './apple-touch-icon.png', './favicon-64.png'];
// Must match FIREBASE_VERSION in index.html
const FB = 'https://www.gstatic.com/firebasejs/10.12.2/';
const FB_FILES = ['firebase-app-compat.js', 'firebase-auth-compat.js', 'firebase-firestore-compat.js'].map(f => FB + f);

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => Promise.all([
    c.addAll(CORE),
    ...FB_FILES.map(u => fetch(new Request(u, { mode: 'no-cors' })).then(r => c.put(u, r)).catch(() => {}))
  ])));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('relddo-') && k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('message', e => { if (e.data === 'skipWaiting') self.skipWaiting(); });

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Opening Relddo: try the network for the newest version, fall back to the saved copy offline.
  if (req.mode === 'navigate' && url.origin === location.origin) {
    e.respondWith(fetch(req).then(res => {
      // Only Relddo's own page is saved for offline use, never error.html or other files.
      const isApp = !/\/(error)(\.html)?$/i.test(url.pathname) && !/\.[a-z0-9]+$/i.test(url.pathname.replace(/\/index\.html$/i, '/'));
      if (res.ok && isApp && (res.headers.get('content-type') || '').includes('text/html')) { const copy = res.clone(); caches.open(VERSION).then(c => c.put('./index.html', copy)); }
      return res;
    }).catch(() => caches.match('./index.html', { ignoreSearch: true })));
    return;
  }

  // Relddo's own files (icons, manifest): saved copy first, refreshed in the background.
  if (url.origin === location.origin) {
    e.respondWith(caches.match(req, { ignoreSearch: true }).then(hit => {
      const net = fetch(req).then(res => {
        if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
        return res;
      }).catch(() => hit);
      return hit || net;
    }));
    return;
  }

  // Firebase library files: saved copy first so Relddo can start offline.
  if (url.href.startsWith(FB)) {
    e.respondWith(caches.match(req.url).then(hit => hit || fetch(req).then(res => {
      const copy = res.clone(); caches.open(VERSION).then(c => c.put(req.url, copy)); return res;
    })));
  }
  // Everything else (Firestore, sign-in, AI, payments) goes straight to the network.
});
