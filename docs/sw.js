const CACHE = "laplace-breaker-6b051dac96479c7e08f0";
const FILES = ["./app/academy.js","./app/construction.js","./app/content.js","./app/decomposition.js","./app/drag.js","./app/engine.js","./app/equation-breaker/engine.js","./app/equation-breaker/expression.js","./app/equation-breaker/rational.js","./app/exact.js","./app/expression.js","./app/fractions.js","./app/lab.js","./app/main.js","./app/mastery.js","./app/operand.js","./app/plot.js","./app/portal.js","./app/pwa.js","./app/render.js","./app/save.js","./app/spectrum.js","./app/time.js","./app/training-workshop.js","./app/training.js","./app/workshop.js","./fonts/dm-sans-OFL.txt","./fonts/dm-sans-latin.woff2","./fonts/outfit-OFL.txt","./fonts/outfit-latin.woff2","./icons/icon-192.png","./icons/icon-512.png","./index.html","./licenses/equation-breaker.txt","./manifest.webmanifest","./style.css","./release.json"];
const ROOT = new URL('./', self.location);
const entry = new URL('./index.html', ROOT);
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(storage => storage.addAll(FILES.map(url => new Request(new URL(url, ROOT), { cache: 'reload' })))));
});
self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') event.waitUntil(self.skipWaiting());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    await self.clients.claim();
    for (const name of await caches.keys()) {
      if (name.startsWith('laplace-breaker-') && name !== CACHE) await caches.delete(name);
    }
  })());
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== ROOT.origin || !url.pathname.startsWith(ROOT.pathname)) return;
  if (event.request.mode === 'navigate') {
    event.respondWith(caches.open(CACHE).then(async storage => await storage.match(entry) ?? fetch(event.request)));
  } else {
    event.respondWith(caches.open(CACHE).then(async storage => await storage.match(event.request, { ignoreSearch: true }) ?? fetch(event.request)));
  }
});
