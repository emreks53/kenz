/* Açılan kitap internetsiz de okunsun.
   Her dosya önce ağdan istenir ve saklanır; ağ yoksa ya da çok bekletiyorsa saklanan kopya verilir.
   Yeni sürüm bu yüzden hiç gecikmez: bağlantı varken okur her zaman son hâli görür. */
const DEPO = 'kenz-1';
const BEKLE = 4000;
/* Uygulamanın açılması için gerekenler; kitaplar açıldıkça eklenir */
const ILK = ['./', 'manifest.json', 'assets/icon-192.png'];

/* Saklanacak dosyanın adı; saklanmayacaksa boş. '…/', '…/index.html' ve soru işaretli adresler aynı sayfadır */
function adi(url) {
  const u = new URL(url), kok = new URL(self.registration.scope);
  if (u.origin !== kok.origin || !u.pathname.startsWith(kok.pathname) || /\.(mp3|epub|epub\.js|apk|zip)$/.test(u.pathname)) return '';
  const yol = u.pathname.slice(kok.pathname.length);
  return yol === '' || yol === 'index.html' ? kok.href : u.origin + u.pathname;
}

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(DEPO).then((c) => Promise.all(ILK.map((u) => c.add(u).catch(() => {})))));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('kenz-') && k !== DEPO) await caches.delete(k);
    await self.clients.claim();
  })());
});

/* İlk açılışta bu dosyadan önce inenler: sayfa adlarını yollar, onlar da saklanır */
self.addEventListener('message', (e) => {
  if (!Array.isArray(e.data)) return;
  e.waitUntil((async () => {
    const depo = await caches.open(DEPO);
    for (const u of e.data) {
      const ad = typeof u === 'string' ? adi(u) : '';
      if (ad && !(await depo.match(ad))) await depo.add(ad).catch(() => {});
    }
  })());
});

self.addEventListener('fetch', (e) => {
  const r = e.request, ad = r.method === 'GET' && !r.headers.has('range') ? adi(r.url) : '';
  if (!ad) return;
  e.respondWith((async () => {
    const depo = await caches.open(DEPO), eski = await depo.match(ad);
    const ag = fetch(r).then((y) => {
      if (y.ok && y.type === 'basic' && !y.redirected) { const k = y.clone(); e.waitUntil(depo.put(ad, k).catch(() => {})); }
      return y;
    });
    if (!eski) return ag;
    return Promise.race([
      ag.then((y) => (y.ok ? y : eski), () => eski),
      new Promise((ok) => { setTimeout(() => ok(eski), BEKLE); }),
    ]);
  })());
});
