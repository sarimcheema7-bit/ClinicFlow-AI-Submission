// ClinicFlow service worker: keeps the app shell available offline.
// API calls are never cached here (the app keeps its own short-lived copy).
const CACHE = "clinicflow-shell";
self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(["/", "/clinicflow.png"])),
  );
  self.skipWaiting();
});
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  if (/^\/(api|internal|health)/.test(url.pathname)) return;
  if (e.request.mode === "navigate") {
    // Network first so updates arrive; the cached page only when offline.
    e.respondWith(
      fetch(e.request)
        .then((r) => {
          if (r.ok && url.pathname === "/") {
            const copy = r.clone();
            caches.open(CACHE).then((c) => c.put("/", copy));
          }
          return r;
        })
        .catch(() => caches.match("/")),
    );
    return;
  }
  if (url.pathname.startsWith("/assets/") || url.pathname === "/clinicflow.png")
    // Built files have content hashes in their names, so cached copies are safe.
    e.respondWith(
      caches.match(e.request).then(
        (hit) =>
          hit ||
          fetch(e.request).then((r) => {
            if (r.ok) {
              const copy = r.clone();
              caches.open(CACHE).then((c) => c.put(e.request, copy));
            }
            return r;
          }),
      ),
    );
});
