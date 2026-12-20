/* EkelApp - service worker
   - Coque de l'application mise en cache : elle s'ouvre même hors ligne.
   - Les données (Supabase) ne sont JAMAIS mises en cache : toujours en direct, rien de confidentiel stocké.
   - index.html : réseau d'abord, donc chaque nouvelle version publiée arrive dès qu'il y a une connexion. */
const V = 'ekelapp-v1';            // changer ce numéro seulement pour forcer le renouvellement du cache
const CDN = 'ekelapp-cdn-v1';
const COQUE = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon.png', './icons/favicon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(c => c.addAll(COQUE.map(u => new Request(u, { cache: 'reload' })))));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(ks.filter(k => k !== V && k !== CDN).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// La page propose « Actualiser » : la nouvelle version s'installe à ce moment-là, sans couper une saisie en cours
self.addEventListener('message', e => { if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting(); });

self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);

  if (u.origin === self.location.origin) {
    if (r.mode === 'navigate') {            // page : réseau d'abord, copie locale si hors ligne
      e.respondWith(
        fetch(r).then(res => {
          if (res.ok) { const copie = res.clone(); caches.open(V).then(c => c.put('./index.html', copie)); }
          return res;
        }).catch(() => caches.match('./index.html'))
      );
      return;
    }
    e.respondWith(                          // fichiers statiques : copie locale, mise à jour en arrière-plan
      caches.match(r).then(h => {
        const reseau = fetch(r).then(res => {
          if (res.ok) { const copie = res.clone(); caches.open(V).then(c => c.put(r, copie)); }
          return res;
        }).catch(() => h);
        return h || reseau;
      })
    );
    return;
  }

  if (u.hostname === 'cdn.jsdelivr.net') {  // bibliothèque Supabase : mise en cache pour le hors ligne
    e.respondWith(
      caches.open(CDN).then(async c => {
        const h = await c.match(r);
        if (h) return h;
        const res = await fetch(r);
        if (res.ok) c.put(r, res.clone());
        return res;
      })
    );
  }
  // Tout le reste (API Supabase, authentification) passe directement par le réseau.
});
