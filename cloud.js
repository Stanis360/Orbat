// =====================================================================
//  Sicherung in die Cloud
//  Legt einmal am Tag eine Sicherung in einen Ordner, den ein Cloud-
//  Programm hochlädt (z.B. "Google Drive für Desktop" → G:\Meine Ablage).
//  Gesichert werden die Daten (täglich eine Datei, 60 Tage), alle Fotos
//  und alle Anhänge. Zugangsdaten (KI-Schlüssel, Mail-Passwort) NICHT.
// =====================================================================
"use strict";
const fs = require("fs");
const path = require("path");
const os = require("os");

const TAGE_BEHALTEN = 60;
const LEBENSZEICHEN_ABSTAND = 10 * 60 * 1000; // alle 10 Minuten
const LEBENSZEICHEN_DATEI = "lebenszeichen-baustellen.txt";
const START = new Date().toISOString();
let konfigDatei, datenOrdner, datenDatei, zustand = () => ({});
let laeuft = false, letzterFehler = "", letzteZahlen = null;

function init({ datenOrdner: d, datenDatei: f, zustand: z }) {
  if (z) zustand = z;
  datenOrdner = d;
  datenDatei = f;
  konfigDatei = path.join(d, "cloud.json");
  setTimeout(sichernWennNoetig, 60 * 1000);
  setInterval(sichernWennNoetig, 60 * 60 * 1000); // stündlich prüfen, ob die heutige Sicherung fehlt
  setTimeout(lebenszeichen, 15 * 1000);
  setInterval(lebenszeichen, LEBENSZEICHEN_ABSTAND);
}

// Lebenszeichen für die Zentrale (JarvisOS): eine winzige Datei im
// Sicherungsordner, damit man unterwegs sieht, ob die App läuft.
// Enthält nur Zeiten und "ok/fehler/aus", KEINE Baustellen-Daten.
function lebenszeichen() {
  const k = konfig();
  if (!k.aktiv || !k.ordner) return false;
  try {
    fs.writeFileSync(path.join(k.ordner, LEBENSZEICHEN_DATEI), JSON.stringify({
      app: "Baustellen-App", zeit: new Date().toISOString(), gestartet: START,
      sicherung: letzterFehler ? "fehler" : "ok", letzteSicherung: k.letzte || null, ...zustand(),
    }, null, 1));
    return true;
  } catch { return false; } // z.B. Google Drive gerade nicht gestartet – beim nächsten Mal wieder
}

function konfig() {
  try { return JSON.parse(fs.readFileSync(konfigDatei, "utf8")); } catch { return {}; }
}
function konfigSpeichern(k) { fs.writeFileSync(konfigDatei, JSON.stringify(k, null, 1)); }

// Google-Drive-Ordner auf diesem PC finden (Vorschlag für die Einstellungen)
function vorschlag() {
  const kandidaten = [];
  if (process.platform === "win32") {
    for (const l of "GHIJKLMNOPQRSTUVWXYZDEF") for (const n of ["Meine Ablage", "My Drive"]) kandidaten.push(`${l}:\\${n}`);
    kandidaten.push(path.join(os.homedir(), "Google Drive", "Meine Ablage"), path.join(os.homedir(), "Google Drive", "My Drive"), path.join(os.homedir(), "Google Drive"));
  } else {
    const cs = path.join(os.homedir(), "Library", "CloudStorage");
    try { for (const d of fs.readdirSync(cs)) if (d.startsWith("GoogleDrive")) kandidaten.push(path.join(cs, d, "Meine Ablage"), path.join(cs, d, "My Drive")); } catch {}
    kandidaten.push(path.join(os.homedir(), "Google Drive"));
  }
  const gefunden = kandidaten.find((k) => { try { return fs.statSync(k).isDirectory(); } catch { return false; } });
  return gefunden ? { pfad: path.join(gefunden, "Baustellen-Sicherung"), googleDrive: true } : { pfad: "", googleDrive: false };
}

function status() {
  const k = konfig();
  return { aktiv: !!k.aktiv, ordner: k.ordner || "", letzte: k.letzte || null, laeuft, fehler: letzterFehler, zahlen: letzteZahlen, vorschlag: vorschlag() };
}

function einstellungen({ ordner, aktiv }) {
  const k = konfig();
  const o = String(ordner || "").trim();
  if (aktiv) {
    if (!o || !path.isAbsolute(o)) throw new Error("Bitte einen vollständigen Ordner angeben, z.B. G:\\Meine Ablage\\Baustellen-Sicherung");
    try { fs.mkdirSync(o, { recursive: true }); fs.accessSync(o, fs.constants.W_OK); }
    catch (e) { throw new Error("Der Ordner kann nicht angelegt bzw. beschrieben werden: " + e.message); }
  }
  k.ordner = o;
  k.aktiv = !!aktiv;
  konfigSpeichern(k);
  if (k.aktiv) setTimeout(() => sichern().catch(() => {}), 500);
  return status();
}

const heute = () => new Date().toLocaleDateString("sv-SE");

function sichernWennNoetig() {
  const k = konfig();
  if (k.aktiv && k.ordner && (!k.letzte || k.letzte.slice(0, 10) !== heute())) sichern().catch(() => {});
}

// Ordner spiegeln: nur neue oder geänderte Dateien kopieren, nichts löschen
function spiegeln(von, nach) {
  let n = 0;
  if (!fs.existsSync(von)) return 0;
  fs.mkdirSync(nach, { recursive: true });
  for (const e of fs.readdirSync(von, { withFileTypes: true })) {
    const q = path.join(von, e.name), z = path.join(nach, e.name);
    if (e.isDirectory()) { n += spiegeln(q, z); continue; }
    if (!e.isFile()) continue;
    const sq = fs.statSync(q);
    let sz = null;
    try { sz = fs.statSync(z); } catch {}
    if (!sz || sz.size !== sq.size || sz.mtimeMs < sq.mtimeMs - 2000) { fs.copyFileSync(q, z); n++; }
  }
  return n;
}

async function sichern() {
  const k = konfig();
  if (!k.aktiv || !k.ordner) throw new Error("Die Sicherung ist nicht eingeschaltet.");
  if (laeuft) return status();
  laeuft = true;
  try {
    const ziel = k.ordner;
    fs.mkdirSync(path.join(ziel, "daten"), { recursive: true });
    // 1. Daten (alle Baustellen, Stunden, Material, Maße, Preisliste …) – eine Datei pro Tag
    fs.copyFileSync(datenDatei, path.join(ziel, "daten", `daten-${heute()}.json`));
    const alte = fs.readdirSync(path.join(ziel, "daten")).filter((f) => /^daten-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort();
    for (const f of alte.slice(0, Math.max(0, alte.length - TAGE_BEHALTEN))) fs.unlinkSync(path.join(ziel, "daten", f));
    // 2. Fotos und Anhänge (nur Neues)
    const fotos = spiegeln(path.join(datenOrdner, "fotos"), path.join(ziel, "fotos"));
    const dateien = spiegeln(path.join(datenOrdner, "dateien"), path.join(ziel, "dateien"));
    fs.writeFileSync(path.join(ziel, "LIES-MICH.txt"), [
      "Sicherung der Baustellen-App",
      "============================",
      "",
      "daten\\daten-JJJJ-MM-TT.json  Alle Daten eines Tages (Baustellen, Stunden, Material, Maße, Preisliste, Firmendaten …)",
      "fotos\\                       Alle Fotos in voller Größe",
      "dateien\\                     Alle Anhänge (E-Mails, Pläne, Angebote, PDFs)",
      "",
      "Wiederherstellen (z.B. auf einem neuen PC):",
      "1. Die Baustellen-App wie gewohnt installieren, den Server einmal starten und wieder beenden.",
      "2. Die gewünschte Datei aus \"daten\" in den App-Ordner nach daten\\daten.json kopieren (umbenennen).",
      "3. Die Ordner \"fotos\" und \"dateien\" in den App-Ordner nach daten\\ kopieren.",
      "4. Server starten. KI-Schlüssel, Gmail-App-Passwort und Ordner-Einstellungen in der App neu eintragen",
      "   (die werden aus Sicherheitsgründen nicht in der Cloud gesichert).",
      "",
    ].join("\r\n"));
    k.letzte = new Date().toISOString();
    konfigSpeichern({ ...konfig(), letzte: k.letzte });
    letzteZahlen = { fotos, dateien };
    letzterFehler = "";
    console.log(`${new Date().toLocaleTimeString("de-DE")}  Cloud-Sicherung fertig (${fotos} neue Fotos, ${dateien} neue Anhänge)`);
  } catch (e) {
    letzterFehler = "Sicherung fehlgeschlagen: " + e.message;
    console.error(letzterFehler);
  } finally {
    laeuft = false;
    lebenszeichen();
  }
  return status();
}

// Ordner der Sicherung, wenn sie eingeschaltet ist (auch für den E-Mail-Eingang über Claude)
const ordner = () => { const k = konfig(); return k.aktiv && k.ordner ? k.ordner : ""; };

module.exports = { init, status, ordner, einstellungen, sichern, lebenszeichen };
