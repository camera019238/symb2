const CACHE_NAME = "simbolos-v10";
const STATIC_ASSETS = [
  "/",
  "/index.html",
  "/simbolos.html",
  "/search.html",
  "/download.html",
  "/tools.html",
  "/404.html",
  "/hub.js",
  "/audio/calm-loop.wav",
  "/info-resources/UnicodeData.txt",
  "/info-resources/Blocks.txt",
  "/info-resources/es.xml",
  "/manifest.json",
  // Iconos principales SVG
  "/icon-512.svg",
  "/icon-512-dark.svg",
  // Iconos de accesos directos y file handlers (SVG)
  "/icon_arcade.svg",
  "/icon_arrow.svg",
  "/icon_detector.svg",
  "/icon_dev.svg",
  "/icon_emoji.svg",
  "/icon_font.svg",
  "/icon_math.svg",
  "/icon_money.svg",
  "/icon_random.svg",
  "/icon_search.svg",
  "/icon_star.svg",
  "/icon_svg.svg",
  "/icon_texto.svg",
  // Fuentes locales
  "/fonts/syne-variable.ttf",
  "/fonts/dm-mono-regular.ttf",
  "/fonts/dm-mono-400.woff2",
  "/fonts/noto-music.ttf",
  "/fonts/noto-sans-math.ttf",
  "/fonts/noto-sans-symbols.ttf",
  "/fonts/noto-sans-symbols2.ttf",
  "/fonts/noto-emoji.ttf",
  "/fonts/noto-sans.ttf",
  "/fonts/stix-two-math.ttf",
];

// Fuentes y recursos externos que cacheamos en runtime
const FONT_DOMAINS = [
  "fonts.googleapis.com",
  "fonts.gstatic.com",
];

// ── INSTALL: precachear assets estáticos ────────────────────
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return Promise.allSettled(
        STATIC_ASSETS.map((url) =>
          cache.add(url).catch((e) => console.warn("[SW] No se pudo cachear:", url, e))
        )
      );
    }).then(() => self.skipWaiting())
  );
});

// ── ACTIVATE: limpiar caches viejos ─────────────────────────
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => {
            console.log("[SW] Eliminando cache viejo:", key);
            return caches.delete(key);
          })
      )
    ).then(() => self.clients.claim())
  );
});

// ── FETCH ────────────────────────────────────────────────────
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);

  // Bloquear requests de extensiones
  if (event.request.url.startsWith("chrome-extension://") ||
      event.request.url.startsWith("moz-extension://") ||
      event.request.referrer?.startsWith("chrome-extension://")) {
    event.respondWith(new Response("Bloqueado.", { status: 403, statusText: "Forbidden" }));
    return;
  }

  // Ignorar peticiones no-HTTP(S) y no-GET
  if (!url.protocol.startsWith("http") || event.request.method !== "GET") return;

  // No cachear endpoints de API, Functions ni analytics/challenge de Cloudflare
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/functions/") || url.pathname.startsWith("/cdn-cgi/") || url.hostname.includes("cloudflareinsights.com")) {
    return;
  }

  // Fuentes de Google: cache-first con fallback de red
  if (FONT_DOMAINS.some((d) => url.hostname.includes(d))) {
    event.respondWith(cacheFirst(event.request));
    return;
  }

  // Solo manejar caché para mismo origen a partir de aquí
  if (url.origin !== self.location.origin) return;

  // Datos Unicode y fuentes locales: cache-first
  if (url.pathname.startsWith("/info-resources/") || url.pathname.startsWith("/fonts/")) {
    event.respondWith(cacheFirst(event.request));
    return;
  }

  // HTML principal y Pretty URLs de Cloudflare Pages: network-first
  const isHtmlNav =
    event.request.mode === "navigate" ||
    (event.request.headers.get("accept") || "").includes("text/html") ||
    url.pathname.endsWith(".html") ||
    url.pathname === "/" ||
    url.pathname.endsWith("/");
  if (isHtmlNav) {
    event.respondWith(networkFirst(event.request));
    return;
  }

  // Imágenes e iconos: cache-first
  if (/\.(png|jpg|jpeg|webp|svg|ico)$/.test(url.pathname)) {
    event.respondWith(cacheFirst(event.request));
    return;
  }

  // Todo lo demás: stale-while-revalidate
  event.respondWith(staleWhileRevalidate(event.request));
});

// ── ESTRATEGIAS ─────────────────────────────────────────────

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response.status === 200) {
      const cache = await caches.open(CACHE_NAME);
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    return new Response("Sin conexión y sin caché.", { status: 503 });
  }
}

async function networkFirst(request) {
  try {
    const response = await fetch(request);
    if (response.status === 200) {
      const cache = await caches.open(CACHE_NAME);
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    const cached = await caches.match(request);
    if (cached) return cached;
    const offline404 = await caches.match("/404.html");
    return offline404 || new Response("Sin conexión.", { status: 503 });
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);

  const fetchPromise = fetch(request).then((response) => {
    if (response.status === 200) cache.put(request, response.clone());
    return response;
  }).catch(() => null);

  return cached || (await fetchPromise) || new Response("Sin conexión.", { status: 503 });
}

// ── MENSAJE desde la app ─────────────────────────────────────
self.addEventListener("message", (event) => {
  if (!event.data) return;

  if (event.data === "skipWaiting") {
    self.skipWaiting();
    return;
  }

  const { type, url } = event.data;

  if (type === "openTab" && url) {
    event.waitUntil(self.clients.openWindow(url));
    return;
  }

  if (type === "navigate" && url) {
    event.waitUntil(
      event.source.navigate(url).catch(() => self.clients.openWindow(url))
    );
    return;
  }

  if (type === "broadcast") {
    event.waitUntil(
      self.clients.matchAll({ type: "window" }).then(clients =>
        clients.forEach(c => c !== event.source && c.postMessage(event.data))
      )
    );
    return;
  }

  if (type === "setBadge") {
    const count = event.data.count || 0;
    if ("setAppBadge" in self.navigator) {
      count > 0
        ? self.navigator.setAppBadge(count)
        : self.navigator.clearAppBadge();
    }
    return;
  }
});

// ── NOTIFICACIONES de background sync (futura) ───────────────
self.addEventListener("sync", (event) => {
  if (event.tag === "sync-favorites") {
    console.log("[SW] sync-favorites");
  }
});

// ── PERIODIC BACKGROUND SYNC ─────────────────────────────────
self.addEventListener("periodicsync", (event) => {
  if (event.tag === "refresh-unicode-data") {
    event.waitUntil(
      fetch("/info-resources/UnicodeData.txt", { cache: "no-cache" }).then(response => {
        if (response.ok) {
          return caches.open(CACHE_NAME).then(cache =>
            cache.put("/info-resources/UnicodeData.txt", response)
          );
        }
      }).catch(() => {})
    );
  }

  if (event.tag === "refresh-pages") {
    event.waitUntil(
      Promise.all(["/simbolos.html", "/search.html", "/tools.html", "/index.html"].map(url =>
        fetch(url, { cache: "no-cache" }).then(r => {
          if (r.ok) caches.open(CACHE_NAME).then(c => c.put(url, r));
        }).catch(() => {})
      ))
    );
  }
});

// ── BACKGROUND FETCH (fuentes pesadas) ───────────────────────
self.addEventListener("backgroundfetchsuccess", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const records = await event.registration.matchAll();
      await Promise.all(records.map(async record => {
        const response = await record.responseReady;
        await cache.put(record.request, response);
      }));
      await event.updateUI({ title: "Fuentes descargadas ✓" });
    })()
  );
});

self.addEventListener("backgroundfetchfail", (event) => {
  console.warn("[SW] Background fetch falló:", event.registration.id);
});

self.addEventListener("backgroundfetchclick", (event) => {
  event.waitUntil(clients.openWindow("/tools.html?tab=fuentes"));
});