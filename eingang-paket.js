#!/usr/bin/env node
// =====================================================================
//  Werkzeug für Claude (nicht für den PC): E-Mail-Einträge vorbereiten.
//  Nutzt dieselben Anweisungen und Prüfungen wie die App.
//
//    node eingang-paket.js anweisungen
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
  for (const [titel, anweisung, schema] of [
    ["E-MAIL EINORDNEN (einordnung)", ki.MAIL_ANWEISUNG, ki.MAIL_SCHEMA],
    ["PLAN AUSLESEN (daten bei art = plan)", ki.PLAN_ANWEISUNG, ki.PLAN_SCHEMA],
    ["ANGEBOT/LIEFERSCHEIN/RECHNUNG AUSLESEN (daten bei art = angebot)", ki.ANGEBOT_ANWEISUNG, ki.ANGEBOT_SCHEMA],
  ]) console.log(`===== ${titel} =====\n${anweisung}\n\nJSON-Schema:\n${JSON.stringify(schema)}\n`);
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
  console.error("Aufruf: node eingang-paket.js anweisungen | packen entwurf.json zielordner | ergebnis entwurf.json zielordner");
  process.exit(1);
}
