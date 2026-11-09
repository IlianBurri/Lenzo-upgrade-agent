// Zeigt Nachrichten von Lenzo an und öffnet beim Antippen das Projekt.
self.addEventListener("push", (event) => {
  const data = event.data ? event.data.json() : {};
  event.waitUntil(self.registration.showNotification(data.title || "Lenzo", { body: data.body, icon: "/icon-192.png", badge: "/icon-192.png", data: { url: data.url || "/app" } }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow(event.notification.data.url));
});
