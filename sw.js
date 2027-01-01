// غيّر VERSION مع كل نشر (ومعها VERSION في js/config.js) عشان يوصل التحديث للجوال
const VERSION = '1.4.0';
const PREFIX = 'madar2027-';
const CACHE = PREFIX + VERSION;
const FILES = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/app.js', 'js/cloud.js', 'js/config.js', 'js/core.js', 'js/focus.js', 'js/manage.js', 'js/merge.js', 'js/planner.js', 'js/reminders.js', 'js/review.js', 'js/schedule.js', 'js/store.js', 'js/time.js', 'js/today.js', 'js/ui.js', 'js/wisdom.js',
  'fonts/readex-pro-arabic-wght-normal.woff2', 'fonts/readex-pro-latin-wght-normal.woff2',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png',
];

self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith(PREFIX) && k !== CACHE) await caches.delete(k); // كاشات هذا التطبيق فقط
  await self.clients.claim();
})()));
self.addEventListener('message', e => { if (e.data === 'update') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  const { request } = e;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    return (request.mode === 'navigate' && await c.match('index.html')) || await c.match(request, { ignoreSearch: true }) || fetch(request);
  })());
});
