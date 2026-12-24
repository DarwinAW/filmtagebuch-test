'use strict';
importScripts('js/version.js');

const PREFIX = 'abgleichtest-';            // andere Apps unter derselben Adresse nicht anrühren
const CACHE = PREFIX + self.APP_VERSION;
const FILES = [
  './', 'manifest.webmanifest',
  'css/fonts.css', 'css/themes.css', 'css/app.css',
  'js/version.js', 'js/theme.js', 'js/app.js', 'js/sheet.js', 'js/store.js', 'js/i18n.js', 'js/util.js',
  'js/countries.js', 'js/ui.js', 'js/model.js', 'js/lists.js', 'js/review.js', 'js/map.js', 'js/more.js',
  'js/archive.js', 'js/cloud.js', 'js/sync.js', 'js/anim.js', 'js/cities.js', 'js/geodata.js', 'js/lang/de.js', 'js/lang/en.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png', 'icons/paper.png',
  'fonts/abril-fatface-latin-400-normal.woff2', 'fonts/abril-fatface-latin-ext-400-normal.woff2',
  'fonts/libre-baskerville-latin-400-italic.woff2', 'fonts/libre-baskerville-latin-400-normal.woff2',
  'fonts/libre-baskerville-latin-700-normal.woff2', 'fonts/libre-baskerville-latin-ext-400-italic.woff2',
  'fonts/libre-baskerville-latin-ext-400-normal.woff2', 'fonts/libre-baskerville-latin-ext-700-normal.woff2',
  'fonts/oswald-latin-500-normal.woff2', 'fonts/oswald-latin-600-normal.woff2',
  'fonts/oswald-latin-ext-500-normal.woff2', 'fonts/oswald-latin-ext-600-normal.woff2',
  'fonts/playfair-display-latin-700-normal.woff2', 'fonts/playfair-display-latin-900-italic.woff2',
  'fonts/playfair-display-latin-900-normal.woff2', 'fonts/playfair-display-latin-ext-700-normal.woff2',
  'fonts/playfair-display-latin-ext-900-italic.woff2', 'fonts/playfair-display-latin-ext-900-normal.woff2',
];

self.addEventListener('install', e => {
  // Am Browser-Zwischenspeicher vorbei laden, sonst mischen sich alte und neue Dateien.
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys =>
    Promise.all(keys.filter(k => k.startsWith(PREFIX) && k !== CACHE).map(k => caches.delete(k)))));
});

// Erst wenn der Nutzer „Aktualisieren“ antippt, übernimmt die neue Version.
self.addEventListener('message', e => { if (e.data === 'update') self.skipWaiting(); });

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || !url.href.startsWith(self.registration.scope)) return;
  const key = e.request.mode === 'navigate' ? self.registration.scope : e.request;
  e.respondWith(caches.open(CACHE).then(c => c.match(key, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
