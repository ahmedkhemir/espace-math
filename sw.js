/* Service worker — Espace Maths
   Met en cache la "coquille" de l'app pour un démarrage rapide.
   Les données (Supabase) ne sont JAMAIS mises en cache : elles viennent toujours du serveur. */
const CACHE = "espace-maths-v19";
const SHELL = [
  "./",
  "index.html",
  "manifest.webmanifest",
  "icon-192.png",
  "icon-512.png",
  "ecole.png"
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // Jamais de cache pour la base de données / auth / stockage
  if (url.hostname.endsWith("supabase.co")) return;

  // Pages : réseau d'abord (toujours la dernière version), cache si hors-ligne
  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req)
        .then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put("index.html", copy)); return res; })
        .catch(() => caches.match("index.html"))
    );
    return;
  }

  // Autres fichiers (icônes, polices, scripts CDN) : cache d'abord, puis réseau
  e.respondWith(
    caches.match(req).then((hit) =>
      hit ||
      fetch(req).then((res) => {
        if (res && res.status === 200 && (url.origin === location.origin || /fonts\.g|jsdelivr/.test(url.hostname))) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      }).catch(() => hit)
    )
  );
});

/* ---------- Notifications push (messages) ---------- */
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { title: "Espace Maths", body: e.data ? e.data.text() : "" }; }
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    // si l'app est au premier plan (visible ET active), elle affiche déjà sa propre bannière.
    // Sinon on affiche TOUJOURS la notification (écran verrouillé, autre appli, onglet en arrière-plan).
    if (wins.some((w) => w.visibilityState === "visible" && w.focused)) return;
    await self.registration.showNotification(d.title || "Espace Maths", {
      body: d.body || "Nouveau message",
      icon: "icon-192.png",
      badge: "favicon.png",
      requireInteraction: false,
      silent: false,
      tag: d.tag || "chat",
      renotify: true,
      vibrate: [120, 60, 120],
      data: { student_id: d.student_id || null, to: d.to || null },
    });
  })());
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const data = e.notification.data || {};
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    if (wins.length) {
      const w = wins[0];
      await w.focus();
      w.postMessage({ type: "open-chat", student_id: data.student_id });
      return;
    }
    await self.clients.openWindow("./" + (data.student_id ? "?chat=" + encodeURIComponent(data.student_id) : ""));
  })());
});
