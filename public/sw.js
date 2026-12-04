const MEDIA_CACHE = 'cga-media-cache-v1';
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

function isCacheableMediaRequest(request) {
  if (request.method !== 'GET') return false;
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return false;
  }

  // Never intercept API, auth, or Supabase REST/Auth endpoints
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/auth/') ||
    url.pathname.startsWith('/rest/v1/') ||
    url.pathname.startsWith('/auth/v1/')
  ) {
    return false;
  }

  // 1. Public Supabase Storage media images (campus gallery, achievements, CA banners)
  if (
    url.hostname.endsWith('.supabase.co') &&
    url.pathname.startsWith('/storage/v1/object/public/media/')
  ) {
    return true;
  }

  // 2. Local portal logos and PWA icons
  if (
    url.origin === self.location.origin &&
    (url.pathname.startsWith('/cga-logo') || url.pathname.startsWith('/icon-'))
  ) {
    return true;
  }

  return false;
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
  if (!isCacheableMediaRequest(event.request)) return;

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
