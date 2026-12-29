// 自動生成（tools/build.mjs）。編集は tools/sw.template.js で行う。
const CACHE = 'talk30-629567b94793', FILES = ["./","data/en.json","data/zh.json","icons/icon-180.png","icons/icon-192.png","icons/icon-512.png","index.html","js/aipanel.js","js/app.js","js/audio.js","js/coach.js","js/content.js","js/planner.js","js/session.js","js/srs.js","js/stats.js","js/store.js","js/util.js","js/widgets.js","manifest.webmanifest","style.css","vendor/fsrs.LICENSE.txt","vendor/fsrs.js"];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('talk30-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
// 全ファイルを端末に置き、通信なしで起動する。更新は次回起動時に一括で切り替わる。
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
