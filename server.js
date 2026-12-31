#!/usr/bin/env node
// =====================================================================
//  Baustellen-Sync-Server
//  Läuft auf dem PC zu Hause. Liefert die App aus und gleicht die Daten
//  aller Geräte ab. Benötigt nur Node.js (ab Version 18), keine Pakete.
//
//  Start:   node server.js
//  Optional (Umgebungsvariablen):
//    PORT=8080            Port des Servers
//    PASSWORT=geheim      Sync nur mit diesem Passwort erlauben
//    DATEN=./daten        Ordner für die Daten und Sicherungen
// =====================================================================
"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");
const os = require("os");

const PORT = Number(process.env.PORT) || 8080;
const PASSWORT = process.env.PASSWORT || "";
const DATEN_ORDNER = path.resolve(__dirname, process.env.DATEN || "daten");
const APP_ORDNER = path.join(__dirname, "app");
const DATEI = path.join(DATEN_ORDNER, "daten.json");
const FOTO_ORDNER = path.join(DATEN_ORDNER, "fotos");
const MAX_SICHERUNGEN = 30;
const mail = require("./mail");
const eingang = require("./eingang");
const ordner = require("./ordner");
const pdf = require("./pdf");
const cloud = require("./cloud");
const update = require("./update");

fs.mkdirSync(FOTO_ORDNER, { recursive: true });
const fotoDatei = (id) => path.join(FOTO_ORDNER, id + ".jpg");
const ID_OK = /^[A-Za-z0-9]{8,64}$/;

// ---------- Datenbestand ----------
// { seq: Zähler, records: { id: datensatz } }
// Jeder Datensatz hat: id, typ, updatedAt (ms), dev (Geräte-ID), deleted, _seq
let bestand = { seq: 0, records: {} };
if (fs.existsSync(DATEI)) {
  try {
    bestand = JSON.parse(fs.readFileSync(DATEI, "utf8"));
  } catch (e) {
    console.error("FEHLER: daten.json ist beschädigt. Bitte eine Sicherung aus dem Ordner 'daten' zurückkopieren.");
    process.exit(1);
  }
}

let speichernGeplant = null;
function speichern() {
  clearTimeout(speichernGeplant);
  speichernGeplant = setTimeout(jetztSpeichern, 300);
}
function jetztSpeichern() {
  clearTimeout(speichernGeplant);
  speichernGeplant = null;
  const tmp = DATEI + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(bestand));
  fs.renameSync(tmp, DATEI);
  tagesSicherung();
  ordner.bald();
}

// Einmal pro Tag eine Kopie in daten/sicherungen/ ablegen, die letzten 30 behalten
function tagesSicherung() {
  const ordner = path.join(DATEN_ORDNER, "sicherungen");
  fs.mkdirSync(ordner, { recursive: true });
  const ziel = path.join(ordner, `daten-${new Date().toISOString().slice(0, 10)}.json`);
  if (!fs.existsSync(ziel)) fs.copyFileSync(DATEI, ziel);
  const alle = fs.readdirSync(ordner).filter((f) => f.startsWith("daten-")).sort();
  for (const alt of alle.slice(0, Math.max(0, alle.length - MAX_SICHERUNGEN))) fs.unlinkSync(path.join(ordner, alt));
}

// Neuer gewinnt (Zeitstempel), bei Gleichstand entscheidet die Geräte-ID
function istNeuer(a, b) {
  if (!b) return true;
  if (a.updatedAt !== b.updatedAt) return a.updatedAt > b.updatedAt;
  return String(a.dev || "") > String(b.dev || "");
}

// Datensätze, die der Server selbst anlegt (z.B. aus dem E-Mail-Eingang) – kommen über den Sync auf alle Geräte
function neuerDatensatz(daten) {
  const rec = { id: require("crypto").randomBytes(16).toString("hex"), ...daten, updatedAt: Date.now(), dev: "server", _seq: ++bestand.seq };
  bestand.records[rec.id] = rec;
  speichern();
  return rec;
}
function aendern(id, daten) {
  const alt = bestand.records[id];
  const rec = { ...alt, ...daten, updatedAt: Math.max(Date.now(), (alt?.updatedAt || 0) + 1), dev: "server", _seq: ++bestand.seq };
  bestand.records[id] = rec;
  speichern();
  return rec;
}

function sync({ since = 0, changes = [] }) {
  let geaendert = false;
  for (const rec of changes) {
    if (!rec || typeof rec.id !== "string" || typeof rec.updatedAt !== "number") continue;
    if (istNeuer(rec, bestand.records[rec.id])) {
      const { dirty, ...sauber } = rec;
      bestand.records[rec.id] = { ...sauber, _seq: ++bestand.seq };
      geaendert = true;
      // Gelöschtes Foto: Bilddatei in den Unterordner "geloescht" verschieben (nicht sofort weg)
      if ((rec.typ === "datei" || rec.typ === "auftrag") && rec.deleted) {
        const ids = rec.typ === "datei" ? [rec.id] : (Array.isArray(rec.dateien) ? rec.dateien : []).map((d) => String(d?.id)).filter((id) => !bestand.records[id]);
        for (const pfad of ids.map(mail.dateiPfad).filter(Boolean)) {
          fs.mkdirSync(path.join(DATEN_ORDNER, "dateien", "geloescht"), { recursive: true });
          fs.renameSync(pfad, path.join(DATEN_ORDNER, "dateien", "geloescht", path.basename(pfad)));
        }
      }
      if (rec.typ === "foto" && rec.deleted && ID_OK.test(rec.id) && fs.existsSync(fotoDatei(rec.id))) {
        fs.mkdirSync(path.join(FOTO_ORDNER, "geloescht"), { recursive: true });
        fs.renameSync(fotoDatei(rec.id), path.join(FOTO_ORDNER, "geloescht", rec.id + ".jpg"));
      }
    }
  }
  if (geaendert) speichern();
  // In Portionen ausliefern, damit langsame Verbindungen (Handy unterwegs) nicht abbrechen
  const neu = Object.values(bestand.records).filter((r) => r._seq > since).sort((a, b) => a._seq - b._seq);
  const PORTION = 200;
  if (neu.length > PORTION) {
    const teil = neu.slice(0, PORTION);
    return { seq: teil[teil.length - 1]._seq, records: teil, mehr: true, rest: neu.length - PORTION };
  }
  return { seq: bestand.seq, records: neu };
}

// ---------- HTTP ----------
const TYPEN = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml",
  ".png": "image/png", ".ico": "image/x-icon",
};

function antwort(res, status, daten) {
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(JSON.stringify(daten));
}

function body(req) {
  return new Promise((ok, fehler) => {
    const teile = [];
    let groesse = 0;
    req.on("data", (c) => {
      groesse += c.length;
      if (groesse > 50 * 1024 * 1024) { fehler(new Error("zu groß")); req.destroy(); }
      teile.push(c);
    });
    req.on("end", () => ok(Buffer.concat(teile)));
    req.on("error", fehler);
  });
}

// Inhalt einer Datei aus der App: mitgeschickt (datei, base64) oder schon auf dem Server (ausDatei = id)
function dateiInhalt(d) {
  if (!d.ausDatei) return Buffer.from(String(d.datei || ""), "base64");
  const pfad = mail.dateiPfad(String(d.ausDatei));
  if (!pfad) throw new Error("Die Datei liegt nicht mehr auf dem Server.");
  return fs.readFileSync(pfad);
}
const ENDUNG = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const ohneCloud = "Dafür muss die Sicherung in Google Drive eingeschaltet sein (Mehr → Sicherung in die Cloud).";
const reinerText = (x, n = 120) => String(x ?? "").replace(/[\r\n\t]+/g, " ").trim().slice(0, n);

const server = http.createServer(async (req, res) => {
  // Erlaubt den Sync auch, wenn die App von einer anderen Adresse geladen wurde
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Passwort");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, OPTIONS");
  res.setHeader("Access-Control-Allow-Private-Network", "true");
  if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }

  const url = new URL(req.url, "http://x");

  if (url.pathname.startsWith("/api/")) {
    if (PASSWORT && req.headers["x-passwort"] !== PASSWORT) return antwort(res, 401, { fehler: "Falsches Passwort" });
    if (url.pathname === "/api/ping") return antwort(res, 200, { ok: true, seq: bestand.seq });
    if (url.pathname === "/api/sync" && req.method === "POST") {
      try {
        const daten = JSON.parse((await body(req)).toString("utf8"));
        const erg = sync(daten);
        const anz = (daten.changes || []).length;
        if (anz) console.log(`${new Date().toLocaleTimeString("de-DE")}  ${anz} Änderung(en) empfangen`);
        return antwort(res, 200, erg);
      } catch (e) {
        return antwort(res, 400, { fehler: String(e.message || e) });
      }
    }
    // ---------- Update per Knopfdruck ----------
    if (url.pathname === "/api/update/status") return antwort(res, 200, update.status());
    if (url.pathname === "/api/update/einstellungen" && req.method === "POST") {
      try {
        return antwort(res, 200, await update.einstellungen(JSON.parse((await body(req)).toString("utf8"))));
      } catch (e) {
        return antwort(res, 400, { fehler: e.message, ...update.status() });
      }
    }
    if (url.pathname === "/api/update/pruefen" && req.method === "POST") {
      try {
        await update.pruefen();
        return antwort(res, 200, update.status());
      } catch (e) {
        return antwort(res, 400, { fehler: e.message, ...update.status() });
      }
    }
    if (url.pathname === "/api/update/installieren" && req.method === "POST") {
      try {
        const erg = await update.installieren();
        console.log(`${new Date().toLocaleTimeString("de-DE")}  Update über die App installiert`);
        antwort(res, 200, erg);
        if (erg.neustart) setTimeout(() => update.neuStarten(), 500);
        return;
      } catch (e) {
        return antwort(res, 400, { fehler: e.message });
      }
    }

    // ---------- Sicherung in die Cloud ----------
    if (url.pathname === "/api/cloud/status") return antwort(res, 200, cloud.status());
    if (url.pathname === "/api/cloud/einstellungen" && req.method === "POST") {
      try {
        return antwort(res, 200, cloud.einstellungen(JSON.parse((await body(req)).toString("utf8"))));
      } catch (e) {
        return antwort(res, 400, { fehler: e.message });
      }
    }
    if (url.pathname === "/api/cloud/sichern" && req.method === "POST") {
      try {
        return antwort(res, 200, await cloud.sichern());
      } catch (e) {
        return antwort(res, 400, { fehler: e.message });
      }
    }

    // ---------- Angebot/Rechnung/Aufstellung als PDF ablegen ----------
    if (url.pathname === "/api/dokument/pdf" && req.method === "POST") {
      try {
        const rec = await pdf.ablegen(JSON.parse((await body(req)).toString("utf8")));
        console.log(`${new Date().toLocaleTimeString("de-DE")}  PDF abgelegt: ${rec.name}`);
        return antwort(res, 200, { ok: true, name: rec.name, id: rec.id });
      } catch (e) {
        return antwort(res, e.status || 500, { fehler: e.message });
      }
    }

    // ---------- Kundenordner auf dem PC ----------
    if (url.pathname === "/api/ordner/status") return antwort(res, 200, ordner.status());
    if (url.pathname === "/api/ordner/einstellungen" && req.method === "POST") {
      try {
        return antwort(res, 200, ordner.einstellungen(JSON.parse((await body(req)).toString("utf8"))));
      } catch (e) {
        return antwort(res, 400, { fehler: e.message });
      }
    }
    if (url.pathname === "/api/ordner/abgleichen" && req.method === "POST") {
      await ordner.abgleichen();
      return antwort(res, 200, ordner.status());
    }

    // ---------- E-Mail-Eingang ----------
    if (url.pathname === "/api/mail/status") return antwort(res, 200, mail.status());
    if (url.pathname === "/api/mail/einstellungen" && req.method === "POST") {
      try {
        return antwort(res, 200, await mail.einstellungen(JSON.parse((await body(req)).toString("utf8"))));
      } catch (e) {
        return antwort(res, 400, { fehler: e.message });
      }
    }
    if (url.pathname === "/api/mail/senden" && req.method === "POST") {
      try {
        return antwort(res, 200, await mail.senden(JSON.parse((await body(req)).toString("utf8"))));
      } catch (e) {
        return antwort(res, 400, { fehler: e.message });
      }
    }
    if (url.pathname === "/api/mail/pruefen" && req.method === "POST") {
      mail.pruefen();
      return antwort(res, 200, mail.status());
    }
    // Beleg (Angebot, Lieferschein, Rechnung vom Lieferanten), der in der App eingelesen wurde, bei der Baustelle ablegen
    if (url.pathname === "/api/datei/neu" && req.method === "POST") {
      try {
        const d = JSON.parse((await body(req)).toString("utf8"));
        const b = bestand.records[d.baustelleId];
        if (!b || b.typ !== "baustelle" || b.deleted) return antwort(res, 400, { fehler: "Die Baustelle ist auf dem Server noch nicht bekannt – bitte kurz warten, bis abgeglichen ist." });
        const endung = ENDUNG[d.mime];
        if (!endung) return antwort(res, 400, { fehler: "Dieser Dateityp wird nicht abgelegt." });
        const inhalt = dateiInhalt(d);
        if (inhalt.length < 100) return antwort(res, 400, { fehler: "Die Datei ist leer." });
        const text = reinerText;
        const wahl = (x, erlaubt) => (erlaubt.includes(x) ? x : "");
        const angaben = {
          lieferant: text(d.lieferant), nummer: text(d.nummer, 40), belegDatum: text(d.belegDatum, 20),
          dokumentart: wahl(d.dokumentart, ["angebot", "auftragsbestaetigung", "lieferschein", "rechnung", "sonstiges"]),
          preisart: wahl(d.preisart, ["netto", "listenpreis", "rabattpreis"]),
        };
        // Über Claude auswerten: Die Datei wartet, bis Claude das nächste Mal nachsieht (siehe eingang.js)
        if (d.ueberClaude) {
          if (!eingang.bereit()) return antwort(res, 400, { fehler: ohneCloud });
          Object.assign(angaben, { wartet: { art: d.art === "plan" ? "plan" : "angebot", hinweis: text(d.hinweis, 500), seit: new Date().toISOString() }, nichtAuswertbar: "" });
          setTimeout(eingang.abholen, 500);
        }
        // Dasselbe Dokument noch einmal eingelesen → nicht doppelt ablegen, nur die Angaben auffrischen
        const hash = require("crypto").createHash("sha1").update(inhalt).digest("hex");
        const gleich = Object.values(bestand.records).find((r) => r.typ === "datei" && !r.deleted && r.baustelleId === b.id && r.hash === hash);
        if (gleich) {
          aendern(gleich.id, angaben);
          return antwort(res, 200, { ok: true, id: gleich.id, name: gleich.name, schonDa: true });
        }
        const id = require("crypto").randomBytes(16).toString("hex");
        const ordnerDateien = path.join(DATEN_ORDNER, "dateien");
        fs.mkdirSync(ordnerDateien, { recursive: true });
        fs.writeFileSync(path.join(ordnerDateien, `${id}.${endung}`), inhalt);
        const rec = neuerDatensatz({
          id, typ: "datei", baustelleId: b.id, name: text(d.name).replace(/[\\/:*?"<>|]/g, "-") || `Beleg.${endung}`, mime: d.mime, endung,
          groesse: inhalt.length, art: ["altangebot", "konzession", "plan"].includes(d.art) ? d.art : "angebot", quelle: "eingelesen", datum: new Date().toLocaleDateString("sv-SE"), hash, ...angaben,
        });
        console.log(`${new Date().toLocaleTimeString("de-DE")}  Beleg abgelegt: ${rec.name} → ${b.name}`);
        return antwort(res, 200, { ok: true, id: rec.id, name: rec.name });
      } catch (e) {
        return antwort(res, 400, { fehler: String(e.message || e) });
      }
    }
    // Altes Angebot oder Baukonzession für Claude vormerken (noch ohne Baustelle; Diktate legt die App selbst an)
    if (url.pathname === "/api/auftrag/neu" && req.method === "POST") {
      try {
        const d = JSON.parse((await body(req)).toString("utf8"));
        if (!eingang.bereit()) return antwort(res, 400, { fehler: ohneCloud });
        if (!["eigenes-angebot", "konzession"].includes(d.art)) return antwort(res, 400, { fehler: "Unbekannter Auftrag" });
        const teile = (Array.isArray(d.dateien) ? d.dateien : []).map((x) => ({ name: reinerText(x.name), mime: x.mime, endung: ENDUNG[x.mime], inhalt: dateiInhalt(x) }));
        if (!teile.length || teile.length > 10) return antwort(res, 400, { fehler: "Bitte 1 bis 10 Dateien." });
        if (teile.some((x) => !x.endung)) return antwort(res, 400, { fehler: "Bitte ein Foto (JPG/PNG) oder ein PDF verwenden." });
        if (teile.some((x) => x.inhalt.length < 100)) return antwort(res, 400, { fehler: "Die Datei ist leer." });
        const ordnerDateien = path.join(DATEN_ORDNER, "dateien");
        fs.mkdirSync(ordnerDateien, { recursive: true });
        const dateien = teile.map((x) => {
          const id = require("crypto").randomBytes(16).toString("hex");
          fs.writeFileSync(path.join(ordnerDateien, `${id}.${x.endung}`), x.inhalt);
          return { id, name: x.name, mime: x.mime };
        });
        const rec = neuerDatensatz({ typ: "auftrag", art: d.art, stand: "wartet", seit: new Date().toISOString(), name: reinerText(d.name) || dateien[0].name, baustelleId: ID_OK.test(d.baustelleId || "") ? d.baustelleId : "", dateien });
        setTimeout(eingang.abholen, 500);
        return antwort(res, 200, { ok: true, id: rec.id });
      } catch (e) {
        return antwort(res, 400, { fehler: String(e.message || e) });
      }
    }
    const datei = /^\/api\/datei\/([a-f0-9]{32})$/.exec(url.pathname);
    if (datei) {
      const pfad = mail.dateiPfad(datei[1]);
      const rec = bestand.records[datei[1]] || Object.values(bestand.records).filter((r) => r.typ === "auftrag").flatMap((r) => r.dateien || []).find((x) => x.id === datei[1]);
      if (!pfad || !rec) return antwort(res, 404, { fehler: "Datei nicht vorhanden" });
      res.writeHead(200, {
        "Content-Type": rec.mime || "application/octet-stream", "Cache-Control": "no-store",
        "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(rec.name || "datei")}`,
      });
      return fs.createReadStream(pfad).pipe(res);
    }

    // ---------- Auswerten über Claude ----------
    // paket/schluessel nur noch für ältere App-Stände auf dem Handy: die nehmen dann den Weg über Claude
    if (url.pathname === "/api/ki/status") return antwort(res, 200, { claude: eingang.bereit(), paket: true, schluessel: false, auswertung: eingang.status() });
    if (url.pathname.startsWith("/api/ki/")) return antwort(res, 410, { fehler: "Ausgewertet wird jetzt nur noch über Claude. Bitte die App einmal schließen und neu öffnen." });

    const foto = /^\/api\/foto\/([^/]+)$/.exec(url.pathname);
    if (foto) {
      const id = foto[1];
      if (!ID_OK.test(id)) return antwort(res, 400, { fehler: "Ungültige ID" });
      if (req.method === "PUT") {
        try {
          const daten = await body(req);
          if (daten[0] !== 0xff || daten[1] !== 0xd8) return antwort(res, 400, { fehler: "Kein JPEG" });
          fs.writeFileSync(fotoDatei(id) + ".tmp", daten);
          fs.renameSync(fotoDatei(id) + ".tmp", fotoDatei(id));
          console.log(`${new Date().toLocaleTimeString("de-DE")}  Foto empfangen (${Math.round(daten.length / 1024)} KB)`);
          ordner.bald();
          return antwort(res, 200, { ok: true });
        } catch (e) {
          return antwort(res, 400, { fehler: String(e.message || e) });
        }
      }
      return fs.readFile(fotoDatei(id), (err, inhalt) => {
        if (err) return antwort(res, 404, { fehler: "Foto nicht vorhanden" });
        res.writeHead(200, { "Content-Type": "image/jpeg", "Cache-Control": "no-store" });
        res.end(inhalt);
      });
    }
    return antwort(res, 404, { fehler: "Unbekannt" });
  }

  // Statische App-Dateien
  let datei = path.normalize(path.join(APP_ORDNER, decodeURIComponent(url.pathname)));
  if (!datei.startsWith(APP_ORDNER)) { res.writeHead(403); return res.end(); }
  if (url.pathname.endsWith("/")) datei = path.join(datei, "index.html");
  fs.readFile(datei, (err, inhalt) => {
    if (err) { res.writeHead(404); return res.end("Nicht gefunden"); }
    res.writeHead(200, { "Content-Type": TYPEN[path.extname(datei)] || "application/octet-stream", "Cache-Control": "no-cache" });
    res.end(inhalt);
  });
});

mail.init({ datenOrdner: DATEN_ORDNER, neuerDatensatz, aendern, alle: () => Object.values(bestand.records), cloudOrdner: cloud.ordner });
cloud.init({
  datenOrdner: DATEN_ORDNER, datenDatei: DATEI,
  // Für das Lebenszeichen: nur Zustände, keine Inhalte
  zustand: () => {
    const m = mail.status(), u = update.status();
    return { mail: m.eingang === "aus" ? "aus" : m.claude.fehler ? "fehler" : "ok", version: u.installiert?.datum || null, updateDa: u.verfuegbar };
  },
});
update.init({ wurzel: __dirname, datenOrdner: DATEN_ORDNER, vorBeenden: () => { if (speichernGeplant) jetztSpeichern(); } });
pdf.init({ appOrdner: APP_ORDNER, dateiOrdner: path.join(DATEN_ORDNER, "dateien"), alle: () => Object.values(bestand.records), neuerDatensatz, aendern });
ordner.init({
  datenOrdner: DATEN_ORDNER, dateiOrdner: path.join(DATEN_ORDNER, "dateien"), alle: () => Object.values(bestand.records),
  neuerDatensatz, fotoDatei, dateiPfad: mail.dateiPfad,
});

// Nach einem Update läuft der alte Server evtl. noch ein paar Sekunden – dann kurz warten
let startVersuche = 0;
server.on("error", (e) => {
  if (e.code === "EADDRINUSE" && ++startVersuche <= 20) {
    if (startVersuche === 1) console.log(`  Port ${PORT} ist noch belegt – warte kurz …`);
    return setTimeout(() => server.listen(PORT, "0.0.0.0"), 1000);
  }
  if (e.code === "EADDRINUSE") console.error(`\n  FEHLER: Port ${PORT} ist belegt – läuft der Server schon in einem anderen Fenster?\n`);
  else console.error(e);
  process.exit(1);
});
server.listen(PORT, "0.0.0.0", () => {
  const adressen = Object.values(os.networkInterfaces()).flat()
    .filter((a) => a && a.family === "IPv4" && !a.internal).map((a) => a.address);
  console.log("\n  Baustellen-Server läuft.\n");
  console.log(`  Auf diesem PC:        http://localhost:${PORT}`);
  for (const a of adressen) console.log(`  Im Heimnetz (Handy):  http://${a}:${PORT}`);
  console.log(`\n  Daten liegen in:      ${DATEN_ORDNER}`);
  console.log(PASSWORT ? "  Passwortschutz:       an" : "  Passwortschutz:       aus (optional: PASSWORT=... setzen)");
  const m = mail.status();
  const cs = cloud.status();
  console.log(`  Cloud-Sicherung:      ${cs.aktiv ? cs.ordner : "aus"}`);
  const pd = pdf.status();
  console.log(`  PDF-Ablage:           ${pd.bereit ? "bereit (" + pd.browser + ")" : "kein Edge/Chrome gefunden"}`);
  const o = ordner.status();
  console.log(`  Kundenordner:         ${o.aktiv ? o.wurzel : "aus"}`);
  console.log(`  Über Claude:          ${eingang.bereit() ? "bereit (Google Drive)" : "aus – Sicherung in Google Drive einschalten"}`);
  console.log(`  E-Mail-Eingang:       ${m.eingang === "claude" ? "über Claude" : "aus"}${m.paket ? "" : " (Paket zum Senden fehlt: npm install)"}`);
  const u = update.status();
  console.log(`  Version:              ${u.installiert ? new Date(u.installiert.datum).toLocaleDateString("de-DE") + " – " + u.installiert.nachricht.slice(0, 60) : "unbekannt"}`);
  console.log("\n  Fenster offen lassen. Beenden mit Strg+C.\n");
});
