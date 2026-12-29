/**
 * sw.js - Dilci Offline Service Worker v5 (Network-First + Offline Cache Fallback)
 * Online iken her zaman uyumlu en güncel HTML/JS/CSS yükler (sürüm çakışması sıfır).
 * Offline iken önbellekteki tam uygulamayı anında sunar.
 */
const CACHE_NAME = 'dilci-shell-v6';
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
  './js/modules/table-classic.js',
  './js/modules/table-dynamic.js',
  './js/modules/flashcard-quiz.js',
  './js/modules/auzef-exam-ui.js',
  './js/modules/yds-exam-ui.js',
  './js/modules/studio-import-ui.js',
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
  if (url.origin !== self.location.origin) return;

  // Network-first with cache fallback for ALL same-origin app shell assets
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return res;
      })
      .catch(() =>
        caches.match(req).then((cached) => {
          if (cached) return cached;
          if (req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html')) {
            return caches.match('./index.html');
          }
          return new Response('', { status: 503, statusText: 'Offline' });
        })
      )
  );
});
