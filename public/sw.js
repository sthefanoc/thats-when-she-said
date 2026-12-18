const CACHE_NAME = 'twss-shell-v1';
const APP_SHELL_URLS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
  '/icons/apple-touch-icon.png',
  '/icons/notification-badge-96.png',
];

const DEFAULT_NOTIFICATION = {
  title: "That's When She Said",
  body: "Today's daily guess is available! Can you name the episode in 3 tries?",
  icon: '/icons/icon-192.png',
  badge: '/icons/notification-badge-96.png',
  tag: 'twss-daily-memo',
  url: '/',
};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.allSettled(APP_SHELL_URLS.map((url) => cache.add(url))),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((staleKey) => caches.delete(staleKey)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

function shouldBypassCache(url) {
  if (url.origin !== self.location.origin) return true;
  if (url.pathname.startsWith('/api/')) return true;
  if (
    url.pathname.startsWith('/@') ||
    url.pathname.startsWith('/src/') ||
    url.pathname.startsWith('/node_modules/')
  ) {
    return true;
  }
  return false;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (shouldBypassCache(url)) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            void caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', copy));
          }
          return response;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_NAME);
          return (
            (await cache.match('/index.html')) ||
            (await cache.match('/')) ||
            Response.error()
          );
        }),
    );
    return;
  }

  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/')) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        const networkResponse = await fetch(request);
        if (networkResponse.ok) {
          void cache.put(request, networkResponse.clone());
        }
        return networkResponse;
      }),
    );
    return;
  }

  if (url.pathname.startsWith('/data/')) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request);
        const networkFetch = fetch(request)
          .then((response) => {
            if (response.ok) {
              void cache.put(request, response.clone());
            }
            return response;
          })
          .catch(() => null);

        if (cached) {
          event.waitUntil(networkFetch);
          return cached;
        }
        const fresh = await networkFetch;
        return fresh || Response.error();
      }),
    );
  }
});

function parsePushPayload(pushData) {
  if (!pushData) {
    return DEFAULT_NOTIFICATION;
  }

  try {
    const parsed = pushData.json();
    if (parsed && typeof parsed === 'object') {
      return {
        title:
          typeof parsed.title === 'string' && parsed.title.trim().length > 0
            ? parsed.title.trim()
            : DEFAULT_NOTIFICATION.title,
        body:
          typeof parsed.body === 'string' && parsed.body.trim().length > 0
            ? parsed.body.trim()
            : DEFAULT_NOTIFICATION.body,
        icon:
          typeof parsed.icon === 'string' && parsed.icon.startsWith('/')
            ? parsed.icon
            : DEFAULT_NOTIFICATION.icon,
        badge:
          typeof parsed.badge === 'string' && parsed.badge.startsWith('/')
            ? parsed.badge
            : DEFAULT_NOTIFICATION.badge,
        tag:
          typeof parsed.tag === 'string' && parsed.tag.trim().length > 0
            ? parsed.tag.trim()
            : DEFAULT_NOTIFICATION.tag,
        url:
          typeof parsed.url === 'string' && parsed.url.startsWith('/')
            ? parsed.url
            : DEFAULT_NOTIFICATION.url,
      };
    }
  } catch {
    try {
      const text = pushData.text();
      if (text && text.trim().length > 0) {
        return {
          ...DEFAULT_NOTIFICATION,
          body: text.trim(),
        };
      }
    } catch {
      // Fall back to default daily memo message
    }
  }

  return DEFAULT_NOTIFICATION;
}

self.addEventListener('push', (event) => {
  const payload = parsePushPayload(event.data);
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: payload.icon,
      badge: payload.badge,
      tag: payload.tag,
      renotify: false,
      data: { url: payload.url },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawUrl = event.notification?.data?.url;
  const targetPath = typeof rawUrl === 'string' && rawUrl.startsWith('/') ? rawUrl : '/';
  const targetUrl = new URL(targetPath, self.location.origin).href;

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((windowClients) => {
        for (const client of windowClients) {
          if (new URL(client.url).origin === self.location.origin && 'focus' in client) {
            return client.focus();
          }
        }
        return self.clients.openWindow(targetUrl);
      }),
  );
});
