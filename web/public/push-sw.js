// Alertes reçues même quand Parkadou est fermé. Chargé par le service worker.
self.addEventListener('push', (e) => {
  let d = {}
  try { d = e.data.json() } catch { /* message illisible : on affiche un texte neutre */ }
  e.waitUntil(self.registration.showNotification(d.title || 'Parkadou', { body: d.body || '', tag: d.tag, icon: '/icon-192.png', badge: '/icon-192.png', data: { url: d.url || '/' } }))
})
self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  const url = new URL(e.notification.data?.url || '/', self.location.origin)
  if (url.origin !== self.location.origin) return
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((all) => (all[0] ? all[0].focus() : self.clients.openWindow(url.href))))
})
