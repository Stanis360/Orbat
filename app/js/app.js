import { ic } from "./icons.js";
import * as store from "./store.js";
import * as sync from "./sync.js";
import { editor, vorschauSvg } from "./grundriss.js";
import * as fotos from "./fotos.js";
import * as preise from "./preise.js";
import * as dokument from "./dokument.js";
import * as ki from "./ki.js";
import { diktieren, pruefen as diktatPruefen } from "./diktat.js";
import * as aufmass from "./aufmass.js";
import * as altangebot from "./altangebot.js";
import * as konzession from "./konzession.js";
import * as werkvertrag from "./werkvertrag.js";
import * as update from "./update.js";
import * as offen from "./offen.js";
import * as einstellungen from "./einstellungen.js";
import { steckbriefKarte, steckbriefVerknuepfen, suchTeile } from "./steckbrief.js";
import * as unterschrift from "./unterschrift.js";
import { $, esc, zahl, fmt, euro, heute, datum, nachDatum, formular, dialog } from "./ui.js";

const inhalt = $("#inhalt");
const titel = $("#titel");
const zurueck = $("#zurueck");

const STATUS = { geplant: "Geplant", laufend: "Läuft", pausiert: "Pausiert", fertig: "Fertig" };
const { summen } = preise;

function massWerte(m) {
  // Silikon, Acryl, Schiene, Jolly, Sockel …: in Metern
  if (aufmass.LINEAR.test(m.bezeichnung || "") && aufmass.laengeVon(m)) return `${fmt(aufmass.laengeVon(m))} m`;
  const l = zahl(m.laenge), b = zahl(m.breite), h = zahl(m.hoehe), n = zahl(m.anzahl) || 1;
  const teile = [];
  // Fläche direkt eingetragen (z.B. aus dem Plan) statt Länge × Breite
  const f = zahl(m.flaeche);
  if (f != null && (l == null || b == null)) {
    teile.push(`${fmt(f * n)} m²`);
    if (h != null) teile.push(`${fmt(f * h * n)} m³`);
    return teile.join(" · ");
  }
  if (l != null && b != null) teile.push(`${fmt(l * b * n)} m²`);
  if (l != null && b != null && h != null) teile.push(`${fmt(l * b * h * n)} m³`);
  if (l != null && b == null && h != null) teile.push(`${fmt(l * h * n)} m²`);
  if (l != null && b == null && h == null) teile.push(`${fmt(l * n)} m`);
  return teile.join(" · ");
}

function massText(m) {
  const n = zahl(m.anzahl) || 1;
  if (zahl(m.flaeche) != null && (zahl(m.laenge) == null || zahl(m.breite) == null)) return (n > 1 ? `${fmt(n)} × ` : "") + `Fläche ${fmt(zahl(m.flaeche))} m²`;
  const d = [m.laenge, m.breite, m.hoehe].map(zahl).filter((x) => x != null).map((x) => fmt(x, 3)).join(" × ");
  return (n > 1 ? `${fmt(n)} × ` : "") + (d ? d + " m" : "");
}

// ---------- Sync-Anzeige ----------
const syncKnopf = $("#sync");
sync.beiStatus((s) => {
  let klasse = "grau", text = "Offline";
  if (s.zustand === "laeuft") { klasse = "blau"; text = "Sync …"; }
  else if (s.zustand === "ok" && !s.wartend) { klasse = "gruen"; text = "Aktuell"; }
  else if (s.wartend) { klasse = "orange"; text = `${s.wartend} warten`; }
  else if (s.zustand === "aus") { klasse = "grau"; text = "Kein Sync"; }
  if (s.fotos && s.zustand !== "laeuft") { klasse = "blau"; text = s.fotos.replace(/^Fotos (laden|hochladen) /, "Fotos "); }
  syncKnopf.className = "sync " + klasse;
  syncKnopf.querySelector("b").textContent = text;
  syncKnopf.title = s.text + (s.zuletzt ? ` – zuletzt ${s.zuletzt.toLocaleString("de-DE")}` : "");
});
syncKnopf.onclick = () => { location.hash = "#/einstellungen/sync"; };

// 🎤 oben: von überall diktieren – auf einer Baustelle gleich für diese Baustelle, Aufnahme startet sofort
$("#kopf-mikro").onclick = () => {
  const [, ort, id] = location.hash.replace(/^#\/?/, "").match(/^(b|dok|bericht)\/([^/]+)/) || [];
  diktieren(ort && store.get(id)?.typ === "baustelle" ? id : "", { sofort: true });
};


// ---------- Ansichten ----------
let aktuellerEditor = null;

function kopf(t, zurueckZu) {
  titel.textContent = t;
  zurueck.hidden = !zurueckZu;
  if (zurueckZu) zurueck.href = zurueckZu;
  document.title = t === "Baustellen" ? "Baustellen" : `${t} – Baustellen`;
}

// Was für Claude vorgemerkt ist und noch keine feste Baustelle hat (Diktate, alte Angebote, Baukonzessionen)
const AUFTRAG = { diktat: ["mic", "Diktat"], "eigenes-angebot": ["file-text", "Altes Angebot"], konzession: ["camera", "Baukonzession"] };
function auftragKarte() {
  const liste = store.liste("auftrag").sort((x, y) => (x.stand === "wartet") - (y.stand === "wartet") || (x.seit || "").localeCompare(y.seit || ""));
  if (!liste.length) return "";
  const fertig = liste.some((a) => a.stand !== "wartet");
  const wann = (a) => new Date(a.seit).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  return `<div class="karte ${fertig ? "zu-pruefen" : "vorgemerkt"}">
      <b>${fertig ? "Ausgewertet – zu prüfen" : "Wartet auf Claude"}</b>
      ${fertig ? "" : `<p class="leise klein">${esc(ki.NAECHSTER_LAUF)}</p>`}
      ${liste.map((a) => {
        const [icon, art] = AUFTRAG[a.art] || ["paperclip", a.art];
        const b = a.baustelleId && store.get(a.baustelleId);
        return `<div class="zeile vorschlag">
        <span>${ic(icon)} ${esc(art)}: ${esc(a.name || "")}<small class="leise"> · ${b ? esc(b.name) + " · " : ""}${wann(a)}${a.stand === "wartet" ? " · ⏳ wartet auf Claude" : a.stand === "fehler" ? ` · ⚠ nicht ausgewertet: ${esc(a.grund || "")}` : ""}</small></span>
        <span class="knoepfe">${a.stand === "fertig" ? `<button class="btn primaer klein-btn" data-auftrag="${a.id}">Prüfen</button>` : a.stand === "fehler" && a.art === "diktat" ? `<button class="btn klein-btn" data-auftrag-text="${a.id}">Text ändern</button>` : ""}<button class="btn klein-btn" data-auftrag-weg="${a.id}" aria-label="Verwerfen">${ic("x")}</button></span>
      </div>`;
      }).join("")}
    </div>`;
}
async function auftragPruefen(a) {
  if (!a) return;
  if (a.art === "diktat") return diktatPruefen(a); // räumt sich beim Übernehmen selbst weg
  if (a.art === "eigenes-angebot") {
    const id = await altangebot.pruefen(a);
    if (!id) return;
    await store.loeschen(a.id);
    location.hash = `#/dok/${id}/angebot`;
  } else if (a.art === "konzession") {
    const ids = await konzession.pruefen(a);
    if (!ids?.length) return;
    await store.loeschen(a.id);
    zeigen();
    konzession.ergebnis(ids);
  }
}
function auftragVerknuepfen(ziel) {
  ziel.querySelectorAll("[data-auftrag]").forEach((el) => (el.onclick = () => auftragPruefen(store.get(el.dataset.auftrag))));
  ziel.querySelectorAll("[data-auftrag-text]").forEach((el) => (el.onclick = () => {
    const a = store.get(el.dataset.auftragText);
    if (a) diktieren(a.baustelleId, { ersetzt: a.id, text: a.text });
  }));
  ziel.querySelectorAll("[data-auftrag-weg]").forEach((el) => (el.onclick = async () => {
    const a = store.get(el.dataset.auftragWeg);
    if (!a || !confirm(a.art === "diktat" ? "Dieses Diktat verwerfen? Der Text ist dann weg." : "Dieses Dokument verwerfen, ohne es zu übernehmen?")) return;
    await store.loeschen(a.id);
    zeigen();
  }));
}

function ansichtListe() {
  kopf("Baustellen");
  const filter = store.getMeta("filter", "offen");
  const suche = (sessionStorage.getItem("suche") || "").toLowerCase();
  let alle = store.liste("baustelle");
  const anzahl = { offen: 0, fertig: 0, alle: alle.length };
  alle.forEach((b) => (b.status === "fertig" ? anzahl.fertig++ : anzahl.offen++));
  // Suche: in allen Baustellen (auch fertigen) – Name, Kunde, Adresse und Steckbrief (Fliese, Charge, Fugenfarbe …)
  const treffer = new Map();
  alle = alle
    .filter((b) => suche || filter === "alle" || (filter === "fertig" ? b.status === "fertig" : b.status !== "fertig"))
    .filter((b) => {
      if (!suche) return true;
      if ([b.name, b.kunde, b.adresse].join(" ").toLowerCase().includes(suche)) return true;
      const t = suchTeile(b).find((x) => x.toLowerCase().includes(suche));
      if (t) treffer.set(b.id, t);
      return !!t;
    })
    .sort((a, b) => (a.status === "laufend" ? 0 : 1) - (b.status === "laufend" ? 0 : 1) || b.updatedAt - a.updatedAt);

  inhalt.innerHTML = `
    ${update.verfuegbar() ? `<a class="update-hinweis" href="#/einstellungen/update">${ic("refresh-cw")} Neue Version der App verfügbar – hier tippen zum Installieren</a>` : ""}
    ${suche ? "" : auftragKarte()}
    <div class="suchzeile">
      <input id="suche" type="search" placeholder="Suchen" value="${esc(sessionStorage.getItem("suche") || "")}">
    </div>
    ${suche ? `<p class="leise klein such-hinweis">Suche in allen Baustellen – auch fertigen und im Steckbrief (Fliese, Charge, Fugenfarbe …)</p>` : `<div class="filter">
      ${[["offen", "Offen"], ["fertig", "Fertig"], ["alle", "Alle"]].map(([k, l]) => `<button class="chip ${k === filter ? "aktiv" : ""}" data-filter="${k}">${l} <small>${anzahl[k]}</small></button>`).join("")}
    </div>`}
    <div class="liste">
      ${alle.map((b) => {
        const s = summen(b.id);
        return `<a class="karte baustelle" href="#/b/${b.id}">
          <div class="zeile"><b>${esc(b.name)}</b><span class="status ${b.status || "geplant"}">${STATUS[b.status] || "Geplant"}</span></div>
          ${b.kunde || b.adresse ? `<div class="leise">${esc([b.kunde, b.adresse].filter(Boolean).join(" · "))}</div>` : ""}
          ${treffer.has(b.id) ? `<div class="such-treffer">${ic("search")} ${esc(treffer.get(b.id))}</div>` : ""}
          ${(() => {
            const z = [s.std && `<span>${ic("timer")} ${fmt(s.std)} h</span>`, s.stdVk + s.matVk && `<span>${ic("euro")} ${euro(s.stdVk + s.matVk)}</span>`,
              s.zuBestellen && `<span class="warn">${ic("shopping-cart")} ${s.zuBestellen} zu bestellen</span>`,
              store.von("vorschlag", b.id).length && `<span class="neu-mail">${ic("inbox")} ${store.von("vorschlag", b.id).length} zu prüfen</span>`].filter(Boolean);
            return z.length ? `<div class="kennzahlen">${z.join("")}</div>` : "";
          })()}
        </a>`;
      }).join("") || `<div class="leer">${suche ? "Nichts gefunden." : "Noch keine Baustellen.<br>Tippe auf <b>＋</b>, um die erste anzulegen."}</div>`}
    </div>
    ${suche ? "" : `<div class="einlesen leise klein"><span>Einlesen:</span>
      <button class="chip" id="altangebote" title="Deine alten Angebote (PDF) einlesen – die Positionen kommen in die Baustelle">${ic("file-text")} Altes Angebot</button>
      <button class="chip" id="konzession" title="Foto oder PDF der Baukonzession – legt je Bauherr eine Baustelle an">${ic("camera")} Baukonzession</button></div>`}
    <button class="fab" id="neu" aria-label="Neue Baustelle">＋</button>`;
  $("#suche").addEventListener("input", (e) => {
    sessionStorage.setItem("suche", e.target.value);
    const pos = e.target.selectionStart;
    ansichtListe();
    const s = $("#suche"); s.focus(); s.setSelectionRange(pos, pos);
  });
  inhalt.querySelectorAll("[data-filter]").forEach((b) => (b.onclick = async () => { await store.setMeta("filter", b.dataset.filter); ansichtListe(); }));
  $("#neu").onclick = () => baustelleBearbeiten();
  auftragVerknuepfen(inhalt);
  const alt = $("#altangebote");
  if (alt) alt.onclick = () => altangebot.einlesen();
  const konz = $("#konzession");
  if (konz) konz.onclick = () => konzession.einlesen();
}

const baustelleFelder = (b) => [
  { n: "name", l: "Bezeichnung", pflicht: true, platzhalter: "z.B. Bad Müller" },
  { n: "kunde", l: "Kunde / Auftraggeber", liste: [...new Set(store.liste("baustelle").map((b) => b.kunde).filter(Boolean))] },
  { n: "telefon", l: "Telefon", typ: "tel", halb: true },
  { n: "email", l: "E-Mail", typ: "email", halb: true },
  { n: "status", l: "Status", typ: "select", opt: STATUS, standard: "laufend", halb: true },
  { n: "adresse", l: "Adresse" },
  { n: "kundeAdresse", l: "Wohnadresse Kunde (falls anders als die Baustelle)" },
  { n: "kundeSteuernr", l: "Steuernummer Kunde", halb: true },
  { n: "projekt", l: "Bauvorhaben", halb: true },
  { n: "beginn", l: "Beginn", typ: "date", halb: true, standard: heute() },
  { n: "ende", l: "Fertig bis", typ: "date", halb: true },
  { n: "baugenehmigung", l: "Baugenehmigung (Nr. / Datum)", halb: true, platzhalter: "z.B. Nr. 45/2026 vom 12.03.2026" },
  { n: "bauparzelle", l: "Bauparzelle / K.G.", halb: true, platzhalter: "z.B. Bp. 123, K.G. Gais" },
  { n: "notiz", l: "Notizen", typ: "textarea" },
];

async function baustelleBearbeiten(b) {
  const erg = await formular({ titel: b ? "Baustelle bearbeiten" : "Neue Baustelle", felder: baustelleFelder(b), werte: b || {}, loeschbar: !!b });
  if (!erg) return;
  if (erg.__loeschen) { await store.loeschen(b.id); location.hash = "#/"; return; }
  const neu = await store.speichern({ ...(b || { typ: "baustelle" }), ...erg });
  if (!b) location.hash = `#/b/${neu.id}`;
  else zeigen();
}

const TABS = [["info", "Info"], ["masse", "Maße"], ["stunden", "Stunden"], ["material", "Material"], ["plaene", "Pläne"], ["fotos", "Fotos"]];

function ansichtBaustelle(id, tab = "info") {
  const b = store.get(id);
  if (!b) { location.hash = "#/"; return; }
  kopf(b.name, "#/");
  inhalt.innerHTML = `
    <nav class="unter-tabs">${TABS.map(([k, l]) => `<a href="#/b/${id}/${k}" class="${k === tab ? "aktiv" : ""}">${l}</a>`).join("")}</nav>
    <div id="tab"></div>`;
  const ziel = $("#tab");
  inhalt.querySelector(".unter-tabs a.aktiv")?.scrollIntoView({ block: "nearest", inline: "center" });
  ({ info: tabInfo, masse: tabMasse, stunden: tabStunden, material: preise.tabMaterial, plaene: tabPlaene, fotos: tabFotos }[tab] || tabInfo)(b, ziel);
}

function tabInfo(b, ziel) {
  const s = summen(b.id);
  const vorschlaege = store.von("vorschlag", b.id).sort((x, y) => x.updatedAt - y.updatedAt);
  const dateien = store.von("datei", b.id).sort((x, y) => (y.datum || "").localeCompare(x.datum || "") || x.updatedAt - y.updatedAt);
  const ART = { plan: ic("ruler") + " Plan", angebot: ic("file-text") + " Angebot" };
  const zeile = (l, v) => (v ? `<div class="zeile"><span class="leise">${l}</span><span>${v}</span></div>` : "");
  const angebot = b.angebotNr && `Nr. ${esc(b.angebotNr)}${b.angebotDatum ? " vom " + datum(b.angebotDatum) : ""} · ${b.angebotAntwort === "angenommen" || b.rechnungNr ? "angenommen" : b.angebotAntwort === "abgelehnt" ? "abgelehnt" : b.angebotGesendet ? "gesendet, keine Antwort" : "noch nicht gesendet"}`;
  const rechnung = b.rechnungNr ? `Nr. ${esc(b.rechnungNr)} · ${euro(b.rechnungNetto && b.rechnungBetrag != null ? b.rechnungBetrag : dokument.betraege(b).rest)} netto · ${b.bezahlt ? "bezahlt am " + datum(b.bezahlt) : `<b class="warn">offen</b> <button class="btn klein-btn" id="bezahlt">${ic("check")} Bezahlt</button>`}`
    : b.keineRechnung && b.angebotAntwort === "angenommen" && "schon abgerechnet (vor der App)";
  const icon = (d) => (d.mime === "application/pdf" ? ic("file-text") : /^image\//.test(d.mime || "") ? ic("image") : /^text\//.test(d.mime || "") ? ic("file-pen-line") : ic("paperclip"));
  ziel.innerHTML = `
    ${vorschlaege.length ? `<div class="karte zu-pruefen">
      <b>${vorschlaege.some((v) => v.quelle === "auftrag") ? "Ausgewertet – zu prüfen" : "Aus E-Mail – zu prüfen"}</b>
      <p class="leise klein">Claude hat diese Anhänge schon ausgewertet. Antippen, prüfen, ändern und übernehmen.</p>
      ${vorschlaege.map((v) => `<div class="zeile vorschlag">
        <span>${v.art === "angebot" ? ic("file-text") + " " + (ki.DOKART[v.daten?.dokumentart] || ki.DOKART.angebot).name : ART[v.art] || v.art}: ${esc(v.dateiName || "")}<small class="leise"> · ${v.art === "plan" ? (v.daten?.raeume?.length || 0) + " Räume" : (v.daten?.positionen?.length || 0) + " Positionen"}</small></span>
        <span class="knoepfe"><button class="btn primaer klein-btn" data-pruefen="${v.id}">Prüfen</button><button class="btn klein-btn" data-verwerfen="${v.id}" aria-label="Verwerfen">${ic("x")}</button></span>
      </div>`).join("")}
    </div>` : ""}
    <div class="aktionen">
      <a class="btn primaer breit" href="#/dok/${b.id}/angebot">${ic("file-text")} Angebot · Rechnung · Aufstellung</a>
      <a class="btn" href="#/werkvertrag/${b.id}">${ic("file-pen-line")} Werkvertrag${b.wvErstellt ? ` <small class="leise">(abgelegt ${datum(b.wvErstellt)})</small>` : ""}</a>
      <button class="btn" id="bearbeiten">${ic("pencil")} Bearbeiten</button>
    </div>
    <div class="karte zahlen">
      <a href="#/bericht/${b.id}"><small>Gesamt netto</small><b>${euro(s.stdVk + s.matVk)}</b></a>
      <a href="#/b/${b.id}/stunden"><small>Stunden</small><b>${fmt(s.std)} h</b>${s.stdVk ? `<small>${euro(s.stdVk)}</small>` : ""}</a>
      <a href="#/b/${b.id}/material"><small>Material</small><b>${euro(s.matVk)}</b>${s.zuBestellen ? `<small class="warn">${s.zuBestellen} zu bestellen</small>` : s.bestellt ? `<small>${s.bestellt} bestellt</small>` : ""}</a>
    </div>
    <div class="karte info">
      <div class="zeile"><span class="leise">Status</span><span class="status ${b.status || "geplant"}">${STATUS[b.status] || "Geplant"}</span></div>
      ${zeile("Kunde", esc(b.kunde))}
      ${zeile("Telefon", b.telefon && `<a class="link" href="tel:${esc(b.telefon.replace(/\s/g, ""))}">${esc(b.telefon)}</a>`)}
      ${zeile("E-Mail", b.email && `<a class="link" href="mailto:${esc(b.email)}">${esc(b.email)}</a>`)}
      ${zeile("Adresse", b.adresse && `<a class="link" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(b.adresse)}">${esc(b.adresse)}</a>`)}
      ${zeile("Wohnadresse", esc(b.kundeAdresse))}
      ${zeile("Steuernummer", esc(b.kundeSteuernr))}
      ${zeile("Zeitraum", [b.beginn && "ab " + datum(b.beginn), b.ende && "bis " + datum(b.ende)].filter(Boolean).join(" "))}
      ${zeile("Angebot", angebot)}
      ${zeile("Rechnung", rechnung)}
      ${zeile("Baugenehmigung", esc(b.baugenehmigung))}
      ${zeile("Bauparzelle", esc(b.bauparzelle))}
      ${zeile("Bauvorhaben", esc(b.projekt))}
      ${b.notiz ? `<div class="notiz">${esc(b.notiz)}</div>` : ""}
    </div>
    ${steckbriefKarte(b)}
    ${unterschrift.unterschriftenKarte(b)}
    ${dateien.length ? `<h2>Anhänge (${dateien.length})</h2>
    <div class="karte liste-kompakt">${dateien.map((d) => `<div class="zeile datei" data-datei="${d.id}" role="button" tabindex="0">
      <span class="datei-name">${icon(d)} ${esc(d.name)}<small class="leise">${esc([{ plan: "Plan", angebot: "Beleg vom Lieferanten", altangebot: "Altes Angebot (eingelesen)", konzession: "Baukonzession", dokument: "Dokument" }[d.art], d.quelle && (d.quelle === "eingelesen" ? "eingelesen" : `aus ${d.quelle}`), d.datum && datum(d.datum), d.groesse && Math.round(d.groesse / 1024) + " KB", d.wartet && "⏳ wartet auf Claude", d.nichtAuswertbar && "⚠ nicht ausgewertet: " + d.nichtAuswertbar].filter(Boolean).join(" · "))}${sync.dateienOffline() && sync.dateienDa.has(d.id) ? ` · <span class="auf-geraet" title="Geht auch ohne Verbindung auf">${ic("smartphone")} auf dem Gerät</span>` : ""}</small></span>
      <button class="mini" data-datei-weg="${d.id}" aria-label="Löschen">${ic("trash-2")}</button>
    </div>`).join("")}</div>` : ""}
    <div class="knopfreihe"><a class="btn" href="#/bericht/${b.id}">${ic("printer")} Bericht / Leistungsnachweis</a>
      <button class="btn" id="unterschreiben" title="Regiebericht oder Abnahme am Handy vom Kunden unterschreiben lassen">${ic("signature")} Unterschreiben lassen</button></div>`;
  $("#bearbeiten").onclick = () => baustelleBearbeiten(b);
  $("#unterschreiben").onclick = () => unterschrift.unterschreiben(b, zeigen);
  steckbriefVerknuepfen(ziel, b, zeigen);
  unterschrift.unterschriftenVerknuepfen(ziel, (d) => ki.dateiOeffnen(d), zeigen);
  $("#bezahlt")?.addEventListener("click", async () => { await store.speichern({ ...store.get(b.id), bezahlt: heute() }); zeigen(); });
  ziel.querySelectorAll("[data-pruefen]").forEach((el) => (el.onclick = () => ki.vorschlagPruefen(b, store.get(el.dataset.pruefen))));
  ziel.querySelectorAll("[data-verwerfen]").forEach((el) => (el.onclick = async () => {
    if (!confirm("Diesen Vorschlag verwerfen? Der Anhang selbst bleibt erhalten.")) return;
    await store.loeschen(el.dataset.verwerfen);
    zeigen();
  }));
  ziel.querySelectorAll("[data-datei]").forEach((el) => (el.onclick = (e) => {
    if (e.target.closest("[data-datei-weg]")) return;
    ki.dateiOeffnen(store.get(el.dataset.datei));
  }));
  ziel.querySelectorAll("[data-datei-weg]").forEach((el) => (el.onclick = async () => {
    if (!confirm("Diesen Anhang löschen?")) return;
    await store.loeschen(el.dataset.dateiWeg);
    zeigen();
  }));
}

// ----- Maße -----
function tabMasse(b, ziel) {
  const masse = store.von("mass", b.id).sort((x, y) => (x.bereich || "").localeCompare(y.bereich || "", "de") || x.updatedAt - y.updatedAt);
  const gruppen = new Map();
  for (const m of masse) { const k = m.bereich || "Allgemein"; if (!gruppen.has(k)) gruppen.set(k, []); gruppen.get(k).push(m); }
  ziel.innerHTML = `
    <div class="knopfreihe oben"><button class="btn" id="ki-plan">${ic("ruler")} Plan auslesen</button>${masse.length ? `<button class="btn primaer" id="ins-angebot" title="Mengen aus den Maßen als Positionen ins Angebot / in die Aufstellung">${ic("file-text")} Ins Angebot</button>` : ""}</div>
    ${aufmass.uebersicht(b.id) ? `<div class="karte summe klein"><b>Summe:</b> ${esc(aufmass.uebersicht(b.id))}</div>` : ""}
    <p class="leise klein">Maße in Metern. Fläche (L×B) und Volumen (L×B×H) werden automatisch berechnet. Aus einem Plan (Foto oder PDF) kann Claude Boden, Wände und Umfang je Raum auslesen.</p>
    ${[...gruppen].map(([g, liste]) => `
      <h2>${esc(g)}</h2>
      <div class="liste">${liste.map((m) => `
        <button class="karte eintrag" data-id="${m.id}">
          <div class="zeile"><b>${esc(m.bezeichnung || "Maß")}</b><span class="wert">${massWerte(m)}</span></div>
          <div class="leise">${massText(m)}${m.notiz ? " · " + esc(m.notiz) : ""}</div>
        </button>`).join("")}
      </div>`).join("") || `<div class="leer">Noch keine Maße erfasst.</div>`}
    <button class="fab" id="neu" aria-label="Neues Maß">＋</button>`;
  ziel.querySelectorAll("[data-id]").forEach((el) => (el.onclick = () => massBearbeiten(b, store.get(el.dataset.id))));
  $("#neu").onclick = () => massBearbeiten(b);
  $("#ki-plan").onclick = () => ki.planAuslesen(b);
  const insAngebot = $("#ins-angebot");
  if (insAngebot) insAngebot.onclick = () => aufmass.insAngebot(b, { fertig: () => { location.hash = `#/dok/${b.id}/angebot`; } });
}

async function massBearbeiten(b, m) {
  const bereiche = [...new Set(store.von("mass", b.id).map((x) => x.bereich).filter(Boolean))];
  const erg = await formular({
    titel: m ? "Maß bearbeiten" : "Neues Maß",
    werte: m || { bereich: sessionStorage.getItem("letzterBereich") || "" },
    loeschbar: !!m,
    felder: [
      { n: "bereich", l: "Raum / Bereich", liste: [...bereiche, "Küche", "Bad", "Wohnzimmer", "Schlafzimmer", "Flur", "WC", "Keller", "Außen"], platzhalter: "z.B. Bad" },
      { n: "bezeichnung", l: "Was", platzhalter: "z.B. Boden, Wand Nord, Fenster", liste: ["Boden", "Decke", "Wand", "Fenster", "Tür", "Sockel"] },
      { n: "laenge", l: "Länge (m)", typ: "zahl", halb: true },
      { n: "breite", l: "Breite (m)", typ: "zahl", halb: true },
      { n: "hoehe", l: "Höhe (m)", typ: "zahl", halb: true },
      { n: "anzahl", l: "Anzahl", typ: "zahl", halb: true, standard: "1" },
      { n: "flaeche", l: "oder Fläche direkt (m²) – statt Länge × Breite", typ: "zahl" },
      { n: "notiz", l: "Notiz" },
    ],
  });
  if (!erg) return;
  if (erg.__loeschen) await store.loeschen(m.id);
  else {
    sessionStorage.setItem("letzterBereich", erg.bereich);
    await store.speichern({ ...(m || { typ: "mass", baustelleId: b.id }), ...erg });
  }
  zeigen();
}

// ----- Stunden -----
function tabStunden(b, ziel) {
  const liste = store.von("stunden", b.id).sort(nachDatum);
  const proPerson = new Map();
  for (const s of liste) proPerson.set(s.person || "–", (proPerson.get(s.person || "–") || 0) + (zahl(s.stunden) || 0));
  const gesamt = [...proPerson.values()].reduce((a, c) => a + c, 0);
  const betrag = liste.reduce((a, x) => a + (preise.stdVk(x) || 0), 0);
  ziel.innerHTML = `
    <div class="karte summe">
      <div class="zeile"><b>Gesamt</b><b>${fmt(gesamt)} h${betrag ? ` · ${euro(betrag)}` : ""}</b></div>
      ${proPerson.size > 1 ? [...proPerson].map(([p, h]) => `<div class="zeile leise"><span>${esc(p)}</span><span>${fmt(h)} h</span></div>`).join("") : ""}
    </div>
    <div class="liste">${liste.map((s) => `
      <button class="karte eintrag" data-id="${s.id}">
        <div class="zeile"><b>${datum(s.datum)}${unterschrift.regieUnterschrieben(b.id, s.datum) ? ` <small class="unterschrieben" title="Im unterschriebenen Regiebericht">${ic("signature")} unterschrieben</small>` : ""}</b><span class="wert">${fmt(zahl(s.stunden))} h</span></div>
        <div class="zeile leise"><span>${esc([s.person, s.satz, s.von && s.bis ? `${s.von}–${s.bis}` : "", s.taetigkeit].filter(Boolean).join(" · "))}</span><span>${preise.stdVk(s) != null ? euro(preise.stdVk(s)) : ""}</span></div>
      </button>`).join("") || `<div class="leer">Noch keine Stunden eingetragen.</div>`}
    </div>
    <button class="fab" id="neu" aria-label="Stunden eintragen">＋</button>`;
  ziel.querySelectorAll("[data-id]").forEach((el) => (el.onclick = () => stundenBearbeiten(b, store.get(el.dataset.id))));
  $("#neu").onclick = () => stundenBearbeiten(b);
}

function minuten(t) { const m = /^(\d{1,2}):(\d{2})/.exec(t || ""); return m ? +m[1] * 60 + +m[2] : null; }

async function stundenBearbeiten(b, s) {
  const personen = [...new Set([store.getMeta("name", ""), ...store.liste("stunden").map((x) => x.person)].filter(Boolean))];
  const saetze = preise.saetze();
  const satzOpt = [...saetze.map((x) => [x.id, `${x.name} – ${euro(zahl(x.preis))}/h`]), ["", "– ohne Stundensatz –"]];
  // Gelöschter Satz bei altem Eintrag: trotzdem anzeigen
  if (s?.satzId && !store.get(s.satzId)) satzOpt.unshift([s.satzId, `${s.satz} – ${euro(zahl(s.stundenpreis))}/h`]);
  const preisVon = (form) => (s && form.satzId.value === (s.satzId || "") ? zahl(s.stundenpreis) : zahl(store.get(form.satzId.value)?.preis));
  const info = (form) => {
    const h = zahl(form.stunden.value), p = preisVon(form);
    form.info.textContent = h != null && p != null ? `${fmt(h)} h × ${euro(p)} = ${euro(h * p)}` : saetze.length ? "" : "Tipp: Stundensätze in der Preisliste anlegen";
  };
  const erg = await formular({
    titel: s ? "Stunden bearbeiten" : "Stunden eintragen",
    werte: s ? { ...s, satzId: s.satzId || "" } : { datum: heute(), person: store.getMeta("name", ""), satzId: preise.satzVorschlag(b.id) },
    loeschbar: !!s,
    fuss: true,
    beiStart: info,
    felder: [
      { n: "datum", l: "Datum", typ: "date", pflicht: true, halb: true },
      { n: "person", l: "Wer", liste: personen, halb: true },
      { n: "von", l: "Von", typ: "time", halb: true },
      { n: "bis", l: "Bis", typ: "time", halb: true },
      { n: "pause", l: "Pause (Min.)", typ: "zahl", halb: true },
      { n: "stunden", l: "Stunden", typ: "zahl", pflicht: true, halb: true, platzhalter: "z.B. 7,5" },
      { n: "satzId", l: "Stundensatz", typ: "select", opt: satzOpt },
      { n: "taetigkeit", l: "Tätigkeit", liste: [...new Set(store.liste("stunden").map((x) => x.taetigkeit).filter(Boolean))].slice(0, 30) },
    ],
    beiEingabe(form, feld) {
      info(form);
      if (!["von", "bis", "pause"].includes(feld)) return;
      const v = minuten(form.von.value), bis = minuten(form.bis.value);
      if (v == null || bis == null) return;
      let d = bis - v - (zahl(form.pause.value) || 0);
      if (d < 0) d += 24 * 60;
      form.stunden.value = fmt(Math.round((d / 60) * 100) / 100);
      info(form);
    },
  });
  if (!erg) return;
  if (erg.__loeschen) await store.loeschen(s.id);
  else {
    // Preis zum Zeitpunkt des Eintrags merken (spätere Preisänderungen ändern alte Einträge nicht)
    const satz = store.get(erg.satzId);
    const gleich = s && (s.satzId || "") === erg.satzId;
    await store.speichern({
      ...(s || { typ: "stunden", baustelleId: b.id }), ...erg, stunden: String(zahl(erg.stunden) ?? ""),
      satz: gleich ? s.satz || "" : satz?.name || "",
      stundenpreis: gleich ? s.stundenpreis || "" : satz?.preis || "",
    });
  }
  zeigen();
}

// ----- Fotos -----
const nachAufnahme = (a, c) => (c.datum || "").localeCompare(a.datum || "") || (c.zeit || "").localeCompare(a.zeit || "") || c.updatedAt - a.updatedAt;

function tabFotos(b, ziel) {
  const liste = store.von("foto", b.id).sort(nachAufnahme);
  const tage = new Map();
  for (const f of liste) { if (!tage.has(f.datum)) tage.set(f.datum, []); tage.get(f.datum).push(f); }
  ziel.innerHTML = `
    <div class="knopfreihe oben">
      <label class="btn primaer">${ic("camera")} Kamera<input type="file" accept="image/*" capture="environment" data-hinzu hidden></label>
      <label class="btn">${ic("image")} Galerie<input type="file" accept="image/*" multiple data-hinzu hidden></label>
    </div>
    <p class="leise klein" id="foto-status" hidden></p>
    ${[...tage].map(([d, fs]) => `
      <h2>${datum(d)}</h2>
      <div class="fotos">${fs.map((f) => `
        <button class="foto" data-foto="${f.id}" aria-label="Foto öffnen">
          <img src="${f.thumb}" alt="" loading="lazy">${f.notiz ? `<span>${esc(f.notiz)}</span>` : ""}
        </button>`).join("")}
      </div>`).join("") || `<div class="leer">Noch keine Fotos.<br>Die Fotos werden verkleinert gespeichert (ca. 300 KB pro Foto).</div>`}`;
  ziel.querySelectorAll("[data-hinzu]").forEach((input) => (input.onchange = async () => {
    const dateien = [...input.files];
    const st = $("#foto-status");
    st.hidden = false;
    let n = 0;
    for (const d of dateien) {
      st.textContent = `Speichere Foto ${++n} von ${dateien.length} …`;
      try { await fotos.hinzufuegen(d, b.id); } catch (e) { alert(`Foto „${d.name}“ konnte nicht gelesen werden.`); }
    }
    zeigen();
  }));
  ziel.querySelectorAll("[data-foto]").forEach((el) => (el.onclick = () => {
    const alle = store.von("foto", b.id).sort(nachAufnahme);
    offenerBetrachter = fotos.betrachter(alle, alle.findIndex((f) => f.id === el.dataset.foto), {
      name: b.name,
      beiNotiz: (f, notiz) => store.speichern({ ...f, notiz }),
      beiLoeschen: (f) => store.loeschen(f.id),
      beiSchliessen: () => { offenerBetrachter = null; zeigen(); },
    });
  }));
}

function tabPlaene(b, ziel) {
  const plaene = store.von("plan", b.id).sort((x, y) => (x.name || "").localeCompare(y.name || "", "de"));
  ziel.innerHTML = `
    <div class="plaene">${plaene.map((p) => `
      <div class="karte plan">
        <a href="#/plan/${p.id}" class="plan-bild" data-vorschau="${p.id}"></a>
        <div class="zeile"><a href="#/plan/${p.id}"><b>${esc(p.name || "Grundriss")}</b></a><button class="mini" data-umbenennen="${p.id}" aria-label="Umbenennen">${ic("pencil")}</button></div>
      </div>`).join("")}
    </div>
    ${plaene.length ? "" : `<div class="leer">Noch kein Grundriss.<br>Zeichne eine grobe Skizze mit Wänden, Fenstern und Türen – die Längen werden automatisch angezeigt.</div>`}
    <button class="fab" id="neu" aria-label="Neuer Grundriss">＋</button>`;
  ziel.querySelectorAll("[data-vorschau]").forEach((el) => el.append(vorschauSvg(store.get(el.dataset.vorschau).elemente)));
  ziel.querySelectorAll("[data-umbenennen]").forEach((el) => (el.onclick = async () => {
    const p = store.get(el.dataset.umbenennen);
    const erg = await formular({ titel: "Grundriss", felder: [{ n: "name", l: "Name", pflicht: true }], werte: p, loeschbar: true });
    if (!erg) return;
    if (erg.__loeschen) await store.loeschen(p.id); else await store.speichern({ ...p, name: erg.name });
    zeigen();
  }));
  $("#neu").onclick = async () => {
    const erg = await formular({ titel: "Neuer Grundriss", felder: [{ n: "name", l: "Name", pflicht: true, liste: ["Erdgeschoss", "Obergeschoss", "Keller", "Dachgeschoss", "Bad", "Küche"] }], werte: { name: plaene.length ? "" : "Erdgeschoss" } });
    if (!erg) return;
    const p = await store.speichern({ typ: "plan", baustelleId: b.id, name: erg.name, elemente: [] });
    location.hash = `#/plan/${p.id}`;
  };
}

function ansichtPlan(id) {
  const p = store.get(id);
  if (!p) { location.hash = "#/"; return; }
  const b = store.get(p.baustelleId);
  kopf(`${p.name}${b ? " – " + b.name : ""}`, `#/b/${p.baustelleId}/plaene`);
  document.body.classList.add("vollbild");
  inhalt.innerHTML = `<div id="ed"></div>`;
  aktuellerEditor = editor($("#ed"), p.elemente, {
    name: `${b?.name || ""} – ${p.name}`,
    beiSpeichern: (els) => store.speichern({ ...store.get(id), elemente: els }),
  });
}

// ----- Bericht (zum Drucken / als PDF speichern) -----
function ansichtBericht(id) {
  const b = store.get(id);
  if (!b) { location.hash = "#/"; return; }
  kopf("Bericht", `#/b/${id}`);
  const std = store.von("stunden", id).sort((x, y) => (x.datum || "").localeCompare(y.datum || ""));
  const mat = store.von("material", id).sort((x, y) => (x.datum || "").localeCompare(y.datum || ""));
  const masse = store.von("mass", id).sort((x, y) => (x.bereich || "").localeCompare(y.bereich || "", "de"));
  const plaene = store.von("plan", id);
  const fotoListe = store.von("foto", id).sort((a, c) => (a.datum || "").localeCompare(c.datum || "") || (a.zeit || "").localeCompare(c.zeit || ""));
  const mitFotos = store.getMeta("berichtFotos", true);
  const mitPreisen = store.getMeta("berichtPreise", true);
  const s = summen(id);
  const netto = s.stdVk + s.matVk;
  const betrag = (v) => (v == null ? "" : euro(v));
  inhalt.innerHTML = `
    <div class="knopfreihe nicht-drucken"><button class="btn primaer" onclick="print()">${ic("printer")} Drucken / als PDF speichern</button>
      <button class="btn" id="bericht-unterschreiben">${ic("signature")} Unterschreiben lassen</button>
      <label class="btn"><input type="checkbox" id="mit-preisen" ${mitPreisen ? "checked" : ""}> Preise</label>
      ${fotoListe.length ? `<label class="btn"><input type="checkbox" id="mit-fotos" ${mitFotos ? "checked" : ""}> Fotos (${fotoListe.length})</label>` : ""}</div>
    <article class="bericht">
      <h1>${esc(b.name)}</h1>
      <p>${[b.kunde, b.adresse, b.telefon].some(Boolean) ? esc([b.kunde, b.adresse, b.telefon].filter(Boolean).join(" · ")) + "<br>" : ""}
      Status: ${STATUS[b.status] || ""}${b.beginn ? " · Beginn " + datum(b.beginn) : ""} · Stand ${new Date().toLocaleDateString("de-DE")}</p>
      ${b.notiz ? `<p class="notiz">${esc(b.notiz)}</p>` : ""}
      <h3>Arbeitszeit (${fmt(s.std)} h)</h3>
      ${std.length ? `<table><tr><th>Datum</th><th>Wer</th><th>Tätigkeit</th><th class="r">Std.</th>${mitPreisen ? `<th class="r">€/h</th><th class="r">Betrag</th>` : ""}</tr>
        ${std.map((r) => `<tr><td>${datum(r.datum)}${r.von && r.bis ? `<br><small>${r.von}–${r.bis}</small>` : ""}</td><td>${esc(r.person)}${r.satz ? `<br><small>${esc(r.satz)}</small>` : ""}</td><td>${esc(r.taetigkeit)}</td><td class="r">${fmt(zahl(r.stunden))}</td>${mitPreisen ? `<td class="r">${betrag(zahl(r.stundenpreis))}</td><td class="r">${betrag(preise.stdVk(r))}</td>` : ""}</tr>`).join("")}
        <tr class="summe"><td colspan="3">Summe</td><td class="r">${fmt(s.std)}</td>${mitPreisen ? `<td></td><td class="r">${euro(s.stdVk)}</td>` : ""}</tr></table>` : "<p>–</p>"}
      <h3>Material</h3>
      ${mat.length ? `<table><tr><th>Datum</th><th>Material</th><th class="r">Menge</th>${mitPreisen ? `<th class="r">€/Einh.</th><th class="r">Betrag</th>` : ""}</tr>
        ${mat.map((r) => `<tr><td>${datum(r.datum)}</td><td>${esc(r.bezeichnung)}${r.status && r.status !== "vorhanden" ? ` <small>(${preise.MSTATUS[r.status].toLowerCase()})</small>` : ""}</td><td class="r">${fmt(zahl(r.menge))} ${esc(r.einheit)}</td>${mitPreisen ? `<td class="r">${betrag(zahl(r.vk))}</td><td class="r">${betrag(preise.matVk(r))}</td>` : ""}</tr>`).join("")}
        ${mitPreisen ? `<tr class="summe"><td colspan="4">Summe</td><td class="r">${euro(s.matVk)}</td></tr>` : ""}</table>` : "<p>–</p>"}
      ${mitPreisen && netto ? `<table class="endsumme">
        <tr><td>Arbeitszeit</td><td class="r">${euro(s.stdVk)}</td></tr>
        <tr><td>Material</td><td class="r">${euro(s.matVk)}</td></tr>
        <tr class="summe gross"><td>Summe netto</td><td class="r">${euro(netto)}</td></tr>
      </table>` : ""}
      <h3>Maße</h3>
      ${masse.length ? `<table><tr><th>Bereich</th><th>Was</th><th>Maße</th><th class="r">Ergebnis</th></tr>
        ${masse.map((m) => `<tr><td>${esc(m.bereich)}</td><td>${esc(m.bezeichnung)}${m.notiz ? ` <small>(${esc(m.notiz)})</small>` : ""}</td><td>${massText(m)}</td><td class="r">${massWerte(m)}</td></tr>`).join("")}</table>` : "<p>–</p>"}
      ${plaene.map((p) => `<h3>Grundriss: ${esc(p.name)}</h3><div class="bericht-plan" data-plan="${p.id}"></div>`).join("")}
      ${fotoListe.length && mitFotos ? `<h3>Fotos</h3><div class="bericht-fotos">${fotoListe.map((f) => `
        <figure><img data-gross="${f.id}" src="${f.thumb}" alt=""><figcaption>${datum(f.datum)}${f.zeit ? " " + f.zeit : ""}${f.notiz ? " – " + esc(f.notiz) : ""}</figcaption></figure>`).join("")}</div>` : ""}
    </article>`;
  $("#bericht-unterschreiben").onclick = () => unterschrift.unterschreiben(b, () => (location.hash = `#/b/${id}`));
  $("#mit-preisen").addEventListener("change", async (e) => { await store.setMeta("berichtPreise", e.target.checked); zeigen(); });
  $("#mit-fotos")?.addEventListener("change", async (e) => { await store.setMeta("berichtFotos", e.target.checked); zeigen(); });
  inhalt.querySelectorAll("[data-gross]").forEach(async (img) => { const u = await fotos.grossUrl(img.dataset.gross); if (u) img.src = u; });
  inhalt.querySelectorAll("[data-plan]").forEach((el) => {
    el.append(vorschauSvg(store.get(el.dataset.plan).elemente, { beschriftet: true, breite: 680 }));
  });
}

// ----- Einstellungen -----
// ---------- Hauptnavigation ----------
const NAV = { "": "start", b: "start", plan: "start", bericht: "start", dok: "start", werkvertrag: "start", offen: "offen", bestellen: "bestellen", preise: "preise", einstellungen: "einstellungen" };
function navAktualisieren(teil) {
  const aktiv = NAV[teil] || "start";
  const zahlen = {
    offen: offen.zaehler(),
    bestellen: store.liste("material", (m) => m.status === "zu_bestellen" && store.get(m.baustelleId)).length,
    einstellungen: update.verfuegbar() ? 1 : 0,
  };
  for (const a of document.querySelectorAll("#hauptnav a")) {
    const k = a.dataset.nav;
    a.classList.toggle("aktiv", k === aktiv);
    if (k === aktiv) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    const z = a.querySelector(".nav-zahl");
    if (z) { z.hidden = !zahlen[k]; if (!z.classList.contains("punkt")) z.textContent = zahlen[k] > 99 ? "99+" : zahlen[k]; }
  }
}

// ---------- Routing ----------
let offenerBetrachter = null;
function zeigen() {
  if (offenerBetrachter) { const b = offenerBetrachter; offenerBetrachter = null; b.schliessen(true); }
  if (aktuellerEditor) { aktuellerEditor.schliessen(); aktuellerEditor = null; }
  document.body.classList.remove("vollbild");
  const teile = location.hash.replace(/^#\/?/, "").split("/");
  if (teile[0] === "b" && teile[1]) ansichtBaustelle(teile[1], teile[2]);
  else if (teile[0] === "plan" && teile[1]) ansichtPlan(teile[1]);
  else if (teile[0] === "bericht" && teile[1]) ansichtBericht(teile[1]);
  else if (teile[0] === "einstellungen") einstellungen.ansicht(kopf, inhalt, teile[1]);
  else if (teile[0] === "offen") offen.ansicht(kopf, inhalt);
  else if (teile[0] === "preise") preise.ansichtPreisliste(kopf, inhalt, teile[1] || "material");
  else if (teile[0] === "dok" && teile[1]) dokument.ansicht(kopf, inhalt, teile[1], teile[2]);
  else if (teile[0] === "werkvertrag" && teile[1]) werkvertrag.ansicht(kopf, inhalt, teile[1]);
  else if (teile[0] === "bestellen") preise.ansichtBestellen(kopf, inhalt);
  else ansichtListe();
  navAktualisieren(teile[0]);
}

let altHash = location.hash;
window.addEventListener("hashchange", () => {
  const nurTab = altHash.split("/").slice(0, 3).join("/") === location.hash.split("/").slice(0, 3).join("/");
  altHash = location.hash;
  zeigen();
  if (!nurTab) window.scrollTo(0, 0);
});

// Änderungen von anderen Geräten anzeigen (nicht mitten im Zeichnen oder in einem Formular)
let neuZeichnenAusstehend = false;
store.beiAenderung((quelle) => {
  if (quelle !== "sync") return;
  const tippt = document.activeElement?.matches?.("#inhalt input, #inhalt textarea, #inhalt select");
  if (aktuellerEditor || offenerBetrachter || dialog.open || tippt) { neuZeichnenAusstehend = true; return; }
  zeigen();
});
const nachholen = () => { if (neuZeichnenAusstehend && !aktuellerEditor && !dialog.open) { neuZeichnenAusstehend = false; setTimeout(zeigen, 0); } };
dialog.addEventListener("close", nachholen);

// ---------- Start ----------
(async () => {
  try {
    await store.init();
  } catch (e) {
    inhalt.innerHTML = `<div class="leer">Der Gerätespeicher ist nicht verfügbar (privater Modus?).<br><small>${esc(e.message)}</small></div>`;
    return;
  }
  preise.init({ zeigen, angebotEinlesen: ki.angebotEinlesen });
  ki.init({ zeigen });
  zeigen();
  sync.starten();
  // Gibt es eine neue Version? Dann auf der Startseite einen Hinweis zeigen
  update.status().then((s) => { if (s?.verfuegbar) { if (/^#?\/?$/.test(location.hash)) zeigen(); else navAktualisieren(location.hash.split("/")[1] || ""); } });
  if ("serviceWorker" in navigator && window.isSecureContext) {
    const hatteVersion = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register("sw.js").catch(() => {});
    // Neue Version ist komplett auf dem Gerät → neu laden, sobald gerade nichts offen ist (sonst beim nächsten Seitenwechsel)
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!hatteVersion) return; // erste Einrichtung – läuft schon die neueste
      const frei = !aktuellerEditor && !offenerBetrachter && !dialog.open && !document.querySelector(".dok-betrachter")
        && !document.activeElement?.matches?.("input, textarea, select");
      if (frei) location.reload();
      else window.addEventListener("hashchange", () => location.reload(), { once: true });
    });
  }
})();
