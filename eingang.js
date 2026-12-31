// =====================================================================
//  E-Mail-Eingang über Claude (ohne API-Schlüssel, ohne Extrakosten)
//  Die Mails liest Claude über das Claude-Abo aus (geplante Aufgabe) und
//  legt fertige Einträge in Google Drive ab, im Ordner der Cloud-Sicherung
//  unter "eingang". Diese Datei holt sie dort ab:
//    vorgaben.txt            schreibt die App (Firma, Lieferanten, Arbeiten,
//                            offene Baustellen, schon verarbeitete Mails)
//    mail-<id>.json          schreibt Claude, eine Datei je Mail
//    <id>-<nr>.pdf|jpg|...   die Anhänge dazu
//  Genauso geht alles, was man in der App einliest oder diktiert:
//    auftrag-<id>.json       schreibt die App (Pläne und Belege einer Baustelle;
//                            alte Angebote, Baukonzessionen und Diktate)
//    auftrag-<id>[-<nr>].pdf die Dateien dazu
//    ergebnis-<id>.json      schreibt Claude
//  Eingelesene Dateien werden dort gelöscht (sie liegen dann in der App).
//  Mails selbst werden nie verändert.
// =====================================================================
"use strict";
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const ki = require("./ki");

const VERSION = 1;
const INTERVALL = 5 * 60 * 1000;
const WARTEN_MAX = 24 * 60 * 60 * 1000; // so lange dürfen Anhänge zum Eintrag noch fehlen (Drive lädt nach)
const MERKEN = 1000;                    // so viele verarbeitete Mails merkt sich die App
const ENDUNGEN = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" };
const ID_OK = /^[a-f0-9]{8,32}$/;      // Gmail-Nachrichten
const AUFTRAG_ID = /^[a-z0-9]{8,64}$/;  // Datensätze der App
const sha256 = (b) => crypto.createHash("sha256").update(b).digest("hex");

// ---------- Prüfung gegen die Schemas aus ki.js ----------
// Gibt "" zurück, wenn alles passt, sonst die erste Abweichung
function pruefe(wert, schema, wo = "daten") {
  if (schema.anyOf) return schema.anyOf.some((s) => !pruefe(wert, s, wo)) ? "" : `${wo}: Wert passt nicht`;
  const art = wert === null ? "null" : Array.isArray(wert) ? "array" : typeof wert;
  const erlaubt = schema.type === "integer" ? Number.isInteger(wert) : schema.type === "number" ? Number.isFinite(wert) : art === schema.type;
  if (!erlaubt) return `${wo}: ${schema.type} erwartet, ${art} erhalten`;
  if (schema.enum && !schema.enum.includes(wert)) return `${wo}: "${wert}" ist nicht erlaubt (${schema.enum.join(", ")})`;
  if (schema.type === "array") {
    for (const [i, x] of wert.entries()) { const f = pruefe(x, schema.items, `${wo}[${i}]`); if (f) return f; }
  }
  if (schema.type === "object") {
    for (const n of schema.required || []) if (!Object.hasOwn(wert, n)) return `${wo}.${n} fehlt`;
    for (const [n, x] of Object.entries(wert)) {
      if (!Object.hasOwn(schema.properties, n)) return `${wo}.${n} ist unbekannt`;
      const f = pruefe(x, schema.properties[n], `${wo}.${n}`);
      if (f) return f;
    }
  }
  return "";
}

function pruefePaket(p) {
  if (!p || typeof p !== "object" || p.version !== VERSION) return "unbekannte Version";
  if (typeof p.id !== "string" || !ID_OK.test(p.id)) return "id ungültig";
  if (!p.von || typeof p.von.name !== "string" || typeof p.von.adresse !== "string") return "von ungültig";
  if (typeof p.betreff !== "string" || typeof p.text !== "string") return "betreff/text ungültig";
  if (typeof p.datum !== "string" || Number.isNaN(Date.parse(p.datum))) return "datum ungültig";
  const f = pruefe(p.einordnung, ki.MAIL_SCHEMA, "einordnung");
  if (f) return f;
  if (!Array.isArray(p.anhaenge)) return "anhaenge fehlt";
  if (p.einordnung.relevant && !p.anhaenge.length) return "relevant, aber ohne Anhang";
  const arten = new Map(p.einordnung.anhaenge.map((x) => [x.nr, x.art]));
  for (const [i, a] of p.anhaenge.entries()) {
    const wo = `anhaenge[${i}]`;
    if (!a || a.nr !== i + 1) return `${wo}.nr muss ${i + 1} sein`;
    if (typeof a.name !== "string" || !ENDUNGEN[a.mime]) return `${wo}: Name oder Dateityp ungültig`;
    if (a.datei !== `${p.id}-${a.nr}.${ENDUNGEN[a.mime]}`) return `${wo}.datei ungültig`;
    if (!/^[a-f0-9]{64}$/.test(a.sha256 || "")) return `${wo}.sha256 ungültig`;
    const art = arten.get(a.nr);
    if (!art) return `einordnung.anhaenge: Art für Anhang ${a.nr} fehlt`;
    if (a.daten === null) continue; // nicht auswertbar – wird nur abgelegt
    if (art === "sonstiges") return `${wo}.daten: bei "sonstiges" muss daten null sein`;
    const g = pruefe(a.daten, art === "plan" ? ki.PLAN_SCHEMA : ki.ANGEBOT_SCHEMA, `${wo}.daten`);
    if (g) return g;
  }
  return "";
}

// Ergebnis zu einem Auftrag aus der App. daten = null heißt: nicht auswertbar, dann steht in grund warum
function pruefeErgebnis(e) {
  if (!e || typeof e !== "object" || e.version !== VERSION) return "unbekannte Version";
  if (typeof e.id !== "string" || !AUFTRAG_ID.test(e.id)) return "id ungültig";
  if (typeof e.art !== "string" || !Object.hasOwn(ki.AUFTRAEGE, e.art)) return "art ungültig";
  if (e.daten === null) return typeof e.grund === "string" && e.grund.trim() ? "" : "grund fehlt";
  return pruefe(e.daten, ki.AUFTRAEGE[e.art].schema);
}

// ---------- Ablauf in der App ----------
let zustandDatei, alle, cloudOrdner, mailKonfig, ablegen, melden, dateiPfad, ergebnisAblegen;
let laeuft = false, fehler = "", letzterAbruf = null, letzteVorgaben = "";

function init(o) {
  ({ alle, cloudOrdner, mailKonfig, ablegen, melden, dateiPfad, ergebnisAblegen } = o);
  zustandDatei = path.join(o.datenOrdner, "eingang.json");
  setTimeout(abholen, 20 * 1000);
  setInterval(abholen, INTERVALL);
}

const lies = () => { try { return JSON.parse(fs.readFileSync(zustandDatei, "utf8")); } catch { return { verarbeitet: [] }; } };
function merken(id) {
  const z = lies();
  z.verarbeitet = [id, ...z.verarbeitet.filter((x) => x !== id)].slice(0, MERKEN);
  fs.writeFileSync(zustandDatei + ".tmp", JSON.stringify(z));
  fs.renameSync(zustandDatei + ".tmp", zustandDatei);
}

const status = () => ({ laeuft, fehler, letzterAbruf, bereit: bereit() });
// Kann überhaupt etwas ausgewertet werden? (geht über den Ordner der Cloud-Sicherung)
const bereit = () => !!cloudOrdner();

// Was Claude zum Auswerten wissen muss. Liegt nur im eigenen Google Drive, wo auch die Sicherung liegt.
function vorgaben() {
  const daten = alle();
  const { eigeneFirma, lieferanten, mailsSeit } = mailKonfig();
  return {
    version: VERSION, mails: mailKonfig().eingang === "claude", mailsSeit, firma: eigeneFirma, lieferanten,
    arbeiten: ki.arbeitenAusPreisliste(daten),
    baustellen: daten.filter((r) => r.typ === "baustelle" && !r.deleted && r.status !== "fertig")
      .map((b) => ({ name: b.name || "", kunde: b.kunde || "", material: ki.materialAufBaustelle(daten, b.id) })),
    verarbeitet: lies().verarbeitet,
  };
}

function vorgabenSchreiben(ordner) {
  const text = JSON.stringify(vorgaben(), null, 1);
  const ziel = path.join(ordner, "vorgaben.txt");
  if (text === letzteVorgaben && fs.existsSync(ziel)) return;
  fs.writeFileSync(ziel, text);
  letzteVorgaben = text;
}

const weg = (datei) => { try { fs.unlinkSync(datei); } catch { /* schon weg oder gerade gesperrt */ } };

async function abholen() {
  if (laeuft) return;
  const mails = mailKonfig().eingang === "claude";
  const basis = cloudOrdner();
  if (!basis) { if (mails) fehler = "Dafür muss die Sicherung in Google Drive eingeschaltet sein (Mehr → Sicherung in die Cloud)."; return; }
  laeuft = true;
  try {
    if (!fs.existsSync(basis)) throw new Error("Der Google-Drive-Ordner ist gerade nicht erreichbar – läuft Google Drive auf dem PC?");
    const ordner = path.join(basis, "eingang");
    fs.mkdirSync(ordner, { recursive: true });
    fehler = "";
    for (const name of fs.readdirSync(ordner).filter((n) => mails && /^mail-[a-f0-9]{8,32}\.json$/.test(n)).sort()) {
      try { await einlesen(ordner, name); }
      catch (e) { fehler = `Eintrag konnte nicht abgeholt werden: ${e.message}`; console.error("E-Mail-Eingang:", e); }
    }
    await auftraege(ordner);
    vorgabenSchreiben(ordner);
    letzterAbruf = new Date().toISOString();
  } catch (e) {
    fehler = e.message;
  } finally {
    laeuft = false;
  }
}

// Was auf Claude wartet: Pläne und Belege einer Baustelle (Datensatz "datei" mit wartet = { art, hinweis })
// und Aufträge ohne feste Baustelle (Datensatz "auftrag": altes Angebot, Baukonzession, Diktat)
const artVon = (r) => (r.typ === "datei" ? r.wartet.art : r.art);
const kurz = (x, n = 120) => String(x ?? "").replace(/[\r\n|]+/g, " ").trim().slice(0, n);

function auftragInhalt(r, daten) {
  if (r.typ === "datei") {
    const b = daten.find((x) => x.id === r.baustelleId) || {};
    return {
      hinweis: r.wartet.hinweis || "", name: r.name, mime: r.mime,
      baustelle: { name: b.name || "", kunde: b.kunde || "", material: ki.materialAufBaustelle(daten, r.baustelleId) },
    };
  }
  const da = (typ) => daten.filter((x) => x.typ === typ && !x.deleted);
  return {
    name: r.name || "", seit: r.seit || "",
    // vom Benutzer vorgegebene Baustelle ("" = keine)
    baustelleId: r.baustelleId || "",
    baustellen: da("baustelle").filter((b) => r.art !== "diktat" || b.status !== "fertig" || b.id === r.baustelleId)
      .map((b) => ({ id: b.id, name: kurz(b.name), kunde: kurz(b.kunde), adresse: kurz(b.adresse) })),
    ...(r.art === "konzession" ? {} : { preisliste: ki.artikelListe(daten) }),
    ...(r.art === "diktat" ? {
      text: String(r.text || "").slice(0, 12000), heute: r.heute || "",
      stundensaetze: da("satz").map((x) => x.name), personen: [...new Set([r.person, ...da("stunden").map((x) => x.person)].filter(Boolean))],
    } : {}),
  };
}

async function auftraege(ordner) {
  const da = new Set(fs.readdirSync(ordner));
  const daten = alle();
  const offen = new Map(daten.filter((r) => !r.deleted && AUFTRAG_ID.test(r.id) && (r.typ === "datei" ? r.wartet : r.typ === "auftrag" && r.stand === "wartet")).map((r) => [r.id, r]));
  const auftragVon = (n) => /^(?:auftrag|ergebnis)-([a-z0-9]{8,64})(?:-\d+)?\.\w+$/.exec(n)?.[1];
  // Schon erledigte oder in der App gelöschte Aufträge wegräumen
  for (const n of da) { const id = auftragVon(n); if (id && !offen.has(id)) weg(path.join(ordner, n)); }
  for (const r of offen.values()) {
    try {
      const antwort = `ergebnis-${r.id}.json`;
      if (da.has(antwort)) {
        let e;
        try { e = JSON.parse(await fs.promises.readFile(path.join(ordner, antwort), "utf8")); } catch { continue; } // lädt evtl. noch
        const falsch = e?.id !== r.id || e?.art !== artVon(r) ? "gehört nicht zu diesem Auftrag" : pruefeErgebnis(e);
        ergebnisAblegen(r, falsch ? { daten: null, grund: `Ergebnis fehlerhaft (${falsch})` } : { ...e, daten: e.daten && ki.aufbereiten(e.art, e.daten) });
        for (const n of da) if (auftragVon(n) === r.id) weg(path.join(ordner, n));
        continue;
      }
      if (da.has(`auftrag-${r.id}.json`)) continue;
      const quellen = (r.typ === "datei" ? [r] : r.dateien || []).map((d) => ({ ...d, pfad: dateiPfad(d.id) }));
      if (quellen.some((d) => !d.pfad)) { ergebnisAblegen(r, { daten: null, grund: "Datei nicht gefunden" }); continue; }
      const dateien = [];
      for (const [i, d] of quellen.entries()) {
        const datei = `auftrag-${r.id}-${i + 1}${path.extname(d.pfad)}`;
        await fs.promises.copyFile(d.pfad, path.join(ordner, datei));
        dateien.push({ datei, name: d.name || "", mime: d.mime });
      }
      fs.writeFileSync(path.join(ordner, `auftrag-${r.id}.json`), JSON.stringify({ version: VERSION, id: r.id, art: artVon(r), dateien, ...auftragInhalt(r, daten) }, null, 1)); // zuletzt
    } catch (e) { fehler = `${r.name || "Diktat"}: ${e.message}`; console.error("Auftrag für Claude:", e); }
  }
}

async function einlesen(ordner, name) {
  const datei = path.join(ordner, name);
  const id = name.slice(5, -5);
  const alleDateien = () => fs.readdirSync(ordner).filter((n) => n === name || (n.startsWith(id + "-") && /^[a-f0-9]+-\d+\.\w+$/.test(n)));
  const aufraeumen = () => alleDateien().forEach((n) => weg(path.join(ordner, n)));
  if (lies().verarbeitet.includes(id)) return aufraeumen(); // schon eingelesen, nur noch nicht gelöscht

  const alt = Date.now() - fs.statSync(datei).mtimeMs > WARTEN_MAX;
  const ablehnen = (grund, betreff = "") => {
    melden({ betreff, text: `Übersprungen: ${grund}` });
    merken(id);
    aufraeumen();
  };
  let p;
  try { p = JSON.parse(await fs.promises.readFile(datei, "utf8")); }
  catch (e) { return alt ? ablehnen("Eintrag nicht lesbar") : undefined; } // evtl. noch nicht fertig geladen
  const falsch = p?.id !== id ? "id passt nicht zum Dateinamen" : pruefePaket(p);
  if (falsch) return ablehnen(`Eintrag fehlerhaft (${falsch})`, typeof p?.betreff === "string" ? p.betreff : "");

  if (!p.einordnung.relevant) {
    melden({ betreff: p.betreff, text: "Keine Anfrage – " + (p.einordnung.grund || "nicht relevant") });
    merken(id);
    return aufraeumen();
  }
  const anhaenge = [];
  for (const a of p.anhaenge) {
    let inhalt = null;
    try { inhalt = await fs.promises.readFile(path.join(ordner, a.datei)); } catch { /* fehlt noch */ }
    if (!inhalt || sha256(inhalt) !== a.sha256) return alt ? ablehnen(`Anhang ${a.name} ist nicht vollständig angekommen`, p.betreff) : undefined;
    anhaenge.push({ filename: a.name, mime: a.mime, size: inhalt.length, content: inhalt, daten: a.daten });
  }
  await ablegen({ ...p, anhaenge });
  merken(id);
  aufraeumen();
}

module.exports = { init, status, bereit, abholen, pruefe, pruefePaket, pruefeErgebnis, sha256, VERSION, ENDUNGEN };
