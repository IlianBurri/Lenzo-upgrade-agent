// Damit die Seite auch ohne Netz aufgeht, und für Mitteilungen auf dem gesperrten Handy.
// Gespeichert wird nur die Seite selbst, nie etwas aus deinen Projekten.
const CACHE = "lenzo-handy-1";

async function fresh() {
  const cache = await caches.open(CACHE), page = await fetch("/", { cache: "no-cache" });
  if (!page.ok) return;
  const html = await page.clone().text();
  const files = [...html.matchAll(/(?:src|href)="(\/[^"]+)"/g)].map((m) => m[1]);
  // Zuerst die Dateien, dann die Seite: sonst zeigt sie nach einem Abbruch auf etwas, das fehlt
  const css = files.filter((f) => f.endsWith(".css"));
  await cache.addAll(files);
  for (const c of css) { const text = await (await cache.match(c)).text(); await cache.addAll([...text.matchAll(/url\((\/[^)]+)\)/g)].map((m) => m[1])); }
  await cache.put("/", page);
  for (const r of await cache.keys()) { const p = new URL(r.url).pathname; if (p.startsWith("/assets/") && !files.includes(p) && !/\.woff2$/.test(p)) await cache.delete(r); }
}
self.addEventListener("install", (e) => { self.skipWaiting(); e.waitUntil(fresh()); });
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  if (e.request.mode === "navigate") {
    e.respondWith((async () => {
      const kept = await caches.match("/");
      // Im Zug lädt eine Seite sonst ewig: nach drei Sekunden gilt die gespeicherte
      const net = fetch(e.request).then((r) => { if (r.ok && kept) e.waitUntil(fresh().catch(() => {})); return r; });
      if (!kept) return net;
      net.catch(() => {});
      return Promise.race([net.catch(() => kept), new Promise((done) => setTimeout(() => done(kept), 3000))]);
    })());
    return;
  }
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((r) => r ?? fetch(e.request)));
});

self.addEventListener("push", (e) => {
  let m = {};
  try { m = e.data.json(); } catch { /* ohne Text */ }
  e.waitUntil(self.registration.showNotification("Lenzo", { body: String(m.text ?? ""), tag: String(m.tag || "lenzo"), renotify: true, icon: "/icon-192.png" }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window" }).then((list) => (list[0] ? list[0].focus() : self.clients.openWindow("/"))));
});
