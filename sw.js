/**
 * sw.js - Dilci Offline Service Worker (GitHub Pages subpath ./ uyumlu)
 */
const CACHE_NAME = 'dilci-shell-v4';
const APP_SHELL = [
  './',
  './index.html',
  './css/style.css',
  './manifest.json',
  './icons/icon.svg',
  './js/data/languages.js',
  './js/data/auzef-words.js',
  './js/data/auzef-exam.js',
  './js/data/auzef-grammar.js',
  './js/words.js',
  './js/i18n.js',
  './js/db.js',
  './js/srs.js',
  './js/similarity.js',
  './js/tts.js',
  './js/importer.js',
  './js/share.js',
  './js/app.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // Only handle same-origin app assets; let external APIs (e.g., dictionaryapi.dev) pass through
  if (url.origin !== self.location.origin) return;

  // Network-first with cache fallback for HTML navigations
  if (req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html')) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match(req).then((r) => r || caches.match('./index.html')))
    );
    return;
  }

  // Cache-first for static CSS/JS/icons
  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return res;
      });
    })
  );
});
