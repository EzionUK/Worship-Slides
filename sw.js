const CACHE = 'worship-studio-v41';
const FILES = ['./','./index.html','./worship-slides-logo.png?v=41','./style.css?v=41','./config.js','./app.js?v=41','./chart.js?v=41','./slide-export.js?v=41','./cloud.js?v=41','./audience.html','./audience.js'];
self.addEventListener('install', event => {event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES)));});
self.addEventListener('activate', event => {event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('worship-studio-') && k !== CACHE).map(k => caches.delete(k)))));});
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== self.location.origin) return;
  event.respondWith(fetch(event.request).then(response => {
    if (response.ok) {const copy = response.clone(); caches.open(CACHE).then(cache => cache.put(event.request, copy));}
    return response;
  }).catch(() => caches.match(event.request)));
});
