// Giữ toàn bộ app trong máy để mở được khi không có mạng.
// Mỗi lần sửa app: tăng số phiên bản để điện thoại tải bản mới.
const CACHE = 'flashcard-v8';
const FILES = ['./', 'style.css', 'manifest.webmanifest', 'js/app.js', 'js/content.js',
  'js/db.js', 'js/fsrs.js', 'js/parse.js', 'js/quiz.js', 'js/sound.js', 'js/lookup.js',
  'fonts/nunito-latin.woff2', 'fonts/nunito-latin-ext.woff2', 'fonts/nunito-vietnamese.woff2', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => /^(the-nho|flashcard)-v/.test(k) && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  const key = e.request.mode === 'navigate' ? './' : e.request;
  e.respondWith(caches.open(CACHE).then(c => c.match(key, { ignoreSearch: true }))
    .then(hit => hit || fetch(e.request)));
});
