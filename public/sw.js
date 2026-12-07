/*
 * MoneyMind service worker: lets the installed phone app open without a connection.
 *
 * - /mobile pages: network first; the last good copy is served when the network fails.
 * - Next.js build assets (/_next/static, content-hashed) and app icons: cache first.
 * - Everything else (APIs, auth, desktop pages) goes straight to the network, untouched.
 *
 * Data stays out of here: accounts/categories are cached by the page itself, and entries made
 * offline wait in the page's own queue. Signing out clears these caches (see AccountSheet).
 */
const VERSION = "v1";
const PAGES = `mm-pages-${VERSION}`;
const ASSETS = `mm-assets-${VERSION}`;

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keep = [PAGES, ASSETS];
    for (const k of await caches.keys()) if (k.startsWith("mm-") && !keep.includes(k)) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === "navigate" && url.pathname.startsWith("/mobile")) {
    event.respondWith(networkFirst(req));
    return;
  }
  if (url.pathname.startsWith("/_next/static/") || url.pathname === "/icon.svg" || url.pathname === "/manifest.json") {
    event.respondWith(cacheFirst(req));
  }
});

async function networkFirst(req) {
  const cache = await caches.open(PAGES);
  try {
    const res = await fetch(req);
    // Only real pages: never a redirect to the login screen
    if (res.ok && !res.redirected) cache.put(req, res.clone());
    return res;
  } catch {
    return (await cache.match(req, { ignoreSearch: true })) ?? (await cache.match("/mobile")) ?? Response.error();
  }
}

async function cacheFirst(req) {
  const cache = await caches.open(ASSETS);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) cache.put(req, res.clone());
  return res;
}
