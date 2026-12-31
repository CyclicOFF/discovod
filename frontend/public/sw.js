self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', () => {
  // Network-first pass-through so updates after CI/CD deploy apply immediately.
});

self.addEventListener('push', (event) => {
  let payload = {
    title: 'Дисковод',
    body: 'Новое уведомление',
    tag: 'discovod-msg',
    channelId: null,
    dmId: null,
    url: '/'
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    } catch {
      payload.body = event.data.text() || payload.body;
    }
  }

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientsList) => {
      if (
        payload.tag !== 'test-push' &&
        clientsList.some((c) => c.visibilityState === 'visible')
      ) {
        return undefined;
      }
      return self.registration.showNotification(payload.title || 'Дисковод', {
        body: payload.body || '',
        icon: '/icon-192.png',
        badge: '/icon-192.png',
        tag: payload.tag || 'discovod-msg',
        renotify: true,
        data: {
          channelId: payload.channelId || null,
          dmId: payload.dmId || null,
          url: payload.url || '/'
        }
      });
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientsList) => {
      for (const client of clientsList) {
        if ('focus' in client) {
          client.focus();
          client.postMessage({
            type: 'OPEN_PUSH_TARGET',
            channelId: data.channelId || null,
            dmId: data.dmId || null
          });
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(data.url || '/');
      }
      return undefined;
    })
  );
});
