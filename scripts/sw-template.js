/* INDOORLABS service worker. Generated into out/sw.js by scripts/build-sw.cjs. */
const VERSION = '__VERSION__';
const CACHE = 'indoorlabs-' + VERSION;
const PRECACHE = __URLS__;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('indoorlabs-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  // Pages: try the network briefly so a new deploy shows up, then fall back to the cache.
  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 3000);
          const res = await fetch(req, { signal: controller.signal });
          clearTimeout(timer);
          if (res.ok) return res;
        } catch (e) {
          /* offline or slow: use the cache */
        }
        const path = url.pathname.replace(/\/$/, '') || '/';
        return (await caches.match(path)) || (await caches.match('/')) || Response.error();
      })(),
    );
    return;
  }

  // Everything else: the cache first (files are content-hashed), then the network.
  event.respondWith(
    (async () => {
      const hit = await caches.match(req, { ignoreSearch: true });
      if (hit) {
        // A worker takes its location from the response URL. Turbopack passes the worker its
        // settings in the query string or URL fragment, so hand back a response without a URL of its own and
        // the browser keeps the request URL, query and fragment included.
        if (url.search || req.destination === 'worker' || req.destination === 'sharedworker') return new Response(await hit.arrayBuffer(), { status: hit.status, statusText: hit.statusText, headers: hit.headers });
        return hit;
      }
      const res = await fetch(req);
      if (res.ok && (url.pathname.startsWith('/manuals/') || url.pathname.startsWith('/_next/'))) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy));
      }
      return res;
    })(),
  );
});
