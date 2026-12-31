// =====================================================================
//  E-Mail: Eingang und Senden
//  Den Eingang wertet Claude über das Claude-Abo aus (siehe eingang.js).
//  Aus Mails mit Plänen/Angeboten als Anhang entsteht hier eine Baustelle
//  mit Dateien und Vorschlägen (Maße/Material), die man in der App prüft.
//  Gesendet wird über Gmail (SMTP) mit Adresse und App-Passwort.
// =====================================================================
"use strict";
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const ki = require("./ki");
const eingang = require("./eingang");
let nodemailer = null;
try { nodemailer = require("nodemailer"); } catch { /* Paket fehlt – Senden geht dann nicht */ }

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

function init({ datenOrdner, neuerDatensatz, aendern, alle, cloudOrdner }) {
  konfigDatei = path.join(datenOrdner, "mail.json");
  dateiOrdner = path.join(datenOrdner, "dateien");
  fs.mkdirSync(dateiOrdner, { recursive: true });
  api = { neuerDatensatz, aendern, alle };
  // Früher lief der Eingang über IMAP und API-Schlüssel: jetzt über Claude, aber nur Mails ab jetzt (nichts doppelt)
  const alt = konfig();
  if (alt.aktiv !== undefined) {
    if (alt.aktiv) Object.assign(alt, { eingang: "claude", mailsSeit: new Date().toISOString() });
    for (const x of ["aktiv", "letzteUid", "uidValidity", "gespeichertAm"]) delete alt[x];
    konfigSpeichern(alt);
  }
  eingang.init({
    datenOrdner, alle, cloudOrdner, ablegen: ausClaude, dateiPfad, ergebnisAblegen,
    mailKonfig: () => { const k = konfig(); return { eingang: eingangsWeg(k), eigeneFirma: firmenName(), lieferanten: lieferanten(k), mailsSeit: k.mailsSeit || "" }; },
    melden: (eintrag) => { const k = konfig(); verlauf(k, eintrag); konfigSpeichern(k); },
  });
}

const firmenName = () => api.alle().find((r) => r.id === "firma")?.name || "";
const eingangsWeg = (k) => (k.eingang === "aus" ? "aus" : "claude"); // Standard: über Claude

function konfig() {
  try { return JSON.parse(fs.readFileSync(konfigDatei, "utf8")); } catch { return {}; }
}
function konfigSpeichern(k) {
  fs.writeFileSync(konfigDatei, JSON.stringify(k, null, 1), { mode: 0o600 });
}
function verlauf(k, eintrag) {
  k.verlauf = [{ zeit: new Date().toISOString(), ...eintrag }, ...(k.verlauf || [])].slice(0, 30);
}

function status() {
  const k = konfig();
  return {
    paket: !!nodemailer, aktiv: false, email: k.email || "", hatPasswort: !!k.passwort,
    lieferanten: Array.isArray(k.lieferanten) ? k.lieferanten : STANDARD_LIEFERANTEN, lieferantenListe: lieferantenListe(k),
    eingang: eingangsWeg(k), claude: eingang.status(), verlauf: (k.verlauf || []).slice(0, 10),
  };
}

function transport(k) {
  const test = process.env.MAIL_SMTP_HOST; // nur für Tests mit einem Test-Mailserver
  return nodemailer.createTransport(test
    ? { host: test, port: Number(process.env.MAIL_SMTP_PORT) || 2525, secure: false, ignoreTLS: true, auth: { user: k.email, pass: k.passwort } }
    : { host: "smtp.gmail.com", port: 465, secure: true, connectionTimeout: 20000, auth: { user: k.email, pass: k.passwort } });
}
const anmeldungFalsch = (e) => e.code === "EAUTH" || /auth|535|534/i.test(e.message);

// Einstellungen speichern. Mit neuem Passwort wird die Anmeldung zum Senden gleich getestet.
async function einstellungen({ email, passwort, aktiv, eingang: wahl, lieferanten: liste }) {
  if (!nodemailer && passwort) throw new Error("Auf dem PC fehlt noch das Paket zum Senden. Server einmal mit start-windows.bat neu starten (mit Internet).");
  const k = konfig();
  k.email = String(email || k.email || "").trim();
  if (passwort) k.passwort = String(passwort).replace(/\s+/g, "");
  // Ältere App-Stände auf dem Handy schicken noch "aktiv" und "schluessel"
  if (wahl) k.eingang = wahl === "aus" ? "aus" : "claude";
  else if (aktiv) k.eingang = "claude";
  if (Array.isArray(liste)) k.lieferanten = liste.map((x) => String(x).trim()).filter(Boolean);
  if (passwort) {
    if (!k.email) throw new Error("Bitte auch die Gmail-Adresse eintragen.");
    try {
      await transport(k).verify();
    } catch (e) {
      throw new Error(anmeldungFalsch(e)
        ? "Anmeldung bei Gmail fehlgeschlagen. Bitte ein App-Passwort verwenden (nicht das normale Passwort)."
        : "Keine Verbindung zu Gmail: " + e.message);
    }
  }
  konfigSpeichern(k);
  setTimeout(eingang.abholen, 1000);
  return status();
}

const TYP = { pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif" };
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

// Ergebnis zu etwas, das in der App eingelesen oder diktiert wurde
function ergebnisAblegen(datei, { daten, grund }) {
  if (datei.typ === "auftrag") {
    api.aendern(datei.id, daten ? { stand: "fertig", daten, grund: "" } : { stand: "fehler", grund: String(grund).slice(0, 300) });
    return;
  }
  const art = datei.wartet.art;
  if (!daten) { api.aendern(datei.id, { wartet: null, nichtAuswertbar: String(grund).slice(0, 300) }); return; }
  const sauber = art === "angebot" ? nurBekanntes(daten, datei.baustelleId) : daten;
  api.neuerDatensatz({ typ: "vorschlag", baustelleId: datei.baustelleId, art, dateiId: datei.id, dateiName: datei.name || "", quelle: "auftrag", daten: sauber });
  api.aendern(datei.id, { wartet: null, nichtAuswertbar: "", ...(art === "angebot" ? belegAngaben(sauber) : {}) });
}

// Von Claude fertig ausgewertete Mail (siehe eingang.js) in die App übernehmen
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
  const firma = api.alle().find((r) => r.id === "firma")?.name;
  try {
    await transport(k).sendMail({
      from: firma ? { name: firma, address: k.email } : k.email,
      to: adressen.join(", "), cc: cc || undefined, subject: betreff || "", text: text || "", attachments: anhaenge,
    });
  } catch (e) {
    throw new Error(anmeldungFalsch(e) ? "Gmail hat die Anmeldung abgelehnt – bitte das App-Passwort prüfen." : "Senden fehlgeschlagen: " + e.message);
  }
  const k2 = konfig();
  verlauf(k2, { betreff, text: `📤 Gesendet an ${adressen.join(", ")}${anhaenge.length ? ` (${anhaenge.length} Anhang/Anhänge)` : ""}` });
  konfigSpeichern(k2);
  console.log(`${new Date().toLocaleTimeString("de-DE")}  E-Mail gesendet an ${adressen.join(", ")}: ${betreff}`);
  return { ok: true };
}

module.exports = { init, status, einstellungen, pruefen: eingang.abholen, dateiPfad, senden };
