// Service worker: guarda la app para que abra sin internet.
// Tus datos NO están aquí: viven en el almacenamiento local del celular.
// Todas tus apps en cluimi14.github.io comparten el mismo espacio de cachés:
// por eso esta app solo borra SUS cachés viejos (los que empiezan con "misgastos-").
const P = 'misgastos-';
const V = P + 'v14';
const FILES = ['./', './index.html', './styles.css', './app.js', './guardar.js', './mantenimiento.js','./actualizacion.js','./luilab-firma.js', './mant-config.js', './manifest.webmanifest', './icon-192.png?v=4', './icon-512.png?v=4', './icon-maskable-512.png?v=4'];
self.addEventListener('install', e => {
  // cache: 'reload' evita copiar archivos viejos guardados por el navegador
  e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, {cache: 'reload'})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith(P) && k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// Abre desde la copia guardada y la actualiza en segundo plano.
const _alBuscar = e => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  e.respondWith(caches.open(V).then(c => c.match(r, {ignoreSearch: true}).then(hit => {
    const net = fetch(r).then(res => { if (res.ok) c.put(r, res.clone()); return res; }).catch(() => hit);
    return hit || net;
  })));
};
self.addEventListener('fetch', e => { if (e.request.mode === 'navigate') e.waitUntil(ensure().catch(() => {})); _alBuscar(e); });

// Autorreparación: si el navegador borró archivos guardados, se bajan de nuevo al abrir la app con internet.
async function ensure(){const c=await caches.open(V);const falta=[];for(const u of FILES)if(!(await c.match(u)))falta.push(u);await Promise.allSettled(falta.map(u=>c.add(new Request(u,{cache:'reload'}))))}
// Aviso de actualización: permite activar de inmediato una versión nueva que esté esperando.
self.addEventListener('message',e=>{if(e.data&&e.data.type==='SKIP_WAITING')self.skipWaiting()});
