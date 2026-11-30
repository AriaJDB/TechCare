// Service Worker de TechCare
// - Notificaciones de mantenimiento vencido (HU8).
// - Caché para abrir la app sin conexión (hallazgo B6 de la auditoría):
//     * Páginas (navegación): primero la red; sin conexión, la última versión guardada.
//     * Archivos de /assets/ (nombres con hash, no cambian): primero la caché.
//     * Nunca se guardan respuestas de otros dominios (Supabase): los datos siempre
//       vienen del servidor y la app ya conserva sus propios borradores.
// Al publicar una versión nueva, cambia VERSION para descartar la caché anterior.

const VERSION = 'techcare-v2';
const CACHE_APP = `${VERSION}-app`;
const PRECARGA = ['/', '/index.html', '/icono_techcar.jpg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_APP)
      .then((cache) => cache.addAll(PRECARGA))
      .catch((err) => console.warn('[TechCare SW] Precarga incompleta:', err))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((claves) =>
        Promise.all(claves.filter((k) => k.startsWith('techcare-') && !k.startsWith(VERSION)).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

function guardarEnCache(request, response) {
  if (response && response.ok && response.type === 'basic') {
    const copia = response.clone();
    caches.open(CACHE_APP).then((cache) => cache.put(request, copia));
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // Supabase y otros dominios: sin caché

  // Navegación: red primero, caché como respaldo sin conexión
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((res) => guardarEnCache('/index.html', res))
        .catch(() => caches.match('/index.html').then((r) => r || caches.match('/')))
    );
    return;
  }

  // Recursos con hash: caché primero
  if (url.pathname.startsWith('/assets/') || url.pathname === '/icono_techcar.jpg') {
    event.respondWith(
      caches.match(request).then((enCache) => enCache || fetch(request).then((res) => guardarEnCache(request, res)))
    );
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow('/');
      }
    })
  );
});
