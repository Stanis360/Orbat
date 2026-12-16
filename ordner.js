// =====================================================================
//  Kundenordner auf dem PC
//  Für jede Baustelle ein Ordner (Kunde\Baustelle) mit Fotos, Dokumenten
//  (Anhänge aus E-Mails usw.) und einer Infos.txt. Neue Dateien, die man am
//  PC in einen Baustellen-Ordner legt, kommen als Anhang in die App.
//  Es wird nie etwas gelöscht – Gelöschtes wandert nach "_Gelöscht".
// =====================================================================
"use strict";
const fs = require("fs");
const path = require("path");
const os = require("os");
const crypto = require("crypto");

let konfigDatei, api;
let timer = null, laeuft = false, nochmal = false;
let letzterLauf = null, letzterFehler = "", zaehler = {};

const STANDARD_WURZEL = path.join(os.homedir(), "Documents", "Kunden");
const MIME = {
  pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif",
  heic: "image/heic", txt: "text/plain", doc: "application/msword", xls: "application/vnd.ms-excel",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  dwg: "application/acad", dxf: "application/dxf", zip: "application/zip", eml: "message/rfc822",
};
const MAX_IMPORT = 50 * 1024 * 1024;

function init(optionen) {
  api = optionen; // { datenOrdner, alle, neuerDatensatz, fotoDatei, dateiPfad, dateiOrdner }
  konfigDatei = path.join(optionen.datenOrdner, "ordner.json");
  setTimeout(abgleichen, 5000);
  setInterval(abgleichen, 5 * 60 * 1000); // auch neue Dateien vom PC regelmäßig einsammeln
}

function konfig() {
  try { return JSON.parse(fs.readFileSync(konfigDatei, "utf8")); } catch { return {}; }
}
function konfigSpeichern(k) {
  const tmp = konfigDatei + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(k, null, 1));
  fs.renameSync(tmp, konfigDatei);
}

function status() {
  const k = konfig();
  return { aktiv: !!k.aktiv, wurzel: k.wurzel || "", vorschlag: STANDARD_WURZEL, laeuft, letzterLauf, fehler: letzterFehler, zaehler };
}

function einstellungen({ wurzel, aktiv }) {
  const k = konfig();
  const w = String(wurzel || "").trim() || STANDARD_WURZEL;
  if (aktiv) {
    if (!path.isAbsolute(w)) throw new Error("Bitte einen vollständigen Pfad angeben, z.B. C:\\Kunden");
    try { fs.mkdirSync(w, { recursive: true }); fs.accessSync(w, fs.constants.W_OK); }
    catch (e) { throw new Error("Der Ordner kann nicht angelegt bzw. beschrieben werden: " + e.message); }
  }
  if (k.wurzel && k.wurzel !== w) { k.baustellen = {}; k.dateien = {}; } // neuer Ort: alles neu anlegen
  k.wurzel = w;
  k.aktiv = !!aktiv;
  konfigSpeichern(k);
  if (k.aktiv) bald(500);
  return status();
}

// Nach Änderungen kurz warten, dann abgleichen
function bald(ms = 4000) {
  clearTimeout(timer);
  timer = setTimeout(abgleichen, ms);
}

// ---------- Namen ----------
const RESERVIERT = /^(con|prn|aux|nul|com\d|lpt\d)$/i;
function sauber(name, ersatz = "Ohne Namen") {
  let n = String(name || "").replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-").replace(/\s+/g, " ").trim().replace(/[. ]+$/, "").slice(0, 80).trim();
  if (!n || RESERVIERT.test(n)) n = ersatz;
  return n;
}
function eindeutig(ordner, name) {
  const ext = path.extname(name), basis = name.slice(0, name.length - ext.length);
  let kandidat = name, i = 2;
  while (fs.existsSync(path.join(ordner, kandidat))) kandidat = `${basis} (${i++})${ext}`;
  return kandidat;
}
// Ordner einer Baustelle: hat der Kunde nur diese eine, liegt alles direkt im Kundenordner,
// erst bei mehreren Baustellen gibt es je Baustelle einen Unterordner (Kunde\Baustelle).
const kundeSchluessel = (b) => sauber(b.kunde, "").toLowerCase();
function baustellenOrdner(b, jeKunde) {
  const kunde = sauber(b.kunde, "");
  const name = sauber(b.name, "Baustelle");
  if (!kunde) return name;
  if ((jeKunde.get(kunde.toLowerCase()) || 0) <= 1) return kunde;
  return path.join(kunde, name);
}

// Ordner einer Baustelle an einen neuen Ort bringen. Klappt auch, wenn der neue Ort darin liegt
// (Kunde → Kunde\Baustelle) oder darüber (Kunde\Baustelle → Kunde). Liegt dort schon etwas, wird
// zusammengelegt, ohne etwas zu überschreiben. Liefert den neuen Ort und wohin jede Datei gewandert ist.
function umziehen(W, alt, soll) {
  const zwischen = path.join(W, "_umzug-" + Date.now().toString(36));
  verschieben(path.join(W, alt), zwischen);
  // leer gewordene Kunden-Ordner wegräumen (z.B. Kunde, wenn Kunde\Baustelle → Kunde)
  for (let d = path.dirname(alt); d && d !== "."; d = path.dirname(d)) aufraeumen(path.join(W, d), W);
  const ziel = path.join(W, soll);
  if (!fs.existsSync(ziel)) {
    fs.mkdirSync(path.dirname(ziel), { recursive: true });
    fs.renameSync(zwischen, ziel);
    return { soll, neuerPfad: (innen) => path.join(soll, innen) };
  }
  const wege = []; // [Pfad innen (alt), neuer relativer Pfad]
  zusammenlegen(zwischen, ziel, "", wege, W);
  aufraeumen(zwischen, W);
  wege.sort((a, b) => b[0].length - a[0].length);
  return {
    soll,
    neuerPfad: (innen) => {
      const w = wege.find(([von]) => innen === von || innen.startsWith(von + path.sep));
      return w ? w[1] + innen.slice(w[0].length) : path.join(soll, innen);
    },
  };
}
function zusammenlegen(von, nach, innen, wege, W) {
  fs.mkdirSync(nach, { recursive: true });
  for (const e of fs.readdirSync(von, { withFileTypes: true })) {
    const q = path.join(von, e.name), z = path.join(nach, e.name), i = innen ? path.join(innen, e.name) : e.name;
    if (e.isDirectory() && fs.existsSync(z) && fs.statSync(z).isDirectory()) {
      zusammenlegen(q, z, i, wege, W);
      aufraeumen(q, W);
    } else if (e.name === "Infos.txt" && fs.existsSync(z)) {
      fs.rmSync(q, { force: true }); // wird ohnehin neu geschrieben
    } else {
      wege.push([i, path.relative(W, verschieben(q, z))]);
    }
  }
}

// Datei/Ordner verschieben, ohne etwas zu überschreiben
function verschieben(von, nach) {
  fs.mkdirSync(path.dirname(nach), { recursive: true });
  const ziel = path.join(path.dirname(nach), eindeutig(path.dirname(nach), path.basename(nach)));
  try { fs.renameSync(von, ziel); } catch { fs.cpSync(von, ziel, { recursive: true }); fs.rmSync(von, { recursive: true, force: true }); }
  return ziel;
}

function infosText(b) {
  const z = (k, v) => (v ? `${k}: ${v}\r\n` : "");
  return `${b.name || "Baustelle"}\r\n${"=".repeat(Math.min(60, (b.name || "Baustelle").length))}\r\n` +
    z("Kunde", b.kunde) + z("Adresse", b.adresse) + z("Telefon", b.telefon) + z("E-Mail", b.email) +
    z("Status", b.status) + z("Beginn", b.beginn) + z("Fertig bis", b.ende) +
    z("Baugenehmigung", b.baugenehmigung) + z("Bauparzelle", b.bauparzelle) +
    (b.notiz ? `\r\nNotizen:\r\n${b.notiz.replace(/\r?\n/g, "\r\n")}\r\n` : "") +
    `\r\n(Diese Datei wird von der Baustellen-App automatisch aktualisiert.)\r\n`;
}

// ---------- Abgleich ----------
async function abgleichen() {
  const k = konfig();
  if (!k.aktiv || !k.wurzel) return;
  if (laeuft) { nochmal = true; return; }
  laeuft = true;
  const z = { ordner: 0, fotos: 0, dokumente: 0, importiert: 0 };
  try {
    k.baustellen = k.baustellen || {};   // baustelleId -> relativer Ordner
    k.dateien = k.dateien || {};         // recordId -> relativer Dateipfad
    k.entfernt = k.entfernt || {};       // recordId -> am PC gelöscht: nicht erneut anlegen
    const W = k.wurzel;
    fs.mkdirSync(W, { recursive: true });
    const alle = api.alle();
    const nachId = new Map(alle.map((r) => [r.id, r]));
    const geloeschtOrdner = path.join(W, "_Gelöscht");

    // 1. Baustellen-Ordner anlegen / umbenennen / gelöschte wegräumen
    const baustellen = alle.filter((r) => r.typ === "baustelle");
    const jeKunde = new Map();
    for (const b of baustellen) if (!b.deleted && kundeSchluessel(b)) jeKunde.set(kundeSchluessel(b), (jeKunde.get(kundeSchluessel(b)) || 0) + 1);
    for (const b of baustellen.filter((x) => x.deleted)) {
      const alt = k.baustellen[b.id];
      if (alt && fs.existsSync(path.join(W, alt))) verschieben(path.join(W, alt), path.join(geloeschtOrdner, alt));
      delete k.baustellen[b.id];
    }
    // Erst die bestehenden Ordner umziehen, dann neue anlegen – sonst landet z.B. ein neuer
    // Unterordner Kunde\B im Ordner, der gleich nach Kunde\A wandert
    const reihe = baustellen.filter((x) => !x.deleted).sort((x, y) => (k.baustellen[x.id] ? 0 : 1) - (k.baustellen[y.id] ? 0 : 1));
    for (const b of reihe) {
      const alt = k.baustellen[b.id];
      let soll = baustellenOrdner(b, jeKunde);
      if (alt !== soll) {
        const belegt = Object.entries(k.baustellen).some(([id, r]) => id !== b.id && r.toLowerCase() === soll.toLowerCase());
        if (belegt) {
          // Name schon vergeben (z.B. zwei Baustellen gleich): eindeutigen Namen wählen
          soll = path.join(path.dirname(soll), eindeutig(path.join(W, path.dirname(soll)), path.basename(soll)));
        }
        if (alt && fs.existsSync(path.join(W, alt))) {
          const u = umziehen(W, alt, soll);
          soll = u.soll;
          for (const [id, rel] of Object.entries(k.dateien)) if (rel.startsWith(alt + path.sep)) k.dateien[id] = u.neuerPfad(rel.slice(alt.length + 1));
        }
        k.baustellen[b.id] = soll;
      }
      const ordner = path.join(W, k.baustellen[b.id]);
      fs.mkdirSync(path.join(ordner, "Fotos"), { recursive: true });
      fs.mkdirSync(path.join(ordner, "Dokumente"), { recursive: true });
      const info = path.join(ordner, "Infos.txt");
      const text = infosText(b);
      if (!fs.existsSync(info) || fs.readFileSync(info, "utf8") !== text) fs.writeFileSync(info, text);
      z.ordner++;
    }

    // 2. Fotos und Dokumente (Anhänge) hineinkopieren
    for (const r of alle.filter((x) => x.typ === "foto" || x.typ === "datei")) {
      const b = nachId.get(r.baustelleId);
      const rel = k.dateien[r.id];
      if (r.deleted || !b || b.deleted) {
        if (rel && fs.existsSync(path.join(W, rel))) verschieben(path.join(W, rel), path.join(geloeschtOrdner, rel));
        delete k.dateien[r.id];
        continue;
      }
      if (k.entfernt[r.id]) continue;
      if (rel) {
        if (!fs.existsSync(path.join(W, rel))) { k.entfernt[r.id] = true; delete k.dateien[r.id]; } // am PC gelöscht: so lassen
        continue;
      }
      const quelle = r.typ === "foto" ? api.fotoDatei(r.id) : api.dateiPfad(r.id);
      if (!quelle || !fs.existsSync(quelle)) continue; // Foto noch nicht hochgeladen – beim nächsten Mal
      const unter = path.join(W, k.baustellen[b.id], r.typ === "foto" ? "Fotos" : "Dokumente");
      fs.mkdirSync(unter, { recursive: true });
      let name;
      if (r.typ === "foto") {
        name = sauber(`${r.datum || ""} ${(r.zeit || "").replace(":", "-")} ${r.notiz || ""}`.trim(), "Foto") + ".jpg";
      } else {
        const ext = path.extname(r.name || "") || (r.endung ? "." + r.endung : "");
        name = sauber(path.basename(r.name || "Datei", ext), "Datei") + ext;
      }
      name = eindeutig(unter, name);
      fs.copyFileSync(quelle, path.join(unter, name));
      k.dateien[r.id] = path.relative(W, path.join(unter, name));
      z[r.typ === "foto" ? "fotos" : "dokumente"]++;
    }

    // 3. Neue Dateien, die am PC in einen Baustellen-Ordner gelegt wurden, in die App holen
    const bekannt = new Set(Object.values(k.dateien).map((p) => p.toLowerCase()));
    for (const [bid, rel] of Object.entries(k.baustellen)) {
      const ordner = path.join(W, rel);
      if (!fs.existsSync(ordner)) continue;
      for (const datei of dateienIn(ordner)) {
        const relDatei = path.relative(W, datei);
        if (bekannt.has(relDatei.toLowerCase())) continue;
        const name = path.basename(datei);
        if (name === "Infos.txt" || name.startsWith("~$") || name.startsWith(".") || /\.(tmp|lnk|ini|db)$/i.test(name)) continue;
        const st = fs.statSync(datei);
        if (st.size === 0 || st.size > MAX_IMPORT || Date.now() - st.mtimeMs < 10000) continue; // wird evtl. noch geschrieben
        const ext = path.extname(name).slice(1).toLowerCase();
        const id = crypto.randomBytes(16).toString("hex");
        fs.copyFileSync(datei, path.join(api.dateiOrdner, `${id}.${ext || "bin"}`));
        api.neuerDatensatz({
          id, typ: "datei", baustelleId: bid, name, mime: MIME[ext] || "application/octet-stream", endung: ext || "bin",
          groesse: st.size, art: "sonstiges", quelle: "PC-Ordner", datum: new Date(st.mtimeMs).toLocaleDateString("sv-SE"),
        });
        k.dateien[id] = relDatei;
        bekannt.add(relDatei.toLowerCase());
        z.importiert++;
      }
    }
    letzterFehler = "";
  } catch (e) {
    letzterFehler = e.message;
    console.error("Kundenordner:", e.message);
  } finally {
    // Nur unseren Teil speichern (Einstellungen könnten sich geändert haben)
    const aktuell = konfig();
    if (aktuell.wurzel === k.wurzel) {
      aktuell.baustellen = k.baustellen; aktuell.dateien = k.dateien; aktuell.entfernt = k.entfernt;
      konfigSpeichern(aktuell);
    }
    zaehler = z;
    letzterLauf = new Date().toISOString();
    laeuft = false;
    if (z.importiert) console.log(`${new Date().toLocaleTimeString("de-DE")}  Kundenordner: ${z.importiert} neue Datei(en) vom PC übernommen`);
    if (nochmal) { nochmal = false; bald(1000); }
  }
}

// Dateien in einem Baustellen-Ordner (bis 2 Ebenen tief, ohne _Gelöscht)
function dateienIn(ordner, tiefe = 0) {
  const aus = [];
  for (const e of fs.readdirSync(ordner, { withFileTypes: true })) {
    const p = path.join(ordner, e.name);
    if (e.isDirectory()) { if (tiefe < 2 && !e.name.startsWith("_")) aus.push(...dateienIn(p, tiefe + 1)); }
    else if (e.isFile()) aus.push(p);
  }
  return aus;
}

// Leere Kunden-Ordner nach dem Umbenennen entfernen
function aufraeumen(ordner, wurzel) {
  try {
    if (path.resolve(ordner) !== path.resolve(wurzel) && fs.existsSync(ordner) && !fs.readdirSync(ordner).length) fs.rmdirSync(ordner);
  } catch { /* egal */ }
}

module.exports = { init, status, einstellungen, bald, abgleichen };
