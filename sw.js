// Service worker: guarda la app para que abra sin internet.
// Tus datos NO están aquí: viven en el almacenamiento local del celular.
// Todas tus apps en cluimi14.github.io comparten el mismo espacio de cachés:
// por eso esta app solo borra SUS cachés viejos (los que empiezan con "misgastos-").
const P = 'misgastos-';
const V = P + 'v4';
const FILES = ['./', './index.html', './styles.css', './app.js', './manifest.webmanifest', './icon-192.png', './icon-512.png', './icon-maskable-512.png'];
self.addEventListener('install', e => {
  // cache: 'reload' evita copiar archivos viejos guardados por el navegador
  e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, {cache: 'reload'})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith(P) && k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// Abre desde la copia guardada y la actualiza en segundo plano.
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  e.respondWith(caches.open(V).then(c => c.match(r, {ignoreSearch: true}).then(hit => {
    const net = fetch(r).then(res => { if (res.ok) c.put(r, res.clone()); return res; }).catch(() => hit);
    return hit || net;
  })));
});
