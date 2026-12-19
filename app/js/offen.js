import { ic } from "./icons.js";
// Übersicht „Was ist offen?“: Angebote ohne Antwort (nachfassen), fertige Baustellen ohne Rechnung,
// offene Rechnungen (bezahlt abhaken, Zahlungserinnerung) und Nachkalkulation je Baustelle.
import * as store from "./store.js";
import * as preise from "./preise.js";
import * as sync from "./sync.js";
import { betraege, firma } from "./dokument.js";
import { mailDialog } from "./senden.js";
import { $, esc, zahl, fmt, euro, heute } from "./ui.js";

// Rechnungsbetrag immer netto (die Rechnung mit MwSt. macht SuperBill). Früher gemerkte Beträge waren mit MwSt. → neu rechnen.
const rechnungNetto = (b) => (b.rechnungNetto && b.rechnungBetrag != null ? b.rechnungBetrag : betraege(b).rest);
const NACHFASSEN_NACH = 10; // Tage ohne Antwort, ab denen ein Angebot zum Nachfassen markiert wird
const FAELLIG_NACH = 30; // Tage, ab denen eine Rechnung als überfällig gilt
const BEZAHLT_ZEIGEN = 60; // bezahlte Rechnungen so lange noch unten anzeigen

const tageSeit = (d) => (d ? Math.floor((new Date(heute() + "T12:00") - new Date(d.slice(0, 10) + "T12:00")) / 86400000) : null);
const kurz = (d) => (d ? new Date(d.slice(0, 10) + "T12:00").toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }) : "");
const tageText = (n) => (n == null ? "" : n <= 0 ? "heute" : n === 1 ? "gestern" : `vor ${n} Tagen`);
const z2 = (n) => (n ?? 0).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// ---------- Listen ----------
function listen() {
  const alle = store.liste("baustelle");
  const angebote = alle.filter((b) => b.angebotNr && !b.angebotAntwort && !b.rechnungNr)
    .map((b) => {
      const seit = b.angebotNachgefasst || b.angebotGesendet || b.angebotDatum;
      return { b, betrag: b.angebotBetrag ?? betraege(b).netto, seit, tage: tageSeit(seit) };
    })
    .sort((x, y) => (y.tage ?? 0) - (x.tage ?? 0));
  const ohneRechnung = alle.filter((b) => b.status === "fertig" && !b.rechnungNr && !b.keineRechnung)
    .map((b) => ({ b, betrag: betraege(b).netto }))
    .filter((x) => x.betrag > 0);
  const rechnungen = alle.filter((b) => b.rechnungNr && !b.bezahlt)
    .map((b) => ({ b, betrag: rechnungNetto(b), tage: tageSeit(b.rechnungDatum) }))
    .sort((x, y) => (y.tage ?? 0) - (x.tage ?? 0));
  const bezahlt = alle.filter((b) => b.rechnungNr && b.bezahlt && tageSeit(b.bezahlt) <= BEZAHLT_ZEIGEN)
    .sort((x, y) => y.bezahlt.localeCompare(x.bezahlt));
  return { angebote, ohneRechnung, rechnungen, bezahlt };
}

// Zahl für den Knopf auf der Startseite: was gerade etwas von dir braucht
export function zaehler() {
  const l = listen();
  return l.angebote.filter((a) => a.tage >= NACHFASSEN_NACH).length + l.ohneRechnung.length + l.rechnungen.filter((r) => r.tage >= FAELLIG_NACH).length;
}

// ---------- Nachkalkulation ----------
function kalkulation(b) {
  const s = preise.summen(b.id);
  const { netto } = betraege(b);
  const ohneEk = store.von("material", b.id).filter((m) => zahl(m.vk) != null && zahl(m.preis) == null).length;
  const ertrag = netto - s.matEk;
  return { umsatz: netto, matEk: s.matEk, std: s.std, ertrag, proStd: s.std > 0 ? ertrag / s.std : null, ohneEk, angebot: b.angebotBetrag ?? null };
}

// ---------- Ansicht ----------
export function ansicht(kopf, inhalt) {
  kopf("Offen");
  const { angebote, ohneRechnung, rechnungen, bezahlt } = listen();
  const summeOffen = rechnungen.reduce((a, r) => a + r.betrag, 0);
  const kalkAlle = store.getMeta("kalkAlle", false);
  const kalkListe = store.liste("baustelle")
    .filter((b) => kalkAlle || b.status !== "fertig" || tageSeit(new Date(b.updatedAt).toISOString()) <= 90)
    .map((b) => ({ b, k: kalkulation(b) }))
    .filter((x) => x.k.umsatz > 0 || x.k.std > 0)
    .sort((x, y) => y.b.updatedAt - x.b.updatedAt);
  const name = (b) => `<a class="link" href="#/b/${b.id}"><b>${esc(b.name)}</b></a>${b.kunde ? ` <span class="leise">· ${esc(b.kunde)}</span>` : ""}`;

  inhalt.innerHTML = `
    <h2>Angebote ohne Antwort <small class="leise">${angebote.length}</small></h2>
    <div class="liste">
      ${angebote.map(({ b, betrag, seit, tage }) => `<div class="karte offen-karte ${tage >= NACHFASSEN_NACH ? "faellig" : ""}">
        <div class="zeile"><span>${name(b)}</span><b>${euro(betrag)}</b></div>
        <div class="leise klein">Angebot Nr. ${esc(b.angebotNr)} vom ${kurz(b.angebotDatum)}${b.angebotGesendet ? ` · gesendet ${kurz(b.angebotGesendet)}` : " · noch nicht per E-Mail gesendet"}${b.angebotNachgefasst ? ` · nachgefasst ${kurz(b.angebotNachgefasst)}` : ""}</div>
        ${tage >= NACHFASSEN_NACH ? `<div class="warn klein">⏰ Seit ${tage} Tagen keine Antwort – nachfassen?</div>` : seit ? `<div class="leise klein">${b.angebotNachgefasst ? "Nachgefasst" : b.angebotGesendet ? "Gesendet" : "Erstellt"} ${tageText(tage)}</div>` : ""}
        <div class="knopfreihe">
          <button class="btn klein-btn" data-nachfassen="${b.id}">${ic("mail")} Nachfassen</button>
          <button class="btn klein-btn" data-antwort="angenommen" data-id="${b.id}">${ic("check")} Angenommen</button>
          <button class="btn klein-btn" data-antwort="abgelehnt" data-id="${b.id}">${ic("x")} Abgelehnt</button>
        </div>
      </div>`).join("") || `<p class="leise klein">Keine offenen Angebote. Ein Angebot erscheint hier, sobald du es druckst, als PDF ablegst oder sendest.</p>`}
    </div>

    ${ohneRechnung.length ? `<h2>Fertig, aber noch keine Rechnung <small class="leise">${ohneRechnung.length}</small></h2>
    <div class="liste">
      ${ohneRechnung.map(({ b, betrag }) => `<div class="karte offen-karte faellig">
        <div class="zeile"><span>${name(b)}</span><b>${euro(betrag)} <small class="leise">netto</small></b></div>
        <div class="knopfreihe"><a class="btn primaer klein-btn" href="#/dok/${b.id}/rechnung">${ic("file-text")} Rechnung schreiben</a>
          <button class="btn klein-btn" data-abgerechnet="${b.id}">${ic("check")} Schon abgerechnet</button></div>
      </div>`).join("")}
    </div>` : ""}

    <h2>Rechnungen offen <small class="leise">${rechnungen.length}${rechnungen.length ? ` · ${euro(summeOffen)}` : ""}</small></h2>
    <div class="liste">
      ${rechnungen.map(({ b, betrag, tage }) => `<div class="karte offen-karte ${tage >= FAELLIG_NACH ? "faellig" : ""}">
        <div class="zeile"><span>${name(b)}</span><b>${euro(betrag)}</b></div>
        <div class="leise klein">Rechnung Nr. ${esc(b.rechnungNr)} vom ${kurz(b.rechnungDatum)} · ${tageText(tage)}${b.rechnungGesendet ? ` · gesendet ${kurz(b.rechnungGesendet)}` : ""}${b.erinnert ? ` · erinnert ${kurz(b.erinnert)}` : ""}</div>
        ${tage >= FAELLIG_NACH ? `<div class="warn klein">⏰ Seit ${tage} Tagen offen</div>` : ""}
        <div class="knopfreihe">
          <button class="btn primaer klein-btn" data-bezahlt="${b.id}">${ic("check")} Bezahlt</button>
          <button class="btn klein-btn" data-erinnern="${b.id}">${ic("mail")} Zahlungserinnerung</button>
        </div>
      </div>`).join("") || `<p class="leise klein">Keine offenen Rechnungen.</p>`}
    </div>
    ${bezahlt.length ? `<details class="karte"><summary class="klein">Zuletzt bezahlt (${bezahlt.length})</summary>
      ${bezahlt.map((b) => `<div class="zeile klein"><span>${esc(b.name)} · Nr. ${esc(b.rechnungNr)}</span><span>${euro(rechnungNetto(b))} · ${kurz(b.bezahlt)} <button class="mini" data-unbezahlt="${b.id}" title="Doch nicht bezahlt">↺</button></span></div>`).join("")}
    </details>` : ""}

    <h2>Nachkalkulation</h2>
    <p class="leise klein">Was nach Abzug des Material-Einkaufs pro Arbeitsstunde übrig bleibt (Umsatz netto mit Nachlass − Einkaufspreise, geteilt durch die Stunden).</p>
    <div class="filter">
      <button class="chip ${kalkAlle ? "" : "aktiv"}" data-kalk="0">Laufende &amp; letzte 3 Monate</button>
      <button class="chip ${kalkAlle ? "aktiv" : ""}" data-kalk="1">Alle</button>
    </div>
    <div class="liste">
      ${kalkListe.map(({ b, k }) => {
        const abw = k.angebot ? (k.umsatz - k.angebot) / k.angebot * 100 : null;
        return `<div class="karte offen-karte">
          <div class="zeile"><span>${name(b)}</span>${k.proStd != null ? `<b>${euro(k.proStd)} <small class="leise">/ Std.</small></b>` : ""}</div>
          <div class="kennzahlen klein">
            <span>Umsatz ${euro(k.umsatz)}</span><span>Material-EK ${euro(k.matEk)}</span><span>${fmt(k.std)} Std.</span><span>bleibt ${euro(k.ertrag)}</span>
          </div>
          ${k.angebot ? `<div class="leise klein">Angebot ${euro(k.angebot)} · jetzt ${abw >= 0 ? "+" : ""}${fmt(abw, 0)} %</div>` : ""}
          ${k.ohneEk ? `<div class="warn klein">${k.ohneEk} ${k.ohneEk === 1 ? "Material-Position" : "Material-Positionen"} ohne Einkaufspreis – das Ergebnis ist zu gut.</div>` : ""}
        </div>`;
      }).join("") || `<p class="leise klein">Noch keine Baustellen mit Stunden oder Preisen.</p>`}
    </div>`;

  const neu = () => ansicht(kopf, inhalt);
  const setzen = async (id, daten) => { await store.speichern({ ...store.get(id), ...daten }); neu(); };
  inhalt.querySelectorAll("[data-antwort]").forEach((k) => (k.onclick = () => setzen(k.dataset.id, { angebotAntwort: k.dataset.antwort, angebotAntwortAm: heute() })));
  inhalt.querySelectorAll("[data-bezahlt]").forEach((k) => (k.onclick = () => setzen(k.dataset.bezahlt, { bezahlt: heute() })));
  inhalt.querySelectorAll("[data-unbezahlt]").forEach((k) => (k.onclick = () => setzen(k.dataset.unbezahlt, { bezahlt: "" })));
  // Rechnung schon anderswo (z.B. direkt in SuperBill) geschrieben: Nummer nachtragen, dann erscheint sie bei den offenen Rechnungen
  inhalt.querySelectorAll("[data-abgerechnet]").forEach((k) => (k.onclick = async () => {
    const b = store.get(k.dataset.abgerechnet);
    const nr = prompt(`Rechnungs-Nr. für „${b.name}“ (leer lassen, wenn egal):`, "");
    if (nr === null) return;
    await setzen(b.id, { rechnungNr: nr.trim() || "–", rechnungDatum: heute(), rechnungBetrag: betraege(b).rest, rechnungNetto: true });
  }));
  inhalt.querySelectorAll("[data-kalk]").forEach((k) => (k.onclick = async () => { await store.setMeta("kalkAlle", k.dataset.kalk === "1"); neu(); }));
  inhalt.querySelectorAll("[data-nachfassen]").forEach((k) => (k.onclick = () => nachfassen(store.get(k.dataset.nachfassen), neu)));
  inhalt.querySelectorAll("[data-erinnern]").forEach((k) => (k.onclick = () => erinnern(store.get(k.dataset.erinnern), neu)));
}

// PDF eines Dokuments aus den Anhängen der Baustelle (beim Drucken/Ablegen entstanden)
const pdfVon = (b, schluessel) => store.von("datei", b.id).filter((d) => d.dokSchluessel === schluessel).sort((x, y) => y.updatedAt - x.updatedAt)[0];
const gruss = () => { const f = firma(); return [f.name, f.kontakt].filter(Boolean).join("\n"); };

async function nachfassen(b, danach) {
  await sync.jetzt().catch(() => {});
  const pdf = pdfVon(b, `angebot:${b.angebotNr}`);
  const gesendet = await mailDialog({
    titel: "Angebot nachfassen",
    an: b.email || "",
    betreff: `Unser Angebot Nr. ${b.angebotNr} – ${b.name}`,
    text: `Guten Tag${b.kunde ? " " + b.kunde : ""},\n\nvor einiger Zeit haben wir Ihnen unser Angebot Nr. ${b.angebotNr} vom ${kurz(b.angebotDatum)} für „${b.name}“ geschickt. Ich wollte kurz nachfragen, ob Sie es schon anschauen konnten.\n\nBei Fragen oder Änderungswünschen melden Sie sich gerne – ich passe das Angebot gerne an.\n\nMit freundlichen Grüßen\n${gruss()}`,
    anhaenge: pdf ? [{ id: pdf.id, name: pdf.name, an: true }] : [],
    oben: (b.email ? "" : `<p class="warnbox klein">Für diese Baustelle ist noch keine E-Mail-Adresse eingetragen.</p>`)
      + (pdf ? "" : `<p class="hinweisbox klein">Das Angebot liegt noch nicht als PDF vor. Im Angebot einmal „${ic("folder")} Nur als PDF ablegen“ tippen, dann wird es hier angehängt.</p>`),
  });
  if (gesendet) { await store.speichern({ ...store.get(b.id), angebotNachgefasst: heute() }); danach(); }
}

async function erinnern(b, danach) {
  await sync.jetzt().catch(() => {});
  const f = firma();
  // ohne Betrag: die App kennt nur netto, die echte Rechnung (mit MwSt.) kommt aus SuperBill
  const anh = [pdfVon(b, `rechnung:${b.rechnungNr}`), pdfVon(b, `aufstellung:${b.rechnungNr}`)].filter(Boolean);
  const gesendet = await mailDialog({
    titel: "Zahlungserinnerung",
    an: b.email || "",
    betreff: `Zahlungserinnerung – Rechnung Nr. ${b.rechnungNr}`,
    text: `Guten Tag${b.kunde ? " " + b.kunde : ""},\n\nsicher ist es im Alltag untergegangen: Unsere Rechnung Nr. ${b.rechnungNr} vom ${kurz(b.rechnungDatum)} für „${b.name}“ ist noch offen. Wir bitten Sie, den Betrag in den nächsten Tagen zu überweisen.${f.iban ? `\n\nBankverbindung: IBAN ${f.iban}${f.bank ? " (" + f.bank + ")" : ""}` : ""}\n\nFalls Sie die Zahlung bereits veranlasst haben, betrachten Sie diese Nachricht bitte als gegenstandslos.\n\nMit freundlichen Grüßen\n${gruss()}`,
    anhaenge: anh.map((d) => ({ id: d.id, name: d.name, an: true })),
    oben: b.email ? "" : `<p class="warnbox klein">Für diese Baustelle ist noch keine E-Mail-Adresse eingetragen.</p>`,
  });
  if (gesendet) { await store.speichern({ ...store.get(b.id), erinnert: heute() }); danach(); }
}
