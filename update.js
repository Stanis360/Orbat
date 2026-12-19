// =====================================================================
//  Update per Knopfdruck
//  Holt die neueste Version der App von GitHub (privates Repository,
//  Zugriff mit einem Lese-Schlüssel), tauscht die Programmdateien aus
//  und startet den Server neu. Nie angefasst werden: der Ordner "daten"
//  (deine Daten, Fotos, Zugangsdaten) und "node_modules".
//  Die ersetzten Dateien werden vorher in daten/update-vorher/ gesichert.
// =====================================================================
"use strict";
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const { spawn, exec, execFileSync } = require("child_process");

const API = (process.env.UPDATE_API || "https://api.github.com").replace(/\/+$/, "");
const STANDARD_REPO = "Stanis360/orbat";
const STANDARD_ZWEIG = "main";
const PRUEF_ABSTAND = 6 * 60 * 60 * 1000; // alle 6 Stunden im Hintergrund nachsehen
const SICHERUNGEN_BEHALTEN = 3;
// Diese Ordner im Programmordner werden nie angefasst
const NIE = new Set(["daten", "node_modules", ".git", ".claude"]); // .claude: Claude-Skills, gehören nicht auf den PC
const START = Date.now(); // daran erkennt die App, dass der Server neu gestartet ist

let wurzel, datenOrdner, konfigDatei, vorBeenden;
let pruefungLaeuft = null, installationLaeuft = false, schritt = "", letzterFehler = "";

function init({ wurzel: w, datenOrdner: d, vorBeenden: vb }) {
  wurzel = w;
  datenOrdner = d;
  vorBeenden = vb;
  konfigDatei = path.join(d, "update.json");
  const imHintergrund = () => { if (konfig().token) pruefen().catch(() => {}); };
  setTimeout(imHintergrund, 30 * 1000);
  setInterval(imHintergrund, PRUEF_ABSTAND).unref();
}

function konfig() {
  try { return JSON.parse(fs.readFileSync(konfigDatei, "utf8")); } catch { return {}; }
}
function konfigSpeichern(k) {
  fs.mkdirSync(datenOrdner, { recursive: true });
  fs.writeFileSync(konfigDatei, JSON.stringify(k, null, 1));
}

function status() {
  const k = konfig();
  const verfuegbar = !!(k.neueste && (!k.installiert || k.installiert.sha !== k.neueste.sha));
  return {
    schluessel: !!k.token, repo: k.repo || STANDARD_REPO, zweig: k.zweig || STANDARD_ZWEIG,
    installiert: k.installiert || null, neueste: k.neueste || null, verfuegbar,
    aenderungen: verfuegbar ? k.aenderungen || [] : [], geprueft: k.geprueft || null,
    prueft: !!pruefungLaeuft, installiert_gerade: installationLaeuft, schritt, fehler: letzterFehler, start: START,
  };
}

function einstellungen({ token }) {
  const k = konfig();
  const t = String(token || "").trim();
  if (t && !/^[A-Za-z0-9_]{20,255}$/.test(t)) throw new Error("Das sieht nicht wie ein GitHub-Schlüssel aus (beginnt meist mit github_pat_).");
  if (t) k.token = t;
  konfigSpeichern(k);
  letzterFehler = "";
  return pruefen().then(status);
}

// ---------- GitHub ----------
async function github(pfad, k, alsDatei = false) {
  const kopf = { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "Baustellen-App" };
  if (k.token) kopf.Authorization = "Bearer " + k.token;
  let res;
  try {
    res = await fetch(API + pfad, { headers: kopf, redirect: "follow", signal: AbortSignal.timeout(alsDatei ? 180000 : 20000) });
  } catch (e) {
    throw new Error("GitHub ist nicht erreichbar – hat der PC Internet? (" + (e.cause?.code || e.message) + ")");
  }
  if (res.status === 401) throw new Error("Der GitHub-Schlüssel ist ungültig oder abgelaufen – bitte einen neuen erstellen und eintragen.");
  if (res.status === 403 && res.headers.get("x-ratelimit-remaining") === "0") throw new Error("GitHub-Abfragelimit erreicht – bitte in einer Stunde nochmal versuchen.");
  if (res.status === 403 || res.status === 404) {
    throw new Error(k.token ? `Kein Zugriff auf ${k.repo || STANDARD_REPO}: Der Schlüssel braucht Leserechte („Contents: Read-only“) für dieses Repository.`
      : "Noch kein GitHub-Schlüssel eingetragen.");
  }
  if (!res.ok) throw new Error("GitHub antwortet mit Fehler " + res.status);
  return alsDatei ? Buffer.from(await res.arrayBuffer()) : res.json();
}
const repoPfad = (k) => `/repos/${k.repo || STANDARD_REPO}`;
const kurz = (c) => ({ sha: c.sha, datum: c.commit?.committer?.date || c.commit?.author?.date || null, nachricht: String(c.commit?.message || "").split("\n")[0].trim() });

// ---------- Nach Updates suchen ----------
function pruefen() {
  if (!pruefungLaeuft) pruefungLaeuft = pruefenIntern().finally(() => { pruefungLaeuft = null; });
  return pruefungLaeuft;
}
async function pruefenIntern() {
  const k = konfig();
  try {
    const neueste = kurz(await github(`${repoPfad(k)}/commits/${encodeURIComponent(k.zweig || STANDARD_ZWEIG)}`, k));
    let aenderungen = [];
    if (k.installiert?.sha === neueste.sha) {
      aenderungen = [];
    } else if (k.installiert?.sha) {
      const vgl = await github(`${repoPfad(k)}/compare/${k.installiert.sha}...${neueste.sha}`, k).catch(() => null);
      aenderungen = (vgl?.commits || []).map(kurz).reverse();
    } else {
      // Installierte Version unbekannt (vor dem ersten Update von Hand installiert):
      // Dateien vergleichen – sind alle gleich, ist schon die neueste drauf.
      const dateien = tarLesen(zlib.gunzipSync(await github(`${repoPfad(k)}/tarball/${neueste.sha}`, k, true)));
      if (vergleichen(dateien).length === 0) k.installiert = neueste;
      else aenderungen = (await github(`${repoPfad(k)}/commits?sha=${neueste.sha}&per_page=8`, k).catch(() => [])).map(kurz);
    }
    Object.assign(k, { neueste, aenderungen, geprueft: new Date().toISOString() });
    konfigSpeichern(k);
    letzterFehler = "";
  } catch (e) {
    letzterFehler = e.message;
    throw e;
  }
}

// ---------- Archiv lesen (tar.gz von GitHub) ----------
function tarLesen(buf) {
  const dateien = new Map();
  let i = 0, paxPfad = null, langName = null;
  while (i + 512 <= buf.length) {
    const kopf = buf.subarray(i, i + 512);
    if (kopf.every((b) => b === 0)) break;
    const text = (von, laenge) => {
      const s = kopf.subarray(von, von + laenge);
      const n = s.indexOf(0);
      return s.subarray(0, n < 0 ? laenge : n).toString("utf8");
    };
    let name = text(0, 100);
    const groesse = parseInt(text(124, 12).trim() || "0", 8);
    if (!Number.isFinite(groesse) || groesse < 0) throw new Error("Update-Archiv ist beschädigt.");
    const typ = kopf[156] === 0 ? "0" : String.fromCharCode(kopf[156]);
    const praefix = text(257, 6).startsWith("ustar") ? text(345, 155) : "";
    if (praefix) name = praefix + "/" + name;
    const inhalt = buf.subarray(i + 512, i + 512 + groesse);
    if (inhalt.length < groesse) throw new Error("Update-Archiv ist unvollständig.");
    i += 512 + Math.ceil(groesse / 512) * 512;
    if (typ === "g") continue; // globale Angaben (Commit-Nummer)
    if (typ === "x") { paxPfad = paxLesen(inhalt).path || null; continue; }
    if (typ === "L") { langName = inhalt.toString("utf8").replace(/\0+$/, ""); continue; }
    if (paxPfad) { name = paxPfad; paxPfad = null; }
    if (langName) { name = langName; langName = null; }
    if (typ !== "0" && typ !== "7") continue; // Ordner, Verknüpfungen usw. auslassen
    // Oberster Ordner im Archiv ("Stanis360-orbat-1a2b3c4/") weg
    const teile = name.split("/").slice(1);
    if (!teile.length || teile.some((t) => !t || t === "." || t === ".." || /[\\:]/.test(t))) continue;
    if (NIE.has(teile[0])) continue;
    dateien.set(teile.join("/"), Buffer.from(inhalt));
  }
  if (!dateien.has("server.js") || !dateien.has("app/index.html")) throw new Error("Das Update-Archiv sieht nicht nach der Baustellen-App aus – abgebrochen.");
  return dateien;
}
function paxLesen(inhalt) {
  const erg = {};
  let s = inhalt.toString("utf8");
  while (s.length) {
    const m = /^(\d+) /.exec(s);
    if (!m) break;
    const satz = s.slice(m[0].length, Number(m[1]) - 1);
    const gleich = satz.indexOf("=");
    if (gleich > 0) erg[satz.slice(0, gleich)] = satz.slice(gleich + 1);
    s = s.slice(Number(m[1]));
  }
  return erg;
}

// Welche Dateien sind anders als im Programmordner?
function vergleichen(dateien) {
  const anders = [];
  for (const [rel, inhalt] of dateien) {
    let alt = null;
    try { alt = fs.readFileSync(path.join(wurzel, ...rel.split("/"))); } catch {}
    if (!alt || !alt.equals(inhalt)) anders.push(rel);
  }
  return anders;
}

const abhaengigkeiten = (inhalt) => { try { return JSON.stringify(JSON.parse(inhalt).dependencies || {}); } catch { return ""; } };

function npmInstallieren() {
  return new Promise((ok) => {
    console.log("  Installiere Zusatzpakete (npm install) …");
    exec("npm install --omit=dev --no-audit --no-fund", { cwd: wurzel, timeout: 10 * 60 * 1000, windowsHide: true }, (err, aus, fehler) => {
      if (err) console.error("  Hinweis: npm install fehlgeschlagen:", String(fehler || err.message).split("\n").slice(-3).join(" "));
      ok(!err);
    });
  });
}

// ---------- Installieren ----------
async function installieren() {
  if (installationLaeuft) throw new Error("Das Update läuft schon.");
  installationLaeuft = true;
  letzterFehler = "";
  try {
    const k = konfig();
    schritt = "Suche neueste Version …";
    const neueste = kurz(await github(`${repoPfad(k)}/commits/${encodeURIComponent(k.zweig || STANDARD_ZWEIG)}`, k));
    schritt = "Lade herunter …";
    const dateien = tarLesen(zlib.gunzipSync(await github(`${repoPfad(k)}/tarball/${neueste.sha}`, k, true)));
    const anders = vergleichen(dateien);

    // Vorher sichern: alle Dateien, die gleich überschrieben werden
    schritt = "Sichere die bisherige Version …";
    const stempel = new Date().toISOString().replace(/[:T]/g, "-").slice(0, 19);
    const sicherung = path.join(datenOrdner, "update-vorher", stempel);
    for (const rel of anders) {
      const alt = path.join(wurzel, ...rel.split("/"));
      if (!fs.existsSync(alt)) continue;
      const ziel = path.join(sicherung, ...rel.split("/"));
      fs.mkdirSync(path.dirname(ziel), { recursive: true });
      fs.copyFileSync(alt, ziel);
    }
    aufraeumen();

    schritt = "Tausche die Dateien aus …";
    let altePakete = "";
    try { altePakete = abhaengigkeiten(fs.readFileSync(path.join(wurzel, "package.json"), "utf8")); } catch {}
    for (const rel of anders) schreiben(path.join(wurzel, ...rel.split("/")), dateien.get(rel), rel);

    // Neue oder geänderte Zusatzpakete?
    const pakete = JSON.parse(dateien.get("package.json")?.toString("utf8") || "{}").dependencies || {};
    const fehlt = Object.keys(pakete).some((p) => !fs.existsSync(path.join(wurzel, "node_modules", ...p.split("/"))));
    if (fehlt || (dateien.has("package.json") && abhaengigkeiten(dateien.get("package.json")) !== altePakete)) {
      schritt = "Installiere Zusatzpakete …";
      await npmInstallieren();
    }

    Object.assign(k, { installiert: neueste, neueste, aenderungen: [], geprueft: new Date().toISOString() });
    konfigSpeichern(k);
    console.log(`\n  Update installiert (${anders.length} Datei(en) geändert): ${neueste.nachricht}`);
    console.log(`  Die bisherigen Dateien liegen in ${sicherung}`);
    const neustart = anders.length > 0;
    schritt = neustart ? "Starte neu …" : "";
    if (!neustart) installationLaeuft = false;
    return { ok: true, geaendert: anders.length, version: neueste, neustart };
  } catch (e) {
    letzterFehler = e.message;
    schritt = "";
    installationLaeuft = false;
    throw e;
  }
}

// Datei ersetzen. Unter Windows kann eine Datei kurz gesperrt sein (Virenscanner, Editor) – dann ein paar Mal nachversuchen.
function schreiben(ziel, inhalt, rel) {
  fs.mkdirSync(path.dirname(ziel), { recursive: true });
  fs.writeFileSync(ziel + ".neu", inhalt);
  for (let versuch = 1; ; versuch++) {
    try { fs.renameSync(ziel + ".neu", ziel); return; } catch (e) {
      if (versuch < 6) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 300); continue; }
      try { fs.writeFileSync(ziel, inhalt); fs.rmSync(ziel + ".neu", { force: true }); return; } catch {}
      throw new Error(`Die Datei ${rel} ist gesperrt (${e.code}). Bitte Programme schließen, die sie geöffnet haben, und das Update nochmal starten.`);
    }
  }
}

// Nur die letzten Sicherungen behalten
function aufraeumen() {
  const ordner = path.join(datenOrdner, "update-vorher");
  try {
    const alle = fs.readdirSync(ordner).sort();
    for (const alt of alle.slice(0, Math.max(0, alle.length - SICHERUNGEN_BEHALTEN))) fs.rmSync(path.join(ordner, alt), { recursive: true, force: true });
  } catch {}
}

// ---------- Neustart ----------
// Windows: neues Fenster mit start-windows.bat öffnen, das alte schließt sich.
function neuStarten() {
  try { vorBeenden?.(); } catch (e) { console.error(e); }
  console.log("  Der Server startet jetzt in einem neuen Fenster neu …\n");
  if (process.platform === "win32") {
    const bat = path.join(wurzel, "start-windows.bat");
    spawn(`start "Baustellen-Server" /D "${wurzel}" "${bat}"`, { shell: true, detached: true, stdio: "ignore", cwd: wurzel }).unref();
    // Das alte Fenster (cmd.exe, das start-windows.bat ausführt) schließen, damit es die
    // ausgetauschte start-windows.bat nicht weiterliest
    try {
      const eltern = execFileSync("tasklist", ["/FI", `PID eq ${process.ppid}`, "/FO", "CSV", "/NH"], { encoding: "utf8", windowsHide: true });
      if (/^"cmd\.exe"/i.test(eltern.trim())) execFileSync("taskkill", ["/PID", String(process.ppid), "/F"], { windowsHide: true, stdio: "ignore" });
    } catch {}
  } else {
    spawn(process.execPath, [path.join(wurzel, "server.js")], { cwd: wurzel, detached: true, stdio: "inherit", env: process.env }).unref();
  }
  setTimeout(() => process.exit(0), 300);
}

module.exports = { init, status, einstellungen, pruefen, installieren, neuStarten, tarLesen };
