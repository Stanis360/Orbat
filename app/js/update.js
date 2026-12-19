import { ic } from "./icons.js";
// Update per Knopfdruck: neue Version vom Server zu Hause installieren lassen
import * as sync from "./sync.js";
import { $, esc, statusText } from "./ui.js";

let zuletzt = null, zuletztZeit = 0;

async function anfrage(pfad, daten, ms = 60000) {
  const res = await sync.roh(pfad, daten ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(daten) } : {}, ms);
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(j.fehler || "Fehler " + res.status), { status: j });
  return j;
}

// Status vom Server (zwischengespeichert, damit die Startseite nicht ständig fragt)
export async function status(frisch = false) {
  if (!frisch && zuletzt && Date.now() - zuletztZeit < 30 * 60 * 1000) return zuletzt;
  try { zuletzt = await anfrage("/api/update/status", null, 8000); } catch { zuletzt = null; }
  zuletztZeit = Date.now();
  return zuletzt;
}
export const verfuegbar = () => !!zuletzt?.verfuegbar;

const tag = (iso) => (iso ? new Date(iso).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }) : "");
const zeit = (iso) => (iso ? new Date(iso).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "");

export function bereichHtml() {
  return `
    <form class="karte form" id="update-form">
      <p class="klein" id="update-status">Status wird geprüft …</p>
      <div id="update-liste"></div>
      <div class="knopfreihe">
        <button class="btn primaer" type="button" id="update-installieren" hidden>${ic("download")} Jetzt installieren</button>
        <button class="btn" type="button" id="update-pruefen">Nach Updates suchen</button>
      </div>
      <details id="update-schluessel">
        <summary class="klein">GitHub-Schlüssel</summary>
        <p class="leise klein">Die App holt neue Versionen aus deinem GitHub-Repository <b>Orbat</b>. Dafür braucht der Server einmalig einen
          Schlüssel, der nur <b>lesen</b> darf: auf github.com → Settings → Developer settings → Personal access tokens →
          <b>Fine-grained tokens</b> → „Generate new token“, bei „Repository access“ nur <b>orbat</b> auswählen und bei den Rechten
          <b>Contents: Read-only</b> setzen. Den Schlüssel (beginnt mit <b>github_pat_</b>) hier einfügen.
          Er wird nur auf dem PC gespeichert und nicht in die Cloud gesichert.</p>
        <label class="feld"><span>GitHub-Schlüssel</span><input name="token" type="password" autocomplete="off" placeholder="github_pat_…"></label>
        <div class="knopfreihe"><button class="btn" type="submit">Speichern &amp; prüfen</button></div>
      </details>
    </form>`;
}

function anzeigen(s, meldung) {
  const el = $("#update-status");
  if (!el) return;
  const liste = $("#update-liste"), knopf = $("#update-installieren");
  knopf.hidden = !s?.verfuegbar || !!s?.installiert_gerade;
  if (s && !s.schluessel) $("#update-schluessel").open = true;
  const installiert = s?.installiert ? `Installiert: Version vom ${tag(s.installiert.datum)}.` : "";
  statusText(el, meldung || (!s ? "⚪ Server nicht erreichbar – das Update geht nur, wenn der PC erreichbar ist."
    : s.installiert_gerade ? "🔵 " + (s.schritt || "Update läuft …")
    : !s.schluessel ? "⚪ Noch kein GitHub-Schlüssel eingetragen (siehe unten) – danach geht das Update per Knopfdruck."
    : s.fehler ? "🟠 " + s.fehler
    : s.prueft ? "🔵 Suche nach Updates …"
    : s.verfuegbar ? `🟢 Neue Version vom ${tag(s.neueste?.datum)} verfügbar. ${installiert}`
    : s.geprueft ? `✓ Die App ist auf dem neuesten Stand. ${installiert} Zuletzt nachgesehen: ${zeit(s.geprueft)}.`
    : `${installiert} Noch nicht nach Updates gesucht.`));
  liste.innerHTML = s?.verfuegbar && s.aenderungen?.length
    ? `<p class="klein"><b>${s.installiert ? "Neu seit deiner Version" : "Die letzten Änderungen"}:</b></p>
       <ul class="update-aenderungen klein">${s.aenderungen.slice(0, 15).map((a) => `<li>${esc(a.nachricht)} <span class="leise">(${tag(a.datum)})</span></li>`).join("")}</ul>`
    : "";
}

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

export function verknuepfen() {
  const form = $("#update-form");
  if (!form) return;
  status(true).then((s) => anzeigen(s));
  $("#update-pruefen").onclick = async (e) => {
    const k = e.currentTarget;
    k.disabled = true;
    anzeigen(zuletzt, "🔵 Suche nach Updates …");
    try { zuletzt = await anfrage("/api/update/pruefen", {}, 120000); zuletztZeit = Date.now(); anzeigen(zuletzt); }
    catch (err) { anzeigen(err.status?.start ? err.status : null, err.status?.start ? undefined : "⚪ Server nicht erreichbar."); }
    finally { k.disabled = false; }
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const knopf = form.querySelector("button[type=submit]");
    if (!form.token.value.trim()) return alert("Bitte zuerst den Schlüssel einfügen.");
    knopf.disabled = true;
    anzeigen(zuletzt, "🔵 Schlüssel wird geprüft …");
    try {
      zuletzt = await anfrage("/api/update/einstellungen", { token: form.token.value.trim() }, 120000);
      zuletztZeit = Date.now();
      form.token.value = "";
      knopf.textContent = "✓ Gespeichert";
      $("#update-schluessel").open = false;
      anzeigen(zuletzt);
    } catch (err) {
      anzeigen(err.status?.start ? err.status : null, err.message === "Failed to fetch" ? "⚪ Server nicht erreichbar." : undefined);
    } finally {
      knopf.disabled = false;
    }
  };
  // Die App-Dateien kommen vom Gerät: erst neu laden, wenn die neue Version komplett da ist
  async function neueVersionAbwarten() {
    const sw = navigator.serviceWorker;
    const reg = await sw?.getRegistration().catch(() => null);
    if (!reg) return pause(800);
    await new Promise((fertig) => {
      const t = setTimeout(fertig, 120000);
      sw.addEventListener("controllerchange", () => { clearTimeout(t); fertig(); }, { once: true });
      reg.update().then(() => { if (!reg.installing && !reg.waiting) { clearTimeout(t); fertig(); } }, () => { clearTimeout(t); fertig(); });
    });
  }
  $("#update-installieren").onclick = async (e) => {
    if (!confirm("Update jetzt installieren?\n\nDer Server zu Hause startet dabei kurz neu (meist unter einer Minute). Deine Daten bleiben unverändert.")) return;
    e.currentTarget.hidden = true;
    const vorher = zuletzt?.start;
    anzeigen(zuletzt, "🔵 Update wird heruntergeladen und installiert …");
    let erg;
    try {
      await sync.jetzt().catch(() => {}); // vorher noch alles zum Server schicken
      erg = await anfrage("/api/update/installieren", {}, 15 * 60 * 1000);
    } catch (err) {
      anzeigen(await status(true), err.message === "Failed to fetch" ? "⚪ Server nicht erreichbar." : "🟠 Update nicht installiert: " + err.message);
      return;
    }
    if (!erg.neustart) { anzeigen(await status(true), "✓ Die App war schon auf dem neuesten Stand."); return; }
    anzeigen(zuletzt, "🔵 Update installiert – der Server startet neu …");
    for (let i = 0; i < 60; i++) {
      await pause(2000);
      const s = await status(true);
      if (s && s.start !== vorher) {
        anzeigen(s, "✓ Update fertig – die neue Version wird aufs Gerät geladen …");
        await neueVersionAbwarten();
        location.reload();
        return;
      }
    }
    anzeigen(null, "🟠 Der Server meldet sich nicht zurück. Bitte am PC nachsehen und notfalls start-windows.bat doppelklicken.");
  };
}
