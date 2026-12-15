const CACHE_NAME = 'spectre-130-36693370';

// Pré-cache : uniquement ce qui est réellement demandé au runtime.
// Les sources (js/*, css/*, assets/vendor/*) ne sont plus servies au joueur,
// elles ne servent qu'à produire le bundle via `npm run build`.
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './dist/app.min.js',
  './dist/physics.worker.min.js',
  './dist/ballistics_core.wasm',
  './dist/style.min.css',
  './assets/icons/icon.svg',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/audio/25mm_gatling.mp3',
  './assets/audio/40mm_autocannon.mp3',
  './assets/audio/105mm_howitzer.mp3',
  './assets/audio/impact_40mm.mp3',
  './assets/audio/impact_105mm.mp3',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) =>
        Promise.all(
          CORE_ASSETS.map((url) =>
            fetch(new Request(url, { cache: 'reload' }))
              .then((res) => (res && res.ok ? cache.put(url, res) : null))
              .catch(() => null)
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // Laisser l'API PHP en network-only (le client bascule sur localStorage si hors-ligne)
  if (url.pathname.includes('/api/') || event.request.method !== 'GET') {
    return;
  }

  // Fichiers lourds statiques (Three.js, MP3, icônes) -> Cache-First (ultra-rapide + offline)
  const isHeavyStatic =
    url.pathname.includes('/assets/vendor/') ||
    url.pathname.includes('/assets/audio/') ||
    url.pathname.includes('/assets/icons/');

  if (isHeavyStatic) {
    event.respondWith(
      caches.match(event.request).then((cached) => {
        if (cached) return cached;
        return fetch(event.request).then((response) => {
          if (response && response.status === 200 && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return response;
        });
      })
    );
    return;
  }

  // Code applicatif (HTML, CSS, JS, manifest) -> Network-First avec repli Cache hors-ligne !
  // Garantit que chaque modification s'affiche immédiatement dès F5, tout en restant 100 % jouable hors-ligne.
  event.respondWith(
    fetch(event.request, { cache: 'no-cache' })
      .then((response) => {
        if (response && response.status === 200 && response.type === 'basic') {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return response;
      })
      .catch(() => caches.match(event.request, { ignoreSearch: true }))
  );
});
