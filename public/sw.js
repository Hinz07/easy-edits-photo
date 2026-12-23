const CACHE_NAME = 'layermorph-studio-v2';

self.addEventListener('install', (event) => {
  const scope = self.registration.scope;
  const appShell = [scope, `${scope}manifest.json`, `${scope}icons/icon.svg`];
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(appShell)).catch(() => undefined)
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.pathname.includes('/api/')) return;
  event.respondWith(
    fetch(event.request).catch(() =>
      caches.match(event.request).then((res) => res || caches.match(self.registration.scope))
    )
  );
});
