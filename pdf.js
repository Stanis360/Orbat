// =====================================================================
//  PDF-Ablage: Angebot / Rechnung / Aufstellung als PDF in die Baustelle
//  (erscheint in der App unter "Anhänge" und im Kundenordner unter
//  "Dokumente"). Das PDF erzeugt ein Browser ohne Fenster – unter Windows
//  der vorinstallierte Microsoft Edge, sonst Chrome/Chromium.
// =====================================================================
"use strict";
const fs = require("fs");
const path = require("path");
const os = require("os");
const crypto = require("crypto");
const { execFile } = require("child_process");

let api;
function init(optionen) {
  api = optionen; // { appOrdner, dateiOrdner, alle, neuerDatensatz, aendern }
}

function browser() {
  if (process.env.PDF_BROWSER) return process.env.PDF_BROWSER;
  const kandidaten = process.platform === "win32" ? [
    path.join(process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)", "Microsoft\\Edge\\Application\\msedge.exe"),
    path.join(process.env.ProgramFiles || "C:\\Program Files", "Microsoft\\Edge\\Application\\msedge.exe"),
    path.join(process.env.ProgramFiles || "C:\\Program Files", "Google\\Chrome\\Application\\chrome.exe"),
    path.join(process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)", "Google\\Chrome\\Application\\chrome.exe"),
    path.join(process.env.LOCALAPPDATA || "", "Google\\Chrome\\Application\\chrome.exe"),
  ] : process.platform === "darwin" ? [
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ] : ["/usr/bin/microsoft-edge", "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"];
  return kandidaten.find((k) => k && fs.existsSync(k)) || null;
}

function status() {
  const b = browser();
  return { bereit: !!b, browser: b ? path.basename(b) : null };
}

const sauber = (s) => String(s || "").replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-").replace(/\s+/g, " ").trim().slice(0, 100);

function seite(html) {
  // Nur das Dokument selbst, ohne Skripte; Design aus der App
  const css = fs.readFileSync(path.join(api.appOrdner, "style.css"), "utf8");
  const inhalt = String(html).replace(/<script[\s\S]*?<\/script>/gi, "").replace(/\son\w+="[^"]*"/gi, "");
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><title>Dokument</title>
<style>${css}</style>
<style>@page { size: A4; margin: 15mm; } :root { color-scheme: light; } body { background: #fff; margin: 0; } main { padding: 0; max-width: none; } .dok { margin: 0; padding: 0; border-radius: 0; overflow: visible; }</style>
</head><body><main>${inhalt}</main></body></html>`;
}

function drucken(htmlDatei, pdfDatei, profil) {
  return new Promise((ok, fehler) => {
    const args = [
      "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check", "--disable-extensions",
      `--user-data-dir=${profil}`, "--no-pdf-header-footer", `--print-to-pdf=${pdfDatei}`,
      ...(process.platform === "linux" ? ["--no-sandbox"] : []),
      "file:///" + htmlDatei.replace(/\\/g, "/").replace(/^\//, ""),
    ];
    execFile(browser(), args, { timeout: 90000, windowsHide: true }, (err) => {
      if (fs.existsSync(pdfDatei) && fs.statSync(pdfDatei).size > 500) return ok();
      // Ohne die lange Befehlszeile – die sagt in der App niemandem etwas
      fehler(new Error("Das PDF konnte nicht erzeugt werden" + (!err ? "" : err.killed ? " (Zeitüberschreitung)" : err.code != null ? ` (Browser-Fehler ${err.code})` : ": " + err.message.split("\n")[0])));
    });
  });
}

// art: angebot | rechnung | aufstellung
async function ablegen({ baustelleId, art, nummer, datum, titel, html }) {
  if (!browser()) throw Object.assign(new Error("Auf dem PC wurde kein Microsoft Edge oder Chrome gefunden – das PDF kann nicht erzeugt werden."), { status: 503 });
  const b = api.alle().find((r) => r.id === baustelleId && r.typ === "baustelle" && !r.deleted);
  if (!b) throw Object.assign(new Error("Baustelle nicht gefunden."), { status: 404 });
  if (!html || String(html).length > 5 * 1024 * 1024) throw Object.assign(new Error("Kein Dokument erhalten."), { status: 400 });

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "baustellen-pdf-"));
  try {
    const htmlDatei = path.join(tmp, "dokument.html");
    const pdfDatei = path.join(tmp, "dokument.pdf");
    fs.writeFileSync(htmlDatei, seite(html));
    await drucken(htmlDatei, pdfDatei, path.join(tmp, "profil"));

    // Frühere Fassung desselben Dokuments ersetzen (wandert im Kundenordner nach _Gelöscht)
    const schluessel = `${art}:${nummer || ""}`;
    for (const alt of api.alle()) {
      if (alt.typ === "datei" && !alt.deleted && alt.baustelleId === b.id && alt.dokSchluessel === schluessel) api.aendern(alt.id, { deleted: true });
    }
    const id = crypto.randomBytes(16).toString("hex");
    fs.copyFileSync(pdfDatei, path.join(api.dateiOrdner, `${id}.pdf`));
    const name = sauber(titel || `${art} ${nummer || ""} ${b.name}`) + ".pdf";
    return api.neuerDatensatz({
      id, typ: "datei", baustelleId: b.id, name, mime: "application/pdf", endung: "pdf", groesse: fs.statSync(pdfDatei).size,
      art: "dokument", quelle: "App", dokSchluessel: schluessel, datum: datum || new Date().toLocaleDateString("sv-SE"),
    });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

module.exports = { init, status, ablegen };
