// Service Worker: hält die App-Dateien auf dem Gerät vor, damit die App
// auch ohne Verbindung zum Server (z.B. auf der Baustelle) startet.
// Die Daten selbst liegen ohnehin auf dem Gerät (IndexedDB).
//
// Die App-Dateien kommen immer alle aus derselben Version (vom Gerät). Eine neue Version wird
// komplett im Hintergrund geladen und erst dann eingesetzt – so werden nie alte und neue
// Dateien gemischt (das ließ die App bis v42 nach einem Update bei langsamer Verbindung leer stehen).
const VERSION = "baustellen-v53";
const DATEIEN = [
  "./", "index.html", "style.css", "manifest.webmanifest",
  "js/app.js", "js/icons.js", "js/store.js", "js/sync.js", "js/grundriss.js", "js/fotos.js", "js/preise.js", "js/ui.js", "js/dokument.js", "js/ki.js", "js/belege.js", "js/kontrolle.js", "js/steckbrief.js", "js/unterschrift.js", "js/senden.js", "js/diktat.js", "js/aufmass.js", "js/altangebot.js", "js/konzession.js", "js/werkvertrag.js", "js/anzeige.js", "js/update.js", "js/offen.js", "js/einstellungen.js",
  "icons/icon.svg", "icons/icon-192.png", "icons/icon-180.png", "vorlagen/preisliste.txt",
  "vendor/pdfjs/pdf.min.mjs", "vendor/pdfjs/pdf.worker.min.mjs",
];

self.addEventListener("install", (e) => {
  // cache: "reload" – frisch vom Server, nicht aus dem Browser-Zwischenspeicher
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(DATEIEN.map((d) => new Request(d, { cache: "reload" })))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    const alt = (await caches.keys()).filter((k) => k !== VERSION);
    await Promise.all(alt.map((k) => caches.delete(k)));
    await self.clients.claim();
    // Fenster, die noch mit einer der alten Versionen (bis v42) offen sind, einmal neu laden –
    // die konnten nach einem Update leer hängen bleiben
    if (alt.some((k) => /^baustellen-v\d+$/.test(k) && Number(k.split("-v")[1]) <= 42)) {
      for (const c of await self.clients.matchAll({ type: "window" })) c.navigate(c.url).catch(() => {});
    }
  })());
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || url.pathname.includes("/api/")) return;
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const treffer = await cache.match(e.request, { ignoreSearch: true });
    if (treffer) return treffer;
    if (e.request.mode === "navigate") {
      const start = await cache.match("index.html");
      if (start) return start;
    }
    // Nicht vorab gespeichert (z.B. selten gebrauchte Dateien): aus dem Netz
    try {
      return await fetch(e.request);
    } catch {
      return Response.error();
    }
  })());
});
