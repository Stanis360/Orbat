#!/usr/bin/env node
// =====================================================================
//  Werkzeug für Claude (nicht für den PC): Mails und Aufträge aus der App vorbereiten.
//  Nutzt dieselben Anweisungen und Prüfungen wie die App.
//
//    node eingang-paket.js anweisungen [mail,plan,angebot,eigenes-angebot,konzession,diktat]
//    node eingang-paket.js packen entwurf.json zielordner
//
//    node eingang-paket.js ergebnis entwurf.json zielordner
//      (zu auftrag-<id>.json aus der App: { id, art, daten } oder { id, art, daten: null, grund })
//
//  entwurf.json: { id, von: {name, adresse}, betreff, datum, text, einordnung,
//                  anhaenge: [{ name, mime, pfad, daten }] }
//  Ergebnis im Zielordner: die Anhänge und mail-<id>.json. Ausgegeben wird
//  je Datei eine Zeile "sha256 <Tab> Typ <Tab> Pfad" in der Reihenfolge zum Hochladen.
// =====================================================================
"use strict";
const fs = require("fs");
const path = require("path");
const ki = require("./ki");
const { pruefePaket, pruefeErgebnis, sha256, VERSION, ENDUNGEN } = require("./eingang");

const [befehl, quelle, ziel] = process.argv.slice(2);
if (befehl === "anweisungen") {
  const zeigen = (titel, anweisung, schema) => console.log(`===== ${titel} =====\n${anweisung}\n\nJSON-Schema:\n${JSON.stringify(schema)}\n`);
  const TITEL = {
    plan: "PLAN AUSLESEN (art = plan, auch Mail-Anhänge)",
    angebot: "ANGEBOT/LIEFERSCHEIN/RECHNUNG VOM LIEFERANTEN AUSLESEN (art = angebot, auch Mail-Anhänge)",
    "eigenes-angebot": "EIGENES ALTES ANGEBOT AUSLESEN (art = eigenes-angebot): Baustellen und Preisliste stehen im Auftrag, die eigene Firma (nie der Kunde) in vorgaben.txt",
    konzession: "BAUKONZESSION AUSLESEN (art = konzession): alle Dateien des Auftrags sind Seiten desselben Dokuments, Baustellen stehen im Auftrag, die eigene Firma (nie ein Bauherr) in vorgaben.txt",
    diktat: "DIKTAT AUSWERTEN (art = diktat, ohne Datei): Text, heutiges Datum, vorgegebene Baustelle (baustelleId), Baustellen, Preisliste, Stundensätze und Personen stehen im Auftrag",
  };
  const nur = quelle ? quelle.split(",") : ["mail", ...Object.keys(ki.AUFTRAEGE)]; // z.B. "anweisungen diktat,plan"
  if (nur.includes("mail")) zeigen("E-MAIL EINORDNEN (einordnung)", ki.MAIL_ANWEISUNG, ki.MAIL_SCHEMA);
  for (const [art, a] of Object.entries(ki.AUFTRAEGE)) if (nur.includes(art)) zeigen(TITEL[art], a.anweisung, a.schema);
} else if (befehl === "packen" && quelle && ziel) {
  const e = JSON.parse(fs.readFileSync(quelle, "utf8"));
  const relevant = !!e.einordnung?.relevant;
  const inhalte = [];
  // Von nicht relevanten Mails geht nur Betreff und Grund mit, kein Text und kein Anhang
  const anhaenge = !relevant ? [] : (e.anhaenge || []).map((a, i) => {
    if (!ENDUNGEN[a.mime]) throw new Error(`Anhang ${i + 1}: Dateityp ${a.mime} wird nicht unterstützt`);
    const inhalt = fs.readFileSync(a.pfad);
    const datei = `${e.id}-${i + 1}.${ENDUNGEN[a.mime]}`;
    inhalte.push({ datei, mime: a.mime, inhalt });
    return { nr: i + 1, name: a.name, mime: a.mime, datei, sha256: sha256(inhalt), daten: a.daten ?? null };
  });
  const paket = {
    version: VERSION, id: e.id, von: e.von, betreff: e.betreff, datum: e.datum, text: relevant ? String(e.text || "").slice(0, 20000) : "",
    einordnung: relevant ? e.einordnung : { ...e.einordnung, anhaenge: [] }, anhaenge,
  };
  const falsch = pruefePaket(paket);
  if (falsch) { console.error("FEHLER: " + falsch); process.exit(1); }
  fs.mkdirSync(ziel, { recursive: true });
  inhalte.push({ datei: `mail-${e.id}.json`, mime: "application/json", inhalt: Buffer.from(JSON.stringify(paket, null, 1)) }); // zuletzt
  for (const x of inhalte) {
    const pfad = path.resolve(ziel, x.datei);
    fs.writeFileSync(pfad, x.inhalt);
    console.log([sha256(x.inhalt), x.mime, pfad].join("\t"));
  }
} else if (befehl === "ergebnis" && quelle && ziel) {
  const { id, art, daten = null, grund = "" } = JSON.parse(fs.readFileSync(quelle, "utf8"));
  const ergebnis = { version: VERSION, id, art, daten, grund };
  const falsch = pruefeErgebnis(ergebnis);
  if (falsch) { console.error("FEHLER: " + falsch); process.exit(1); }
  fs.mkdirSync(ziel, { recursive: true });
  const pfad = path.resolve(ziel, `ergebnis-${id}.json`), inhalt = JSON.stringify(ergebnis, null, 1);
  fs.writeFileSync(pfad, inhalt);
  console.log([sha256(inhalt), "application/json", pfad].join("\t"));
} else {
  console.error("Aufruf: node eingang-paket.js anweisungen [arten] | packen entwurf.json zielordner | ergebnis entwurf.json zielordner");
  process.exit(1);
}
