import { ic } from "./icons.js";
// Angebot / Rechnung zum Drucken (bzw. als PDF speichern)
// Firmendaten liegen in einem eigenen Datensatz (id "firma"), damit sie auf alle Geräte synchronisiert werden.
import * as store from "./store.js";
import * as preise from "./preise.js";
import * as sync from "./sync.js";
import { mailDialog } from "./senden.js";
import { belegeKarte, belegeVerknuepfen } from "./belege.js";
import { kontrolleKarte, kontrolleVerknuepfen } from "./kontrolle.js";
import { insAngebot } from "./aufmass.js";
import * as altangebot from "./altangebot.js";
import * as konzession from "./konzession.js";
import { $, esc, zahl, fmt, datum, heute, formular } from "./ui.js";

export const ARTEN = { angebot: "Angebot", rechnung: "Rechnung", aufstellung: "Aufstellung" };
// Die Aufstellung ist die Anlage zur Rechnung: gleiche Nummer, gleiches Datum
const schluesselVon = (art) => (art === "aufstellung" ? "rechnung" : art);
const STANDARD_SATZ = "Ausgeführte Arbeiten laut beiliegender Aufstellung – Baustelle {adresse}";
const FIRMA_ID = "firma";
// Letzte Meldung der PDF-Ablage – bleibt stehen, auch wenn die Seite neu aufgebaut wird
let pdfMeldung = null;

export const firma = () => store.get(FIRMA_ID) || {};
export async function firmaSpeichern(daten) {
  return store.speichern({ ...(store.get(FIRMA_ID) || { id: FIRMA_ID, typ: "firma" }), ...daten });
}

// MwSt.-Auswahl pro Baustelle: leer = Standard aus den Firmendaten
export function mwstOptionen(aktuell) {
  const std = zahl(firma().mwst) ?? zahl(store.getMeta("mwst", "")) ?? 20;
  const opt = [["", `Standard (${fmt(std)} %)`], ["0", "0 % (z.B. Firmen)"], ["4", "4 %"], ["5", "5 %"], ["10", "10 %"], ["22", "22 %"]];
  if (aktuell && !opt.some(([k]) => zahl(k) === zahl(aktuell))) opt.push([aktuell, `${aktuell} %`]);
  return opt.map(([k, l]) => [k !== "" && zahl(k) === zahl(aktuell) ? aktuell : k, l]);
}

// Zahlen wie in der Vorlage: 1.234,56 (ohne €-Zeichen)
const z2 = (n) => (n ?? 0).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nr = (art) => zahl(firma()[`nr_${art}`]) || 1;

// ---------- Positionen aus der Baustelle ----------
export function positionen(b, { stundenZusammen }) {
  // Reihenfolge wie in der Vorlage: erst Material und Leistungen, dann Arbeitsstunden
  const pos = store.von("material", b.id)
    .sort((x, y) => (x.datum || "").localeCompare(y.datum || "") || x.updatedAt - y.updatedAt)
    .map((m) => ({ key: "m:" + m.id, art: preise.artVon(m), code: (m.artikelId && store.get(m.artikelId)?.artnr) || "", text: m.bezeichnung, me: m.einheit || "", menge: zahl(m.menge) || 0, preis: zahl(m.vk) }));
  const stunden = store.von("stunden", b.id).sort((x, y) => (x.datum || "").localeCompare(y.datum || ""));
  if (stundenZusammen) {
    // Nach Stundensatz und Preis zusammenfassen
    const gruppen = new Map();
    for (const s of stunden) {
      const k = `${s.satz || ""}|${zahl(s.stundenpreis) ?? ""}`;
      if (!gruppen.has(k)) gruppen.set(k, { key: "g:" + k, art: "arbeit", text: `Arbeitsstunden${s.satz ? " " + s.satz : ""}`, me: "h", menge: 0, preis: zahl(s.stundenpreis) });
      gruppen.get(k).menge += zahl(s.stunden) || 0;
    }
    pos.push(...gruppen.values());
  } else {
    for (const s of stunden) pos.push({ key: "s:" + s.id, art: "arbeit", text: `Arbeitsstunden${s.taetigkeit ? " " + s.taetigkeit : s.satz ? " " + s.satz : ""}`, me: "h", menge: zahl(s.stunden) || 0, preis: zahl(s.stundenpreis) });
  }
  return pos;
}

// Beträge wie auf dem Dokument: Summen je Block (Material / Arbeit), Nachlass in % je Block.
// Ohne MwSt.: Die Rechnung macht SuperBill (SDI), die App rechnet nur netto.
// Positionen ohne Kundenpreis (z.B. Verbrauchsmaterial wie Silikon-Tuben) kommen nicht aufs Dokument.
const r2 = (n) => Math.round(n * 100) / 100;
// teil = true: nur der Teil fürs Akonto (b.teil.pos: je Position die abgerechnete Menge, "0" = nicht dabei)
export const teilAktiv = (b) => !!b.teil?.an;
export const akontoNr = (b) => b.teil?.nr || (b.akontos || []).length + 1;
// Schon mit früheren Akontos abgerechnet (je Position)
export function bisherAbgerechnet(b, p) {
  const nr = akontoNr(b);
  return (b.akontos || []).filter((a) => a.nr !== nr).reduce((s, a) => s + (zahl(a.pos?.[p.key]) || 0), 0);
}
// Vorschlag: was noch offen ist; von Hand eingetragen gilt das
export function teilMenge(b, p) {
  const v = b.teil?.pos?.[p.key];
  const offen = Math.max(0, Math.round((p.menge - bisherAbgerechnet(b, p)) * 1000) / 1000);
  return v == null || v === "" ? offen : zahl(v) ?? offen;
}
// Akonto als Pauschalbetrag (statt nach Positionen): eine Zeile mit Text und Betrag
export const teilPauschal = (b) => b.teil?.art === "pauschal";
export const pauschalText = (b) => b.teil?.text || `Akonto Nr. ${akontoNr(b)} laut Baufortschritt`;
export function betraege(b, { teil = false } = {}) {
  const satz = preise.mwst(b);
  const pauschal = teil && teilPauschal(b);
  let allePos = pauschal ? [] : positionen(b, { stundenZusammen: store.getMeta("stundenZusammen", false) });
  if (pauschal && zahl(b.teil.betrag) > 0) allePos = [{ key: "pauschal", art: "arbeit", text: pauschalText(b), me: "pausch", menge: 1, preis: zahl(b.teil.betrag) }];
  else if (teil) allePos = allePos.map((p) => ({ ...p, voll: p.menge, menge: teilMenge(b, p) })).filter((p) => p.menge > 0);
  const pos = allePos.filter((p) => p.preis != null);
  const nachlass = pauschal ? { material: 0, arbeit: 0 } : { material: zahl(b.nachlassMaterial) || 0, arbeit: zahl(b.nachlassArbeit) || 0 };
  const summe = {}, rabatt = {};
  for (const k of Object.keys(preise.ARTEN)) {
    summe[k] = r2(pos.filter((p) => p.art === k).reduce((a, p) => a + p.menge * p.preis, 0));
    rabatt[k] = r2((summe[k] * nachlass[k]) / 100);
  }
  const waren = r2(Object.values(summe).reduce((a, x) => a + x, 0));
  const rabatte = r2(Object.values(rabatt).reduce((a, x) => a + x, 0));
  const netto = r2(waren - rabatte);
  // Schluss-Aufstellung/-Rechnung: schon abgerechnete Akontos abziehen
  const akontos = teil || b.akontoAbziehen === false ? [] : (b.akontos || []);
  const rest = r2(netto - akontos.reduce((a, x) => a + (zahl(x.betrag) || 0), 0));
  return { satz, allePos, pos, nachlass, summe, rabatt, waren, rabatte, netto, akontos, rest, steuer: 0, brutto: netto };
}

// Satz für die Rechnung in SuperBill, mit Platzhaltern aus den Firmendaten
// Ist für die Baustelle ein eigener Satz gespeichert, wird der genommen.
export function satzFuerRechnung(f, b, nummer, datumText, einleitung, nurVorlage = false) {
  const werte = {
    adresse: b.adresse || b.name, zielort: b.adresse || b.name, baustelle: b.name, kunde: b.kunde || "", nummer, datum: datumText, einleitung: einleitung || "",
    baugenehmigung: b.baugenehmigung || "", bauparzelle: b.bauparzelle || "",
  };
  const vorlage = (!nurVorlage && b.satzRechnung) || f.satzVorlage || STANDARD_SATZ;
  return vorlage.replace(/\{(\w+)\}/g, (m, k) => (k in werte ? werte[k] : m)).replace(/\s+/g, " ").trim();
}

// Am Handy das Dokument (A4-Breite) verkleinert zeigen, damit nichts abgeschnitten ist
const DOK_BREITE = 760;
function dokEinpassen() {
  const r = document.querySelector(".dok-rahmen");
  if (!r) return;
  r.style.zoom = "";
  const platz = r.clientWidth;
  r.classList.toggle("schmal", platz < DOK_BREITE);
  if (platz < DOK_BREITE) r.style.zoom = String(platz / DOK_BREITE);
}
window.addEventListener("resize", dokEinpassen);

// Seitenumbruch für Druck und PDF: Der Summenblock soll nie allein auf der letzten Seite stehen.
// Knapp zu lang → Abstände enger (.eng), damit alles auf eine Seite passt. Sonst beginnt die letzte
// Seite mit „Arbeit“ oder nimmt wenigstens die letzten Zeilen mit (.umbruch).
// Gemessen wird an einer unsichtbaren Kopie in Druckgröße (A4 mit 15 mm Rand); die Klassen
// stehen im Dokument und gelten so auch für das PDF vom Server.
const SEITE_HOEHE = ((297 - 30) / 25.4) * 96 - 20; // etwas Reserve, falls der Text am PC anders umbricht
const MIN_ZEILEN = 5;
function seitenAnpassen() {
  const dok = document.querySelector(".dok-rahmen .dok");
  if (!dok) return;
  const mess = document.createElement("div");
  mess.className = "dok-messen";
  const kopie = dok.cloneNode(true);
  mess.append(kopie);
  document.body.append(mess);
  try {
    const hoehe = () => kopie.getBoundingClientRect().height;
    if (hoehe() <= SEITE_HOEHE) return;
    kopie.classList.add("eng");
    if (hoehe() <= SEITE_HOEHE) { dok.classList.add("eng"); return; }
    kopie.classList.remove("eng");
    dok.classList.add("mehrseitig");

    const oben = kopie.getBoundingClientRect().top;
    const zeilen = [...kopie.querySelectorAll(".dok-pos tbody tr")].map((tr) => {
      const r = tr.getBoundingClientRect();
      return { von: r.top - oben, bis: r.bottom - oben, block: tr.classList.contains("dok-block") };
    });
    if (!zeilen.length) return;
    const n = zeilen.length;
    const kopfzeile = kopie.querySelector(".dok-pos thead").getBoundingClientRect().height;
    const fuss = hoehe() - zeilen[n - 1].bis;
    // Ende von Zeile j (bzw. der Summe), wenn die Seite mit Zeile i beginnt
    const ende = (i, bis) => (i === 0 ? bis : kopfzeile + bis - zeilen[i].von);
    // So würde der Browser umbrechen: erste Zeile jeder Seite
    const seiten = [0];
    zeilen.forEach((z, j) => { const i = seiten[seiten.length - 1]; if (j > i && ende(i, z.bis) > SEITE_HOEHE) seiten.push(j); });
    if (ende(seiten[seiten.length - 1], zeilen[n - 1].bis + fuss) > SEITE_HOEHE) seiten.push(n); // Summe allein
    if (seiten.length < 2) return;
    const letzte = seiten[seiten.length - 1], davor = seiten[seiten.length - 2];

    let umbruch = null;
    const block = zeilen.findLastIndex((z) => z.block);
    if (block > davor && block < letzte
      && ende(block, zeilen[n - 1].bis + fuss) <= SEITE_HOEHE
      && ende(davor, zeilen[block - 1].bis) >= SEITE_HOEHE / 2) umbruch = block;
    else if (n - letzte < MIN_ZEILEN) {
      umbruch = Math.max(davor + 1, n - MIN_ZEILEN);
      if (umbruch - 1 > davor && zeilen[umbruch - 1].block) umbruch--; // Überschrift nicht allein zurücklassen
    }
    if (umbruch != null && umbruch < n) dok.querySelectorAll(".dok-pos tbody tr")[umbruch].classList.add("umbruch");
  } finally {
    mess.remove();
  }
}

// ---------- Ansicht ----------
export function ansicht(kopf, inhalt, id, art = "angebot") {
  const b = store.get(id);
  if (!b) { location.hash = "#/"; return; }
  if (!ARTEN[art]) art = "angebot";
  kopf(ARTEN[art], `#/b/${id}`);
  const f = firma();
  // Überall ohne MwSt. (Rechnung macht SuperBill); Angebot zusätzlich ohne Bankbereich
  const istAngebot = art === "angebot";
  const ohneUst = true;
  const ustTd = "", leerTd = "", spalten = 6;
  const zusammen = store.getMeta("stundenZusammen", false);
  const teilAn = art === "aufstellung" && teilAktiv(b);
  const pauschal = teilAn && teilPauschal(b);
  const aufteilen = store.getMeta("aufteilen", true) && !pauschal;
  const aNr = akontoNr(b);
  const { allePos, pos, nachlass, summe, rabatt, waren, rabatte, netto, akontos, rest } = betraege(b, { teil: teilAn });
  const voll = art === "aufstellung" ? betraege(b) : null;
  const alleVoll = voll ? voll.pos : [];
  const schonAk = r2((b.akontos || []).filter((a) => a.nr !== aNr).reduce((x, a) => x + (zahl(a.betrag) || 0), 0));
  const zahlFeld = (n) => (n == null ? "" : String(n).replace(".", ","));
  const nachlassZeile = (k) => (rabatt[k] ? `<tr class="dok-nachlass"><td colspan="5">abzgl. ${fmt(nachlass[k])} % Nachlass auf ${preise.ARTEN[k]}</td><td class="r">-${z2(rabatt[k])}</td>${leerTd}</tr>` : "");
  const sk = schluesselVon(art);
  const nummer = b[`${sk}Nr`] || String(nr(sk));
  const dokDatum = b[`${sk}Datum`] || heute();
  const text = b[`${sk}Text`] ?? b.angebotText ?? "";
  const datumText = new Date(dokDatum + "T12:00").toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
  const istAufstellung = art === "aufstellung";
  // Platzhalter in der Satz-Vorlage, für die auf der Baustelle noch nichts eingetragen ist
  const vorlageTxt = b.satzRechnung || f.satzVorlage || STANDARD_SATZ;
  const fehlt = [["baugenehmigung", "Baugenehmigung"], ["bauparzelle", "Bauparzelle"], ["kunde", "Kunde"]]
    .filter(([k]) => vorlageTxt.includes(`{${k}}`) && !b[k]).map(([, l]) => l);
  const ohnePreis = allePos.filter((p) => p.preis == null);
  const firmaFehlt = !f.name;
  const kundeFehlt = !b.kunde;

  const akontoKarte = !istAufstellung ? "" : `<details class="karte akonto-karte" id="akonto-karte" ${teilAn || store.getMeta("akontoOffen", false) ? "open" : ""}>
        <summary><b>Akonto / Teil-Aufstellung</b>
          <small class="leise">${esc(teilAn ? `Akonto Nr. ${aNr}: ${pauschal ? "pauschal" : `${pos.length} von ${alleVoll.length} Positionen`} · ${z2(netto)} €` : (b.akontos || []).length ? `${b.akontos.length} Akonto${b.akontos.length > 1 ? "s" : ""} – ${akontos.length ? "werden unten abgezogen" : "nicht abgezogen"}` : "nur einen Teil abrechnen")}</small></summary>
        <label class="feld check"><input type="checkbox" id="teil-an" ${teilAn ? "checked" : ""}><span>Nur einen Teil abrechnen (<b>Akonto Nr. ${aNr}</b>)</span></label>
        ${teilAn ? `<div class="filter teil-art"><label class="chip ${pauschal ? "" : "aktiv"}"><input type="radio" name="teil-art" value="positionen" ${pauschal ? "" : "checked"} hidden>Nach Positionen</label>
          <label class="chip ${pauschal ? "aktiv" : ""}"><input type="radio" name="teil-art" value="pauschal" ${pauschal ? "checked" : ""} hidden>Pauschalbetrag</label></div>` : ""}
        ${pauschal ? `<p class="leise klein">Gesamt laut Aufstellung ${z2(voll.netto)} €${schonAk ? ` · schon abgerechnet ${z2(schonAk)} € · offen ${z2(r2(voll.netto - schonAk))} €` : ""}</p>
          <div class="felder">
            <label class="feld halb"><span>Betrag netto €</span><input id="teil-betrag" inputmode="decimal" value="${esc(zahlFeld(b.teil.betrag))}" placeholder="z.B. 5000"></label>
            <label class="feld halb"><span>oder % vom Gesamtbetrag</span><input id="teil-prozent" inputmode="decimal" value="${esc(zahlFeld(b.teil.prozent))}" placeholder="z.B. 30"></label>
            <label class="feld"><span>Text auf der Aufstellung</span><input id="teil-text" value="${esc(pauschalText(b))}"></label>
          </div>
          <p class="leise klein">Kommt als eine Zeile aufs Dokument – mit Drucken, PDF oder Senden wird das Akonto mit dem Betrag festgehalten.</p>
          ${(b.akontos || []).some((a) => a.nr === aNr) ? `<div class="knopfreihe"><button type="button" class="btn klein-btn" id="teil-naechstes">＋ Nächstes Akonto (Nr. ${(b.akontos || []).length + 1})</button></div>` : ""}`
        : teilAn ? `<p class="leise klein">Abhaken, was diesmal drauf soll; bei Bedarf die Menge kürzen (z.B. erst die Hälfte verlegt). Kommt so aufs Dokument – mit Drucken, PDF oder Senden wird das Akonto mit dem Betrag festgehalten.</p>
          <div class="teil-liste">${alleVoll.map((p) => { const m = teilMenge(b, p); return `<div class="teil-zeile">
            <input type="checkbox" data-teil-an="${esc(p.key)}" ${m > 0 ? "checked" : ""} aria-label="drauf">
            <span class="teil-text">${esc(p.text)}<small class="leise"> · gesamt ${fmt(p.menge)} ${esc(p.me)}${bisherAbgerechnet(b, p) ? `, schon abgerechnet ${fmt(bisherAbgerechnet(b, p))}` : ""}</small></span>
            <input class="teil-menge" data-teil-menge="${esc(p.key)}" inputmode="decimal" value="${m > 0 ? esc(String(m).replace(".", ",")) : ""}" placeholder="0" aria-label="Menge"> <span class="leise klein">${esc(p.me)}</span>
          </div>`; }).join("")}</div>
          <div class="knopfreihe"><button type="button" class="btn klein-btn" id="teil-alle">Alles Offene</button><button type="button" class="btn klein-btn" id="teil-keine">Keine</button>
          ${(b.akontos || []).some((a) => a.nr === aNr) ? `<button type="button" class="btn klein-btn" id="teil-naechstes">＋ Nächstes Akonto (Nr. ${(b.akontos || []).length + 1})</button>` : ""}</div>` : ""}
        ${(b.akontos || []).length ? `<div class="akonto-liste"><b class="klein">Bisher abgerechnet</b>
          ${b.akontos.map((a) => `<div class="zeile klein"><span>Akonto ${a.nr}${a.pauschal ? " (pauschal)" : ""} · ${esc(new Date(a.datum + "T12:00").toLocaleDateString("de-DE"))}</span><span>${z2(zahl(a.betrag) || 0)} € <button type="button" class="mini" data-akonto-weg="${a.nr}" title="Akonto löschen">${ic("x")}</button></span></div>`).join("")}
          ${teilAn ? "" : `<label class="feld check"><input type="checkbox" id="akonto-abziehen" ${b.akontoAbziehen === false ? "" : "checked"}><span>In dieser (Schluss-)Aufstellung abziehen</span></label>`}</div>` : ""}
      </details>`;
  const zeile = (p) => `<tr><td>${esc(p.text)}</td><td>${esc(p.me)}</td><td class="r">${z2(p.menge)}</td><td class="r">${z2(p.preis)}</td><td></td><td class="r">${z2(p.menge * p.preis)}</td>${ustTd}</tr>`;
  inhalt.innerHTML = `
    <div class="nicht-drucken dok-steuerung">
      <div class="filter">${Object.entries(ARTEN).map(([k, l]) => `<a class="chip ${k === art ? "aktiv" : ""}" href="#/dok/${id}/${k}">${l}</a>`).join("")}</div>
      <div class="dok-aktionen">
        <button class="btn primaer" id="drucken">${ic("printer")} Drucken</button>
        <button class="btn" id="pdf-ablegen" title="Nur als PDF in der Baustelle ablegen, ohne zu drucken">${ic("folder")} PDF ablegen</button>
        <button class="btn" id="mail-senden" title="Als PDF per E-Mail an den Kunden senden">${ic("mail")} Senden</button>
      </div>
      ${istAngebot && !store.von("material", id).length ? `<button class="btn breit dok-masse" id="alt-rein" title="Ein altes Angebot (PDF) zu dieser Baustelle einlesen – die Positionen kommen hier herein">${ic("file-text")} Altes Angebot (PDF) einlesen</button>` : ""}
      ${!b.kundeSteuernr ? `<button class="btn breit dok-masse" id="konzession-rein" title="Foto oder PDF der Baukonzession – Name, Steuernummer, Wohnadresse, Baugenehmigung und Bauparzelle werden eingetragen">${ic("camera")} Baukonzession einlesen – Kundendaten eintragen</button>` : ""}
      ${store.von("mass", id).length ? `<button class="btn breit dok-masse" id="masse-rein" title="Mengen aus den Maßen der Baustelle als Positionen übernehmen">${ic("ruler")} Mengen aus den Maßen übernehmen</button>` : ""}
      <p class="leise klein" id="pdf-meldung">${pdfMeldung && pdfMeldung.id === id && pdfMeldung.art === art && Date.now() - pdfMeldung.zeit < 3 * 60000 ? esc(pdfMeldung.text) : "Beim Drucken wird automatisch ein PDF in der Baustelle abgelegt."}</p>
      ${firmaFehlt ? `<p class="warnbox">Deine Firmendaten fehlen noch (Name, Adresse, Steuernummer, Bank). <a class="link" href="#/einstellungen/firma">Jetzt eintragen</a></p>` : ""}
      ${kundeFehlt ? `<p class="warnbox">Beim Empfänger fehlt der Name des Kunden. <a class="link" href="#" id="kunde-fehlt">Jetzt eintragen</a></p>` : ""}
      ${ohnePreis.length ? `<p class="hinweisbox klein">Nicht drin, weil ohne Kundenpreis: ${ohnePreis.map((p) => esc(p.text)).join(", ")}.</p>` : ""}
      ${belegeKarte(b, "zum Kontrollieren – am PC rechts daneben, oben umschaltbar (Liste ↔ Netto). Kommt nicht aufs Dokument.")}
      ${kontrolleKarte(b)}
      <details class="karte dok-optionen" id="dok-optionen" ${store.getMeta("dokOptionen", false) ? "open" : ""}>
        <summary><b>Nummer, Datum, Einleitung, Nachlass</b>
          <small class="leise">${esc([istAufstellung ? "" : "Nr. " + nummer, datumText, nachlass.material || nachlass.arbeit ? `Nachlass ${[nachlass.material && fmt(nachlass.material) + " % Material", nachlass.arbeit && fmt(nachlass.arbeit) + " % Arbeit"].filter(Boolean).join(", ")}` : "", text ? "" : "ohne Einleitung"].filter(Boolean).join(" · "))}</small>
        </summary>
        <form class="form" id="dok-form">
        <div class="felder">
          <label class="feld halb"><span>${istAufstellung ? "Rechnungs-Nr. (nur für den SuperBill-Satz)" : "Nummer"}</span><input name="nr" value="${esc(nummer)}"></label>
          <label class="feld halb"><span>Datum</span><input name="datum" type="date" value="${esc(dokDatum)}"></label>
          <label class="feld"><span>Einleitung (erste Zeile, z.B. „Liefern und verlegen der Wand- und Bodenfliesen für das Bad“)</span><input name="text" value="${esc(text)}"></label>
          <label class="feld halb"><span>Nachlass Material %</span><input name="nachlassMaterial" inputmode="decimal" value="${esc(b.nachlassMaterial || "")}" placeholder="0"></label>
          <label class="feld halb"><span>Nachlass Arbeit %</span><input name="nachlassArbeit" inputmode="decimal" value="${esc(b.nachlassArbeit || "")}" placeholder="0"></label>
          <label class="feld check halb"><input type="checkbox" name="zusammen" ${zusammen ? "checked" : ""}><span>Stunden zusammenfassen</span></label>
          <label class="feld check"><input type="checkbox" name="aufteilen" ${aufteilen ? "checked" : ""}><span>In Material und Arbeit aufteilen (mit Zwischensummen)</span></label>
        </div>
        </form>
        <div class="knopfreihe"><button class="btn klein-btn" type="button" id="kunde">${ic("pencil")} Kundendaten &amp; Baustelle</button><button class="btn klein-btn" type="button" id="konzession-einlesen" title="Foto oder PDF der Baukonzession – Kundendaten werden automatisch eingetragen">${ic("camera")} Baukonzession einlesen</button></div>
      </details>
      ${akontoKarte}
      ${art !== "angebot" ? `<div class="karte superbill">
        <b>Für SuperBill</b> <small class="leise">– Text und Beträge für die elektronische Rechnung</small>
        ${fehlt.length ? `<p class="warnbox klein">Für den Satz fehlt noch: ${fehlt.join(", ")}. <a class="link" href="#" id="sb-daten">Jetzt eintragen</a></p>` : ""}
        <div class="sb-zeile"><textarea class="sb-text" id="sb-satz" rows="3">${esc(satzFuerRechnung(f, b, nummer, datumText, text))}</textarea><button class="btn klein-btn" data-kopie="sb-satz">Kopieren</button></div>
        ${b.satzRechnung ? `<p class="leise klein">Eigener Satz für diese Baustelle. <a class="link" href="#" id="sb-vorlage">Wieder die Vorlage einsetzen</a></p>` : ""}
        <div class="sb-betraege">
          <span>${teilAn ? `Akonto ${aNr} netto` : akontos.length ? "Restbetrag netto" : "Netto"} <b id="sb-netto">${z2(teilAn ? netto : rest)}</b> <button class="btn klein-btn" data-kopie="sb-netto">Kopieren</button></span>
        </div>
        <small class="leise">Änderungen hier gelten nur für diese Baustelle. Die Vorlage für alle änderst du unter Mehr → Firmendaten.</small>
      </div>` : ""}
    </div>

    <div class="dok-rahmen">
    <article class="dok">
      <header class="dok-firma">
        <b>${esc(f.name || "Deine Firma")}</b>
        ${(f.adresse || "").split("\n").filter(Boolean).map((z) => `<div>${esc(z)}</div>`).join("")}
        ${f.steuernr ? `<div>Steuernummer ${esc(f.steuernr)}</div>` : ""}
        ${f.ustid ? `<div>USt.-ID ${esc(f.ustid)}</div>` : ""}
        ${f.kontakt ? `<div>${esc(f.kontakt)}</div>` : ""}
      </header>

      <div class="dok-raster dokkopf">
        <div class="dok-titel">${teilAn ? `Akonto-Aufstellung Nr. ${aNr}` : ARTEN[art]}</div>
        <div class="zelle" ${istAufstellung ? 'style="grid-column: span 2"' : ""}><small>Datum</small><b>${datumText}</b></div>
        ${istAufstellung ? "" : `<div class="zelle"><small>Nummer</small><b>${esc(nummer)}</b></div>`}
      </div>
      <div class="dok-raster zwei">
        <div class="zelle hoch"><small>Adresse</small><b>${esc(b.adresse || "")}&nbsp;</b></div>
        <div class="zelle hoch"><small>Empfänger</small><b>${esc(b.kunde || "")}&nbsp;</b></div>
      </div>
      ${ohneUst ? "" : `      <div class="dok-raster vier">
        <div class="zelle"><small>Kundennr.</small><b>${esc(b.kundennr || "")}&nbsp;</b></div>
        <div class="zelle"><small>Währung</small><b>EUR</b></div>
        <div class="zelle"><small>USt.-ID</small><b>${esc(b.kundeUstId || "")}&nbsp;</b></div>
        <div class="zelle"><small>Steuernummer</small><b>${esc(b.kundeSteuernr || "")}&nbsp;</b></div>
      </div>`}

      <table class="dok-pos">
        <thead><tr><th>Beschreibung</th><th>ME</th><th class="r">Menge</th><th class="r">Einzelpreis</th><th class="r">Rabatt</th><th class="r">Betrag</th>${ohneUst ? "" : `<th class="r">USt.</th>`}</tr></thead>
        <tbody>
          ${text ? `<tr><td>${esc(text)}</td><td></td><td class="r">0,00</td><td class="r">0,00</td><td></td><td class="r">0,00</td>${ustTd}</tr>` : ""}
          ${aufteilen ? Object.entries(preise.ARTEN).map(([k, titel]) => {
            const teil = pos.filter((p) => p.art === k);
            if (!teil.length) return "";
            return `<tr class="dok-block"><td colspan="${spalten}">${titel}</td></tr>
              ${teil.map(zeile).join("")}
              <tr class="dok-zwischen"><td colspan="5">Zwischensumme ${titel}</td><td class="r">${z2(summe[k])}</td>${leerTd}</tr>
              ${rabatt[k] ? `${nachlassZeile(k)}<tr class="dok-zwischen"><td colspan="5">Summe ${titel}</td><td class="r">${z2(summe[k] - rabatt[k])}</td>${leerTd}</tr>` : ""}`;
          }).join("") : pos.map(zeile).join("") + (rabatte ? `
            <tr class="dok-zwischen"><td colspan="5">Zwischensumme</td><td class="r">${z2(waren)}</td>${leerTd}</tr>
            ${Object.keys(preise.ARTEN).map(nachlassZeile).join("")}
            <tr class="dok-zwischen"><td colspan="5">Summe nach Nachlass</td><td class="r">${z2(netto)}</td>${leerTd}</tr>` : "")}
        </tbody>
      </table>

      ${istAngebot ? `<footer class="dok-fuss">
        <table class="dok-summe">
          ${rabatte ? `<tr><td>Summe Positionen</td><td class="r">${z2(waren)}</td></tr><tr><td>abzgl. Nachlass</td><td class="r">-${z2(rabatte)}</td></tr>` : ""}
          <tr class="gesamt"><td>Angebotssumme</td><td class="r">${z2(netto)} €</td></tr>
        </table>
        ${f.fusstext ? `<p class="dok-fusstext">${esc(f.fusstext)}</p>` : ""}
      </footer>` : `<footer class="dok-fuss">
        ${istAufstellung ? "" : `<div class="dok-raster bank">
          <div class="zelle hoch"><small>Zahlungsart</small><b>${esc(f.zahlungsart || "Überweisung")}</b></div>
          <div class="zelle"><small>Referenzbank</small><b>${esc(f.bank || "")}&nbsp;</b></div>
          <div class="zelle"><small>Bankeinzug von</small><b>&nbsp;</b></div>
          <div class="zelle"><small>IBAN - SWIFT</small><b>${esc([f.iban, f.bic].filter(Boolean).join(" - "))}&nbsp;</b></div>
          <div class="zelle"><small>IBAN - SWIFT</small><b>&nbsp;</b></div>
        </div>`}
        <div class="dok-details">
          <div class="dok-details-titel">Betrag Details</div>
          <div class="dok-raster sechs">
            <div class="zelle"><small>Waren und Dienstleistungen</small><b class="r">${z2(waren)}</b></div>
            <div class="zelle"><small>Rabatte</small><b class="r">${rabatte ? "-" : ""}${z2(rabatte)}</b></div>
            <div class="zelle"><small>Nettobetrag</small><b class="r">${z2(netto)}</b></div>
          </div>
          ${akontos.map((a) => `<div class="dok-zahlen dok-akonto"><span>abzgl. Akonto Nr. ${a.nr} vom ${new Date(a.datum + "T12:00").toLocaleDateString("de-DE")}</span><b>-${z2(zahl(a.betrag) || 0)}</b></div>`).join("")}
          <div class="dok-zahlen"><span>${teilAn ? `Akonto Nr. ${aNr} netto` : akontos.length ? "Restbetrag netto" : "Gesamt netto"}</span><b>${z2(teilAn ? netto : rest)}</b></div>
        </div>
        ${f.fusstext ? `<p class="dok-fusstext">${esc(f.fusstext)}</p>` : ""}
      </footer>`}
    </article>
    </div>`;
  dokEinpassen();
  seitenAnpassen();
  belegeVerknuepfen(inhalt);
  kontrolleVerknuepfen(inhalt, b, () => ansicht(kopf, inhalt, id, art));
  const masseRein = $("#masse-rein");
  if (masseRein) masseRein.onclick = () => insAngebot(store.get(id), { fertig: () => ansicht(kopf, inhalt, id, art) });
  const altRein = $("#alt-rein");
  if (altRein) altRein.onclick = () => altangebot.einlesen({ vorgabe: id, fertig: (neu) => (neu === id ? ansicht(kopf, inhalt, id, art) : (location.hash = `#/dok/${neu}/angebot`)) });
  $("#dok-optionen").ontoggle = (e) => store.setMeta("dokOptionen", e.target.open);

  const form = $("#dok-form");
  const feld = async (daten) => { await store.speichern({ ...store.get(id), ...daten }); ansicht(kopf, inhalt, id, art); };
  form.nr.onchange = () => feld({ [`${sk}Nr`]: form.nr.value.trim() });
  form.datum.onchange = () => feld({ [`${sk}Datum`]: form.datum.value });
  form.text.onchange = () => feld({ [`${sk}Text`]: form.text.value.trim() });
  form.nachlassMaterial.onchange = () => feld({ nachlassMaterial: form.nachlassMaterial.value.trim() });
  form.nachlassArbeit.onchange = () => feld({ nachlassArbeit: form.nachlassArbeit.value.trim() });
  form.aufteilen.onchange = async () => { await store.setMeta("aufteilen", form.aufteilen.checked); ansicht(kopf, inhalt, id, art); };
  form.zusammen.onchange = async () => { await store.setMeta("stundenZusammen", form.zusammen.checked); ansicht(kopf, inhalt, id, art); };
  form.onsubmit = (e) => e.preventDefault();
  // Akonto / Teil-Aufstellung
  const teilSpeichern = (aenderung) => { const akt = store.get(id); return feld({ teil: { ...(akt.teil || {}), ...aenderung(akt.teil || {}) } }); };
  $("#akonto-karte")?.addEventListener("toggle", (e) => store.setMeta("akontoOffen", e.target.open));
  $("#teil-an")?.addEventListener("change", (e) => teilSpeichern((t) => (e.target.checked ? { an: true, nr: (store.get(id).akontos || []).length + 1, pos: {}, art: store.getMeta("akontoArt", "positionen"), betrag: null, prozent: null, text: "" } : { an: false, nr: null })));
  inhalt.querySelectorAll("[data-teil-an]").forEach((el) => el.addEventListener("change", () =>
    teilSpeichern((t) => ({ pos: { ...(t.pos || {}), [el.dataset.teilAn]: el.checked ? "" : "0" } }))));
  inhalt.querySelectorAll("[data-teil-menge]").forEach((el) => el.addEventListener("change", () =>
    teilSpeichern((t) => ({ pos: { ...(t.pos || {}), [el.dataset.teilMenge]: el.value.trim() === "" ? "0" : el.value.trim() } }))));
  inhalt.querySelectorAll("[name=teil-art]").forEach((el) => el.addEventListener("change", () => { store.setMeta("akontoArt", el.value); teilSpeichern(() => ({ art: el.value })); }));
  $("#teil-betrag")?.addEventListener("change", (e) => teilSpeichern(() => ({ betrag: zahl(e.target.value), prozent: null })));
  $("#teil-prozent")?.addEventListener("change", (e) => { const pz = zahl(e.target.value); teilSpeichern(() => ({ prozent: pz, betrag: pz == null ? null : r2((voll.netto * pz) / 100) })); });
  $("#teil-text")?.addEventListener("change", (e) => teilSpeichern(() => ({ text: e.target.value.trim() })));
  $("#teil-alle")?.addEventListener("click", () => teilSpeichern(() => ({ pos: {} })));
  $("#teil-keine")?.addEventListener("click", () => teilSpeichern(() => ({ pos: Object.fromEntries(alleVoll.map((p) => [p.key, "0"])) })));
  $("#teil-naechstes")?.addEventListener("click", () => teilSpeichern(() => ({ nr: (store.get(id).akontos || []).length + 1, pos: {}, betrag: null, prozent: null, text: "" })));
  $("#akonto-abziehen")?.addEventListener("change", (e) => feld({ akontoAbziehen: e.target.checked }));
  inhalt.querySelectorAll("[data-akonto-weg]").forEach((el) => (el.onclick = () => {
    const n = Number(el.dataset.akontoWeg);
    if (!confirm(`Akonto Nr. ${n} aus der Liste löschen? Es wird dann nicht mehr abgezogen.`)) return;
    feld({ akontos: (store.get(id).akontos || []).filter((a) => a.nr !== n) });
  }));
  inhalt.querySelectorAll("[data-kopie]").forEach((k) => (k.onclick = async () => {
    // Wer den SuperBill-Text kopiert, schreibt gerade die Rechnung: Nummer, Datum und Betrag merken
    festhalten();
    const el = $("#" + k.dataset.kopie);
    const t = el.value ?? el.textContent;
    try { await navigator.clipboard.writeText(t); k.textContent = "✓ Kopiert"; } catch { prompt("Zum Kopieren:", t); }
  }));
  $("#sb-satz")?.addEventListener("change", (e) => {
    // Nur speichern, wenn wirklich vom Vorlagen-Satz abweichend
    const v = e.target.value.trim();
    feld({ satzRechnung: v === satzFuerRechnung(f, store.get(id), nummer, datumText, text, true) ? "" : v });
  });
  $("#sb-vorlage")?.addEventListener("click", (e) => { e.preventDefault(); feld({ satzRechnung: "" }); });
  $("#sb-daten")?.addEventListener("click", (e) => { e.preventDefault(); $("#kunde").click(); });
  $("#kunde-fehlt")?.addEventListener("click", (e) => { e.preventDefault(); $("#kunde").click(); });
  $("#kunde").onclick = () => kundeBearbeiten(store.get(id)).then(() => ansicht(kopf, inhalt, id, art));
  const konzEinlesen = () => konzession.einlesen({ baustelleId: id, fertig: () => ansicht(kopf, inhalt, id, art) });
  $("#konzession-einlesen")?.addEventListener("click", konzEinlesen);
  $("#konzession-rein")?.addEventListener("click", konzEinlesen);
  // Nummer und Datum beim ersten Drucken/Ablegen festhalten und den Zähler weiterzählen
  // Dazu den Betrag merken (für die Übersicht „Was ist offen?“), immer netto
  const festhalten = async () => {
    const akt = store.get(id);
    if (teilAn) {
      // Akonto: Nummer, Datum und Betrag in der Liste merken (die Rechnungsnummer bleibt frei für die Schlussrechnung)
      const liste = (akt.akontos || []).filter((a) => a.nr !== aNr);
      liste.push({ nr: aNr, datum: dokDatum, betrag: netto, ...(pauschal ? { pauschal: true } : { pos: Object.fromEntries(pos.map((p) => [p.key, p.menge])) }) });
      liste.sort((x, y) => x.nr - y.nr);
      await store.speichern({ ...akt, akontos: liste, teil: { ...(akt.teil || {}), nr: aNr } });
      return;
    }
    const betrag = rest;
    if (!akt[`${sk}Nr`]) {
      await store.speichern({ ...akt, [`${sk}Nr`]: nummer, [`${sk}Datum`]: dokDatum, [`${sk}Betrag`]: betrag, ...(sk === "rechnung" ? { rechnungNetto: true } : {}) });
      const n = zahl(nummer);
      if (n != null && n >= nr(sk)) await firmaSpeichern({ [`nr_${sk}`]: String(n + 1) });
    } else if (akt[`${sk}Betrag`] !== betrag) {
      await store.speichern({ ...akt, [`${sk}Betrag`]: betrag, ...(sk === "rechnung" ? { rechnungNetto: true } : {}) });
    }
  };
  const titel = teilAn ? `Akonto-Aufstellung ${aNr} ${dokDatum} – ${b.name}` : istAufstellung ? `Aufstellung ${dokDatum} – ${b.name}` : `${ARTEN[art]} ${nummer} – ${b.name}`;
  // PDF über den Server zu Hause in der Baustelle ablegen (läuft im Hintergrund)
  const melden = (text) => {
    pdfMeldung = { id, art, text, zeit: Date.now() };
    const el = $("#pdf-meldung");
    if (el && location.hash.startsWith(`#/dok/${id}/${art}`)) el.textContent = text;
  };
  const ablegen = async () => {
    melden("PDF wird in der Baustelle abgelegt …");
    try {
      await sync.jetzt(); // erst abgleichen, damit der Server die (evtl. neue) Baustelle kennt
      const res = await sync.roh("/api/dokument/pdf", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ baustelleId: id, art, nummer: teilAn ? `akonto${aNr}` : nummer, datum: dokDatum, titel, html: $(".dok").outerHTML }),
      }, 120000);
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.fehler || "Fehler " + res.status);
      melden(`✓ „${j.name}“ in der Baustelle abgelegt (Anhänge und Kundenordner).`);
      sync.bald();
      return j;
    } catch (e) {
      melden("PDF nicht abgelegt: " + (e.message === "Failed to fetch" || e.name === "AbortError" ? "der Server zu Hause ist gerade nicht erreichbar." : e.message));
      return null;
    }
  };
  // Dokument als PDF ablegen und per E-Mail an den Kunden schicken
  $("#mail-senden").onclick = async () => {
    await festhalten();
    const pdfDatei = await ablegen();
    if (!pdfDatei) return;
    await sync.jetzt();
    const akt = store.get(id);
    const was = { angebot: `unser Angebot Nr. ${nummer}`, rechnung: `unsere Rechnung Nr. ${nummer}`, aufstellung: teilAn ? `die Akonto-Aufstellung Nr. ${aNr}` : "die Aufstellung der ausgeführten Arbeiten" }[art];
    const gruss = [f.name, f.kontakt].filter(Boolean).join("\n");
    const andere = store.von("datei", id).filter((d) => d.id !== pdfDatei.id && d.quelle !== "E-Mail" && d.art !== "dokument");
    const gesendet = await mailDialog({
      titel: `${ARTEN[art]} an Kunden senden`,
      an: akt.email || "",
      betreff: `${teilAn ? `Akonto-Aufstellung Nr. ${aNr} – ${akt.name}` : istAufstellung ? `Aufstellung – ${akt.name}` : `${ARTEN[art]} Nr. ${nummer} – ${akt.name}`}`,
      text: `Guten Tag${akt.kunde ? " " + akt.kunde : ""},\n\nanbei erhalten Sie ${was} für „${akt.name}“.\nBei Fragen melden Sie sich gerne.\n\nMit freundlichen Grüßen\n${gruss}`,
      anhaenge: [{ id: pdfDatei.id, name: pdfDatei.name, an: true }, ...andere.map((d) => ({ id: d.id, name: d.name, an: false }))],
      oben: akt.email ? "" : `<p class="warnbox klein">Für diese Baustelle ist noch keine E-Mail-Adresse eingetragen.</p>`,
    });
    if (gesendet) {
      await store.speichern({ ...store.get(id), [`${art}Gesendet`]: heute() });
      melden(`✓ ${ARTEN[art]} per E-Mail gesendet an ${akt.email || "den Kunden"} (${new Date().toLocaleDateString("de-DE")}).`);
    }
  };
  $("#pdf-ablegen").onclick = async () => { await festhalten(); ablegen(); };
  $("#drucken").onclick = async () => {
    await festhalten();
    ablegen();
    const alterTitel = document.title;
    document.title = titel.replace(/[\\/:*?"<>|]/g, "-");
    print();
    document.title = alterTitel;
  };
}

export async function kundeBearbeiten(b) {
  const erg = await formular({
    titel: "Kundendaten & Baustelle",
    werte: b,
    felder: [
      { n: "kunde", l: "Kunde (Name)", pflicht: true, liste: [...new Set(store.liste("baustelle").map((x) => x.kunde).filter(Boolean))] },
      { n: "adresse", l: "Adresse" },
      { n: "kundeAdresse", l: "Wohnadresse Kunde (für den Werkvertrag, falls anders)" },
      { n: "kundennr", l: "Kundennummer", halb: true },
      { n: "kundeUstId", l: "USt.-ID Kunde", halb: true },
      { n: "kundeSteuernr", l: "Steuernummer Kunde", halb: true },
      { n: "baugenehmigung", l: "Baugenehmigung (Nr. / Datum)", halb: true, platzhalter: "z.B. Nr. 45/2026 vom 12.03.2026" },
      { n: "bauparzelle", l: "Bauparzelle / K.G.", halb: true, platzhalter: "z.B. Bp. 123, K.G. Gais" },
      { n: "projekt", l: "Bauvorhaben" },
    ],
  });
  if (!erg) return;
  await store.speichern({ ...store.get(b.id), ...erg });
}

// ---------- Firmendaten (Einstellungen) ----------
export function firmaFormular() {
  const f = firma();
  return `
    <form class="karte form" id="firma-form">
      <p class="leise klein">Erscheinen oben und unten auf Angebot und Rechnung. Werden auf alle Geräte synchronisiert.</p>
      <label class="feld"><span>Firmenname</span><input name="name" value="${esc(f.name || "")}" placeholder="z.B. Muster KG des Max Muster & Co."></label>
      <label class="feld"><span>Adresse (je eine Zeile)</span><textarea name="adresse" rows="2">${esc(f.adresse || "")}</textarea></label>
      <div class="felder">
        <label class="feld halb"><span>Steuernummer der Firma (bei KG/GmbH meist = MwSt.-Nr.)</span><input name="steuernr" value="${esc(f.steuernr || "")}"></label>
        <label class="feld halb"><span>USt.-ID</span><input name="ustid" value="${esc(f.ustid || "")}"></label>
        <label class="feld halb"><span>Vertreten durch (für den Werkvertrag)</span><input name="vertreter" value="${esc(f.vertreter || "")}" placeholder="z.B. Lechner Thomas"></label>
        <label class="feld halb"><span>Telefon / E-Mail (optional)</span><input name="kontakt" value="${esc(f.kontakt || "")}"></label>
        <label class="feld halb"><span>Zahlungsart</span><input name="zahlungsart" value="${esc(f.zahlungsart || "Überweisung Sofort")}"></label>
        <label class="feld"><span>Bank</span><input name="bank" value="${esc(f.bank || "")}"></label>
        <label class="feld halb"><span>IBAN</span><input name="iban" value="${esc(f.iban || "")}" autocapitalize="characters"></label>
        <label class="feld halb"><span>BIC / SWIFT (optional)</span><input name="bic" value="${esc(f.bic || "")}" autocapitalize="characters"></label>
        <label class="feld halb"><span>Nächste Angebots-Nr.</span><input name="nr_angebot" inputmode="numeric" value="${esc(String(nr("angebot")))}"></label>
        <label class="feld halb"><span>Nächste Rechnungs-Nr.</span><input name="nr_rechnung" inputmode="numeric" value="${esc(String(nr("rechnung")))}"></label>
        <label class="feld"><span>Satz für die Rechnung (SuperBill) – Platzhalter: {baugenehmigung} {bauparzelle} {adresse} {kunde} {baustelle} {nummer} {datum} {einleitung}</span><textarea name="satzVorlage" rows="3" placeholder="${esc(STANDARD_SATZ)}">${esc(f.satzVorlage || "")}</textarea></label>
        <label class="feld"><span>Fußtext (optional, z.B. Gültigkeit, Zahlungsziel)</span><input name="fusstext" value="${esc(f.fusstext || "")}"></label>
      </div>
      <div class="knopfreihe"><button class="btn primaer" type="submit">Firmendaten speichern</button></div>
    </form>`;
}

export function firmaVerknuepfen() {
  const form = $("#firma-form");
  form.onsubmit = async (e) => {
    e.preventDefault();
    const daten = {};
    for (const el of form.elements) if (el.name) daten[el.name] = el.value.trim();
    await firmaSpeichern(daten);
    form.querySelector("button[type=submit]").textContent = "✓ Gespeichert";
  };
}
