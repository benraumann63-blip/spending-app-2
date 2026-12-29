// Keeps a copy of the app's own files so it opens without internet.
// Online, it fetches the newest version; offline, it uses the saved copy.
// Your bank data is not stored here.

const CACHE = 'spending-app-v3';
const FILES = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/styles.css',
  'js/app.js',
  'js/core/alerts.js',
  'js/core/backup.js',
  'js/core/categorise.js',
  'js/core/dates.js',
  'js/core/importer.js',
  'js/core/merchants.js',
  'js/core/money.js',
  'js/core/reports.js',
  'js/core/subscriptions.js',
  'js/core/transfers.js',
  'js/db.js',
  'js/diag.js',
  'js/parsers/common.js',
  'js/parsers/csv.js',
  'js/parsers/index.js',
  'js/parsers/monzo.js',
  'js/parsers/natwest.js',
  'js/store.js',
  'js/ui/dom.js',
  'js/ui/home.js',
  'js/ui/importflow.js',
  'js/ui/settings.js',
  'js/ui/subscriptions.js',
  'js/ui/transactions.js',
  'icons/icon-180.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(
        names
          .filter((name) => name.startsWith('spending-app-') && name !== CACHE)
          .map((name) => caches.delete(name)),
      ))
      .then(() => self.clients.claim()),
  );
});

async function newestOrSaved(request) {
  const cache = await caches.open(CACHE);
  try {
    // Give up after 4 seconds on a weak signal and use the saved copy.
    const response = await fetch(request, { cache: 'no-cache', signal: AbortSignal.timeout(4000) });
    if (response.ok) {
      await cache.put(request, response.clone());
      return response;
    }
    return (await cache.match(request)) || response;
  } catch (error) {
    const saved = await cache.match(request, { ignoreSearch: true });
    if (saved) return saved;
    throw error;
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(newestOrSaved(request));
});
