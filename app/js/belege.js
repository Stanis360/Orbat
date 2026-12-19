import { ic } from "./icons.js";
// Belege vom Lieferanten (Angebote, Lieferscheine, Rechnungen) bei der Baustelle:
// auflisten und öffnen – am PC rechts neben der Seite (zum Vergleichen mit dem
// eigenen Angebot), am Handy wie gewohnt im neuen Tab bzw. als Download.
import * as store from "./store.js";
import * as sync from "./sync.js";
import { esc, datum } from "./ui.js";
import { anzeigen } from "./anzeige.js";

// Art des Belegs → Name und Status, der beim Einlesen vorgewählt wird
export const DOKART = {
  angebot: { name: "Angebot", status: "zu_bestellen" },
  auftragsbestaetigung: { name: "Auftragsbestätigung", status: "bestellt" },
  lieferschein: { name: "Lieferschein", status: "vorhanden" },
  rechnung: { name: "Rechnung", status: "vorhanden" },
  sonstiges: { name: "Dokument", status: "zu_bestellen" },
};
// Für wen gelten die Preise im Angebot? (Lieferanten schicken oft eins mit Listen- und eins mit Nettopreisen)
export const PREISART = {
  netto: { name: "Mein Einkauf (netto)", kurz: "Netto" },
  listenpreis: { name: "Für den Kunden: Listenpreis", kurz: "Listenpreis" },
  rabattpreis: { name: "Für den Kunden: Rabattpreis", kurz: "Rabattpreis" },
};

// Angaben zum Beleg: am Anhang selbst oder (noch nicht geprüft) im Vorschlag aus dem E-Mail-Eingang
function angaben(d) {
  const v = store.von("vorschlag", d.baustelleId).find((x) => x.dateiId === d.id)?.daten || {};
  return {
    lieferant: d.lieferant || v.lieferant || "",
    dokumentart: d.dokumentart || v.dokumentart || "",
    preisart: d.preisart || v.preisart || "",
    nummer: d.nummer || v.angebotsnummer || "",
    belegDatum: d.belegDatum || v.datum || "",
  };
}

export const belege = (b) => store.von("datei", b.id).filter((d) => d.art === "angebot")
  .sort((x, y) => (y.datum || "").localeCompare(x.datum || "") || y.updatedAt - x.updatedAt);

export function belegTitel(d) {
  const a = angaben(d);
  const art = DOKART[a.dokumentart] || DOKART.angebot;
  const titel = a.lieferant ? `${a.lieferant} – ${art.name}${a.nummer ? " " + a.nummer : ""}` : d.name;
  const preis = (!a.dokumentart || a.dokumentart === "angebot" || a.dokumentart === "sonstiges") && PREISART[a.preisart]?.kurz;
  // Dateiname nur bei Anhängen aus der E-Mail (beim Einlesen bekommt die Datei schon einen sprechenden Namen)
  return { titel, unter: [preis, a.belegDatum ? "vom " + a.belegDatum : d.datum && datum(d.datum), a.lieferant && d.quelle === "E-Mail" && d.name].filter(Boolean).join(" · ") };
}

const icon = (d) => (/^image\//.test(d.mime || "") ? ic("image") : ic("file-text"));

// Karte mit allen Belegen der Baustelle (wird nicht mitgedruckt)
export function belegeKarte(b, hinweis = "") {
  const liste = belege(b);
  if (!liste.length) return "";
  return `<div class="karte belege nicht-drucken">
    <b>Belege vom Lieferanten</b>${hinweis ? ` <small class="leise">${esc(hinweis)}</small>` : ""}
    <div class="beleg-liste">${liste.map((d) => {
      const t = belegTitel(d);
      return `<button type="button" class="beleg ${panel?.dataset.id === d.id ? "aktiv" : ""}" data-beleg="${d.id}">${icon(d)} <span>${esc(t.titel)}${t.unter ? `<small>${esc(t.unter)}</small>` : ""}</span></button>`;
    }).join("")}</div>
  </div>`;
}
export function belegeVerknuepfen(ziel) {
  ziel.querySelectorAll("[data-beleg]").forEach((el) => (el.onclick = () => dateiOeffnen(store.get(el.dataset.beleg))));
}

// ---------- Datei öffnen ----------
// Am PC (ab 900 px Breite) rechts neben der Seite. Die Belege einer Baustelle lassen sich dort oben
// umschalten (z.B. Innerhofer Listenpreis ↔ Netto); jedes Dokument bleibt dabei an seiner Stelle stehen.
let panel = null;
const rahmen = new Map(); // Datei-id → { el, url, fehler }
const breit = () => matchMedia("(min-width: 900px)").matches;
const offline = (e) => e.message === "Failed to fetch" || e.name === "AbortError";

// Erst die Kopie auf dem Gerät (unterwegs ohne Verbindung), sonst vom Server – und dann gleich mitnehmen
async function laden(d) {
  const lokal = await store.dateiHolen(d.id);
  if (lokal) return lokal;
  const res = await sync.roh("/api/datei/" + d.id, {}, 60000);
  if (!res.ok) throw new Error(res.status === 404 ? "Die Datei ist auf dem Server nicht (mehr) vorhanden." : "Fehler " + res.status);
  const blob = await res.blob();
  if (sync.dateienOffline()) store.dateiSpeichern(d.id, blob).then(() => sync.dateienDa.add(d.id)).catch(() => {});
  return blob;
}
const nichtErreichbar = "Die Datei liegt auf dem Server zu Hause – der ist gerade nicht erreichbar.";

// Anhang (vom Server) öffnen: am PC rechts daneben, sonst im neuen Tab bzw. als Download
export async function dateiOeffnen(d, { neuerTab = false } = {}) {
  if (!d) return;
  const anzeigbar = /^image\/(jpeg|png|webp|gif)/.test(d.mime || "") || /^text\/plain/.test(d.mime || "") || d.mime === "application/pdf";
  if (anzeigbar && !neuerTab) return breit() ? panelZeigen(d) : handyAnsicht(d);
  // Am Handy PDFs mit richtigem Namen speichern (die Handy-Browser laden sie ohnehin herunter);
  // sonst im neuen Tab anzeigen. Das Fenster muss sofort beim Tippen geöffnet werden.
  const speichern = !anzeigbar || (d.mime === "application/pdf" && matchMedia("(pointer: coarse)").matches);
  const fenster = speichern ? null : window.open("", "_blank");
  try {
    const url = URL.createObjectURL(await laden(d));
    if (fenster) fenster.location = url;
    else { const a = document.createElement("a"); a.href = url; a.download = d.name || "datei"; a.click(); }
    setTimeout(() => URL.revokeObjectURL(url), 5 * 60 * 1000);
  } catch (e) {
    fenster?.close();
    alert(offline(e) ? nichtErreichbar : e.message);
  }
}

// Am Handy: in der App ansehen (mit Zoomen), oben teilen oder herunterladen
function handyAnsicht(d) {
  anzeigen({
    titel: d.art === "angebot" ? belegTitel(d).titel : d.name,
    mime: (d.mime || "").split(";")[0],
    laden: async () => {
      try {
        return await laden(d);
      } catch (e) {
        throw new Error(offline(e) ? nichtErreichbar + " Die Belege und Pläne der offenen Baustellen kommen beim Abgleich zu Hause automatisch aufs Handy." : e.message);
      }
    },
    speichern: () => dateiOeffnen(d, { neuerTab: true }),
    teilen: navigator.canShare ? () => teilen(d) : null,
  });
}
async function teilen(d) {
  try {
    const blob = await laden(d);
    const datei = new File([blob], d.name || "datei", { type: blob.type || d.mime });
    if (navigator.canShare?.({ files: [datei] })) await navigator.share({ files: [datei], title: d.name });
    else dateiOeffnen(d, { neuerTab: true });
  } catch (e) {
    if (e.name !== "AbortError") alert(offline(e) ? nichtErreichbar : "Teilen hat nicht geklappt: " + e.message);
  }
}

function markieren() {
  document.querySelectorAll("[data-beleg]").forEach((el) => el.classList.toggle("aktiv", panel?.dataset.id === el.dataset.beleg));
}

// Umschalter oben im Fenster: „Listenpreis · Rabattpreis · Netto · Lieferschein …“ (mit Lieferant, wenn es mehrere gibt)
const REIHE = { listenpreis: 0, rabattpreis: 1, netto: 2 };
function umschalter(d) {
  const b = d.art === "angebot" && store.get(d.baustelleId);
  if (!b) return [];
  const liste = belege(b).map((x) => {
    const a = angaben(x);
    const angebot = !a.dokumentart || a.dokumentart === "angebot" || a.dokumentart === "sonstiges";
    const name = angebot && PREISART[a.preisart] ? PREISART[a.preisart].kurz : (DOKART[a.dokumentart] || DOKART.angebot).name;
    return { d: x, a, name, rang: angebot ? REIHE[a.preisart] ?? 3 : 4 };
  });
  const mehrere = new Set(liste.map((x) => x.a.lieferant)).size > 1;
  for (const x of liste) {
    if (liste.some((y) => y !== x && y.name === x.name && y.a.lieferant === x.a.lieferant) && x.a.nummer) x.name += " " + x.a.nummer;
    if (mehrere) x.name = `${(x.a.lieferant || "?").split(/\s+/)[0]}: ${x.name}`;
  }
  return liste.sort((x, y) => (x.a.lieferant || "").localeCompare(y.a.lieferant || "", "de") || x.rang - y.rang);
}

async function panelZeigen(d) {
  if (!panel) {
    panel = document.createElement("aside");
    panel.className = "beleg-panel nicht-drucken";
    panel.innerHTML = `<div class="beleg-kopf"><b></b>
        <button type="button" class="btn klein-btn" data-neu-tab title="In einem eigenen Tab öffnen">↗ Eigener Tab</button>
        <button type="button" class="mini" data-zu aria-label="Schließen" title="Schließen">${ic("x")}</button></div>
      <div class="beleg-umschalter"></div>
      <div class="beleg-inhalt"></div>`;
    document.body.append(panel);
    panel.querySelector("[data-zu]").onclick = panelZu;
  }
  panel.dataset.id = d.id;
  panel.dataset.baustelle = d.baustelleId || "";
  panel.style.top = (document.querySelector(".kopf")?.offsetHeight || 0) + "px";
  const kopf = panel.querySelector(".beleg-kopf b");
  kopf.textContent = `${icon(d)} ${d.art === "angebot" ? belegTitel(d).titel : d.name}`;
  kopf.title = d.name;
  panel.querySelector("[data-neu-tab]").onclick = () => dateiOeffnen(d, { neuerTab: true });
  const liste = umschalter(d);
  const um = panel.querySelector(".beleg-umschalter");
  um.hidden = liste.length < 2;
  um.innerHTML = liste.map((x) => `<button type="button" class="chip ${x.d.id === d.id ? "aktiv" : ""}" data-zeige="${x.d.id}" title="${esc(belegTitel(x.d).titel)}">${esc(x.name)}</button>`).join("");
  um.querySelectorAll("[data-zeige]").forEach((el) => (el.onclick = () => panelZeigen(store.get(el.dataset.zeige))));
  if (!document.body.classList.contains("mit-beleg")) {
    document.body.classList.add("mit-beleg");
    window.dispatchEvent(new Event("resize")); // Angebot an die schmalere Breite anpassen
  }
  markieren();

  // Jedes Dokument hat seinen eigenen Rahmen: beim Umschalten bleibt es an der Stelle, wo man gerade war
  if (rahmen.get(d.id)?.fehler) { rahmen.get(d.id).el.remove(); rahmen.delete(d.id); }
  for (const [id, r] of rahmen) r.el.hidden = id !== d.id;
  if (rahmen.has(d.id)) return;
  for (const [id, r] of rahmen) if (rahmen.size >= 8) { r.el.remove(); if (r.url) URL.revokeObjectURL(r.url); rahmen.delete(id); }
  const el = document.createElement("div");
  el.className = "beleg-rahmen";
  el.innerHTML = `<p class="leise">Wird geladen …</p>`;
  panel.querySelector(".beleg-inhalt").append(el);
  const r = { el, url: null, fehler: false };
  rahmen.set(d.id, r);
  try {
    const blob = await laden(d);
    if (rahmen.get(d.id) !== r) return; // Fenster inzwischen zu
    r.url = URL.createObjectURL(blob);
    el.innerHTML = /^image\//.test(d.mime || "")
      ? `<img src="${r.url}" alt="${esc(d.name)}">`
      : `<iframe src="${r.url}${d.mime === "application/pdf" ? "#view=FitH" : ""}" title="${esc(d.name)}"></iframe>`;
  } catch (e) {
    r.fehler = true;
    el.innerHTML = `<p class="warnbox">${esc(offline(e) ? nichtErreichbar : e.message)}</p>`;
  }
}

export function panelZu() {
  if (!panel) return;
  panel.remove();
  panel = null;
  for (const r of rahmen.values()) if (r.url) URL.revokeObjectURL(r.url);
  rahmen.clear();
  document.body.classList.remove("mit-beleg");
  window.dispatchEvent(new Event("resize"));
  markieren();
}
// Andere Baustelle geöffnet → Beleg zu
window.addEventListener("hashchange", () => {
  if (panel && !(panel.dataset.baustelle && location.hash.includes(panel.dataset.baustelle))) panelZu();
});
