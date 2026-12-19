import { ic } from "./icons.js";
// Werkvertrag für eine Baustelle – Text wie die Vorlage der Firma (Werkvertrag vorlage.odt):
// Seite 1 der Vertrag, Seite 2 die Erklärung des Auftraggebers zum MwSt.-Satz (eine Zeile angekreuzt),
// danach Haftung und Datenschutz. Drucken oder als PDF in der Baustelle ablegen (→ Kundenordner/Dokumente).
import * as store from "./store.js";
import * as sync from "./sync.js";
import { firma, kundeBearbeiten } from "./dokument.js";
import { $, esc, heute } from "./ui.js";

const STANDARD_WERK = "Liefern und verlegen der Wand und Bodenfliesen";
const STANDARD_VERRECHNUNG = "auf Abmaß";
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

let pdfMeldung = null;

// ---------- Das Dokument ----------
function dokumentHtml(b, f) {
  const firmaSatz = `der Firma ${esc(f.name || "…")}, mit Sitz in ${esc((f.adresse || "…").split("\n").map((z) => z.trim()).filter(Boolean).join(", "))}` +
    `${f.steuernr ? `, Steuernummer ${esc(f.steuernr)}` : ""}${f.ustid ? ` MwSt.-Nr. ${esc(f.ustid)}` : ""}, als ausführendes Unternehmen.`;
  const kollektiv = (f.wvKollektiv ?? STANDARD_KOLLEKTIV).replace(/\{firma\}/g, f.name || "…");
  const kreuz = (an) => `<span class="wv-box">${an ? "X" : ""}</span>`;
  const sonstiges = (b.wvSonstiges || "").trim();
  return `<article class="dok wv">
    <section class="wv-seite">
      <h1 class="wv-titel">W E R K V E R T R A G</h1>
      <p class="wv-abstand">Abgeschlossen zwischen:</p>
      <p><b>${esc(b.kunde || "…")}</b>, wohnhaft in <b>${esc(b.kundeAdresse || "…")}</b>, Steuernummer ${esc(b.kundeSteuernr || "…")} als Auftraggeber</p>
      <p class="wv-mitte">und</p>
      <p>${firmaSatz}</p>
      <p>Der unterfertigte Auftraggeber übergibt dem Unternehmen, welches übernimmt, die Ausführung der nachstehend angeführten Arbeiten oder die Herstellung des folgenden Werkes:</p>
      <p><b>${esc(b.wvWerk || f.wvWerk || STANDARD_WERK)}</b></p>
      ${b.wvProjekt && b.projekt ? `<p class="wv-projekt">Bauvorhaben: ${esc(b.projekt)}</p>` : ""}
      <p class="wv-abstand">Die Verrechnung der gegenständlichen Arbeiten erfolgt:</p>
      <p>${esc(b.wvVerrechnung || STANDARD_VERRECHNUNG)}</p>
      <p class="wv-gross">Die Durchführung der übergebenen Arbeiten erfolgt ab Auftragserteilung bzw. Übernahme durch das beauftragte Unternehmen.</p>
      <p class="wv-gross">Soweit in diesem Vertrag oder Zusatzverträgen nicht ausdrücklich festgehalten, gelten die ortsüblichen und gesetzlichen Bestimmungen.</p>
      ${kollektiv.trim() ? `<p>${esc(kollektiv)}</p>` : ""}
      <p class="wv-abstand">Sonstige Vereinbarungen:</p>
      ${sonstiges ? sonstiges.split("\n").map((z) => `<p>${esc(z)}</p>`).join("") : ""}
      <p class="wv-unterschrift">Unterschrift Auftraggeber: _____________________________________________</p>
      <p class="wv-unterschrift">Unterschrift Auftragnehmer: ____________________________________________</p>
    </section>
    <section class="wv-seite">
      <div class="wv-kasten"><b>Erklärung des Auftraggebers über den anzuwendenden MwSt. Prozentsatz</b><br><b>,,Neubau bzw. Erweiterung bzw. Wiedergewinnung”</b></div>
      <p class="wv-fett">Der unterfertigte Auftraggeber erklärt unter eigener Verantwortung und in Kenntnis der Bestimmungen zur Abgabe von unwahren Erklärung laut Art. 76 des D.P.R. Nr. 445 vom 28.12.2000 und des Art. 495 STGB, dass die Voraussetzungen zur Anwendung des begünstigten MwSt. Satzes gegeben sind, da es sich beim gegenständlichen Werkvertrag um folgenden Arbeiten handelt:</p>
      <table class="wv-tabelle">
        <thead><tr><th></th><th></th><th>MwSt</th><th>Tabelle</th></tr></thead>
        <tbody>${MWST.map((m) => `<tr>
          <td class="wv-kreuz">${kreuz(b.mwstKategorie === m.k)}</td>
          <td>${esc(m.titel)}${m.text.map((t) => `<div class="wv-klein">${esc(t)}</div>`).join("")}${(m.beschreibung || []).map((t) => `<div class="wv-beschreibung">${t}</div>`).join("")}</td>
          <td class="wv-satz">${esc(m.satz)}</td>
          <td class="wv-satz">${m.tabelle.map(esc).join("<br>")}</td>
        </tr>`).join("")}</tbody>
      </table>
      <p class="wv-fett">Sollten sich die oben angeführten Angaben und Erklärungen des Bauherrn bezüglich der Anwendung des begünstigten MwSt. Satzes ändern, verpflichtet sich der Bauherr, dies unverzüglich dem beauftragten Unternehmen mitzuteilen. Für falsche und unwahre Erklärungen und für die unterlassene Mitteilung von Änderungen verpflichtet sich der Bauherr, sämtliche damit verbundenen Folgen zu tragen.</p>
      <p class="wv-fett">Für den Fall der Aberkennung der steuerlichen Vorteile durch die Finanzbehörde verpflichtet sich der Bauherr den beauftragten Unternehmer in jeder Hinsicht schadlos zu halten, die festgestellte Mehrwertsteuer nachzuzahlen und sämtliche Strafen, Zinsen, Spesen und sonstige damit zusammenhängende Kosten zu übernehmen.</p>
      <p class="wv-fett">Laut Art. 5 Abs. 2 VPR 131/86 besteht keine Verpflichtung zur Registrierung dieses Vertrages, da der vorliegende Werkvertrag der MwSt. unterliegt.</p>
      <p class="wv-klein">Das unterfertigte Unternehmen weist darauf hin, dass es aufgrund der Begründung und Ausführung der gegenseitigen Vertragsverhältnisse im Besitz von Daten über Sie/ihre Firma ist. Hierbei handelt es sich um Daten, die im Sinne des Datenschutzgesetzes gemäß Art. 10 des Gesetzes Nr. 675/1996 als "personenbezogen" eingestuft sind und verbal bzw. schriftlich von Ihnen oder von Dritten übermittelt wurden. Das Einholen, Bearbeiten und Verwalten personenbezogener Daten erfolgt ausschließlich zum Zwecke der entsprechenden Abwicklung unserer Geschäftstätigkeit.</p>
      <p class="wv-klein">Wir weisen darauf hin, dass Ihnen alle Rechte lt. Art. 13 des Gesetzes Nr. 675/1996 bezüglich der Behandlung Ihrer Daten zustehen.</p>
      <p class="wv-unterschrift wv-zeile"><span>Datum ..............................</span><span>Unterschrift Auftraggeber............................................................................</span></p>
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
      ${!f.name ? `<p class="warnbox">Deine Firmendaten fehlen noch (Name, Adresse, Steuernummer, MwSt.-Nr.). <a class="link" href="#/einstellungen/firma">Jetzt eintragen</a></p>` : ""}
      ${fehlt.length ? `<p class="warnbox">Es fehlt noch: ${fehlt.join(", ")}. <a class="link" href="#" data-kunde>Jetzt eintragen</a></p>` : ""}
      ${cfFalsch ? `<p class="warnbox">Bei der Steuernummer ${esc(b.kundeSteuernr)} stimmt das Prüfzeichen nicht – bitte kontrollieren. <a class="link" href="#" data-kunde>Ändern</a></p>` : ""}
      ${!kat ? `<p class="warnbox">In der MwSt.-Erklärung ist noch nichts angekreuzt. Unten auswählen.</p>` : ""}
      <form class="karte form" id="wv-form">
        <div class="felder">
          <label class="feld"><span>Arbeiten / Werk</span><input name="wvWerk" value="${esc(b.wvWerk || f.wvWerk || STANDARD_WERK)}"></label>
          <label class="feld"><span>Verrechnung</span><input name="wvVerrechnung" value="${esc(b.wvVerrechnung || STANDARD_VERRECHNUNG)}" placeholder="z.B. auf Abmaß zu den Preisen des Angebotes vom … Nr. …"></label>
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
