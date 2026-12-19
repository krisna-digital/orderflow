/* Service worker KRISNA ORDER FLOW
 * - Hanya meng-cache ASET STATIS same-origin (shell aplikasi, JS/CSS/ikon).
 * - Permintaan lintas-origin (Supabase API, Storage, Edge Function, fonts) TIDAK pernah di-cache:
 *   data pesanan selalu diambil terbaru dari database dan tidak tersimpan di cache publik.
 */
const VERSION = 'kof-v1'
const SHELL = ['./', './offline.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png']

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()))
})
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()))
})
self.addEventListener('fetch', (e) => {
  const req = e.request
  const url = new URL(req.url)
  if (req.method !== 'GET' || url.origin !== self.location.origin) return // biarkan jaringan menangani
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).catch(() => caches.match('./offline.html')))
    return
  }
  // aset ber-hash (immutable) & ikon: cache-first; lainnya network-first
  const immutable = url.pathname.includes('/assets/') || url.pathname.includes('/icons/')
  if (immutable) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)) }
      return res
    })))
  } else {
    e.respondWith(fetch(req).catch(() => caches.match(req)))
  }
})
