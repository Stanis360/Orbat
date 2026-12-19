import { ic } from "./icons.js";
// Dokumente (PDF, Bilder, Text) am Handy direkt in der App ansehen – ohne Download und ohne andere App.
// Zoomen mit zwei Fingern, Doppeltippen oder + / −. Die „Zurück“-Taste des Handys schließt die Ansicht.
// PDF-Seiten werden erst gezeichnet, wenn sie ins Bild kommen (auch bei großen Plänen flüssig).
let pdfjs = null;
async function pdfjsLaden() {
  if (!pdfjs) {
    pdfjs = await import("../vendor/pdfjs/pdf.min.mjs");
    pdfjs.GlobalWorkerOptions.workerSrc = new URL("../vendor/pdfjs/pdf.worker.min.mjs", import.meta.url).href;
  }
  return pdfjs;
}

const ZOOM_MAX = 6;
const PIXEL_MAX = 16e6; // größer zeichnet das Handy eine Seite nicht (Speicher)
const ABSTAND = 8; // Rand/Abstand der Seiten in px

let offen = null; // die gerade offene Ansicht (nur eine gleichzeitig)

// titel: Überschrift; laden(): liefert den Blob; mime; teilen()/speichern(): optionale Knöpfe oben
export function anzeigen({ titel, mime, laden, speichern, teilen }) {
  offen?.schliessen(true);
  const el = document.createElement("div");
  el.className = "betrachter dok-betrachter";
  el.innerHTML = `
    <div class="bt-kopf">
      <button class="bt-knopf" data-zu aria-label="Schließen">${ic("x")}</button>
      <span class="bt-info"></span>
      ${teilen ? `<button class="bt-knopf" data-teilen aria-label="Teilen" title="Teilen (z.B. WhatsApp, E-Mail)">⤴</button>` : ""}
      ${speichern ? `<button class="bt-knopf" data-speichern aria-label="Herunterladen" title="Herunterladen / mit anderer App öffnen">${ic("download")}</button>` : ""}
    </div>
    <div class="db-flaeche"><div class="db-seiten"><div class="db-meldung"><div class="kreisel"></div><p>Wird geladen …</p></div></div></div>
    <div class="db-leiste">
      <span class="db-seite-nr" hidden></span>
      <span class="platz"></span>
      <button class="db-z" data-z="-1" aria-label="Verkleinern">−</button>
      <span class="db-prozent">100 %</span>
      <button class="db-z" data-z="1" aria-label="Vergrößern">＋</button>
    </div>`;
  el.querySelector(".bt-info").textContent = titel || "";
  document.body.append(el);
  document.body.classList.add("kein-scroll");
  const flaeche = el.querySelector(".db-flaeche");
  const seitenEl = el.querySelector(".db-seiten");
  const prozent = el.querySelector(".db-prozent");
  const seiteNr = el.querySelector(".db-seite-nr");

  let zoom = 1;
  let seiten = []; // { el, breite, hoehe (bei Zoom 1, in CSS-px), zeichnen(), freigeben() }
  let pdfDoc = null;
  const urls = [];
  let zu = false;

  // ---------- Schließen (auch über die Zurück-Taste) ----------
  history.pushState({ dokAnzeige: true }, "");
  const beiZurueck = () => schliessen(true);
  const beiHash = () => schliessen(true);
  window.addEventListener("popstate", beiZurueck);
  window.addEventListener("hashchange", beiHash);
  const tasten = (e) => {
    if (e.key === "Escape") zurueck();
    if ((e.key === "+" || e.key === "=") && !e.ctrlKey) zoomSetzen(zoom * 1.5);
    if (e.key === "-" && !e.ctrlKey) zoomSetzen(zoom / 1.5);
  };
  document.addEventListener("keydown", tasten);
  // still: schon über die Zurück-Taste/Navigation zu – dann nicht noch einmal zurück
  function schliessen(still) {
    if (zu) return;
    zu = true;
    beobachter?.disconnect();
    window.removeEventListener("popstate", beiZurueck);
    window.removeEventListener("hashchange", beiHash);
    document.removeEventListener("keydown", tasten);
    el.remove();
    document.body.classList.remove("kein-scroll");
    for (const s of seiten) s.freigeben();
    pdfDoc?.destroy();
    urls.forEach((u) => URL.revokeObjectURL(u));
    if (offen === ansicht) offen = null;
    if (!still && history.state?.dokAnzeige) history.back();
  }
  const zurueck = () => (history.state?.dokAnzeige ? history.back() : schliessen(true));
  const ansicht = { schliessen };
  offen = ansicht;
  el.querySelector("[data-zu]").onclick = zurueck;
  if (teilen) el.querySelector("[data-teilen]").onclick = teilen;
  if (speichern) el.querySelector("[data-speichern]").onclick = speichern;

  // ---------- Größe und Zoom ----------
  const verfuegbar = () => Math.max(100, flaeche.clientWidth - 2 * ABSTAND);
  function anordnen() {
    const w = verfuegbar();
    for (const s of seiten) {
      const f = (w / s.breite) * zoom;
      s.cssB = Math.round(s.breite * f);
      s.cssH = Math.round(s.hoehe * f);
      s.el.style.width = s.cssB + "px";
      s.el.style.height = s.cssH + "px";
    }
    seitenEl.style.fontSize = 15 * zoom + "px"; // Text-Dateien
    prozent.textContent = Math.round(zoom * 100) + " %";
  }
  // anker: Punkt in der Fläche (Fingermitte, Tipp-Stelle), der beim Zoomen an seiner Stelle bleibt
  function zoomSetzen(neu, ankerX = flaeche.clientWidth / 2, ankerY = flaeche.clientHeight / 2) {
    neu = Math.min(ZOOM_MAX, Math.max(1, neu));
    const alt = zoom;
    const x = flaeche.scrollLeft + ankerX, y = flaeche.scrollTop + ankerY;
    zoom = neu;
    seitenEl.style.transform = "";
    anordnen();
    const f = zoom / alt;
    flaeche.scrollLeft = x * f - ankerX;
    flaeche.scrollTop = y * f - ankerY;
    planen();
  }
  el.querySelectorAll("[data-z]").forEach((b) => (b.onclick = () => zoomSetzen(Number(b.dataset.z) > 0 ? zoom * 1.5 : zoom / 1.5)));

  // Zwei Finger: während der Geste nur strecken (schnell), am Ende scharf neu zeichnen
  let pinch = null;
  const abstand = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  flaeche.addEventListener("touchstart", (e) => {
    if (e.touches.length !== 2) return;
    const r = flaeche.getBoundingClientRect();
    const mx = (e.touches[0].clientX + e.touches[1].clientX) / 2 - r.left;
    const my = (e.touches[0].clientY + e.touches[1].clientY) / 2 - r.top;
    pinch = { d0: abstand(e.touches), z0: zoom, mx, my, z: zoom };
    seitenEl.style.transformOrigin = `${flaeche.scrollLeft + mx}px ${flaeche.scrollTop + my}px`;
  }, { passive: true });
  flaeche.addEventListener("touchmove", (e) => {
    if (!pinch || e.touches.length !== 2) return;
    e.preventDefault();
    pinch.z = Math.min(ZOOM_MAX, Math.max(1, pinch.z0 * abstand(e.touches) / pinch.d0));
    seitenEl.style.transform = `scale(${pinch.z / pinch.z0})`;
  }, { passive: false });
  const pinchEnde = () => {
    if (!pinch) return;
    const p = pinch;
    pinch = null;
    zoomSetzen(p.z, p.mx, p.my);
  };
  flaeche.addEventListener("touchend", (e) => { if (e.touches.length < 2) pinchEnde(); });
  flaeche.addEventListener("touchcancel", pinchEnde);
  // Doppeltippen: hinein (an die Stelle) bzw. wieder ganz
  let letzterTipp = null;
  flaeche.addEventListener("click", (e) => {
    const jetzt = Date.now();
    const r = flaeche.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    if (letzterTipp && jetzt - letzterTipp.t < 350 && Math.hypot(x - letzterTipp.x, y - letzterTipp.y) < 30) {
      letzterTipp = null;
      zoomSetzen(zoom > 1.05 ? 1 : 2.5, x, y);
    } else letzterTipp = { t: jetzt, x, y };
  });
  flaeche.addEventListener("dblclick", (e) => e.preventDefault());
  // Am PC: Strg + Mausrad
  flaeche.addEventListener("wheel", (e) => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    const r = flaeche.getBoundingClientRect();
    zoomSetzen(zoom * (e.deltaY < 0 ? 1.2 : 1 / 1.2), e.clientX - r.left, e.clientY - r.top);
  }, { passive: false });
  let breiteVorher = 0;
  const neuAnordnen = () => { if (flaeche.clientWidth !== breiteVorher) { breiteVorher = flaeche.clientWidth; anordnen(); planen(); } };
  new ResizeObserver(neuAnordnen).observe(flaeche);

  // ---------- Nur sichtbare Seiten zeichnen ----------
  const sichtbar = new Set();
  const beobachter = "IntersectionObserver" in window ? new IntersectionObserver((eintraege) => {
    for (const e of eintraege) {
      const s = seiten[e.target.dataset.i];
      if (e.isIntersecting) sichtbar.add(s);
      else { sichtbar.delete(s); s.freigeben(); }
    }
    planen();
  }, { root: flaeche, rootMargin: "100% 50%" }) : null;
  let laeuft = false, nochmal = false;
  async function planen() {
    if (laeuft) { nochmal = true; return; }
    laeuft = true;
    try {
      do {
        nochmal = false;
        const liste = beobachter ? [...sichtbar] : seiten;
        for (const s of liste) if (!zu && s.gezeichnet !== zoom) await s.zeichnen(zoom);
      } while (nochmal && !zu);
    } finally {
      laeuft = false;
    }
    seiteZeigen();
  }
  function seiteZeigen() {
    if (seiten.length < 2) return;
    const mitte = flaeche.scrollTop + flaeche.clientHeight / 2;
    let i = seiten.findIndex((s) => s.el.offsetTop + s.el.offsetHeight >= mitte);
    if (i < 0) i = seiten.length - 1;
    seiteNr.hidden = false;
    seiteNr.textContent = `Seite ${i + 1} / ${seiten.length}`;
  }
  flaeche.addEventListener("scroll", seiteZeigen, { passive: true });

  function meldung(text, nochmalVersuchen) {
    seitenEl.innerHTML = `<div class="db-meldung"><p></p>${nochmalVersuchen ? `<button class="btn">Noch einmal versuchen</button>` : ""}</div>`;
    seitenEl.querySelector("p").textContent = text;
    if (nochmalVersuchen) seitenEl.querySelector("button").onclick = nochmalVersuchen;
  }

  // ---------- Inhalt laden ----------
  async function start() {
    let blob;
    try {
      blob = await laden();
    } catch (e) {
      if (!zu) meldung(e.message, start);
      return;
    }
    if (zu) return;
    const art = mime || blob.type || "";
    try {
      if (art === "application/pdf") await pdfZeigen(blob);
      else if (/^image\//.test(art)) await bildZeigen(blob);
      else if (/^text\//.test(art)) textZeigen(await blob.text());
      else meldung("Diese Datei kann die App nicht selbst anzeigen – oben mit " + ic("download") + " herunterladen.");
    } catch (e) {
      console.warn(e);
      if (!zu) meldung("Die Datei lässt sich nicht anzeigen" + (e?.name === "InvalidPDFException" ? " (beschädigtes PDF)" : "") + ". Oben mit " + ic("download") + " herunterladen und mit einer anderen App öffnen.");
    }
  }

  async function pdfZeigen(blob) {
    const lib = await pdfjsLaden();
    pdfDoc = await lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false }).promise;
    if (zu) return pdfDoc.destroy();
    const neu = [];
    for (let n = 1; n <= pdfDoc.numPages; n++) {
      const page = await pdfDoc.getPage(n);
      if (zu) return;
      const vp = page.getViewport({ scale: 1 });
      const s = { page, breite: vp.width, hoehe: vp.height, gezeichnet: null, aufgabe: null };
      s.el = document.createElement("div");
      s.el.className = "db-seite";
      s.el.dataset.i = n - 1;
      s.zeichnen = async (z) => {
        s.aufgabe?.cancel();
        const dpr = Math.min(window.devicePixelRatio || 1, 3);
        let scale = (s.cssB / s.breite) * dpr;
        const px = s.breite * s.hoehe * scale * scale;
        if (px > PIXEL_MAX) scale *= Math.sqrt(PIXEL_MAX / px);
        const vpz = page.getViewport({ scale });
        const c = document.createElement("canvas");
        c.width = Math.floor(vpz.width);
        c.height = Math.floor(vpz.height);
        const aufgabe = (s.aufgabe = page.render({ canvasContext: c.getContext("2d"), viewport: vpz }));
        try {
          await aufgabe.promise;
        } catch (e) {
          if (e?.name !== "RenderingCancelledException") console.warn(e);
          return;
        } finally {
          if (s.aufgabe === aufgabe) s.aufgabe = null;
        }
        if (zu) return;
        s.el.replaceChildren(c); // erst tauschen, wenn fertig – kein Flackern
        s.gezeichnet = z;
      };
      s.freigeben = () => {
        s.aufgabe?.cancel();
        const c = s.el.querySelector("canvas");
        if (c) { c.width = c.height = 0; c.remove(); }
        s.gezeichnet = null;
      };
      neu.push(s);
    }
    seiten = neu;
    seitenEl.replaceChildren(...seiten.map((s) => s.el));
    anordnen();
    breiteVorher = flaeche.clientWidth;
    if (beobachter) seiten.forEach((s) => beobachter.observe(s.el));
    else planen();
  }

  async function bildZeigen(blob) {
    const url = URL.createObjectURL(blob);
    urls.push(url);
    const img = new Image();
    img.src = url;
    img.alt = titel || "";
    await img.decode();
    if (zu) return;
    const s = { el: document.createElement("div"), breite: img.naturalWidth, hoehe: img.naturalHeight, gezeichnet: 1, zeichnen: async () => {}, freigeben: () => {} };
    s.el.className = "db-seite db-bild";
    s.el.dataset.i = 0;
    s.el.append(img);
    seiten = [s];
    seitenEl.replaceChildren(s.el);
    anordnen();
  }

  function textZeigen(text) {
    const pre = document.createElement("pre");
    pre.className = "db-text";
    pre.textContent = text;
    seitenEl.classList.add("nur-text");
    seitenEl.replaceChildren(pre);
    anordnen();
  }

  start();
  return ansicht;
}
