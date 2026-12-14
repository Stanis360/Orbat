// Belege vom Lieferanten (Angebote, Lieferscheine, Rechnungen) bei der Baustelle:
// auflisten und öffnen – am PC rechts neben der Seite (zum Vergleichen mit dem
// eigenen Angebot), am Handy wie gewohnt im neuen Tab bzw. als Download.
import * as store from "./store.js";
import * as sync from "./sync.js";
import { esc, datum } from "./ui.js";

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

const icon = (d) => (/^image\//.test(d.mime || "") ? "🖼" : "📄");

// Karte mit allen Belegen der Baustelle (wird nicht mitgedruckt)
export function belegeKarte(b, hinweis = "") {
  const liste = belege(b);
  if (!liste.length) return "";
  return `<div class="karte belege nicht-drucken">
    <b>📎 Belege vom Lieferanten</b>${hinweis ? ` <small class="leise">${esc(hinweis)}</small>` : ""}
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
let panel = null, panelUrl = null;
const breit = () => matchMedia("(min-width: 1200px)").matches;
const offline = (e) => e.message === "Failed to fetch" || e.name === "AbortError";

async function laden(d) {
  const res = await sync.roh("/api/datei/" + d.id, {}, 60000);
  if (!res.ok) throw new Error(res.status === 404 ? "Die Datei ist auf dem Server nicht (mehr) vorhanden." : "Fehler " + res.status);
  return res.blob();
}

// Anhang (vom Server) öffnen: am PC rechts daneben, sonst im neuen Tab bzw. als Download
export async function dateiOeffnen(d, { neuerTab = false } = {}) {
  if (!d) return;
  const anzeigbar = /^image\/(jpeg|png|webp|gif)/.test(d.mime || "") || /^text\/plain/.test(d.mime || "") || d.mime === "application/pdf";
  if (anzeigbar && !neuerTab && breit()) return panelZeigen(d);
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
    alert(offline(e) ? "Die Datei liegt auf dem Server zu Hause – der ist gerade nicht erreichbar." : e.message);
  }
}

function markieren() {
  document.querySelectorAll("[data-beleg]").forEach((el) => el.classList.toggle("aktiv", panel?.dataset.id === el.dataset.beleg));
}

async function panelZeigen(d) {
  if (!panel) {
    panel = document.createElement("aside");
    panel.className = "beleg-panel nicht-drucken";
    document.body.append(panel);
  }
  const titel = d.art === "angebot" ? belegTitel(d).titel : d.name;
  panel.dataset.id = d.id;
  panel.dataset.baustelle = d.baustelleId || "";
  panel.style.top = (document.querySelector(".kopf")?.offsetHeight || 0) + "px";
  panel.innerHTML = `<div class="beleg-kopf"><b title="${esc(d.name)}">${icon(d)} ${esc(titel)}</b>
      <button type="button" class="btn klein-btn" data-neu-tab title="In einem eigenen Tab öffnen">↗ Eigener Tab</button>
      <button type="button" class="mini" data-zu aria-label="Schließen" title="Schließen">✕</button></div>
    <div class="beleg-inhalt"><p class="leise">Wird geladen …</p></div>`;
  document.body.classList.add("mit-beleg");
  markieren();
  panel.querySelector("[data-zu]").onclick = panelZu;
  panel.querySelector("[data-neu-tab]").onclick = () => dateiOeffnen(d, { neuerTab: true });
  try {
    const blob = await laden(d);
    if (!panel || panel.dataset.id !== d.id) return; // inzwischen ein anderer Beleg gewählt
    if (panelUrl) URL.revokeObjectURL(panelUrl);
    panelUrl = URL.createObjectURL(blob);
    panel.querySelector(".beleg-inhalt").innerHTML = /^image\//.test(d.mime || "")
      ? `<img src="${panelUrl}" alt="${esc(d.name)}">`
      : `<iframe src="${panelUrl}" title="${esc(d.name)}"></iframe>`;
  } catch (e) {
    if (panel?.dataset.id === d.id) panel.querySelector(".beleg-inhalt").innerHTML = `<p class="warnbox">${esc(offline(e) ? "Die Datei liegt auf dem Server zu Hause – der ist gerade nicht erreichbar." : e.message)}</p>`;
  }
}

export function panelZu() {
  panel?.remove();
  panel = null;
  if (panelUrl) URL.revokeObjectURL(panelUrl);
  panelUrl = null;
  document.body.classList.remove("mit-beleg");
  markieren();
}
// Andere Baustelle geöffnet → Beleg zu
window.addEventListener("hashchange", () => {
  if (panel && !(panel.dataset.baustelle && location.hash.includes(panel.dataset.baustelle))) panelZu();
});
