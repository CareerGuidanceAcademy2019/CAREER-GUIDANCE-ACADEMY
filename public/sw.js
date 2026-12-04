const MEDIA_CACHE = 'cga-media-cache-v2';
const MAX_CACHED_ITEMS = 200;

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== MEDIA_CACHE)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

function classifyMediaRequest(request) {
  if (request.method !== 'GET') return null;
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return null;
  }

  // Never intercept API, auth, or Supabase REST/Auth endpoints
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/auth/') ||
    url.pathname.startsWith('/rest/v1/') ||
    url.pathname.startsWith('/auth/v1/')
  ) {
    return null;
  }

  // 1. Public Supabase Storage media images (immutable timestamped URLs -> Cache-First)
  if (
    url.hostname.endsWith('.supabase.co') &&
    url.pathname.startsWith('/storage/v1/object/public/media/')
  ) {
    return 'cache-first';
  }

  // 2. Local portal logos and PWA icons (Stale-While-Revalidate so updates propagate seamlessly)
  if (
    url.origin === self.location.origin &&
    (url.pathname.startsWith('/cga-logo') || url.pathname.startsWith('/icon-'))
  ) {
    return 'swr';
  }

  return null;
}

async function trimCacheIfNeeded(cache) {
  const keys = await cache.keys();
  if (keys.length > MAX_CACHED_ITEMS) {
    const excess = keys.length - MAX_CACHED_ITEMS;
    for (let i = 0; i < excess; i++) {
      await cache.delete(keys[i]);
    }
  }
}

self.addEventListener('fetch', (event) => {
  const strategy = classifyMediaRequest(event.request);
  if (!strategy) return;

  if (strategy === 'swr') {
    event.respondWith(
      caches.open(MEDIA_CACHE).then(async (cache) => {
        const cached = await cache.match(event.request);
        const networkPromise = fetch(event.request)
          .then((res) => {
            if (res && (res.ok || res.type === 'opaque')) {
              cache.put(event.request, res.clone()).then(() => trimCacheIfNeeded(cache)).catch(() => {});
            }
            return res;
          })
          .catch(() => cached);
        return cached || networkPromise;
      })
    );
    return;
  }

  // Cache-First for immutable Supabase Storage media
  event.respondWith(
    caches.open(MEDIA_CACHE).then(async (cache) => {
      const cached = await cache.match(event.request);
      if (cached) {
        return cached;
      }

      const networkResponse = await fetch(event.request);
      if (networkResponse && (networkResponse.ok || networkResponse.type === 'opaque')) {
        cache.put(event.request, networkResponse.clone()).then(() => trimCacheIfNeeded(cache)).catch(() => {});
      }
      return networkResponse;
    })
  );
});
