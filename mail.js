// =====================================================================
//  E-Mail-Eingang (Gmail über IMAP)
//  Schaut regelmäßig ins Postfach (nur lesen – Mails bleiben ungelesen,
//  nichts wird verschoben oder gelöscht). Mails mit Plänen/Angeboten als
//  Anhang werden von der KI eingeordnet; daraus entsteht eine Baustelle
//  mit Dateien und Vorschlägen (Maße/Material), die man in der App prüft.
// =====================================================================
"use strict";
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const ki = require("./ki");
const eingang = require("./eingang");

let ImapFlow = null, simpleParser = null;
try {
  ({ ImapFlow } = require("imapflow"));
  ({ simpleParser } = require("mailparser"));
} catch {
  // Pakete noch nicht installiert – E-Mail-Eingang bleibt aus
}

const INTERVALL = 5 * 60 * 1000;           // alle 5 Minuten
const MAX_ANHAENGE = 8;
const MAX_KI_BILD = 4.5 * 1024 * 1024;     // größere Fotos werden gespeichert, aber nicht ausgewertet
const MAX_KI_PDF = 20 * 1024 * 1024;
const STANDARD_LIEFERANTEN = ["Innerhofer", "Bauexpert"];

const norm = (s) => String(s || "").toLowerCase().replace(/[^a-zäöüß0-9]/g, "");
// Einträge "Name" oder "Name; E-Mail" (bzw. "Name <E-Mail>")
function lieferantenListe(k) {
  return (Array.isArray(k.lieferanten) ? k.lieferanten : STANDARD_LIEFERANTEN).map((x) => {
    const t = String(x).trim();
    const email = (t.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/) || [""])[0];
    return { name: t.split(/[;<,]/)[0].trim() || email, email };
  }).filter((l) => l.name);
}
const lieferanten = (k) => lieferantenListe(k).map((l) => l.name);
// Passt ein Name/Absender zu einem der Lieferanten (oder zur eigenen Firma)?
function istFremd(text, namen) {
  const t = norm(text);
  return !!t && namen.some((n) => { const x = norm(n); return x.length >= 4 && (t.includes(x) || (t.length >= 6 && x.includes(t))); });
}

let konfigDatei, dateiOrdner, api;
let laeuft = false;
let letzterFehler = "";
let letzterAbruf = null;

function init({ datenOrdner, neuerDatensatz, aendern, alle, cloudOrdner }) {
  konfigDatei = path.join(datenOrdner, "mail.json");
  dateiOrdner = path.join(datenOrdner, "dateien");
  fs.mkdirSync(dateiOrdner, { recursive: true });
  api = { neuerDatensatz, aendern, alle };
  setTimeout(pruefen, 15000);
  setInterval(pruefen, INTERVALL);
  eingang.init({
    datenOrdner, alle, cloudOrdner, ablegen: ausClaude, dateiPfad, ergebnisAblegen,
    mailKonfig: () => { const k = konfig(); return { eingang: eingangsWeg(k), eigeneFirma: firmenName(), lieferanten: lieferanten(k) }; },
    melden: (eintrag) => { const k = konfig(); verlauf(k, eintrag); konfigSpeichern(k); },
  });
}

const firmenName = () => api.alle().find((r) => r.id === "firma")?.name || "";
// Wer wertet die Mails aus? "claude" (über das Claude-Abo, Standard) · "schluessel" (API-Schlüssel, IMAP) · "aus"
const eingangsWeg = (k) => (k.aktiv ? "schluessel" : k.eingang === "aus" ? "aus" : "claude");

function konfig() {
  try { return JSON.parse(fs.readFileSync(konfigDatei, "utf8")); } catch { return {}; }
}
function konfigSpeichern(k) {
  fs.writeFileSync(konfigDatei, JSON.stringify(k, null, 1), { mode: 0o600 });
}
// Nur den Fortschritt des Abrufs speichern. Wurden die Einstellungen währenddessen neu
// gespeichert (anderer Zeitstempel), bleiben sie unangetastet – nur der Verlauf kommt dazu.
function fortschrittSpeichern(k) {
  const aktuell = konfig();
  const neueEintraege = (k.verlauf || []).filter((v) => !(aktuell.verlauf || []).some((a) => a.zeit === v.zeit && a.text === v.text));
  aktuell.verlauf = [...neueEintraege, ...(aktuell.verlauf || [])].sort((x, y) => y.zeit.localeCompare(x.zeit)).slice(0, 30);
  if (aktuell.gespeichertAm === k.gespeichertAm) {
    aktuell.letzteUid = k.letzteUid;
    aktuell.uidValidity = k.uidValidity;
  }
  konfigSpeichern(aktuell);
}

function verlauf(k, eintrag) {
  k.verlauf = [{ zeit: new Date().toISOString(), ...eintrag }, ...(k.verlauf || [])].slice(0, 30);
}

function status() {
  const k = konfig();
  return {
    paket: !!(ImapFlow && simpleParser), aktiv: !!k.aktiv, email: k.email || "", hatPasswort: !!k.passwort,
    lieferanten: Array.isArray(k.lieferanten) ? k.lieferanten : STANDARD_LIEFERANTEN, lieferantenListe: lieferantenListe(k),
    laeuft, letzterAbruf, fehler: letzterFehler, eingang: eingangsWeg(k), claude: eingang.status(), verlauf: (k.verlauf || []).slice(0, 10),
  };
}

function verbindung(k) {
  return new ImapFlow({
    // Standard Gmail; die Umgebungsvariablen sind nur für Tests mit einem Test-Mailserver
    host: process.env.MAIL_IMAP_HOST || "imap.gmail.com", port: Number(process.env.MAIL_IMAP_PORT) || 993,
    secure: process.env.MAIL_IMAP_SECURE !== "0", ...(process.env.MAIL_IMAP_SECURE === "0" ? { doSTARTTLS: false } : {}),
    auth: { user: k.email, pass: k.passwort }, logger: false,
    connectionTimeout: 20000, greetingTimeout: 15000,
  });
}

// Einstellungen speichern und die Verbindung gleich testen.
// Beim Einschalten werden nur NEUE Mails verarbeitet (optional: die letzten X Tage einmal mit).
async function einstellungen({ email, passwort, aktiv, eingang: wahl, tage, lieferanten: liste }) {
  // Ältere App-Stände auf dem Handy schicken nur "aktiv"
  if (["claude", "schluessel", "aus"].includes(wahl)) aktiv = wahl === "schluessel";
  if (!ImapFlow && (aktiv || passwort)) throw new Error("Auf dem PC fehlen noch die Pakete für den E-Mail-Eingang. Server einmal mit start-windows.bat neu starten (mit Internet).");
  const k = konfig();
  k.email = String(email || k.email || "").trim();
  if (passwort) k.passwort = String(passwort).replace(/\s+/g, "");
  k.aktiv = !!aktiv;
  if (wahl === "claude" || wahl === "aus") k.eingang = wahl;
  if (Array.isArray(liste)) k.lieferanten = liste.map((x) => String(x).trim()).filter(Boolean);
  if (k.aktiv || passwort) {
    if (!k.email || !k.passwort) throw new Error("Bitte Gmail-Adresse und App-Passwort eintragen.");
    const c = verbindung(k);
    try {
      await c.connect();
    } catch (e) {
      throw new Error(e.authenticationFailed || /auth/i.test(e.message)
        ? "Anmeldung bei Gmail fehlgeschlagen. Bitte ein App-Passwort verwenden (nicht das normale Passwort)."
        : "Keine Verbindung zu Gmail: " + e.message);
    }
    try {
      const lock = await c.getMailboxLock("INBOX", { readOnly: true });
      try {
        const box = c.mailbox;
        k.uidValidity = String(box.uidValidity);
        k.letzteUid = box.uidNext - 1;
        const t = Number(tage) || 0;
        if (t > 0) {
          const uids = await c.search({ since: new Date(Date.now() - t * 864e5) }, { uid: true });
          if (uids && uids.length) k.letzteUid = Math.min(...uids) - 1;
        }
      } finally {
        lock.release();
      }
    } finally {
      await c.logout().catch(() => {});
    }
    if (k.aktiv) verlauf(k, { text: `E-Mail-Eingang eingeschaltet${Number(tage) ? ` (inkl. der letzten ${tage} Tage)` : ""}` });
  }
  k.gespeichertAm = new Date().toISOString();
  konfigSpeichern(k);
  letzterFehler = "";
  setTimeout(pruefen, 1000);
  return status();
}

// ---------- Abruf ----------
async function pruefen() {
  const k = konfig();
  if (!k.aktiv) return eingang.abholen();
  if (laeuft || !k.aktiv || !ImapFlow || !k.email || !k.passwort) return;
  if (!ki.status().schluessel || !ki.status().paket) { letzterFehler = "Der KI-Assistent ist nicht eingerichtet (API-Schlüssel fehlt)."; return; }
  laeuft = true;
  try {
    // 1. Neue Mails holen (Gmail-Verbindung nur kurz offen)
    const neu = [];
    const c = verbindung(k);
    try {
      await c.connect();
      const lock = await c.getMailboxLock("INBOX", { readOnly: true });
      try {
        const box = c.mailbox;
        if (String(box.uidValidity) !== String(k.uidValidity)) {
          // Postfach wurde neu nummeriert – ab jetzt weiter, nichts doppelt
          k.uidValidity = String(box.uidValidity);
          k.letzteUid = box.uidNext - 1;
        }
        if (box.uidNext - 1 > (k.letzteUid || 0)) {
          for await (const m of c.fetch(`${(k.letzteUid || 0) + 1}:*`, { uid: true, source: true }, { uid: true })) {
            if (m.uid > (k.letzteUid || 0) && neu.length < 25) neu.push({ uid: m.uid, source: m.source });
          }
        }
      } finally {
        lock.release();
      }
    } finally {
      await c.logout().catch(() => {});
    }
    // 2. Auswerten (kann pro Mail eine Weile dauern)
    neu.sort((a, b) => a.uid - b.uid);
    for (const m of neu) {
      const weiter = await verarbeiten(m.source, k);
      if (!weiter) break; // vorübergehender Fehler: diese Mail beim nächsten Mal erneut
      k.letzteUid = m.uid;
      fortschrittSpeichern(k);
    }
    letzterFehler = "";
  } catch (e) {
    letzterFehler = e.authenticationFailed ? "Anmeldung bei Gmail fehlgeschlagen (App-Passwort prüfen)." : "Abruf fehlgeschlagen: " + e.message;
    console.error("E-Mail:", letzterFehler);
  } finally {
    letzterAbruf = new Date().toISOString();
    laeuft = false;
    fortschrittSpeichern(k);
  }
}

const TYP = { pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif" };
function anhangTyp(a) {
  const ext = (path.extname(a.filename || "").slice(1) || "").toLowerCase();
  const mime = (a.contentType || "").toLowerCase();
  if (Object.values(TYP).includes(mime)) return mime;
  if (TYP[ext] && (mime === "application/octet-stream" || !mime)) return TYP[ext];
  return null;
}

// Gibt false zurück, wenn es später noch einmal versucht werden soll
async function verarbeiten(source, k) {
  const mail = await simpleParser(source);
  const von = mail.from?.value?.[0] || {};
  if (von.address && k.email && von.address.toLowerCase() === k.email.toLowerCase()) return true; // eigene Mails
  const anhaenge = (mail.attachments || [])
    .map((a) => ({ ...a, mime: anhangTyp(a) }))
    .filter((a) => a.mime && (a.mime === "application/pdf" ? a.size > 1000 : a.size > (a.related ? 150000 : 20000)))
    .slice(0, MAX_ANHAENGE);
  if (!anhaenge.length) return true;

  const betreff = mail.subject || "(ohne Betreff)";
  const datum = mail.date ? new Date(mail.date) : new Date();
  const fuerKi = anhaenge.filter((a) => a.size <= (a.mime === "application/pdf" ? MAX_KI_PDF : MAX_KI_BILD));

  // Kommt die Mail von einem Lieferanten? Dann ist der Kunde der im Dokument genannte Endkunde.
  const eigeneFirma = firmenName();
  const absender = [von.name, von.address].filter(Boolean).join(" ");
  const lieferant = lieferanten(k).find((l) => istFremd(absender, [l])) || null;

  let einordnung;
  try {
    einordnung = await ki.mailEinordnen({
      lieferant, eigeneFirma,
      betreff, von: absender, datum: datum.toLocaleDateString("de-DE"),
      text: (mail.text || "").slice(0, 20000),
      anhaenge: fuerKi.map((a) => ({ name: a.filename || "Anhang", mime: a.mime, datei: a.content.toString("base64") })),
    });
  } catch (e) {
    const spaeter = !(e instanceof ki.KiFehler) || e.status >= 429;
    verlauf(k, { betreff, text: (spaeter ? "Später erneut: " : "Übersprungen: ") + e.message });
    console.error("E-Mail-KI:", e.message);
    return !spaeter;
  }
  if (!einordnung.relevant) {
    verlauf(k, { betreff, text: "Keine Anfrage – " + (einordnung.grund || "nicht relevant") });
    return true;
  }
  await ablegen({
    von, absender, betreff, datum, text: mail.text || "", anhaenge, fuerKi, einordnung, lieferant, eigeneFirma,
    auslesen: (a, art, b) => (art === "plan"
      ? ki.planAuslesen({ datei: a.content.toString("base64"), mime: a.mime })
      : ki.angebotAuslesen({
        datei: a.content.toString("base64"), mime: a.mime,
        arbeiten: ki.arbeitenAusPreisliste(api.alle()), vorhanden: ki.materialAufBaustelle(api.alle(), b.id), firma: eigeneFirma,
      })),
  }, k);
  return true;
}

// Nur auf Material dieser Baustelle verweisen und nur Arbeiten aus der eigenen Preisliste vorschlagen
function nurBekanntes(daten, baustelleId) {
  const da = new Set(ki.materialAufBaustelle(api.alle(), baustelleId).map((m) => m.id));
  const arbeiten = new Set(ki.arbeitenAusPreisliste(api.alle()).map((x) => x.name));
  return {
    ...daten,
    positionen: daten.positionen.map((x) => (da.has(x.bezug) ? x : { ...x, bezug: null })),
    arbeiten: daten.arbeiten.filter((x) => arbeiten.has(x.name)),
  };
}

const belegAngaben = (daten, lieferantName = "") => ({
  lieferant: daten.lieferant || lieferantName || "", dokumentart: daten.dokumentart || "", preisart: daten.preisart || "",
  nummer: daten.angebotsnummer || "", belegDatum: daten.datum || "",
});

// Ergebnis zu einem Plan oder Beleg, der in der App „über Claude“ eingelesen wurde
function ergebnisAblegen(datei, { daten, grund }) {
  const art = datei.wartet.art;
  if (!daten) { api.aendern(datei.id, { wartet: null, nichtAuswertbar: String(grund).slice(0, 300) }); return; }
  const sauber = art === "angebot" ? nurBekanntes(daten, datei.baustelleId) : daten;
  api.neuerDatensatz({ typ: "vorschlag", baustelleId: datei.baustelleId, art, dateiId: datei.id, dateiName: datei.name || "", quelle: "auftrag", daten: sauber });
  api.aendern(datei.id, { wartet: null, nichtAuswertbar: "", ...(art === "angebot" ? belegAngaben(sauber) : {}) });
}

// Von Claude fertig ausgewertete Mail (siehe eingang.js) genauso ablegen wie eine selbst ausgewertete
async function ausClaude(p) {
  const k = konfig();
  const von = { name: p.von.name, address: p.von.adresse };
  const absender = [von.name, von.address].filter(Boolean).join(" ");
  await ablegen({
    von, absender, betreff: p.betreff || "(ohne Betreff)", datum: new Date(p.datum), text: p.text,
    anhaenge: p.anhaenge, fuerKi: p.anhaenge, einordnung: p.einordnung,
    lieferant: lieferanten(k).find((l) => istFremd(absender, [l])) || null, eigeneFirma: firmenName(),
    auslesen: async (a, art, b) => {
      if (!a.daten) throw new Error("nicht auswertbar");
      return art === "angebot" ? nurBekanntes(a.daten, b.id) : a.daten;
    },
  }, k);
  konfigSpeichern(k);
}

// Eingeordnete Mail in die App übernehmen: Baustelle finden oder anlegen, Anhänge ablegen, Vorschläge zum Prüfen
async function ablegen({ von, absender, betreff, datum, text: mailText, anhaenge, fuerKi, einordnung, lieferant, eigeneFirma, auslesen }, k) {
  // Lieferanten und die eigene Firma sind nie der Kunde – auch wenn die KI sie so eingetragen hat
  const fremd = [...lieferanten(k), einordnung.lieferant, eigeneFirma].filter(Boolean);
  const vomLieferanten = !!(lieferant || einordnung.lieferant);
  let kunde = einordnung.kunde_name && !istFremd(einordnung.kunde_name, fremd) ? einordnung.kunde_name : "";
  if (!kunde && !vomLieferanten && von.name && !istFremd(absender, fremd)) kunde = von.name;
  const lieferantName = lieferant || einordnung.lieferant || "";

  // Baustelle desselben Kunden finden (noch nicht fertig, keine Lieferanten-„Baustelle“) oder neu anlegen
  const kn = norm(kunde);
  let b = kn.length >= 4 && api.alle().find((r) => r.typ === "baustelle" && !r.deleted && r.status !== "fertig" &&
    norm(r.kunde) && !istFremd(r.kunde, fremd) &&
    (norm(r.kunde) === kn || (Math.min(norm(r.kunde).length, kn.length) >= 6 && (norm(r.kunde).includes(kn) || kn.includes(norm(r.kunde))))));
  const kopf = `📧 E-Mail vom ${datum.toLocaleDateString("de-DE")} von ${von.name || von.address || "?"}: ${betreff}`;
  const notiz = [kopf, einordnung.zusammenfassung, !kunde && "⚠ Kunde im Dokument nicht erkannt – bitte unter ✎ Bearbeiten eintragen."].filter(Boolean).join("\n");
  const titelOk = einordnung.titel && !istFremd(einordnung.titel.replace(/^(angebot|offerta|preventivo)\s*/i, ""), fremd);
  if (b) {
    b = api.aendern(b.id, { notiz: [b.notiz, notiz].filter(Boolean).join("\n\n") });
  } else {
    b = api.neuerDatensatz({
      typ: "baustelle", status: "geplant", quelle: "email",
      name: (titelOk && einordnung.titel) || kunde || (lieferantName ? `Angebot ${lieferantName} vom ${datum.toLocaleDateString("de-DE")}` : betreff),
      kunde, adresse: einordnung.kunde_adresse || "", telefon: kunde ? einordnung.kunde_telefon || "" : "",
      email: einordnung.kunde_email && !istFremd(einordnung.kunde_email, fremd) ? einordnung.kunde_email : (!vomLieferanten && kunde ? von.address || "" : ""),
      notiz,
    });
  }

  // Den Mailtext selbst als Textdatei ablegen (kommt auch in den Kundenordner auf dem PC)
  {
    const id = crypto.randomBytes(16).toString("hex");
    const text = `Von: ${absender}\r\nDatum: ${datum.toLocaleString("de-DE")}\r\nBetreff: ${betreff}\r\nAnhänge: ${anhaenge.map((a) => a.filename).join(", ")}\r\n\r\n${mailText.replace(/\r?\n/g, "\r\n")}`;
    fs.writeFileSync(path.join(dateiOrdner, `${id}.txt`), "\ufeff" + text);
    api.neuerDatensatz({
      id, typ: "datei", baustelleId: b.id, name: `E-Mail ${datum.toLocaleDateString("sv-SE")} ${betreff}`.replace(/[\\/:*?"<>|]/g, "-").slice(0, 90) + ".txt",
      mime: "text/plain; charset=utf-8", endung: "txt", groesse: Buffer.byteLength(text), art: "sonstiges", quelle: "E-Mail", betreff, datum: datum.toLocaleDateString("sv-SE"),
    });
  }

  // Anhänge speichern und Pläne/Angebote auswerten
  const arten = new Map((einordnung.anhaenge || []).map((x) => [x.nr, x.art]));
  const ergebnisse = [];
  for (const [i, a] of anhaenge.entries()) {
    const id = crypto.randomBytes(16).toString("hex");
    const endung = Object.keys(TYP).find((e) => TYP[e] === a.mime) || "bin";
    fs.writeFileSync(path.join(dateiOrdner, `${id}.${endung}`), a.content);
    const kiNr = fuerKi.indexOf(a) + 1; // Nummer, unter der die KI den Anhang gesehen hat
    const art = kiNr ? arten.get(kiNr) || "sonstiges" : "sonstiges";
    api.neuerDatensatz({
      id, typ: "datei", baustelleId: b.id, name: a.filename || `Anhang ${i + 1}.${endung}`, mime: a.mime, endung,
      groesse: a.size, art, quelle: "E-Mail", betreff, datum: datum.toLocaleDateString("sv-SE"),
      hash: crypto.createHash("sha1").update(a.content).digest("hex"), // damit dasselbe Dokument nicht doppelt abgelegt wird
    });
    if (!kiNr) { ergebnisse.push(`${a.filename}: zu groß für die Auswertung`); continue; }
    if (art !== "plan" && art !== "angebot") continue;
    try {
      const daten = await auslesen(a, art, b);
      api.neuerDatensatz({ typ: "vorschlag", baustelleId: b.id, art, dateiId: id, dateiName: a.filename || "", daten });
      // Angaben zum Beleg gleich am Anhang merken (Liste „Belege vom Lieferanten“ bei Material und Angebot)
      if (art === "angebot") api.aendern(id, belegAngaben(daten, lieferantName));
      const dokName = { auftragsbestaetigung: "Auftragsbestätigung", lieferschein: "Lieferschein", rechnung: "Rechnung" }[daten.dokumentart] || "Angebot";
      ergebnisse.push(`${a.filename}: ${art === "plan" ? "Plan" : dokName} ausgelesen`);
    } catch (e) {
      ergebnisse.push(`${a.filename}: ${e.message}`);
    }
  }
  verlauf(k, { betreff, text: `→ Baustelle „${b.name}“ · ${anhaenge.length} Anhang/Anhänge${ergebnisse.length ? " · " + ergebnisse.join("; ") : ""}` });
  console.log(`${new Date().toLocaleTimeString("de-DE")}  E-Mail eingelesen: ${betreff} → ${b.name}`);
}

function dateiPfad(id) {
  if (!/^[a-f0-9]{32}$/.test(id)) return null;
  const f = fs.readdirSync(dateiOrdner).find((n) => n.startsWith(id + "."));
  return f ? path.join(dateiOrdner, f) : null;
}

// ---------- Senden (Gmail SMTP, gleiches App-Passwort) ----------
let nodemailer = null;
try { nodemailer = require("nodemailer"); } catch { /* Paket fehlt */ }

async function senden({ an, cc, betreff, text, dateiIds = [] }) {
  const k = konfig();
  if (!nodemailer) throw new Error("Auf dem PC fehlt das Paket zum Senden. Server einmal mit start-windows.bat neu starten (mit Internet).");
  if (!k.email || !k.passwort) throw new Error("Zum Senden bitte unter Mehr → E-Mail (Gmail) die Gmail-Adresse und das App-Passwort eintragen.");
  const adressen = String(an || "").split(/[;,\s]+/).filter(Boolean);
  if (!adressen.length || adressen.some((a) => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(a))) throw new Error("Bitte eine gültige E-Mail-Adresse beim Empfänger eintragen.");
  const anhaenge = [];
  for (const id of dateiIds) {
    const pfad = dateiPfad(id);
    const rec = api.alle().find((r) => r.id === id);
    if (pfad && rec) anhaenge.push({ filename: rec.name || path.basename(pfad), path: pfad });
  }
  const test = process.env.MAIL_SMTP_HOST;
  const transport = nodemailer.createTransport(test
    ? { host: test, port: Number(process.env.MAIL_SMTP_PORT) || 2525, secure: false, ignoreTLS: true, auth: { user: k.email, pass: k.passwort } }
    : { host: "smtp.gmail.com", port: 465, secure: true, auth: { user: k.email, pass: k.passwort } });
  const firma = api.alle().find((r) => r.id === "firma")?.name;
  try {
    await transport.sendMail({
      from: firma ? { name: firma, address: k.email } : k.email,
      to: adressen.join(", "), cc: cc || undefined, subject: betreff || "", text: text || "", attachments: anhaenge,
    });
  } catch (e) {
    throw new Error(/auth|535|534/i.test(e.message) ? "Gmail hat die Anmeldung abgelehnt – bitte das App-Passwort prüfen." : "Senden fehlgeschlagen: " + e.message);
  }
  const k2 = konfig();
  verlauf(k2, { betreff, text: `📤 Gesendet an ${adressen.join(", ")}${anhaenge.length ? ` (${anhaenge.length} Anhang/Anhänge)` : ""}` });
  konfigSpeichern(k2);
  console.log(`${new Date().toLocaleTimeString("de-DE")}  E-Mail gesendet an ${adressen.join(", ")}: ${betreff}`);
  return { ok: true };
}

module.exports = { init, status, einstellungen, pruefen, dateiPfad, verarbeiten, senden };
