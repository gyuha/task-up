// 화면과 데이터는 캐시하지 않는다. 배포한 새 버전이 늦게 보이거나 옛 화면이 남지 않게 하기 위해서다.
// 연결이 없을 때 브라우저 오류 대신 안내 화면만 보여 준다. offline.html을 고치면 CACHE 이름도 올린다.
const CACHE = 'offline-1';

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.add(new Request('/offline.html', { cache: 'reload' }))));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.mode !== 'navigate' || new URL(e.request.url).pathname.startsWith('/api/')) return;
  e.respondWith(fetch(e.request).catch(() => caches.match('/offline.html')));
});
