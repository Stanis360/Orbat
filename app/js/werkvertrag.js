import { ic } from "./icons.js";
// Werkvertrag für eine Baustelle – Text wie die Vorlage der Firma (Werkvertrag vorlage.odt):
// Seite 1 der Vertrag, Seite 2 die Erklärung des Auftraggebers zum MwSt.-Satz (eine Zeile angekreuzt),
// danach Haftung und Datenschutz. Drucken oder als PDF in der Baustelle ablegen (→ Kundenordner/Dokumente).
import * as store from "./store.js";
import * as sync from "./sync.js";
import { firma, kundeBearbeiten } from "./dokument.js";
import { $, esc, heute } from "./ui.js";

const STANDARD_WERK = "Liefern und verlegen der Wand und Bodenfliesen";
const STANDARD_KOLLEKTIV = "Der Auftragnehmer, das Unternehmen {firma} wendet keinen Kollektivvertrag an, da das Unternehmen keine Mitarbeiter beschäftigt.";

// Zeilen der MwSt.-Erklärung (wörtlich aus der Vorlage)
export const MWST = [
  { k: "neubau_erst", kurz: "Neubau/Erweiterung Erstwohnung", satz: "4%", tabelle: ["A.II.39", "A.II.21"],
    titel: "Neubau bzw. Erweiterung als Erstwohnung des Bauherrn",
    text: ["Betreffend den Neubau eines Wohngebäudes, für das die Voraussetzungen gemäß Note II -bis des Art. 1 der Gebührentabelle, 1. Teil, des D.P.R. 131 vom 26.04.1986 bestehen."] },
  { k: "neubau_landw", kurz: "Neubau landwirtschaftliches Wohngebäude", satz: "4%", tabelle: ["A.II.39", "A.II.21bis"],
    titel: "Neubau eines landwirtschaftlichen Wohngebäudes",
    text: ["Betreffend den Neubau eines landwirtschaftlichen Wohngebäudes, für das die Voraussetzungen gemäß Art. 9, Absatz 3, Buchstaben c) und e) des Gesetzes Nr. 133/1994 bestehen."] },
  { k: "neubau_baufirma", kurz: "Neubau – Auftraggeber Baufirma", satz: "4%", tabelle: ["A.II.39"],
    titel: "Neubau - Auftraggeber Baufirma/Baugenossenschaft",
    text: ["Betreffend den Neubau von Wohnungen und Gebäuden gemäß Art. 13 des Gesetzes Nr. 408 vom 02.07.1949 und nachfolgenden Änderungen (Tupini-Gebäude) die für den nachträglichen Verkauf bestimmt sind.",
      "Diesbezüglich erklärt der unterfertigte Bauherr unter der eigenen Verantwortung, dass er das gegenständliche Gebäude im Rahmen seiner Bau- und Immobilientätigkeit erstellt und die einzelnen Baueinheiten zum Verkauf bestimmt sind."] },
  { k: "neubau_zweit", kurz: "Neubau Zweitwohnung", satz: "10%", tabelle: ["A.III.127", "quaterdecies"],
    titel: "Neubau als Zweitwohnung des Bauherrn",
    text: ["Betreffend den Neubau von Wohnungen und Gebäuden gemäß Art. 13 des Gesetzes Nr. 408/1949 (Tupini- Gebäude) die nicht die Merkmale einer Luxuswohnung laut Ministerialdekret vom 02.08.1969 aufweisen und die für den Bauherrn nicht die Erstwohnung darstellen."] },
  { k: "neubau_unternehmen", kurz: "Neubau – Unternehmen ohne Bautätigkeit", satz: "10%", tabelle: ["A.III.127", "quaterdecies"],
    titel: "Neubau - Auftraggeber Unternehmen ohne Bautätigkeit",
    text: ["Betreffend den Neubau von Wohnungen und Gebäuden gemäß Art. 13 des Gesetzes Nr. 408/1949 (Tupini- Gebäude) die nicht die Merkmale einer Luxuswohnung laut Ministerialdekret vom 02.08.1969 aufweisen."] },
  { k: "wiedergewinnung", kurz: "Wiedergewinnungsarbeiten (Sanierung, bauliche Umgestaltung)", satz: "10%", tabelle: ["A.III 127 terdecies"],
    titel: "Wiedergewinnungsarbeiten",
    text: ["Betreffend Sanierung und Restaurierung - Bauliche Umgestaltung - Städtebauliche Umgestaltung gemäß Art. 13. Buchstabe c, d und e des L.G. 52/1978 bzw. Art. 31 des Gesetzes Nr. 457/1978 (ausgenommen ordentliche und außerordentliche Instandhaltung) an einem wiedergewinnungsbedürftigen Gebäude."] },
  { k: "infrastruktur", kurz: "Infrastrukturen / Urbanisierung", satz: "10%", tabelle: ["A.III.127", "septies"],
    titel: "Bau von primären oder sekundären Infrastrukturen und Urbanisierungsmaßnahmen oder diesen gleichgestellten Gebäuden.", text: [] },
  { k: "fertiggueter", kurz: "Kauf von Fertiggütern (Neubau)", satz: "4%", tabelle: ["A.II.24"],
    titel: "Kauf von Fertiggütern für den Neubau der Erstwohnung, der landwirtschaftlichen Erstwohnung bzw. von Tupini Gebäuden", text: [] },
  { k: "barrieren", kurz: "Architektonische Barrieren", satz: "4%", tabelle: ["A.II.41", "ter"],
    titel: "Arbeiten zur Überwindung oder Beseitigung von architektonischen Barrieren", text: [] },
  { k: "fernwaerme", kurz: "Anschluss Fernwärme", satz: "10%", tabelle: ["A.III.127", "quater"],
    titel: "Anschluss an das Verteilernetz der Fernwärme", text: [] },
  { k: "instandhaltung", kurz: "Ordentliche/außerordentliche Instandhaltung", satz: "10%", tabelle: ["Art. 7 Abs. 1 Buch. b) Ges. 488/1999"],
    titel: "Ordentliche und außerordentliche Instandhaltung bei Wohngebäuden", text: [] },
  { k: "reverse_charge", kurz: "Reverse Charge (Dienstleistungen an Gebäuden)", satz: "Reverse charge", tabelle: ["Art. 17 Abs. 6 Buch. a ter) VPR. 633/72"],
    titel: "Dienstleistungen im Bereich der Reinigung, des Abbruches, der Installation von Anlagen und der Fertigstellung in Bezug auf Gebäude",
    beschreibung: ["<u>Beschreibung</u>: Unter das Reverse Charge System fällt unter anderem die Installation von hydraulisch-sanitären Anlagen, als auch die die Reparatur und die Instandhaltung von Elektro-, Wasser-, Gas-, Heizungs und Klimainstallationen. Diese Bestimmungen betreffen nur Dienstleistungen an Gebäuden und sind auch bei den Wiedergewinnungsarbeiten anzuwenden. Falls die Ware montiert wird und die Montage nur eine Nebenleistung darstellt, wird dies als <u>Warenverkauf</u> betrachtet und somit wäre NICHT das Reverse Charge System anzuwenden und die Rechnung wäre mit dem jeweiligen MwSt.-Satz auszustellen.",
      "Wenn hingegen eine <u>Leistung</u> gegenüber dem Auftraggeber vereinbart wird (Z.B. Sanierung der gesamten hydraulisch-sanitären Anlage), ist diese Leistung meistens dadurch gekennzeichnet, dass sich die Arbeitsleistung hervorhebt. Es zählt der Wille der Parteien, d.h. die Vereinbarung, eine Leistung zu schaffen. Somit muss diese Leistung mit dem Reverse-Charge-System abgerechnet werden."],
    text: [] },
];

// Steuernummer (Codice fiscale) prüfen: true = stimmt, false = Prüfzeichen falsch (vermutlich verlesen),
// null = kein Codice fiscale (z.B. MwSt.-Nr. einer Firma)
const UNGERADE = [1, 0, 5, 7, 9, 13, 15, 17, 19, 21, 2, 4, 18, 20, 11, 3, 6, 8, 12, 14, 16, 10, 22, 25, 24, 23];
export function steuernummerOk(cf) {
  const s = String(cf || "").toUpperCase().replace(/\s+/g, "");
  if (!/^[A-Z]{6}[0-9LMNPQRSTUV]{2}[A-Z][0-9LMNPQRSTUV]{2}[A-Z][0-9LMNPQRSTUV]{3}[A-Z]$/.test(s)) return null;
  let summe = 0;
  for (let i = 0; i < 15; i++) {
    const c = s[i];
    const w = /\d/.test(c) ? Number(c) : c.charCodeAt(0) - 65;
    summe += i % 2 === 0 ? UNGERADE[w] : w;
  }
  return String.fromCharCode(65 + (summe % 26)) === s[15];
}

// Kurzfassung der MwSt.-Zeilen für die Tabelle auf Seite 3 (Reihenfolge: das Häufigste zuerst)
const MWST_KURZ = {
  instandhaltung: "",
  wiedergewinnung: "Sanierung, Restaurierung, bauliche Umgestaltung (ohne Instandhaltung)",
  neubau_erst: "Voraussetzungen „prima casa“ (Note II-bis, DPR 131/1986)",
  neubau_landw: "Art. 9 Abs. 3 c) und e) Ges. 133/1994",
  neubau_baufirma: "Tupini-Gebäude, zum Verkauf bestimmt",
  neubau_zweit: "Tupini-Gebäude, keine Luxuswohnung",
  neubau_unternehmen: "Tupini-Gebäude, keine Luxuswohnung",
  infrastruktur: "Urbanisierung und gleichgestellte Gebäude",
  fertiggueter: "für Erstwohnung, landw. Erstwohnung, Tupini-Gebäude",
  barrieren: "",
  fernwaerme: "",
  reverse_charge: "Fertigstellung, Installation u.a., nur wenn die Arbeitsleistung überwiegt",
};
const MWST_TITEL = {
  infrastruktur: "Primäre oder sekundäre Infrastrukturen", fertiggueter: "Kauf von Fertiggütern",
  barrieren: "Beseitigung architektonischer Barrieren", fernwaerme: "Anschluss an das Fernwärmenetz",
  reverse_charge: "Leistungen an Gebäuden mit Umkehr der Steuerschuld",
};
const MWST_REIHE = ["instandhaltung", "wiedergewinnung", "neubau_erst", "neubau_landw", "neubau_baufirma", "neubau_zweit", "neubau_unternehmen", "infrastruktur", "fertiggueter", "barrieren", "fernwaerme", "reverse_charge"];

// Italienische Steuernummer einer Person; Gesellschaften haben eine eigene (11-stellig, meist = MwSt.-Nr.)
const istPersonenSteuernr = (s) => /^[A-Z]{6}\d{2}[A-Z]\d{2}[A-Z]\d{3}[A-Z]$/i.test((s || "").replace(/\s/g, ""));
const istGesellschaft = (name) => /\b(KG|OHG|GmbH|AG|S\.?r\.?l|S\.?n\.?c|S\.?a\.?s|S\.?p\.?A)\b/i.test(name || "");
const dDatum = (iso) => (iso ? new Date(iso + "T12:00").toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }) : "");

let pdfMeldung = null;

// ---------- Das Dokument ----------
// 3 Seiten: 1 Parteien, Gegenstand, Verrechnung · 2 Allgemeines, Sonstiges, Unterschriften · 3 MwSt.-Erklärung.
// Was nicht eingetragen ist, bleibt als Linie zum Ausfüllen von Hand.
function dokumentHtml(b, f) {
  const linie = (wert, breite) => breite
    ? `<span class="wv-inl" style="min-width:${breite}px">${wert ? esc(wert) : "&nbsp;"}</span>`
    : `<div class="wv-ln">${wert ? esc(wert) : ""}</div>`;
  const feld = (label, wert) => `<div><div class="wv-lbl">${esc(label)}</div>${linie(wert)}</div>`;
  const kreuz = (an) => `<span class="wv-box">${an ? "✕" : ""}</span>`;
  const adrZeilen = (f.adresse || "").split("\n").map((z) => z.trim()).filter(Boolean);
  const stnr = (f.steuernr || "").trim(), mwstnr = (f.ustid || "").trim();
  const gleich = stnr && mwstnr && stnr.replace(/\s/g, "") === mwstnr.replace(/\s/g, "");
  const nrLabel = gleich ? "Steuer- und MwSt.-Nr." : "Steuernummer / MwSt.-Nr.";
  const nrWert = gleich ? stnr : [stnr, mwstnr].filter(Boolean).join(" / ");
  const kollektiv = (f.wvKollektiv ?? STANDARD_KOLLEKTIV).replace(/\{firma\}/g, f.name || "…");
  const werk = b.wvWerk || f.wvWerk || STANDARD_WERK;
  const art = b.wvArt || "abmass";
  const sonstiges = (b.wvSonstiges || "").trim();
  const baustelle = [b.adresse, b.bauparzelle].filter(Boolean).join(", ");
  const kontakt = (f.kontakt || "").split(/\s*[·|;]\s*/).filter(Boolean);
  const lauf = (titel) => `<header class="wv-lauf"><b>${esc(titel)}</b><span>${esc(f.name || "")}</span></header>`;
  const fuss = (links, seite) => `<footer class="wv-fuss"><span>${links}</span><span>Seite ${seite} von 3</span></footer>`;
  const firmaFuss = `Werkvertrag · ${esc(f.name || "")}`;
  return `<article class="dok wv">
    <section class="wv-seite">
      <div class="wv-band"></div>
      <header class="wv-kopf">
        <div><b>${esc(f.name || "Deine Firma")}</b>${adrZeilen.map((z) => `<div>${esc(z)}</div>`).join("")}${nrWert ? `<div>${esc(nrLabel)} ${esc(nrWert)}</div>` : ""}</div>
        <div class="wv-kontakt">${kontakt.map((z) => `<div>${esc(z)}</div>`).join("")}</div>
      </header>
      <div class="wv-titelzeile"><h1>Werkvertrag</h1><div>Nr. ${linie(b.wvNr, 70)} vom ${linie(dDatum(b.wvDatum), 90)}</div></div>
      <p class="wv-unter">Werkvertrag (contratto d’appalto) im Sinne der Art. 1655 ff. des italienischen Zivilgesetzbuches</p>
      <div class="wv-parteien">
        <div class="wv-partei"><div class="wv-ptitel">Auftraggeber</div>
          ${feld("Name", b.kunde)}${feld("Wohnadresse", b.kundeAdresse)}${feld("Steuernummer", b.kundeSteuernr)}${feld("Telefon / E-Mail", [b.telefon, b.email].filter(Boolean).join(" · "))}</div>
        <div class="wv-partei"><div class="wv-ptitel">Auftragnehmer</div>
          ${feld("Firma", f.name)}${feld("Sitz", adrZeilen.join(", "))}${feld(nrLabel, nrWert)}${feld("Vertreten durch", f.vertreter)}</div>
      </div>
      <div class="wv-abschnitt"><h2><span>1</span>Gegenstand des Auftrags</h2>
        <p>Der Auftraggeber überträgt dem Auftragnehmer, der annimmt, die fachgerechte Ausführung folgender Arbeiten:</p>
        <div class="wv-ln wv-fett">${esc(werk)}</div>
        ${b.wvProjekt && b.projekt ? `<div class="wv-ln">Bauvorhaben: ${esc(b.projekt)}</div>` : ""}
        <div class="wv-zwei">${feld("Baustelle (Adresse, Bp., K.G.)", baustelle)}${feld("Baugenehmigung (Nr. / Datum)", b.baugenehmigung)}</div>
        <p>Bestandteil dieses Vertrags ist das Angebot Nr. ${linie(b.angebotNr, 60)} vom ${linie(dDatum(b.angebotDatum), 100)}. Nicht darin enthaltene Arbeiten sind nicht Teil des Auftrags.</p>
      </div>
      <div class="wv-abschnitt"><h2><span>2</span>Verrechnung und Preise</h2>
        <div class="wv-wahl">${kreuz(art === "abmass")}<p><b>Auf Abmaß</b> zu den Einheitspreisen des oben genannten Angebots. Abgerechnet werden die tatsächlich verlegten Mengen.</p></div>
        <div class="wv-wahl">${kreuz(art === "pauschal")}<p><b>Pauschalpreis</b> von € ${linie(art === "pauschal" ? b.wvPauschal : "", 110)} zuzüglich MwSt.</p></div>
        <p class="wv-klein">Alle Preise verstehen sich ohne MwSt. Der anzuwendende MwSt.-Satz ergibt sich aus der Erklärung des Auftraggebers auf Seite 3.</p>
      </div>
      ${fuss(firmaFuss, 1)}
    </section>
    <section class="wv-seite">
      <div class="wv-band"></div>
      ${lauf("Werkvertrag")}
      <div class="wv-abschnitt"><h2><span>3</span>Allgemeine Bestimmungen</h2>
        <p>${kollektiv.trim() ? esc(kollektiv) + " " : ""}Soweit hier nicht anders geregelt, gelten die Bestimmungen des Zivilgesetzbuches (Art. 1655 ff. ZGB). Gerichtsstand ist Bozen.</p>
        <div class="wv-lbl" style="margin-top:10px">Sonstige Vereinbarungen</div>
        ${sonstiges ? `<div class="wv-ln" style="white-space:pre-line">${esc(sonstiges)}</div>` : `<div class="wv-ln wv-hoch"></div>`.repeat(4)}
      </div>
      <div class="wv-unterschriften">
        <div class="wv-zwei">${feld("Ort", "")}${feld("Datum", dDatum(b.wvDatum))}</div>
        <div class="wv-zwei"><div><div class="wv-sig"></div><small>Unterschrift Auftraggeber</small></div><div><div class="wv-sig"></div><small>Unterschrift Auftragnehmer</small></div></div>
      </div>
      ${fuss("Laut Art. 5 Abs. 2 DPR 131/86 keine Registrierungspflicht (Vertrag unterliegt der MwSt.)", 2)}
    </section>
    <section class="wv-seite">
      <div class="wv-band"></div>
      ${lauf("Werkvertrag · Anlage")}
      <h2 class="wv-h2gross">Erklärung des Auftraggebers zum MwSt.-Satz</h2>
      <p class="wv-mittel">Der unterfertigte Auftraggeber erklärt unter eigener Verantwortung und in Kenntnis der Folgen unwahrer Erklärungen (Art. 76 D.P.R. 445/2000, Art. 495 StGB), dass die Voraussetzungen für den angekreuzten MwSt.-Satz gegeben sind. Es handelt sich um:</p>
      <div class="wv-tab">
        <div class="wv-zeile wv-tabkopf"><span></span><span>Art der Arbeiten</span><span>MwSt.</span><span>Rechtsgrundlage</span></div>
        ${MWST_REIHE.map((k) => MWST.find((m) => m.k === k)).filter(Boolean).map((m) => `<div class="wv-zeile">${kreuz(b.mwstKategorie === m.k)}<div><b>${esc(MWST_TITEL[m.k] || m.titel)}</b>${MWST_KURZ[m.k] ? `<small>${esc(MWST_KURZ[m.k])}</small>` : ""}</div><b>${esc(m.satz.replace("%", " %"))}</b><small>${esc(m.tabelle.join(" "))}</small></div>`).join("")}
      </div>
      <p class="wv-mittel">Ändern sich diese Angaben, teilt der Auftraggeber dies dem Auftragnehmer unverzüglich mit. Werden die Steuervorteile von der Finanzbehörde aberkannt, trägt der Auftraggeber die nachzuzahlende MwSt. samt Strafen, Zinsen und Spesen und hält den Auftragnehmer schadlos.</p>
      <p class="wv-klein">Datenschutz: Die personenbezogenen Daten werden nur zur Abwicklung dieses Auftrags verarbeitet (Verordnung (EU) 2016/679).</p>
      <div class="wv-zwei wv-unten"><div><div class="wv-sig">${esc(dDatum(b.wvDatum))}</div><small>Datum</small></div><div><div class="wv-sig"></div><small>Unterschrift Auftraggeber</small></div></div>
      ${fuss(firmaFuss, 3)}
    </section>
  </article>`;
}

// ---------- Ansicht ----------
export function ansicht(kopf, inhalt, id) {
  const b = store.get(id);
  if (!b) { location.hash = "#/"; return; }
  kopf("Werkvertrag", `#/b/${id}`);
  const f = firma();
  const fehlt = [
    !b.kunde && "Name des Kunden", !b.kundeAdresse && "Wohnadresse des Kunden", !b.kundeSteuernr && "Steuernummer des Kunden",
  ].filter(Boolean);
  const cfFalsch = b.kundeSteuernr && steuernummerOk(b.kundeSteuernr) === false;
  const kat = MWST.find((m) => m.k === b.mwstKategorie);
  const titel = `Werkvertrag ${b.kunde || b.name}`;

  inhalt.innerHTML = `
    <div class="nicht-drucken dok-steuerung">
      <div class="dok-aktionen wv-aktionen">
        <button class="btn primaer" id="drucken">${ic("printer")} Drucken</button>
        <button class="btn" id="pdf-ablegen" title="Als PDF in der Baustelle und im Kundenordner ablegen, ohne zu drucken">${ic("folder")} PDF ablegen</button>
      </div>
      <p class="leise klein" id="pdf-meldung">${pdfMeldung && pdfMeldung.id === id && Date.now() - pdfMeldung.zeit < 3 * 60000 ? esc(pdfMeldung.text) : "Beim Drucken wird automatisch ein PDF in der Baustelle abgelegt (Kundenordner → Dokumente)."}</p>
      ${istPersonenSteuernr(f.steuernr) && istGesellschaft(f.name) ? `<p class="warnbox">Bei den Firmendaten steht als Steuernummer eine <b>persönliche</b> Steuernummer (${esc(f.steuernr)}). Die ${esc(f.name)} hat eine eigene – bei einer KG meist gleich wie die MwSt.-Nr.${f.ustid ? ` (${esc(f.ustid)})` : ""}. <a class="link" href="#/einstellungen/firma">Korrigieren</a></p>` : ""}
      ${f.name && !f.vertreter ? `<p class="hinweisbox">Tipp: Unter Einstellungen → Firma bei „Vertreten durch“ deinen Namen eintragen, dann steht er im Vertrag. <a class="link" href="#/einstellungen/firma">Eintragen</a></p>` : ""}
      ${!f.name ? `<p class="warnbox">Deine Firmendaten fehlen noch (Name, Adresse, Steuernummer, MwSt.-Nr.). <a class="link" href="#/einstellungen/firma">Jetzt eintragen</a></p>` : ""}
      ${fehlt.length ? `<p class="warnbox">Es fehlt noch: ${fehlt.join(", ")}. <a class="link" href="#" data-kunde>Jetzt eintragen</a></p>` : ""}
      ${cfFalsch ? `<p class="warnbox">Bei der Steuernummer ${esc(b.kundeSteuernr)} stimmt das Prüfzeichen nicht – bitte kontrollieren. <a class="link" href="#" data-kunde>Ändern</a></p>` : ""}
      ${!kat ? `<p class="warnbox">In der MwSt.-Erklärung ist noch nichts angekreuzt. Unten auswählen.</p>` : ""}
      <form class="karte form" id="wv-form">
        <div class="felder">
          <label class="feld"><span>Arbeiten / Werk</span><input name="wvWerk" value="${esc(b.wvWerk || f.wvWerk || STANDARD_WERK)}"></label>
          <label class="feld halb"><span>Vertrags-Nr. (optional)</span><input name="wvNr" value="${esc(b.wvNr || "")}"></label>
          <label class="feld halb"><span>Datum (leer = von Hand)</span><input name="wvDatum" type="date" value="${esc(b.wvDatum || "")}"></label>
          <label class="feld halb"><span>Verrechnung</span><select name="wvArt">
            <option value="abmass" ${(b.wvArt || "abmass") === "abmass" ? "selected" : ""}>Auf Abmaß (Angebotspreise)</option>
            <option value="pauschal" ${b.wvArt === "pauschal" ? "selected" : ""}>Pauschalpreis</option>
            <option value="offen" ${b.wvArt === "offen" ? "selected" : ""}>Nichts ankreuzen</option>
          </select></label>
          <label class="feld halb" ${b.wvArt === "pauschal" ? "" : "hidden"}><span>Pauschalpreis € (netto)</span><input name="wvPauschal" inputmode="decimal" value="${esc(b.wvPauschal || "")}"></label>
          <label class="feld"><span>MwSt.-Erklärung – angekreuzt wird</span><select name="mwstKategorie">
            <option value="">– nichts –</option>
            ${MWST.map((m) => `<option value="${m.k}" ${m.k === b.mwstKategorie ? "selected" : ""}>${esc(m.kurz)} (${esc(m.satz)})</option>`).join("")}
          </select></label>
          <label class="feld"><span>Sonstige Vereinbarungen</span><textarea name="wvSonstiges" rows="2">${esc(b.wvSonstiges || "")}</textarea></label>
          ${b.projekt ? `<label class="feld check"><input type="checkbox" name="wvProjekt" ${b.wvProjekt ? "checked" : ""}><span>Bauvorhaben (Projekttitel) in den Vertrag schreiben</span></label>` : ""}
        </div>
        <div class="knopfreihe"><button class="btn klein-btn" type="button" data-kunde>${ic("pencil")} Kundendaten</button></div>
      </form>
    </div>
    <div class="dok-rahmen">${dokumentHtml(b, f)}</div>`;

  const form = $("#wv-form");
  const neu = () => ansicht(kopf, inhalt, id);
  form.onsubmit = (e) => e.preventDefault();
  form.addEventListener("change", async (e) => {
    const n = e.target.name;
    if (!n) return;
    await store.speichern({ ...store.get(id), [n]: e.target.type === "checkbox" ? e.target.checked : e.target.value.trim() });
    neu();
  });
  inhalt.querySelectorAll("[data-kunde]").forEach((el) => (el.onclick = (e) => { e.preventDefault(); kundeBearbeiten(store.get(id)).then(neu); }));

  const melden = (text) => {
    pdfMeldung = { id, text, zeit: Date.now() };
    const el = $("#pdf-meldung");
    if (el && location.hash.startsWith(`#/werkvertrag/${id}`)) el.textContent = text;
  };
  const ablegen = async () => {
    melden("PDF wird in der Baustelle abgelegt …");
    try {
      await sync.jetzt(); // erst abgleichen, damit der Server die (evtl. neue) Baustelle kennt
      const res = await sync.roh("/api/dokument/pdf", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ baustelleId: id, art: "werkvertrag", nummer: "", datum: heute(), titel, html: $(".dok").outerHTML }),
      }, 120000);
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.fehler || "Fehler " + res.status);
      await store.speichern({ ...store.get(id), wvErstellt: heute() });
      melden(`✓ „${j.name}“ in der Baustelle abgelegt (Anhänge und Kundenordner).`);
      sync.bald();
    } catch (e) {
      melden("PDF nicht abgelegt: " + (e.message === "Failed to fetch" || e.name === "AbortError" ? "der Server zu Hause ist gerade nicht erreichbar." : e.message));
    }
  };
  $("#pdf-ablegen").onclick = ablegen;
  $("#drucken").onclick = () => {
    ablegen();
    const alterTitel = document.title;
    document.title = titel.replace(/[\\/:*?"<>|]/g, "-");
    print();
    document.title = alterTitel;
  };
}
