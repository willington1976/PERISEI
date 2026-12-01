const CACHE = 'entorno-aeropuertos-v3';
// Se piden al instalar: el navegador los carga antes de que este service worker controle la página.
const PWA = ['manifest.webmanifest', 'icons/favicon.svg', 'icons/favicon-32.png', 'icons/apple-touch-icon.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.allSettled(PWA.map(a => c.add(a)))));   // si alguno falla, se instala igual
  self.skipWaiting();
});

// Pasa lo guardado en versiones anteriores (relieve de "Guardar sin conexión", librerías, páginas) a la caché actual y borra la vieja.
async function mudar() {
  const nueva = await caches.open(CACHE);
  for (const k of (await caches.keys()).filter(k => k !== CACHE)) {
    try {
      const vieja = await caches.open(k);
      for (const req of await vieja.keys()) {
        if (!(await nueva.match(req))) await nueva.put(req, await vieja.match(req));
        await vieja.delete(req);                       // se mueve una por una para no duplicar el espacio
      }
      await caches.delete(k);
    } catch { /* si no cabe, la caché vieja se conserva */ }
  }
}

self.addEventListener('activate', e => { e.waitUntil(mudar().then(() => self.clients.claim())); });

function isStaticCdn(u) {
  return u.hostname === 'unpkg.com' || (u.hostname === 'www.gstatic.com' && u.pathname.startsWith('/firebasejs/')) || (u.hostname === 's3.amazonaws.com' && u.pathname.startsWith('/elevation-tiles-prod/'));
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);

  if (isStaticCdn(u)) {
    e.respondWith(caches.open(CACHE).then(async cache => {
      const hit = await cache.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) cache.put(req, res.clone());
      return res;
    }));
    return;
  }

  if (u.origin === location.origin) {
    e.respondWith(fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }   // clonar antes de devolver
      return res;
    }).catch(async () => {
      let hit = await caches.match(req);
      if (!hit && req.mode === 'navigate') hit = (await caches.match('./index.html')) || (await caches.match('./'));   // solo una página puede caer en index.html (nunca el manifest, un icono o un .js)
      return hit || Response.error();
    }));
  }
});
