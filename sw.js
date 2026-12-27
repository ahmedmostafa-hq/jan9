// service worker: بيستقبل الإشعارات من السيرفر ويعرضها، وبيفتح الموقع لما تدوس عليها
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch (e) { d = {}; }
  const title = d.title || 'مبروك لقد ربحت مليون جنيه';
  const opts = {
    body: d.body || '',
    tag: d.tag || 'jan9',
    renotify: true,
    requireInteraction: false,
    data: { url: (d.data && d.data.url) || './' }
  };
  if (d.icon) { opts.icon = d.icon; opts.badge = d.icon; }
  if (d.image) opts.image = d.image;
  event.waitUntil(self.registration.showNotification(title, opts));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || './';
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) {
      if (c.url.indexOf(self.registration.scope) === 0) {
        try { await c.focus(); } catch (e) {}
        if (c.navigate) { try { await c.navigate(url); } catch (e) {} }
        return;
      }
    }
    await self.clients.openWindow(url);
  })());
});
