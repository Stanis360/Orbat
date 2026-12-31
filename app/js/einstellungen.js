import { ic } from "./icons.js";
// Einstellungen: Übersicht mit Status je Bereich, jeder Bereich als eigene Seite (#/einstellungen/<bereich>)
import * as store from "./store.js";
import * as sync from "./sync.js";
import * as preise from "./preise.js";
import * as dokument from "./dokument.js";
import * as ki from "./ki.js";
import * as update from "./update.js";
import { $, esc, zahl, heute, herunterladen, statusText } from "./ui.js";

const nichtErreichbar = "⚪ PC zu Hause nicht erreichbar";
const fehlerText = (err) => (err.message === "Failed to fetch" ? "Der Server ist nicht erreichbar." : err.message);
const uhr = (t) => new Date(t).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
const tagUhr = (t) => new Date(t).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const hilfe = (text) => `<details class="hilfe"><summary>So funktioniert's</summary><p class="leise klein">${text}</p></details>`;
const gespeichert = (knopf, text = "✓ Gespeichert") => { const alt = knopf.innerHTML; knopf.textContent = text; setTimeout(() => { knopf.innerHTML = alt; }, 2500); };

// ---------- Statustexte (für die Übersicht und die Bereiche) ----------
const kiText = (st) => !st ? nichtErreichbar
  : !st.paket ? "🟠 Auf dem PC fehlt das KI-Paket – Server einmal mit start-windows.bat neu starten (mit Internet)."
  : st.schluessel ? "🟢 Bereit" : "🟠 Noch kein API-Schlüssel hinterlegt";
const mailText = (m) => !m ? nichtErreichbar
  : m.eingang === "claude" ? (m.claude?.fehler ? "🟠 " + m.claude.fehler
    : `🟢 Eingang über Claude${m.claude?.letzterAbruf ? ", zuletzt nachgesehen " + uhr(m.claude.letzterAbruf) : ""}`)
  : !m.paket ? "🟠 Auf dem PC fehlen die Pakete – Server einmal mit start-windows.bat neu starten (mit Internet)."
  : m.fehler && m.aktiv ? "🟠 " + m.fehler
  : m.aktiv ? `🟢 Eingang an – ${m.email}${m.letzterAbruf ? ", zuletzt geprüft " + uhr(m.letzterAbruf) : ""}${m.laeuft ? " (prüft gerade …)" : ""}`
  : m.email ? `⚪ Eingang aus – Senden über ${m.email}` : "⚪ Aus";
const ordnerText = (o) => !o ? nichtErreichbar
  : !o.aktiv ? "⚪ Aus"
  : o.fehler ? "🟠 " + o.fehler
  : `🟢 An – ${o.wurzel}${o.letzterLauf ? ", zuletzt abgeglichen " + uhr(o.letzterLauf) : ""}` +
    (o.zaehler && (o.zaehler.fotos || o.zaehler.dokumente || o.zaehler.importiert) ? ` (neu: ${o.zaehler.fotos} Fotos, ${o.zaehler.dokumente} Dokumente, ${o.zaehler.importiert} vom PC)` : "");
const cloudText = (c) => !c ? nichtErreichbar
  : !c.aktiv ? (c.vorschlag?.googleDrive ? "⚪ Aus – Google Drive wurde auf dem PC gefunden." : "⚪ Aus")
  : c.fehler ? "🟠 " + c.fehler
  : c.laeuft ? "🔵 Sichert gerade …"
  : `🟢 An – letzte Sicherung ${c.letzte ? tagUhr(c.letzte) : "noch keine"}`;
const updateText = (u) => !u ? nichtErreichbar
  : !u.schluessel ? "⚪ Noch kein GitHub-Schlüssel"
  : u.fehler ? "🟠 " + u.fehler
  : u.verfuegbar ? "🟢 Neue Version verfügbar – jetzt installieren"
  : `✓ Aktuell${u.installiert ? " (Version vom " + new Date(u.installiert.datum).toLocaleDateString("de-DE") + ")" : ""}`;
function syncText(s) {
  const z = s.zuletzt ? `zuletzt ${s.zuletzt.toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}` : "noch nie synchronisiert";
  return `${s.zustand === "ok" && !s.wartend ? "🟢" : s.wartend ? "🟠" : "⚪"} ${s.text || ""} · ${z}${s.wartend ? ` · ${s.wartend} ${s.wartend === 1 ? "Änderung wartet" : "Änderungen warten"}` : ""}`;
}
// Sync-Stand live nachführen, solange die Seite offen ist
sync.beiStatus((s) => { const el = $("#sync-info"); statusText(el, syncText(s)); statusText($('[data-kurz="sync"]'), syncText(s)); });

// ---------- Design (nur auf diesem Gerät, steht im localStorage, damit es beim Start sofort greift) ----------
const DESIGNS = [
  { k: "", name: "Standard", text: "Waldgrün, hell oder dunkel wie das Handy", farben: ["#2b4a2f", "#f3f2ee", "#ffffff"], kopf: "#2b4a2f" },
  { k: "signal", name: "Signal", text: "Schwarz und Signalgelb, gut lesbar in der Sonne", farben: ["#161616", "#f5b800", "#ffffff"], kopf: "#161616" },
  { k: "stein", name: "Stein", text: "Schiefergrau, Naturstein und Terrakotta", farben: ["#474c52", "#b4532a", "#ebe7e0"], kopf: "#474c52" },
  { k: "plan", name: "Plan", text: "Bauplan-Blau auf Karopapier", farben: ["#1f3a5f", "#2f7dd1", "#eef2f7"], kopf: "#1f3a5f" },
];
function aktuellesDesign() {
  try { const d = localStorage.getItem("design") || ""; return DESIGNS.some((x) => x.k === d) ? d : ""; } catch { return ""; }
}
function designSetzen(k) {
  try { if (k) localStorage.setItem("design", k); else localStorage.removeItem("design"); } catch {}
  if (k) document.documentElement.dataset.design = k; else delete document.documentElement.dataset.design;
  const m = document.querySelector('meta[name="theme-color"]');
  if (m) m.content = DESIGNS.find((d) => d.k === k)?.kopf || "#2b4a2f";
}

// ---------- Bereiche ----------
const BEREICHE = {
  firma: {
    icon: ic("building-2"), titel: "Firmendaten", gruppe: "Firma",
    kurz: () => { const f = dokument.firma(); return f.name ? `🟢 ${f.name}` : "🟠 Noch nicht eingetragen – fehlt auf Angebot und Rechnung"; },
    html: () => dokument.firmaFormular(),
    verknuepfen: () => dokument.firmaVerknuepfen(),
  },
  mail: {
    icon: ic("mail"), titel: "E-Mail (Gmail)", gruppe: "Verbindungen",
    kurz: async () => mailText(await ki.mailStatus()),
    html: () => `
      <form class="karte form" id="mail-form">
        <p class="klein" id="mail-status">Status wird geprüft …</p>
        ${hilfe(`Mails mit Plänen, Angeboten oder Lieferscheinen als Anhang werden eingeordnet: daraus wird eine Baustelle mit den Anhängen und
          Vorschlägen zum Prüfen. In Gmail wird nur gelesen – nichts wird markiert, verschoben oder gelöscht.<br>
          <b>Über Claude:</b> Claude wertet die Mails über dein Claude-Abo aus (geplante Aufgabe) und legt sie in Google Drive ab, die App holt sie dort alle 5 Minuten.
          Das braucht keinen KI-Schlüssel und kein App-Passwort, nur die eingeschaltete Sicherung in Google Drive.<br>
          <b>Über den KI-Schlüssel:</b> Der Server schaut alle 5 Minuten selbst ins Postfach, jede Auswertung kostet ein paar Cent.<br>
          Mit Gmail-Adresse und App-Passwort verschickt die App Angebote an Kunden und Bestellungen an Lieferanten –
          dafür reicht es, Adresse und App-Passwort zu speichern. Das <b>App-Passwort</b> erstellst du im Google-Konto unter
          Sicherheit → App-Passwörter (nicht das normale Passwort).`)}
        <label class="feld"><span>Gmail-Adresse, von der die App Mails sendet</span><input name="email" type="email" autocomplete="off" placeholder="name@gmail.com"></label>
        <label class="feld"><span>App-Passwort (16 Zeichen)</span><input name="passwort" type="password" autocomplete="off" placeholder="nur nötig beim ersten Mal oder zum Ändern"></label>
        <div class="felder">
          <label class="feld halb"><span>E-Mail-Eingang</span><select name="eingang"><option value="claude">über Claude (ohne Extrakosten)</option><option value="schluessel">über den KI-Schlüssel (kostet je Mail)</option><option value="aus">aus</option></select></label>
          <label class="feld halb" id="mail-tage"><span>Beim Einschalten auch ältere Mails</span><select name="tage"><option value="0">nur neue</option><option value="3">letzte 3 Tage</option><option value="7">letzte 7 Tage</option><option value="14">letzte 14 Tage</option></select></label>
        </div>
        <label class="feld"><span>Lieferanten – je Zeile einer, mit E-Mail für Bestellungen. Bei Mails von ihnen wird der Endkunde aus dem Dokument genommen, nie der Lieferant.</span><textarea name="lieferanten" rows="3" placeholder="Innerhofer; bestellung@innerhofer.it&#10;Bauexpert; info@bauexpert.it"></textarea></label>
        <div class="knopfreihe"><button class="btn primaer" type="submit">Speichern &amp; testen</button><button class="btn" type="button" id="mail-jetzt">Jetzt nachsehen</button></div>
        <div id="mail-verlauf"></div>
      </form>`,
    verknuepfen() {
      const form = $("#mail-form");
      // „auch ältere Mails“ gilt nur für den Weg über den KI-Schlüssel
      const wegZeigen = () => { $("#mail-tage").hidden = form.eingang.value !== "schluessel"; };
      form.eingang.onchange = wegZeigen;
      const anzeigen = (m) => {
        if (!document.body.contains(form)) return;
        statusText($("#mail-status"), mailText(m));
        if (!m) return;
        if (!form.email.value) form.email.value = m.email || "";
        if (!form.lieferanten.dataset.geladen && m.lieferanten) { form.lieferanten.value = m.lieferanten.join("\n"); form.lieferanten.dataset.geladen = "1"; }
        form.eingang.value = m.eingang || (m.aktiv ? "schluessel" : "aus");
        wegZeigen();
        $("#mail-verlauf").innerHTML = m.verlauf?.length ? `<p class="leise klein"><b>Zuletzt:</b></p><ul class="mail-verlauf">${m.verlauf.map((v) =>
          `<li><small class="leise">${tagUhr(v.zeit)}</small> ${v.betreff ? `<b>${esc(v.betreff)}</b> ` : ""}${esc(v.text)}</li>`).join("")}</ul>` : "";
      };
      ki.mailStatus().then(anzeigen);
      form.onsubmit = async (e) => {
        e.preventDefault();
        const knopf = form.querySelector("button[type=submit]");
        knopf.disabled = true; knopf.textContent = "Teste Verbindung …";
        try {
          anzeigen(await ki.mailEinstellungen({
            email: form.email.value.trim(), passwort: form.passwort.value, eingang: form.eingang.value, aktiv: form.eingang.value === "schluessel", tage: form.tage.value,
            lieferanten: form.lieferanten.value.split("\n").map((x) => x.trim()).filter(Boolean),
          }));
          form.passwort.value = "";
          knopf.textContent = "Speichern & testen";
          gespeichert(knopf);
        } catch (err) {
          alert(fehlerText(err));
          knopf.textContent = "Speichern & testen";
        } finally {
          knopf.disabled = false;
        }
      };
      $("#mail-jetzt").onclick = async () => {
        anzeigen(await ki.mailPruefen().catch(() => null));
        setTimeout(() => ki.mailStatus().then(anzeigen), 4000);
      };
    },
  },
  ki: {
    icon: ic("bot"), titel: "KI-Assistent", gruppe: "Verbindungen",
    kurz: async () => kiText(await ki.status()),
    html: () => `
      <form class="karte form" id="ki-form">
        <p class="klein" id="ki-status">Status wird geprüft …</p>
        <p class="leise klein">Für Plan auslesen, Lieferscheine und Angebote einlesen und Diktieren. Ohne Schlüssel gehen E-Mail-Eingang, Pläne, Lieferscheine und Angebote auch über Claude (ohne Extrakosten, das Ergebnis kommt später).</p>
        ${hilfe(`Der KI-Assistent nutzt Claude von Anthropic und läuft über deinen Server zu Hause. Dafür brauchst du einen eigenen
          <b>API-Schlüssel</b>: auf <b>console.anthropic.com</b> registrieren, Guthaben aufladen, unter „API Keys“ einen Schlüssel erstellen und hier einfügen.
          Kosten je Auswertung meist wenige Cent. Pläne und Belege werden dafür an Anthropic geschickt.`)}
        <label class="feld"><span>API-Schlüssel (sk-ant-…)</span><input name="apiKey" type="password" autocomplete="off" placeholder="wird nur auf dem PC gespeichert"></label>
        <div class="knopfreihe"><button class="btn primaer" type="submit">Schlüssel speichern</button></div>
      </form>`,
    verknuepfen() {
      const form = $("#ki-form");
      ki.status().then((st) => { if (document.body.contains(form)) statusText($("#ki-status"), kiText(st)); });
      form.onsubmit = async (e) => {
        e.preventDefault();
        try {
          const st = await ki.schluesselSpeichern(form.apiKey.value);
          form.apiKey.value = "";
          statusText($("#ki-status"), kiText(st));
          gespeichert(form.querySelector("button"));
        } catch (err) {
          alert(fehlerText(err));
        }
      };
    },
  },
  sync: {
    icon: ic("refresh-cw"), titel: "Synchronisation", gruppe: "Verbindungen",
    kurz: () => "",
    html: () => `
      <form class="karte form" id="sync-form">
        <p class="klein" id="sync-info"></p>
        <label class="feld"><span>Server-Adresse</span>
          <input name="server" placeholder="${esc(location.origin)}" value="${esc(store.getMeta("server", ""))}" autocomplete="off" autocapitalize="off">
        </label>
        <p class="leise klein">Leer lassen, wenn die App direkt vom Server zu Hause geöffnet wurde (Standard). Aktuell: <b>${esc(sync.serverAdresse() || "–")}</b></p>
        <label class="feld"><span>Sync-Passwort (falls am Server gesetzt)</span>
          <input name="passwort" type="password" value="${esc(store.getMeta("passwort", ""))}" autocomplete="off">
        </label>
        <div class="knopfreihe"><button class="btn primaer" type="submit">Speichern &amp; jetzt synchronisieren</button></div>
      </form>
      <div class="karte form">
        <label class="feld check"><input type="checkbox" id="dateien-offline" ${sync.dateienOffline() ? "checked" : ""}><span>Belege, Pläne und PDFs der offenen Baustellen auf dieses Gerät laden</span></label>
        <p class="leise klein">Dann gehen sie auf der Baustelle auch ohne Verbindung auf. Geladen wird beim Abgleich zu Hause; fertige Baustellen werden wieder freigeräumt. <span id="dateien-stand"></span></p>
      </div>`,
    verknuepfen(neu) {
      sync.beiStatus((s) => { statusText($("#sync-info"), syncText(s)); })();
      const stand = async () => {
        const el = $("#dateien-stand");
        if (!el) return;
        const da = await store.dateienAufGeraet().catch(() => new Set());
        const mb = [...da].reduce((s, id) => s + (store.get(id)?.groesse || 0), 0) / 1048576;
        el.textContent = sync.dateienOffline() ? `Jetzt auf dem Gerät: ${da.size} von ${sync.gewuenschteDateien().length} Dateien (${mb.toLocaleString("de-DE", { maximumFractionDigits: 1 })} MB).` : "";
      };
      stand();
      $("#dateien-offline").onchange = async (e) => {
        await store.setMeta("dateienOffline", e.target.checked);
        await sync.dateienAbgleichen();
        stand();
      };
      $("#sync-form").onsubmit = async (e) => {
        e.preventDefault();
        await store.setMeta("server", e.target.server.value.trim());
        await store.setMeta("passwort", e.target.passwort.value);
        await store.setMeta("seq", 0); // bei neuem Server alles neu abgleichen
        await sync.jetzt();
        neu();
      };
    },
  },
  cloud: {
    icon: ic("cloud"), titel: "Sicherung in die Cloud", gruppe: "Sicherung & Ablage",
    kurz: async () => cloudText(await ki.cloudStatus()),
    html: () => `
      <form class="karte form" id="cloud-form">
        <p class="klein" id="cloud-status">Status wird geprüft …</p>
        <p class="leise klein">Einmal am Tag: Daten, alle Fotos und alle Anhänge in einen Ordner, den <b>Google Drive für Desktop</b> in deine Google Cloud hochlädt (meist <b>G:\\Meine Ablage</b>). Passwörter und Schlüssel werden nicht mitgesichert.</p>
        <label class="feld"><span>Sicherungsordner</span><input name="ordner" autocomplete="off" placeholder="z.B. G:\\Meine Ablage\\Baustellen-Sicherung"></label>
        <label class="feld check"><input type="checkbox" name="aktiv"><span>Tägliche Sicherung an</span></label>
        <div class="knopfreihe"><button class="btn primaer" type="submit">Speichern</button><button class="btn" type="button" id="cloud-jetzt">Jetzt sichern</button></div>
      </form>`,
    verknuepfen() {
      const form = $("#cloud-form");
      const anzeigen = (c) => {
        if (!document.body.contains(form)) return;
        statusText($("#cloud-status"), cloudText(c));
        if (!c) return;
        if (!form.ordner.value) form.ordner.value = c.ordner || c.vorschlag?.pfad || "";
        form.aktiv.checked = c.aktiv;
      };
      ki.cloudStatus().then(anzeigen);
      form.onsubmit = async (e) => {
        e.preventDefault();
        try {
          anzeigen(await ki.cloudEinstellungen({ ordner: form.ordner.value.trim(), aktiv: form.aktiv.checked }));
          gespeichert(form.querySelector("button[type=submit]"));
          setTimeout(() => ki.cloudStatus().then(anzeigen), 4000);
        } catch (err) {
          alert(fehlerText(err));
        }
      };
      $("#cloud-jetzt").onclick = async () => {
        statusText($("#cloud-status"), "🔵 Sichert gerade …");
        try { anzeigen(await ki.cloudSichern()); } catch (err) { alert(fehlerText(err)); anzeigen(await ki.cloudStatus()); }
      };
    },
  },
  ordner: {
    icon: ic("folder"), titel: "Kundenordner auf dem PC", gruppe: "Sicherung & Ablage",
    kurz: async () => ordnerText(await ki.ordnerStatus()),
    html: () => `
      <form class="karte form" id="ordner-form">
        <p class="klein" id="ordner-status">Status wird geprüft …</p>
        <p class="leise klein">Für jede Baustelle ein Ordner <b>Kunde\\Baustelle</b> mit <b>Fotos</b>, <b>Dokumente</b> und einer <b>Infos.txt</b>.</p>
        ${hilfe(`Dateien, die du am PC in einen Baustellen-Ordner legst, erscheinen in der App unter „Anhänge“. Benennst du eine Baustelle um,
          wandert der Ordner mit. Es wird nie etwas gelöscht – Gelöschtes kommt in den Ordner „_Gelöscht“. Am besten einen neuen, leeren Ordner wählen.`)}
        <label class="feld"><span>Ordner auf dem PC</span><input name="wurzel" autocomplete="off" placeholder="z.B. C:\\Kunden"></label>
        <label class="feld check"><input type="checkbox" name="aktiv"><span>Kundenordner an</span></label>
        <div class="knopfreihe"><button class="btn primaer" type="submit">Speichern</button><button class="btn" type="button" id="ordner-jetzt">Jetzt abgleichen</button></div>
      </form>`,
    verknuepfen() {
      const form = $("#ordner-form");
      const anzeigen = (o) => {
        if (!document.body.contains(form)) return;
        statusText($("#ordner-status"), ordnerText(o));
        if (!o) return;
        if (!form.wurzel.value) form.wurzel.value = o.wurzel || "";
        form.wurzel.placeholder = o.vorschlag || form.wurzel.placeholder;
        form.aktiv.checked = o.aktiv;
      };
      ki.ordnerStatus().then(anzeigen);
      form.onsubmit = async (e) => {
        e.preventDefault();
        try {
          anzeigen(await ki.ordnerEinstellungen({ wurzel: form.wurzel.value.trim(), aktiv: form.aktiv.checked }));
          gespeichert(form.querySelector("button[type=submit]"));
          setTimeout(() => ki.ordnerStatus().then(anzeigen), 3000);
        } catch (err) {
          alert(fehlerText(err));
        }
      };
      $("#ordner-jetzt").onclick = async () => {
        try { anzeigen(await ki.ordnerAbgleichen()); } catch (err) { alert(fehlerText(err)); }
      };
    },
  },
  daten: {
    icon: ic("hard-drive"), titel: "Datensicherung & Export", gruppe: "Sicherung & Ablage",
    kurz: () => "Sicherung als Datei, Stunden & Material für Excel",
    html: () => `
      <div class="karte form">
        <p class="leise klein">Der Server zu Hause legt jeden Tag automatisch eine Sicherung an. Zusätzlich kannst du hier alles als Datei speichern.</p>
        <div class="knopfreihe">
          <button class="btn" id="export">${ic("download")} Sicherung speichern</button>
          <label class="btn">${ic("upload")} Sicherung einspielen<input type="file" id="import" accept=".json,application/json" hidden></label>
          <button class="btn" id="csv">${ic("download")} Stunden &amp; Material als CSV (Excel)</button>
        </div>
      </div>`,
    verknuepfen(neu) {
      $("#export").onclick = () => herunterladen(`baustellen-sicherung-${heute()}.json`, JSON.stringify({ app: "baustellen", version: 1, records: store.alles() }), "application/json");
      $("#import").onchange = async (e) => {
        const datei = e.target.files[0];
        if (!datei) return;
        try {
          const daten = JSON.parse(await datei.text());
          const n = await store.einspielen(daten.records || []);
          alert(`${n} Einträge übernommen.`);
        } catch {
          alert("Die Datei konnte nicht gelesen werden.");
        }
        neu();
      };
      $("#csv").onclick = csvExport;
    },
  },
  update: {
    icon: ic("download"), titel: "Update", gruppe: "App",
    kurz: async () => updateText(await update.status(true)),
    html: () => update.bereichHtml(),
    verknuepfen: () => update.verknuepfen(),
  },
  design: {
    icon: ic("palette"), titel: "Design", gruppe: "App",
    kurz: () => DESIGNS.find((d) => d.k === aktuellesDesign()).name,
    html: () => `
      <div class="karte menue design-wahl">${DESIGNS.map((d) => `
        <label class="menue-punkt">
          <input type="radio" name="design" value="${d.k}" ${d.k === aktuellesDesign() ? "checked" : ""}>
          <span class="design-farben">${d.farben.map((f) => `<span style="background:${f}"></span>`).join("")}</span>
          <span><b>${d.name}</b><small class="leise">${d.text}</small></span>
        </label>`).join("")}
      </div>
      <p class="leise klein">Gilt nur auf diesem Gerät. Die Designs sind immer hell, auch wenn das Handy auf dunkel steht – außer Standard.</p>`,
    verknuepfen() {
      document.querySelectorAll('input[name="design"]').forEach((r) => (r.onchange = () => designSetzen(r.value)));
    },
  },
  allgemein: {
    icon: ic("user"), titel: "Allgemein", gruppe: "App",
    kurz: () => (store.getMeta("name", "") ? `Name: ${store.getMeta("name", "")}` : "Dein Name als Vorschlag bei den Stunden"),
    html: () => `
      <form class="karte form" id="allg-form">
        <label class="feld"><span>Mein Name (Vorschlag bei Stunden)</span><input name="name" value="${esc(store.getMeta("name", ""))}"></label>
        <p class="leise klein">Stundensätze und Materialpreise pflegst du in der <a class="link" href="#/preise">Preisliste</a>.</p>
        <div class="knopfreihe"><button class="btn primaer" type="submit">Speichern</button></div>
      </form>`,
    verknuepfen() {
      $("#allg-form").onsubmit = async (e) => {
        e.preventDefault();
        await store.setMeta("name", e.target.name.value.trim());
        gespeichert(e.target.querySelector("button"));
      };
    },
  },
};

// ---------- Ansicht ----------
export function ansicht(kopf, inhalt, teil) {
  const neu = () => ansicht(kopf, inhalt, teil);
  const bereich = BEREICHE[teil];
  if (bereich) {
    kopf(bereich.titel, "#/einstellungen");
    inhalt.innerHTML = bereich.html();
    bereich.verknuepfen(neu);
    return;
  }
  kopf("Einstellungen");
  const gruppen = [...new Set(Object.values(BEREICHE).map((b) => b.gruppe))];
  inhalt.innerHTML = gruppen.map((g) => `
    <h2>${esc(g)}</h2>
    <div class="karte menue">${Object.entries(BEREICHE).filter(([, b]) => b.gruppe === g).map(([k, b]) => `
      <a class="menue-punkt" href="#/einstellungen/${k}">
        <i>${b.icon}</i><span><b>${esc(b.titel)}</b><small class="leise" data-kurz="${k}"></small></span><span class="pfeil">›</span>
      </a>`).join("")}
    </div>`).join("") + `
    <p class="leise klein mitte">Geräte-ID ${esc(store.getMeta("deviceId").slice(0, 8))} · ${store.alles().filter((r) => !r.deleted).length} Einträge</p>`;
  // Status je Bereich nachladen (Server-Abfragen laufen parallel)
  for (const [k, b] of Object.entries(BEREICHE)) {
    Promise.resolve(b.kurz()).then((t) => { const el = $(`[data-kurz="${k}"]`); if (t) statusText(el, t); }).catch(() => {});
  }
  sync.beiStatus((s) => { statusText($('[data-kurz="sync"]'), syncText(s)); })();
}

function csvExport() {
  const zelle = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const z = (n) => (n == null ? "" : String(Math.round(n * 100) / 100).replace(".", ","));
  const name = (id) => store.get(id)?.name || "";
  const zeilen = [["Art", "Baustelle", "Datum", "Wer / Material", "Tätigkeit / Notiz", "Stundensatz / Status", "Von", "Bis", "Stunden", "Menge", "Einheit", "EK je Einheit", "Kundenpreis je Einheit", "EK gesamt", "Kunde gesamt"]];
  const nachD = (a, b) => (a.datum || "").localeCompare(b.datum || "");
  for (const s of store.liste("stunden").sort(nachD))
    zeilen.push(["Stunden", name(s.baustelleId), s.datum, s.person, s.taetigkeit, s.satz, s.von, s.bis, z(zahl(s.stunden)), "", "", "", z(zahl(s.stundenpreis)), "", z(preise.stdVk(s))]);
  for (const m of store.liste("material").sort(nachD))
    zeilen.push(["Material", name(m.baustelleId), m.datum, m.bezeichnung, m.notiz, preise.MSTATUS[m.status] || "Vorhanden", "", "", "", z(zahl(m.menge)), m.einheit, z(zahl(m.preis)), z(zahl(m.vk)), z(preise.matEk(m)), z(preise.matVk(m))]);
  herunterladen(`baustellen-${heute()}.csv`, "\ufeff" + zeilen.map((r) => r.map(zelle).join(";")).join("\r\n"), "text/csv");
}
