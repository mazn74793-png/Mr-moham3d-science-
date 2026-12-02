const CACHE_NAME = 'mm-chem-media-v3';

function isImmutableHashedAsset(url) {
  return (
    url.pathname.startsWith('/assets/') &&
    !url.pathname.startsWith('/assets/aistudio/') &&
    /\-[A-Za-z0-9_-]{6,}\.(js|css)$/.test(url.pathname)
  );
}

// Static media & font origins/paths safe to serve Cache-First / Stale-While-Revalidate
function isCacheableAsset(request) {
  if (request.method !== 'GET') return false;
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return false;
  }

  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return false;
  }

  // Never intercept Vite dev/HMR endpoints, Firebase Auth, Firestore, or dynamic API endpoints
  if (
    url.pathname.startsWith('/@vite/') ||
    url.pathname.startsWith('/@react-refresh') ||
    url.pathname.startsWith('/src/') ||
    url.pathname.startsWith('/node_modules/') ||
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/__/auth/') ||
    url.pathname.startsWith('/__/firebase/') ||
    url.hostname.includes('firestore.googleapis.com') ||
    url.hostname.includes('identitytoolkit.googleapis.com') ||
    url.hostname.includes('securetoken.googleapis.com')
  ) {
    return false;
  }

  // Video streams bypass SW completely so native 206 byte-range seeking and full quality remain untouched
  if (request.destination === 'video') {
    return false;
  }

  // Vite hashed build assets in /assets/
  if (url.pathname.startsWith('/assets/')) {
    return true;
  }

  // Uploaded media & local images
  if (url.pathname.startsWith('/uploads/') || url.pathname.startsWith('/images/')) {
    return true;
  }

  // Cloudinary images & handouts (non-video)
  if (url.hostname.includes('res.cloudinary.com')) {
    return true;
  }

  // Google Fonts
  if (
    url.hostname.includes('fonts.googleapis.com') ||
    url.hostname.includes('fonts.gstatic.com')
  ) {
    return true;
  }

  // Images anywhere
  if (request.destination === 'image') {
    return true;
  }

  return false;
}

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      cache
        .addAll([
          '/favicon.svg',
          '/logo.svg',
          '/assets/aistudio/2023-removebg-preview_ecfeb13b.png',
        ])
        .catch(() => {})
    )
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (!isCacheableAsset(request)) return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  const isImmutable = isImmutableHashedAsset(url);

  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(request);

      const fetchAndStore = async () => {
        const response = await fetch(request);
        if (
          response &&
          ((response.status === 200 &&
            (response.type === 'basic' || response.type === 'cors')) ||
            response.type === 'opaque')
        ) {
          cache.put(request, response.clone()).catch(() => {});
        }
        return response;
      };

      // Hashed Vite JS/CSS chunks are immutable: Cache-First forever
      if (cached && isImmutable) {
        return cached;
      }

      // Non-hashed static images/fonts: Stale-While-Revalidate for instant load + fresh updates
      if (cached) {
        event.waitUntil(fetchAndStore().catch(() => {}));
        return cached;
      }

      try {
        return await fetchAndStore();
      } catch {
        return new Response('', { status: 504, statusText: 'Gateway Timeout' });
      }
    })
  );
});
