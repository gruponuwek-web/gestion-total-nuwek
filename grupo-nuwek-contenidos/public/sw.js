// Service worker mínimo: permite instalar el panel como app y que abra rápido.
// Nunca guarda en caché la API, los archivos subidos ni los links de clientes.
const CACHE = 'nuwek-v5';
const SHELL = ['/', '/vendor/app.css', '/assets/nuwek.css', '/brand/nuwek-horizontal-negativo.svg', '/assets/slides.css', '/vendor/phosphor/regular/style.css', '/vendor/phosphor/fill/style.css', '/vendor/chart.umd.js', '/icons/icon-192.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).catch(() => {})); self.skipWaiting(); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (/^\/(api|oauth|files|webhooks|r|p|reporte|brief|connect|arte|ideas)\//.test(u.pathname)) return;
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).catch(() => caches.match('/')));
    return;
  }
  if (/^\/(vendor|assets|js|icons|brand)\//.test(u.pathname)) {
    // Primero la red (para recibir actualizaciones al instante); la copia sirve si no hay internet
    e.respondWith(fetch(e.request).then(r => { if (r.ok) { const cp = r.clone(); caches.open(CACHE).then(c => c.put(e.request, cp)); } return r; }).catch(() => caches.match(e.request)));
  }
});
