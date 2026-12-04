// Service worker: only shows notifications (no offline cache). See src/lib/push.ts and /api/push.
self.addEventListener('push', (e) => {
  let m = {};
  try { m = e.data ? e.data.json() : {}; } catch { m = { title: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(m.title || 'CL', {
    body: m.body || '', tag: m.tag, data: { url: m.url || '/buoi' }, icon: '/icon-192.png', badge: '/icon-192.png',
  }));
});

self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

// Tapping opens the page, reusing an open CL window when there is one.
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || '/buoi', self.location.origin).href;
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const w = wins.find((c) => c.url.startsWith(self.location.origin));
    if (w) { await w.focus(); return w.navigate(url).catch(() => self.clients.openWindow(url)); }
    return self.clients.openWindow(url);
  })());
});
