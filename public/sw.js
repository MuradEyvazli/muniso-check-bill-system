/* Muniso service worker — çevrimdışı çalışma.
   - Statik dosyalar (/_next/static, logo, görseller): önce önbellek.
   - Sayfalar ve menü/masa verisi (GET): önce ağ, ağ yoksa son görülen kopya.
   - Yazma istekleri (POST/PATCH/DELETE) hiç dokunulmaz; kuyruk istemci tarafında. */
const VERSION = "muniso-v1";
const STATIC = `${VERSION}-static`;
const PAGES = `${VERSION}-pages`;
const DATA = `${VERSION}-data`;

const DATA_PATHS = [/^\/api\/(tables|halls|categories|products|option-groups)(\/[a-f0-9]{24})?$/, /^\/api\/auth\/me$/];

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k)));
      await self.clients.claim();
    })()
  );
});

self.addEventListener("message", (event) => {
  const msg = event.data || {};
  if (msg.type === "CACHE_URLS") {
    event.waitUntil(
      caches.open(STATIC).then((c) =>
        Promise.all(msg.urls.map((u) => c.match(u).then((hit) => hit || c.add(u).catch(() => {}))))
      )
    );
  }
  if (msg.type === "CLEAR") {
    event.waitUntil(caches.keys().then((ks) => Promise.all(ks.map((k) => caches.delete(k)))));
  }
});

async function networkFirst(request, cacheName, { cacheable = (r) => r.ok && !r.redirected } = {}) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(request);
    if (cacheable(res)) cache.put(request, res.clone());
    return res;
  } catch (err) {
    const hit = await cache.match(request, { ignoreVary: true });
    if (hit) return hit;
    throw err;
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(STATIC);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) cache.put(request, res.clone());
  return res;
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const path = url.pathname;

  if (path.startsWith("/_next/static/") || path.startsWith("/logo/") || path.startsWith("/images/") || path === "/icon.png") {
    event.respondWith(cacheFirst(req));
    return;
  }

  if (DATA_PATHS.some((re) => re.test(path))) {
    event.respondWith(networkFirst(req, DATA));
    return;
  }

  if (path.startsWith("/api/") || path.startsWith("/_next/")) return;

  const wantsHtml = req.mode === "navigate" || (req.headers.get("accept") || "").includes("text/html");
  const isRsc = req.headers.get("RSC") === "1" || url.searchParams.has("_rsc");
  if (wantsHtml || isRsc) {
    event.respondWith(
      networkFirst(req, PAGES).catch(async () => {
        // Hiç görülmemiş bir adres: en azından masalar listesini aç.
        const cache = await caches.open(PAGES);
        const fallback = await cache.match("/masalar", { ignoreSearch: true });
        if (fallback) return fallback;
        return new Response("Çevrimdışısınız ve bu sayfa önbellekte yok.", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
      })
    );
  }
});
