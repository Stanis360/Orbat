import { ic } from "./icons.js";
// KI-Assistent: Plan auslesen (Maße) und Lieferschein/Angebot/Rechnung einlesen (Material).
// Die eigentliche Auswertung macht der Server zu Hause (Claude); hier: Datei
// auswählen, hochschicken und das Ergebnis zum Prüfen und Übernehmen anzeigen.
import * as store from "./store.js";
import * as sync from "./sync.js";
import * as preise from "./preise.js";
import { bildLaden, skalieren } from "./fotos.js";
import { $, esc, zahl, fmt, euro, heute, dialog } from "./ui.js";
import { DOKART, PREISART, dateiOeffnen, belege } from "./belege.js";
export { DOKART, dateiOeffnen };

let neuZeichnen = () => {};
export function init({ zeigen }) { neuZeichnen = zeigen; }

// Zahl für Eingabefelder: 2 Nachkommastellen, Komma, ohne Tausenderpunkte
const feldZahl = (n, st = 2) => (n == null || !isFinite(n) ? "" : Number(n).toLocaleString("de-DE", { minimumFractionDigits: 0, maximumFractionDigits: st, useGrouping: false }));
const r2 = (n) => Math.round(n * 100) / 100;
const preisFeld = (n) => (n == null || !isFinite(n) ? "" : Number(n).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false }));

export async function status() {
  try {
    const res = await sync.roh("/api/ki/status", {}, 8000);
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

export async function schluesselSpeichern(apiKey) {
  const res = await sync.roh("/api/ki/schluessel", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ apiKey }),
  }, 15000);
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.fehler || "Fehler " + res.status);
  return j;
}

// ---------- Hilfen ----------
// Mehrere Dateien auf einmal (z.B. alte Angebote aus dem Drive)
export function dateienWaehlen(accept) {
  return new Promise((fertig) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.multiple = true;
    input.onchange = () => fertig([...input.files]);
    input.click();
  });
}

function dateiWaehlen(accept) {
  return new Promise((fertig) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.onchange = () => fertig(input.files[0] || null);
    input.click();
  });
}

export async function vorbereiten(datei) {
  if (datei.type === "application/pdf" || /\.pdf$/i.test(datei.name)) {
    const puffer = new Uint8Array(await datei.arrayBuffer());
    let bin = "";
    for (let i = 0; i < puffer.length; i += 0x8000) bin += String.fromCharCode(...puffer.subarray(i, i + 0x8000));
    return { datei: btoa(bin), mime: "application/pdf" };
  }
  // Fotos/Bilder: verkleinern (Pläne bleiben gut lesbar), als JPEG senden
  const bild = await bildLaden(datei);
  const c = skalieren(bild, 2400);
  bild.close?.();
  return { datei: c.toDataURL("image/jpeg", 0.9).split(",")[1], mime: "image/jpeg" };
}

function warten(text) {
  dialog.innerHTML = `<div class="dlg ki-warten"><div class="kreisel"></div><h3>${esc(text)}</h3>
    <p class="leise klein">Das dauert meist 20 Sekunden bis 2 Minuten. Die App kann offen bleiben.</p>
    <div class="dlg-knoepfe"><span class="platz"></span><button class="btn" data-abbrechen>Abbrechen</button></div></div>`;
  let abgebrochen = false;
  $("[data-abbrechen]", dialog).onclick = () => { abgebrochen = true; dialog.close(); };
  dialog.onclose = null;
  dialog.showModal();
  return { abgebrochen: () => abgebrochen, schliessen: () => dialog.open && dialog.close() };
}

export async function bereitOderErklaeren() {
  const s = await status();
  if (!s) { alert("Der Server zu Hause ist gerade nicht erreichbar. Der KI-Assistent läuft über den Server – bitte später noch einmal (PC an, Tailscale/WLAN verbunden)."); return false; }
  if (!s.paket) { alert("Auf dem PC fehlt noch das KI-Paket. Bitte den Server einmal mit start-windows.bat neu starten (der PC braucht dafür Internet)."); return false; }
  if (!s.schluessel) {
    if (confirm("Für den KI-Assistenten braucht es einen API-Schlüssel von Anthropic. Jetzt in den Einstellungen eintragen?")) location.hash = "#/einstellungen/ki";
    return false;
  }
  return true;
}

// Wie auswerten? "sofort" (KI-Schlüssel) · "claude" (über das Claude-Abo, Ergebnis kommt später) · null
async function wegWaehlen() {
  const s = await status();
  if (!s?.claude) return (await bereitOderErklaeren()) ? "sofort" : null;
  if (!s.paket || !s.schluessel) return "claude";
  return new Promise((fertig) => {
    let wahl = null;
    dialog.innerHTML = `<div class="dlg"><h3>Wie auswerten?</h3>
      <div class="aktionen">
        <button class="btn primaer breit" data-weg="claude">Über Claude – ohne Extrakosten</button>
        <button class="btn breit" data-weg="sofort">Sofort – mit KI-Schlüssel</button>
      </div>
      <p class="leise klein">Über Claude ist das Ergebnis erst beim nächsten Durchlauf da und liegt dann bei der Baustelle unter Info zum Prüfen. Sofort dauert bis zu 2 Minuten und kostet ein paar Cent.</p>
      <div class="dlg-knoepfe"><span class="platz"></span><button class="btn" data-zu>Abbrechen</button></div></div>`;
    dialog.querySelectorAll("[data-weg]").forEach((el) => (el.onclick = () => { wahl = el.dataset.weg; dialog.close(); }));
    $("[data-zu]", dialog).onclick = () => dialog.close();
    dialog.onclose = () => { dialog.onclose = null; fertig(wahl); };
    dialog.showModal();
  });
}

const ablageName = (datei, mime) => (mime === "image/jpeg" && !/\.jpe?g$/i.test(datei.name) ? (datei.name || "Foto").replace(/\.[^.]*$/, "") + ".jpg" : datei.name || "Dokument.pdf");

// Datei bei der Baustelle ablegen und für Claude vormerken
async function anClaude(b, datei, art, hinweis = "") {
  try {
    await sync.jetzt(); // damit der Server die Baustelle sicher kennt
    const v = await vorbereiten(datei);
    const res = await sync.roh("/api/datei/neu", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...v, baustelleId: b.id, art, name: ablageName(datei, v.mime), hinweis, ueberClaude: true }),
    }, 120000);
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(j.fehler || "Fehler " + res.status);
    await sync.jetzt();
    neuZeichnen();
    alert("Vorgemerkt. Claude wertet das Dokument beim nächsten Durchlauf aus. Danach liegt es bei der Baustelle unter Info zum Prüfen.");
  } catch (e) {
    alert("Das Dokument konnte nicht vorgemerkt werden: " + e.message);
  }
}

// ablage: bekommt die vorbereitete Datei (zum späteren Ablegen bei der Baustelle)
export async function auswerten(pfad, datei, extra = {}, ablage = null, titel = "") {
  const w = warten(titel || (pfad.endsWith("plan") ? "Plan wird ausgelesen …" : "Dokument wird eingelesen …"));
  try {
    const vorbereitet = await vorbereiten(datei);
    if (ablage) Object.assign(ablage, vorbereitet);
    const daten = { ...vorbereitet, ...extra };
    const res = await sync.roh(pfad, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(daten) }, 6 * 60 * 1000);
    const j = await res.json().catch(() => ({}));
    if (w.abgebrochen()) return null;
    w.schliessen();
    if (!res.ok) { alert(j.fehler || "Die Auswertung hat nicht geklappt (Fehler " + res.status + ")."); return null; }
    return j;
  } catch (e) {
    if (w.abgebrochen()) return null;
    w.schliessen();
    alert(e.name === "AbortError" ? "Die Auswertung hat zu lange gedauert. Bitte noch einmal versuchen." : "Die Datei konnte nicht gesendet werden: " + e.message);
    return null;
  }
}

// =====================================================================
//  Abschnitt „Arbeit dazu“ (für die Angebot- und die Plan-Vorschau)
//  vorschlaege: [{ artikel, menge, grund, auto }] – auto = Schlüssel für
//  Zeilen, die die Vorschau selbst laufend neu rechnet (z.B. "silikon").
// =====================================================================
const preisArbeiten = () => preise.artikel().filter((a) => preise.artikelArt(a) === "arbeit");

function arbeitBlock(b, vorschlaege, { tipp, leer, ohneListe, zusatz = "" }) {
  const liste = preisArbeiten();
  // Was schon auf der Baustelle steht, nicht vorab anhaken (sonst doppelt verrechnet)
  const schon = new Map();
  for (const m of store.von("material", b.id)) if (m.artikelId) schon.set(m.artikelId, (schon.get(m.artikelId) || 0) + (zahl(m.menge) || 0));
  const optionen = (id, titel) => `<option value="">– ${titel ? esc(titel) + ": " : ""}Arbeit wählen –</option>` +
    liste.map((a) => `<option value="${a.id}" ${a.id === id ? "selected" : ""}>${esc(a.name)}${a.einheit ? ` (${esc(a.einheit)})` : ""}</option>`).join("");
  const zeile = (x = {}) => {
    const a = x.artikel;
    const an = a ? x.menge > 0 && !schon.has(a.id) : !x.auto;
    return `
          <div class="ki-zeile" data-arbeit ${x.auto ? `data-auto="${x.auto}"` : ""} ${x.zusatz ? `data-zusatz="${esc(x.zusatz)}"` : ""} data-grund="${esc(x.grund || "")}">
            <input type="checkbox" name="aan" ${an ? "checked" : ""} aria-label="übernehmen">
            <select name="aid" aria-label="Arbeit">${optionen(a?.id, x.titel)}</select>
            <input name="amenge" inputmode="decimal" value="${feldZahl(x.menge, 3)}" placeholder="Menge" title="Menge">
            <span class="ki-einheit" data-einheit>${esc(a?.einheit || "")}</span>
            <input name="avk" inputmode="decimal" value="${preisFeld(zahl(a?.vk))}" placeholder="Kunde" title="Kundenpreis € je Einheit">
            <small class="ki-quelle" data-hinweis></small>
          </div>`;
  };
  // Hinweis unter der Zeile: Grund, fehlende Menge, schon eingetragen
  const hinweis = (z) => {
    const a = store.get(z.querySelector("[name=aid]").value), menge = zahl(z.querySelector("[name=amenge]").value);
    const da = a ? schon.get(a.id) : null;
    const fehlt = a && !(menge > 0) && !z.dataset.auto, ohne = !a && z.dataset.auto;
    const el = z.querySelector("[data-hinweis]");
    el.textContent = [z.dataset.grund, fehlt && "Menge bitte eintragen", ohne && "Arbeit oben auswählen (z.B. zum Fliesenformat)",
      da != null && `schon eingetragen: ${fmt(da)} ${a.einheit || ""}`.trim()].filter(Boolean).join(" · ");
    el.classList.toggle("unsicher", !!(fehlt || ohne || da != null));
  };
  const zeilen = (form) => [...form.querySelectorAll(".ki-zeile[data-arbeit]")];
  const hat = vorschlaege.length > 0;

  return {
    html: !liste.length ? (ohneListe ? `<p class="leise klein ki-arbeit">${ohneListe}</p>` : "") : `
      <div class="ki-arbeit">
        <h4>Arbeit dazu <small class="leise">aus deiner Preisliste</small></h4>
        <p class="leise klein" data-arbeit-tipp ${hat ? "" : "hidden"}>${tipp}</p>
        ${zusatz}
        <p class="leise klein" data-arbeit-leer ${hat ? "hidden" : ""}>${leer}</p>
        <div class="ki-tabelle arbeit" ${hat ? "" : "hidden"}>
          <div class="ki-zeile ki-kopf"><span></span><span>Arbeit</span><span>Menge</span><span>Einh.</span><span>Kunde €</span></div>
          ${vorschlaege.map(zeile).join("")}
        </div>
        <button type="button" class="btn klein" data-arbeit-neu>＋ Arbeit hinzufügen</button>
      </div>`,

    // nach dem Einfügen ins Fenster; neu = wird nach jeder Änderung aufgerufen (Summen)
    verknuepfen(form, neu) {
      zeilen(form).forEach(hinweis);
      form.addEventListener("input", (e) => {
        const z = e.target.closest(".ki-zeile[data-arbeit]");
        if (z && e.target.name === "amenge") { z.dataset.hand = "1"; hinweis(z); }
      });
      form.addEventListener("change", (e) => {
        const z = e.target.closest(".ki-zeile[data-arbeit]");
        if (!z) return;
        if (e.target.name === "aan") z.dataset.handAn = "1";
        if (e.target.name === "aid") {
          // Andere Arbeit gewählt → Einheit und Kundenpreis aus der Preisliste
          const a = store.get(e.target.value);
          $("[data-einheit]", z).textContent = a?.einheit || "";
          z.querySelector("[name=avk]").value = preisFeld(zahl(a?.vk));
          if (a) z.querySelector("[name=aan]").checked = !schon.has(a.id) || !!z.dataset.handAn;
          hinweis(z);
        }
        neu();
      });
      const knopf = form.querySelector("[data-arbeit-neu]");
      if (knopf) knopf.onclick = () => {
        const tab = form.querySelector(".ki-tabelle.arbeit");
        tab.hidden = false;
        form.querySelector("[data-arbeit-leer]").hidden = true;
        form.querySelector("[data-arbeit-tipp]").hidden = false;
        tab.insertAdjacentHTML("beforeend", zeile());
        hinweis(tab.lastElementChild);
        tab.lastElementChild.querySelector("[name=aid]").focus();
        neu();
      };
    },

    // Von der Vorschau neu gerechnete Menge setzen (nicht, wenn von Hand geändert)
    setzen(form, auto, menge, grund) {
      const z = form.querySelector(`.ki-zeile[data-auto="${auto}"]`);
      if (!z) return;
      z.dataset.grund = grund || "";
      if (!z.dataset.hand) z.querySelector("[name=amenge]").value = feldZahl(menge, 2);
      if (!z.dataset.handAn) {
        const a = store.get(z.querySelector("[name=aid]").value);
        z.querySelector("[name=aan]").checked = !!a && zahl(z.querySelector("[name=amenge]").value) > 0 && !schon.has(a.id);
      }
      hinweis(z);
    },

    gewaehlt: (form) => zeilen(form).map((z) => ({
      z,
      an: z.querySelector("[name=aan]").checked,
      artikel: store.get(z.querySelector("[name=aid]").value) || null,
      menge: zahl(z.querySelector("[name=amenge]").value),
      vk: zahl(z.querySelector("[name=avk]").value),
      zusatz: z.dataset.zusatz || "",
    })).filter((x) => x.an && x.artikel),

    summe: (rows) => rows.reduce((s, x) => s + (x.menge || 0) * (x.vk || 0), 0),

    pruefen(rows) {
      const ohne = rows.find((x) => !(x.menge > 0));
      if (!ohne) return true;
      alert(`Bei „${ohne.artikel.name}“ fehlt die Menge. Bitte eintragen oder den Haken wegnehmen.`);
      ohne.z.querySelector("[name=amenge]").focus();
      return false;
    },

    // Arbeit muss nicht bestellt werden → gleich „vorhanden“
    async speichern(rows, notiz) {
      for (const x of rows) {
        await store.speichern({
          typ: "material", baustelleId: b.id, art: "arbeit", artikelId: x.artikel.id,
          // z.B. „Fliesen 30 × 60 cm – Wand“, damit Boden und Wand im Angebot auseinanderzuhalten sind
          bezeichnung: x.artikel.name + (x.zusatz && !x.artikel.name.toLowerCase().includes(x.zusatz.toLowerCase()) ? ` – ${x.zusatz}` : ""),
          menge: feldZahl(x.menge, 3), einheit: x.artikel.einheit || "Stk", preis: x.artikel.ek || "", vk: preisFeld(x.vk),
          status: "vorhanden", datum: heute(), notiz,
        });
      }
    },
  };
}

// =====================================================================
//  Plan auslesen → Maße (Boden, Wände, Umfang)
// =====================================================================
export async function planAuslesen(b) {
  const weg = await wegWaehlen();
  if (!weg) return;
  const datei = await dateiWaehlen("image/*,application/pdf");
  if (!datei) return;
  const hinweis = prompt("Optional: Hinweis für die Auswertung (z.B. „nur Bad und WC“, „Maße in cm“). Sonst einfach OK.", "") || "";
  if (weg === "claude") return anClaude(b, datei, "plan", hinweis);
  const erg = await auswerten("/api/ki/plan", datei, { hinweis });
  if (!erg) return;
  if (!erg.raeume?.length) { alert("Im Plan wurden keine Räume erkannt." + (erg.hinweise ? "\n\n" + erg.hinweise : "")); return; }
  planVorschau(b, erg);
}

// Am Raumnamen erkennen, falls die KI es nicht sagt (z.B. bei älteren Vorschlägen)
const SANITAER = /bad|wc|dusch|bagno|doccia|toilet|wasch|lavand|sauna|wellness/i;
const NASS = /bad|dusch|bagno|doccia|wasch|lavand|sauna|wellness/i;
const TUER = 0.9; // übliche Türbreite: dort kein Sockel, kein Silikon, kein Hochzug
const WANDART = [["fliesen", "Fliesen + Silikon"], ["sockel", "Sockel"], ["", "nichts"]];

function planVorschau(b, erg, { fertig } = {}) {
  const quelle = { beschriftet: ["im Plan", "gut"], berechnet: ["berechnet", "mittel"], geschaetzt: ["geschätzt", "unsicher"] };
  // Arbeit gleich mit ausrechnen: Verlegen (Boden/Wand), Sockel, Silikon, Abdichtung
  const liste = preisArbeiten();
  const finde = (re, einheit, ohne) => {
    const l = liste.filter((a) => re.test(a.name) && !(ohne && ohne.test(a.name)));
    return l.find((a) => einheit.test(a.einheit || "")) || l[0] || null;
  };
  const M2 = /m²|m2|qm/i, LFM = /^(lfm|lm|m)$/i;
  const ab = arbeitBlock(b, [
    { auto: "boden", zusatz: "Boden", titel: "Boden verlegen", artikel: finde(/boden.*(fliese|verleg)|verleg.*boden/i, M2) },
    { auto: "wand", zusatz: "Wand", titel: "Wand verlegen", artikel: finde(/wand.*(fliese|verleg)|verleg.*wand/i, M2, /abdicht/i) },
    { auto: "sockel", titel: "Sockel", artikel: finde(/sockel/i, LFM, /stufe/i) },
    { auto: "silikon", titel: "Silikon", artikel: finde(/silikon/i, LFM) },
    { auto: "abdichtung", titel: "Abdichtung", artikel: finde(/abdicht/i, M2) },
  ], {
    tipp: "Rechnet mit, wenn du oben etwas änderst. Fürs Verlegen (Boden/Wand) bitte die Arbeit zum Fliesenformat wählen. Türen (je 0,9 m) sind bei Sockel, Silikon und Hochzug abgezogen.",
    leer: "",
    ohneListe: "Tipp: Stehen deine Arbeiten in der Preisliste (z.B. „Sockel verlegen“, „Silikonfugen“, „Abdichtung“, Art = Arbeit), rechnet die App sie hier gleich mit aus.",
    zusatz: `<div class="ki-optionen">
          <label class="feld halb"><span>Abdichtung hochziehen (m)</span><input name="hochzug" inputmode="decimal" value="${esc(store.getMeta("hochzug", "0,15"))}"></label>
          <label class="feld halb"><span>Duschwände abdichten bis (m)</span><input name="duschHoehe" inputmode="decimal" value="${esc(store.getMeta("duschHoehe", "2,00"))}"></label>
        </div>`,
  });
  dialog.innerHTML = `
    <form method="dialog" class="dlg ki-vorschau">
      <h3>Aus dem Plan erkannt</h3>
      <p class="warnbox klein">Bitte prüfen: Die Werte liest die KI aus dem Plan. Fehler sind möglich – du kannst alles ändern.</p>
      ${erg.hinweise ? `<p class="hinweisbox klein">${esc(erg.hinweise)}</p>` : ""}
      <div class="ki-optionen">
        <label class="feld check"><input type="checkbox" name="boden" checked><span>Boden (m²)</span></label>
        <label class="feld check"><input type="checkbox" name="wand" checked><span>Wände (Räume mit Wandfliesen)</span></label>
        <label class="feld check"><input type="checkbox" name="umfangAn" checked><span>Umfang (lfm, für Sockel/Silikon)</span></label>
        <label class="feld halb"><span>Raumhöhe, wenn nicht im Plan (m)</span><input name="hoeheStd" inputmode="decimal" value="2,50"></label>
        <label class="feld halb"><span>Wandfliesen bis (m, leer = raumhoch)</span><input name="wandStd" inputmode="decimal" value="${esc(store.getMeta("wandHoehe", "1,20"))}" placeholder="raumhoch"></label>
        <label class="feld halb"><span>In der Dusche bis (m, leer = raumhoch)</span><input name="duscheStd" inputmode="decimal" value="${esc(store.getMeta("duschFliesen", ""))}" placeholder="raumhoch"></label>
      </div>
      <div class="ki-tabelle">
        <div class="ki-zeile ki-kopf"><span></span><span>Raum</span><span>Boden m²</span><span>Umfang m</span><span>Raumh. m</span></div>
        ${erg.raeume.map((r, i) => {
          const wandArt = r.sanitaerraum ?? SANITAER.test(r.name || "") ? "fliesen" : "sockel";
          return `
          <div class="ki-zeile" data-i="${i}">
            <input type="checkbox" name="an" checked aria-label="übernehmen">
            <input name="name" value="${esc(r.name)}">
            <input name="flaeche" inputmode="decimal" value="${feldZahl(r.flaeche_m2 ?? (r.laenge_m && r.breite_m ? r.laenge_m * r.breite_m : null))}">
            <input name="umfang" inputmode="decimal" value="${feldZahl(r.umfang_m ?? (r.laenge_m && r.breite_m ? 2 * (r.laenge_m + r.breite_m) : null))}">
            <input name="hoehe" inputmode="decimal" value="${feldZahl(r.hoehe_m)}" placeholder="Std." title="Raumhöhe">
            <small class="ki-quelle ${(quelle[r.quelle] || quelle.geschaetzt)[1]}">${(quelle[r.quelle] || quelle.geschaetzt)[0]}${r.hinweis ? " – " + esc(r.hinweis) : ""}${r.tueren ? ` · ${r.tueren} ${r.tueren === 1 ? "Tür" : "Türen"}` : ""}</small>
            <span class="ki-nass">
              <label>Wand <select name="wandArt">${WANDART.map(([k, l]) => `<option value="${k}" ${k === wandArt ? "selected" : ""}>${l}</option>`).join("")}</select></label>
              <label data-nur-fliesen>bis <input name="wandHoehe" inputmode="decimal" title="Wandfliesen bis (m), leer = wie oben"> m</label>
              <label data-nur-fliesen>Duschwände <input name="dusche" inputmode="decimal" value="${feldZahl(r.dusche_m)}" placeholder="–" title="Länge der Wände an der Dusche (m)"> m</label>
              ${liste.length ? `<label><input type="checkbox" name="abd" ${r.nassraum ?? NASS.test(r.name || "") ? "checked" : ""}><span>${ic("droplets")} Abdichtung</span></label>` : ""}
            </span>
          </div>`;
        }).join("")}
      </div>
      ${ab.html}
      <p class="dlg-info" data-info></p>
      <div class="dlg-knoepfe"><span class="platz"></span>
        <button type="button" class="btn" data-abbrechen>Abbrechen</button>
        <button type="submit" class="btn primaer">Übernehmen</button>
      </div>
    </form>`;
  const form = $("form", dialog);
  const zeilen = () => [...form.querySelectorAll(".ki-zeile[data-i]")];
  const r2m = (n) => Math.round(n * 100) / 100;
  const lesen = (z) => {
    const r = erg.raeume[z.dataset.i];
    const hoehe = zahl(z.querySelector("[name=hoehe]").value) ?? zahl(form.hoeheStd.value);
    const wandArt = z.querySelector("[name=wandArt]").value;
    const fliesen = wandArt === "fliesen";
    const bis = (h) => (h != null && hoehe != null ? Math.min(h, hoehe) : h ?? hoehe);
    const umfang = zahl(z.querySelector("[name=umfang]").value);
    const dusche = fliesen ? Math.min(zahl(z.querySelector("[name=dusche]").value) || 0, umfang || 0) : 0;
    return {
      an: z.querySelector("[name=an]").checked,
      name: z.querySelector("[name=name]").value.trim() || "Raum",
      flaeche: zahl(z.querySelector("[name=flaeche]").value),
      umfang, hoehe, wandArt, fliesen, dusche,
      hA: bis(zahl(z.querySelector("[name=wandHoehe]").value) ?? zahl(form.wandStd.value)), // Wandfliesen außerhalb der Dusche
      hD: bis(zahl(form.duscheStd.value)), // in der Dusche
      tueren: r.tueren || 0,
      ecken: r.innenecken ?? 4,
      abd: !!z.querySelector("[name=abd]")?.checked,
    };
  };
  // Länge Boden–Wand ohne Türen (für Sockel, Silikon, Hochzug)
  const fuge = (x) => Math.max(0, (x.umfang || 0) - x.tueren * TUER);
  const minusTueren = (x) => (x.tueren ? ` − ${x.tueren} ${x.tueren === 1 ? "Tür" : "Türen"} × ${fmt(TUER)}` : "");
  const wandFlaeche = (x) => (x.fliesen && x.umfang && x.hA ? (x.umfang - x.dusche) * x.hA + x.dusche * (x.hD || x.hA) : 0);
  const wandText = (x) => (x.dusche ? `${fmt(r2m(x.umfang - x.dusche))} × ${fmt(x.hA)} + Dusche ${fmt(x.dusche)} × ${fmt(x.hD || x.hA)}` : `${fmt(x.umfang)} × ${fmt(x.hA)}`);

  // Anzeige je Raum (Felder nur bei Wandfliesen) und alle Mengen neu rechnen
  const rechnen = () => {
    for (const z of zeilen()) {
      const fl = z.querySelector("[name=wandArt]").value === "fliesen";
      z.querySelectorAll("[data-nur-fliesen]").forEach((el) => (el.hidden = !fl));
      z.querySelector("[name=wandHoehe]").placeholder = form.wandStd.value.trim() || "raumhoch";
    }
    if (!form.hochzug) return;
    const hz = zahl(form.hochzug.value) ?? 0, dh = zahl(form.duschHoehe.value) ?? 0;
    const raeume = zeilen().map(lesen).filter((x) => x.an);
    const posten = (liste, menge, text) => liste.map((x) => ({ m: menge(x), text: `${x.name} ${text(x)}` }));
    const setzen = (auto, titel, l, leer) => ab.setzen(form, auto, r2m(l.reduce((s, x) => s + x.m, 0)),
      l.length ? `${titel}: ${l.map((x) => x.text).join(" · ")}` : `${titel}: ${leer}`);

    setzen("boden", "Boden", posten(raeume.filter((x) => x.flaeche), (x) => x.flaeche, (x) => `${fmt(x.flaeche)} m²`), "keine Bodenfläche");
    setzen("wand", "Wandfliesen", posten(raeume.filter((x) => wandFlaeche(x)), wandFlaeche,
      (x) => `${wandText(x)} = ${fmt(r2m(wandFlaeche(x)))} m²`), "kein Raum mit „Wand: Fliesen“");
    setzen("sockel", "Sockel", posten(raeume.filter((x) => x.wandArt === "sockel"), fuge,
      (x) => (x.tueren ? `${fmt(x.umfang || 0)}${minusTueren(x)} = ` : "") + `${fmt(r2m(fuge(x)))} m`), "kein Raum mit „Wand: Sockel“");
    const silikon = (x) => fuge(x) + (x.hA ? (x.dusche ? (x.ecken - 1) * x.hA + (x.hD || x.hA) : x.ecken * x.hA) : 0);
    setzen("silikon", "Silikon", posten(raeume.filter((x) => x.fliesen), silikon,
      (x) => `${fmt(x.umfang || 0)}${minusTueren(x)}${x.hA ? (x.dusche ? ` + ${x.ecken - 1} Ecken × ${fmt(x.hA)} + Duschecke ${fmt(x.hD || x.hA)}` : ` + ${x.ecken} Ecken × ${fmt(x.hA)}`) : ""} = ${fmt(r2m(silikon(x)))} m`),
      "kein Raum mit „Wand: Fliesen“");
    const duschAbd = (x) => (x.fliesen && x.dusche ? x.dusche * Math.max(0, dh - hz) : 0);
    const abdichtung = (x) => (x.flaeche || 0) + fuge(x) * hz + duschAbd(x);
    setzen("abdichtung", "Abdichtung", posten(raeume.filter((x) => x.abd), abdichtung,
      (x) => `${fmt(x.flaeche || 0)} + ${fmt(r2m(fuge(x)))} × ${fmt(hz)}${duschAbd(x) ? ` + Dusche ${fmt(x.dusche)} × ${fmt(r2m(dh - hz))}` : ""} = ${fmt(r2m(abdichtung(x)))} m²`),
      "kein Raum mit „" + ic("droplets") + " Abdichtung“");
  };
  const info = () => {
    const r = zeilen().map(lesen).filter((x) => x.an);
    const boden = r.reduce((s, x) => s + (x.flaeche || 0), 0);
    const wand = r.reduce((s, x) => s + wandFlaeche(x), 0);
    const um = r.reduce((s, x) => s + (x.umfang || 0), 0);
    const ra = ab.gewaehlt(form);
    $("[data-info]", form).textContent = `${r.length} Räume · Boden ${fmt(boden)} m² · Wandfliesen ${fmt(wand)} m² · Umfang ${fmt(um)} m` +
      (ra.length ? ` · dazu Arbeit ${euro(ab.summe(ra))}` : "");
  };
  ab.verknuepfen(form, info);
  const geaendert = (e) => { if (!e.target.closest(".ki-zeile[data-arbeit]")) rechnen(); info(); };
  form.addEventListener("input", geaendert);
  form.addEventListener("change", geaendert);
  $("[data-abbrechen]", form).onclick = () => dialog.close();
  let laeuft = false;
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (laeuft) return;
    const ra = ab.gewaehlt(form);
    if (!ab.pruefen(ra)) return;
    laeuft = true;
    const notiz = "aus Plan (KI)";
    for (const z of zeilen()) {
      const x = lesen(z);
      if (!x.an) continue;
      const basis = { typ: "mass", baustelleId: b.id, bereich: x.name, anzahl: "1", notiz };
      if (form.boden.checked && x.flaeche) await store.speichern({ ...basis, bezeichnung: "Boden", flaeche: feldZahl(x.flaeche) });
      if (form.wand.checked && x.fliesen && x.umfang && x.hA) {
        // Außerhalb der Dusche und in der Dusche getrennt, wenn verschieden hoch
        if (x.dusche && x.hD && x.hD !== x.hA) {
          if (x.umfang - x.dusche > 0) await store.speichern({ ...basis, bezeichnung: "Wände", laenge: feldZahl(x.umfang - x.dusche), hoehe: feldZahl(x.hA) });
          await store.speichern({ ...basis, bezeichnung: "Wände Dusche", laenge: feldZahl(x.dusche), hoehe: feldZahl(x.hD) });
        } else {
          await store.speichern({ ...basis, bezeichnung: "Wände", laenge: feldZahl(x.umfang), hoehe: feldZahl(x.hA) });
        }
      }
      if (form.umfangAn.checked && x.umfang) {
        await store.speichern({ ...basis, bezeichnung: { fliesen: "Umfang (Silikon)", sockel: "Umfang (Sockel)" }[x.wandArt] || "Umfang", laenge: feldZahl(x.umfang) });
      }
    }
    await ab.speichern(ra, notiz);
    store.setMeta("wandHoehe", form.wandStd.value.trim());
    store.setMeta("duschFliesen", form.duscheStd.value.trim());
    if (form.hochzug) { store.setMeta("hochzug", form.hochzug.value); store.setMeta("duschHoehe", form.duschHoehe.value); }
    dialog.close();
    await fertig?.();
    neuZeichnen();
  };
  dialog.onclose = null;
  rechnen();
  info();
  dialog.showModal();
}

// =====================================================================
//  Lieferschein / Angebot / Rechnung vom Lieferanten einlesen → Material
// =====================================================================
export async function angebotEinlesen(b) {
  const weg = await wegWaehlen();
  if (!weg) return;
  const datei = await dateiWaehlen("application/pdf,image/*");
  if (!datei) return;
  if (weg === "claude") return anClaude(b, datei, "angebot");
  // Mitschicken: die Arbeiten aus der Preisliste (für passende Arbeit) und das Material,
  // das schon auf der Baustelle steht (damit nichts doppelt eingetragen wird)
  // Die eigene Firma hilft der KI zu erkennen, ob die Preise für dich (netto) oder für den Kunden sind
  const ablage = {};
  const erg = await auswerten("/api/ki/angebot", datei, {
    arbeiten: preisArbeiten().map((a) => ({ name: a.name, einheit: a.einheit || "", kategorie: a.kategorie || "" })),
    vorhanden: materialAufBaustelle(b).map((m) => ({ id: m.id, bezeichnung: m.bezeichnung, menge: m.menge, einheit: m.einheit, status: mStatus(m) })),
    firma: store.get("firma")?.name || "",
  }, ablage);
  if (!erg) return;
  if (!erg.positionen?.length) { alert("Im Dokument wurden keine Positionen erkannt." + (erg.hinweise ? "\n\n" + erg.hinweise : "")); return; }
  // Das Dokument selbst kommt beim Übernehmen zur Baustelle (Fotos als JPEG)
  const name = ablageName(datei, ablage.mime);
  angebotVorschau(b, erg, { beleg: { datei: ablage.datei, mime: ablage.mime, name, original: datei } });
}

const dokArt = (erg) => DOKART[erg.dokumentart] || DOKART.angebot; // ältere Vorschläge kennen nur Angebote
const mStatus = (m) => (preise.MSTATUS[m.status] ? m.status : "vorhanden");
const materialAufBaustelle = (b) => store.von("material", b.id).filter((m) => preise.artVon(m) !== "arbeit");
const norm = (t) => String(t || "").toLowerCase().replace(/\s+/g, " ").trim();
// „16.12.2026“ oder „16/12/26“ → „2026-12-16“ (nur wenn gültig und nicht in der Zukunft)
function isoDatum(t) {
  const m = String(t || "").match(/(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})/);
  if (!m) return null;
  const j = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  const d = new Date(j, Number(m[2]) - 1, Number(m[1]), 12);
  if (d.getMonth() !== Number(m[2]) - 1 || d > new Date()) return null;
  return d.toLocaleDateString("sv-SE");
}

function treffer(p) {
  const alle = store.liste("artikel");
  const nr = String(p.artikelnummer || "").replace(/\s/g, "");
  return (nr && alle.find((a) => String(a.artnr || "").replace(/\s/g, "") === nr)) ||
    alle.find((a) => a.name.trim().toLowerCase() === p.bezeichnung.trim().toLowerCase()) || null;
}

// Material-Status nur vorwärts (zu bestellen → bestellt → vorhanden), nie zurück
const STATUS_FOLGE = ["zu_bestellen", "bestellt", "vorhanden"];
const weiter = (alt, neu) => (STATUS_FOLGE.indexOf(neu) > STATUS_FOLGE.indexOf(alt) ? neu : alt);
// Für den Abgleich: Artikelnummer und Bezeichnung vereinheitlichen („60 x 60“ = „60x60“)
const nrKey = (t) => String(t || "").replace(/[\s.\-/]/g, "").toLowerCase();
const einheitlich = (t) => norm(t).replace(/(\d)\s*[x×*]\s*(?=\d)/g, "$1x").replace(/(\d),(\d)/g, "$1.$2");
const nameKey = (t) => einheitlich(t).replace(/[^a-z0-9äöüß.]/g, "");
function aehnlich(a, b) {
  const w = (t) => new Set(einheitlich(t).split(/[^a-z0-9äöüß.]+/).filter((x) => x.length > 1));
  const A = w(a), B = w(b);
  if (!A.size || !B.size) return 0;
  let n = 0;
  for (const x of A) if (B.has(x)) n++;
  return n / Math.max(A.size, B.size);
}
const PREISTEXT = {
  netto: "Preise im Dokument = <b>dein Einkauf</b>. Kunde: schon eingetragener Rabatt-/Listenpreis, sonst Preisliste, Listenpreis aus dem Dokument oder Einkauf + Aufschlag.",
  listenpreis: "Preise im Dokument = <b>Listenpreis für den Kunden</b> → Spalte „Kunde €“. Ein schon eingetragener Rabattpreis bleibt.",
  rabattpreis: "Preise im Dokument = <b>Rabattpreis für den Kunden</b> → Spalte „Kunde €“ (gilt vor dem Listenpreis).",
};

// Ist der „Lieferant“ in Wahrheit die eigene Firma? (z.B. „Lechner KG des Lechner Thomas & Co.“)
const FIRMENWORT = /^(kg|ohg|gmbh|srl|snc|sas|spa|ag|co|des|der|und|di|e|the|firma|ditta|fliesen|bau|cie)$/;
function gleicheFirma(a, b) {
  const w = (t) => [...new Set(einheitlich(t).split(/[^a-z0-9äöüß]+/).filter((x) => x.length > 2 && !FIRMENWORT.test(x)))];
  const A = w(a), B = w(b);
  if (!A.length || !B.length) return false;
  const gleich = B.filter((x) => A.includes(x)).length;
  return A.includes(B[0]) && (gleich >= 2 || B.length === 1);
}

// beleg: { dateiId } (aus dem E-Mail-Eingang, liegt schon auf dem Server) oder { datei, mime, name, original } (gerade eingelesen)
function angebotVorschau(b, erg, { fertig, beleg } = {}) {
  const lieferant = erg.lieferant || "Lieferant";
  const dok = dokArt(erg);
  // Nur ein Angebot kann Preise für den Kunden haben (Listen-/Rabattpreis); Lieferschein, AB und Rechnung = dein Einkauf
  const mitPreisart = !erg.dokumentart || erg.dokumentart === "angebot" || erg.dokumentart === "sonstiges";
  let preisartStd = mitPreisart && PREISART[erg.preisart] ? erg.preisart : "netto";
  const aufschlagStd = zahl(store.getMeta("aufschlag", "20")) ?? 20;

  // Abgleich mit dem Material, das schon auf der Baustelle steht (Angebot → Lieferschein → Rechnung)
  const da = materialAufBaustelle(b);
  const vergeben = new Set();
  const sammel = da.find((m) => norm(m.bezeichnung) === norm(`Material laut ${lieferant}`));
  if (sammel) vergeben.add(sammel.id);
  const offen = (m) => mStatus(m) !== "vorhanden";
  // Dieselbe Position? KI-Bezug, sonst Artikelnummer, Preisliste oder Name – sonst gleiche Menge und ähnlicher Name
  // (z.B. dasselbe Angebot einmal mit Listen- und einmal mit Nettopreisen)
  const bezugVon = (p, a) => {
    const frei = da.filter((x) => !vergeben.has(x.id));
    let m = p.bezug && frei.find((x) => x.id === p.bezug);
    if (!m) {
      const nr = nrKey(p.artikelnummer);
      const namen = [p.bezeichnung, a?.name].filter(Boolean).map(nameKey);
      const k = frei.filter((x) => (nr && nrKey(x.artnr) === nr) || (a && x.artikelId === a.id) || namen.includes(nameKey(x.bezeichnung)));
      m = k.find(offen) || k[0];
    }
    if (!m && p.menge) {
      m = frei.filter((x) => Math.abs((zahl(x.menge) || 0) - p.menge) <= p.menge * 0.005 && aehnlich(x.bezeichnung, p.bezeichnung) >= 0.6)
        .sort((x, y) => aehnlich(y.bezeichnung, p.bezeichnung) - aehnlich(x.bezeichnung, p.bezeichnung))[0];
    }
    if (m) vergeben.add(m.id);
    return m || null;
  };
  // Was tun mit einer Position, die schon auf der Baustelle steht?
  //   status = dort aktualisieren (Status vorwärts, Preise aus dem Dokument), neu = zusätzlich eintragen (Nachlieferung), nein = nichts
  const aktionVon = (m, p) => {
    if (erg.dokumentart === "lieferschein") return offen(m) ? "status" : "neu";
    if (erg.dokumentart === "rechnung") return offen(m) ? "status" : "nein";
    if (erg.dokumentart === "auftragsbestaetigung") return mStatus(m) === "zu_bestellen" ? "status" : "nein";
    return p.dokPreis != null ? "status" : "nein"; // Angebot: z.B. dasselbe noch einmal mit Listen- oder Rabattpreisen
  };
  // Steht schon „Material laut <Lieferant>“ drin, sind die Positionen meist darin enthalten
  const sammelOffen = sammel && weiter(mStatus(sammel), dok.status) !== mStatus(sammel);
  const ohneBezugAn = !sammel || (erg.dokumentart === "lieferschein" && mStatus(sammel) === "vorhanden");

  const pos = erg.positionen.map((p) => {
    const a = treffer(p);
    const m = bezugVon(p, a);
    const dokPreis = p.einzelpreis_netto ?? (p.gesamt_netto != null && p.menge ? p.gesamt_netto / p.menge : null);
    const q = { ...p, artikel: a, m, dokPreis, liste: p.listenpreis ?? null, ekHand: false, vkHand: false, r: {} };
    q.aktion = m ? aktionVon(m, q) : null;
    q.an = m ? q.aktion !== "nein" : ohneBezugAn;
    return q;
  });
  // Gegenprobe mit Kundenpreisen, die schon drinstehen (dieselben Positionen aus einem anderen Angebot desselben Lieferanten):
  //   Preise hier TIEFER als dort → dieses Dokument ist dein Einkauf (netto)
  //   Preise hier HÖHER und dort noch kein Einkauf → das frühere „Kunden“-Angebot war in Wahrheit dein Einkauf
  // (z.B. Innerhofer „Fliesenlegerpreis“ und „Kundenpreis“ für dieselbe Baustelle)
  const vgl = mitPreisart && erg.preisart !== "netto" && PREISART[erg.preisart]
    ? pos.filter((p) => p.m && p.dokPreis != null && zahl(p.m.vk) != null && (p.m.vkQuelle === "rabatt" || p.m.vkQuelle === "liste")) : [];
  const ekEcht = (p) => { const ek = zahl(p.m.preis); return ek != null && ek < zahl(p.m.vk) * 0.98; }; // ein eigener Einkauf, tiefer als der Kundenpreis
  const tiefRoh = vgl.filter((p) => p.dokPreis < zahl(p.m.vk) * 0.98);
  // unter dem Listenpreis darf ein Rabattpreis liegen, und über deinem Einkauf ein besseres Rabattangebot – das allein heißt noch nichts
  const tiefer = tiefRoh.filter((p) => (p.m.vkQuelle === "rabatt" || erg.preisart !== "rabattpreis") && !(ekEcht(p) && p.dokPreis > zahl(p.m.preis) * 1.02));
  // Listenpreis über dem Rabattpreis ist normal, wenn dein Einkauf schon da ist oder der Listenpreis schon bekannt war
  // (außer dasselbe Angebot wird noch einmal eingelesen – dann soll etwas korrigiert werden)
  const nochmal = (p) => !!erg.angebotsnummer && String(p.m.notiz || "").includes(erg.angebotsnummer);
  const normal = (p) => p.m.vkQuelle === "rabatt" && erg.preisart === "listenpreis" && !nochmal(p) &&
    (ekEcht(p) || (zahl(p.m.listenpreis) != null && Math.abs(zahl(p.m.listenpreis) - p.dokPreis) < 0.01));
  const hoeher = vgl.filter((p) => p.dokPreis > zahl(p.m.vk) * 1.02 && !normal(p));
  const anders = tiefRoh.length + hoeher.length;
  let istNetto = false, frueher = null;
  if (tiefer.length && tiefer.length >= anders * 0.6) { istNetto = true; preisartStd = "netto"; }
  else if (hoeher.length && hoeher.length >= anders * 0.6) {
    frueher = {
      ids: new Set(hoeher.map((p) => p.m.id)),
      quelle: hoeher[0].m.vkQuelle,
      // vorgehakt: dort steht noch kein eigener Einkauf, oder ein Rabattpreis über dem Listenpreis – das kann nicht sein
      an: hoeher.filter((p) => !ekEcht(p)).length >= hoeher.length * 0.6 || hoeher.some((p) => p.m.vkQuelle === "liste" && erg.preisart === "rabattpreis"),
    };
  }
  // Dein eigenes Angebot über „Angebot einlesen“? (gehört zu „Alte Angebote einlesen“)
  const eigeneFirma = gleicheFirma(lieferant, store.get("firma")?.name);
  if (eigeneFirma) pos.forEach((p) => (p.an = false));
  const summeDok = erg.summe_netto;
  const preisSumme = summeDok ?? (pos.some((p) => p.dokPreis != null) ? r2(pos.reduce((s, p) => s + (p.menge || 0) * (p.dokPreis || 0), 0)) : null);
  const sammelPreis = !!sammel && preisSumme != null;

  // Einkauf und Kundenpreis je nach Preisart des Dokuments.
  // Kunde: Rabattpreis > Listenpreis > Preisliste > schon eingetragen > Einkauf + Aufschlag
  const preiseFuer = (p, art) => {
    const mEk = p.m ? zahl(p.m.preis) : null, mVk = p.m ? zahl(p.m.vk) : null;
    const aEk = p.artikel ? zahl(p.artikel.ek) : null, aVk = p.artikel ? zahl(p.artikel.vk) : null;
    if (art !== "netto" && frueher && p.m && frueher.ids.has(p.m.id) && form.frueherNetto?.checked) {
      return { ek: mVk, ekDok: true, vk: p.dokPreis, vkQ: art === "rabattpreis" ? "rabatt" : "liste", vkDok: true, auf: false, bleibt: "",
        liste: art === "listenpreis" ? p.dokPreis : p.liste, rabatt: art === "rabattpreis" ? p.dokPreis : null, altWeg: p.m.vkQuelle };
    }
    const r = { ek: art === "netto" ? p.dokPreis ?? mEk ?? aEk : mEk ?? aEk, ekDok: art === "netto" && p.dokPreis != null, vk: null, vkQ: "", vkDok: false, auf: false, bleibt: "" };
    // Kundenpreis vom Rabattangebot oder von Hand gesetzt: bleibt (außer ein neues Rabattangebot kommt)
    if (mVk != null && (p.m.vkQuelle === "rabatt" || p.m.vkQuelle === "hand") && art !== "rabattpreis") Object.assign(r, { vk: mVk, vkQ: p.m.vkQuelle, bleibt: p.m.vkQuelle === "rabatt" ? "Kundenpreis vom Rabattangebot bleibt" : "dein Kundenpreis (von Hand) bleibt" });
    else if (art !== "netto" && p.dokPreis != null) Object.assign(r, { vk: p.dokPreis, vkQ: art === "rabattpreis" ? "rabatt" : "liste", vkDok: true });
    else if (mVk != null && p.m.vkQuelle === "liste") Object.assign(r, { vk: mVk, vkQ: "liste" });
    else if (aVk != null) r.vk = aVk;
    else if (p.liste != null) Object.assign(r, { vk: p.liste, vkQ: "liste", vkDok: true });
    else if (mVk != null) r.vk = mVk;
    else r.auf = true;
    // Listen- und Rabattpreis laut Dokument merken (für die Kontrolle beim Angebot)
    r.liste = art === "listenpreis" ? p.dokPreis : p.liste;
    r.rabatt = art === "rabattpreis" ? p.dokPreis : null;
    return r;
  };

  // Passende Arbeit (von der KI aus deiner Preisliste ausgesucht)
  const arbeitListe = preisArbeiten();
  const nachName = (n) => arbeitListe.find((a) => a.name.trim().toLowerCase() === String(n || "").trim().toLowerCase());
  const arbeit = [];
  for (const v of erg.arbeiten || []) {
    const a = nachName(v.name);
    if (a && !arbeit.some((x) => x.artikel.id === a.id)) arbeit.push({ artikel: a, menge: v.menge, grund: v.grund || "" });
  }
  const ab = arbeitBlock(b, arbeit, {
    tipp: `Menge wie im ${dok.name}${erg.dokumentart === "angebot" || !erg.dokumentart ? " (also mit Verschnitt)" : ""} – bei Bedarf anpassen. Abhaken, was mit ins Angebot soll.`,
    leer: "Keine passende Arbeit erkannt – bei Bedarf hier hinzufügen.",
    ohneListe: "Tipp: Lege in der Preisliste deine Arbeiten an (z.B. „Verlegen Bodenfliesen“, Art = Arbeit). Dann schlägt die App hier gleich die passende Arbeit mit derselben Menge vor.",
  });
  const statusName = (k) => preise.MSTATUS[k] || k;
  const erkannt = PREISART[erg.preisart] && mitPreisart ? ` (${PREISART[erg.preisart].kurz})` : "";

  dialog.innerHTML = `
    <form method="dialog" class="dlg ki-vorschau">
      <h3>${esc(dok.name)} von ${esc(lieferant)}</h3>
      <p class="leise klein">${esc([erg.angebotsnummer && "Nr. " + erg.angebotsnummer, erg.datum, summeDok != null && "Summe netto laut Dokument " + euro(summeDok)].filter(Boolean).join(" · "))}
        ${beleg ? `<button type="button" class="btn klein-btn" data-original>${ic("file-text")} Dokument ansehen</button>` : ""}</p>
      <p class="warnbox klein">Bitte prüfen: Die Positionen liest die KI aus dem Dokument. <span data-preistext></span>${erg.dokumentart ? ` Erkannt als <b>${esc(dok.name)}${esc(erkannt)}</b> – darum ist der Status „${esc(statusName(dok.status))}“ vorgewählt.` : ""}</p>
      ${erg.hinweise ? `<p class="hinweisbox klein">${esc(erg.hinweise)}</p>` : ""}
      ${eigeneFirma ? `<div class="warnbox klein" data-eigen><b>Das ist dein eigenes Angebot</b> („${esc(lieferant)}“), kein Angebot vom Lieferanten.
        Darum ist unten nichts angehakt – sonst stünden deine Kundenpreise als Einkauf drin.
        ${beleg?.original ? `<button type="button" class="btn klein-btn" data-als-eigen>${ic("file-text")} Als eigenes altes Angebot einlesen</button>` : "Lies es über „" + ic("file-text") + " Alte Angebote einlesen“ (Startseite) ein."}</div>` : ""}
      ${istNetto ? `<p class="warnbox klein" data-ist-netto>Die Preise hier liegen <b>unter</b> den Kundenpreisen, die schon auf der Baustelle stehen
        (${tiefer.length} von ${vgl.length} gleichen Positionen) – das ist also <b>dein Einkauf</b>. Darum ist „${esc(PREISART.netto.name)}“ gewählt; deine Kundenpreise bleiben.</p>` : ""}
      ${frueher ? `<label class="warnbox klein feld check" data-frueher><input type="checkbox" name="frueherNetto" ${frueher.an ? "checked" : ""}>
        <span>Bei ${frueher.ids.size} Positionen steht als Kundenpreis (${frueher.quelle === "rabatt" ? "Rabattpreis" : "Listenpreis"}) ein <b>tieferer</b> Preis
        von einem früheren Angebot${frueher.an ? " – und noch kein Einkauf" : ""}. Das war wohl <b>dein Einkauf</b>:
        dort als Einkauf übernehmen, die Preise hier als Kundenpreis.</span></label>` : ""}
      ${sammel ? `<div class="hinweisbox klein">Auf der Baustelle steht schon „${esc(sammel.bezeichnung)}“ (${fmt(zahl(sammel.menge) || 0)} ${esc(sammel.einheit || "")}, ${esc(statusName(mStatus(sammel)))}).
        ${sammelOffen ? `<label class="feld check"><input type="checkbox" name="sammelStatus" checked><span>Dort den Status auf „<span data-statusname>${esc(statusName(dok.status))}</span>“ setzen</span></label>` : ""}
        ${sammelPreis ? `<label class="feld check" data-sammel-preis><input type="checkbox" name="sammelPreis" checked><span data-sammel-preis-text></span></label>` : ""}
        ${ohneBezugAn ? "Die Positionen unten kommen als Nachlieferung dazu." : "Die Positionen unten sind darum nicht angehakt, damit nichts doppelt verrechnet wird."}</div>` : ""}
      <div class="ki-optionen">
        ${mitPreisart ? `<label class="feld"><span>Preise im Dokument</span><select name="preisart">${Object.entries(PREISART).map(([k, v]) => `<option value="${k}" ${k === preisartStd ? "selected" : ""}>${esc(v.name)}</option>`).join("")}</select></label>`
          : `<input type="hidden" name="preisart" value="netto">`}
        <label class="feld check"><input type="radio" name="modus" value="einzeln" checked><span>Einzelne Positionen übernehmen</span></label>
        <label class="feld check"><input type="radio" name="modus" value="sammel"><span>Als eine Position „Material laut ${esc(lieferant)}“</span></label>
        <label class="feld halb" data-nur-netto><span>Aufschlag % (ohne Kundenpreis)</span><input name="aufschlag" inputmode="decimal" value="${feldZahl(aufschlagStd)}"></label>
        <label class="feld halb"><span>Status</span><select name="status">${Object.entries(preise.MSTATUS).map(([k, l]) => `<option value="${k}" ${k === dok.status ? "selected" : ""}>${l}</option>`).join("")}</select></label>
        <label class="feld check" data-nur-einzeln><input type="checkbox" name="inListe"><span>Neue Artikel in die Preisliste aufnehmen</span></label>
      </div>
      <div class="ki-tabelle angebot">
        <div class="ki-zeile ki-kopf"><span></span><span>Material</span><span>Menge</span><span>Einh.</span><span>Einkauf €</span><span>Kunde €</span></div>
        ${pos.map((p, i) => `
          <div class="ki-zeile" data-i="${i}">
            <input type="checkbox" name="an" ${p.an ? "checked" : ""} aria-label="übernehmen">
            <input name="name" value="${esc(p.artikel ? p.artikel.name : p.bezeichnung)}">
            <input name="menge" inputmode="decimal" value="${feldZahl(p.menge, 3)}" placeholder="Menge" title="Menge">
            <input name="einheit" value="${esc(p.einheit || "Stk")}" placeholder="Einh." title="Einheit">
            <input name="ek" inputmode="decimal" value="" placeholder="Einkauf" title="Einkauf € je Einheit">
            <input name="vk" inputmode="decimal" value="" placeholder="Kunde" title="Kundenpreis € je Einheit">
            <small class="ki-quelle ${p.artikel ? "gut" : ""}">${p.artikel ? "aus deiner Preisliste" : ""}${p.artikelnummer ? `${p.artikel ? " · " : ""}Nr. ${esc(p.artikelnummer)}` : ""}${p.rabatt_prozent ? ` · −${fmt(p.rabatt_prozent)} %` : ""}${p.liste != null && p.liste !== p.dokPreis ? ` · Liste ${preisFeld(p.liste)}` : ""}${p.charge ? ` · Charge ${esc(p.charge)}` : ""}${p.kaliber ? ` · Kal. ${esc(p.kaliber)}` : ""}</small>
            ${p.m ? `<span class="ki-bezug">Schon auf der Baustelle: ${fmt(zahl(p.m.menge) || 0)} ${esc(p.m.einheit || "")}, ${esc(statusName(mStatus(p.m)))} →
              <select name="aktion" aria-label="Was tun?">
                <option value="status" ${p.aktion === "status" ? "selected" : ""}>${mitPreisart ? "dort die Preise übernehmen" : "dort nur den Status ändern"}</option>
                <option value="neu" ${p.aktion !== "status" ? "selected" : ""}>zusätzlich eintragen</option>
              </select></span>` : ""}
            <small class="ki-quelle" data-preisinfo></small>
            <small class="ki-quelle unsicher" data-ohne-vk hidden>ohne Kundenpreis – kommt so nicht ins Angebot / in die Aufstellung</small>
          </div>`).join("")}
      </div>
      ${ab.html}
      <p class="dlg-info" data-info></p>
      <div class="dlg-knoepfe"><span class="platz"></span>
        <button type="button" class="btn" data-abbrechen>Abbrechen</button>
        <button type="submit" class="btn primaer">Übernehmen</button>
      </div>
    </form>`;
  const form = $("form", dialog);
  const zeilen = () => [...form.querySelectorAll(".ki-zeile[data-i]")];
  const feld = (z, n) => z.querySelector(`[name=${n}]`);
  // Preise einer Zeile nach Preisart und Aufschlag setzen – was von Hand geändert wurde, bleibt
  const preiseSetzen = (z) => {
    const p = pos[z.dataset.i];
    p.r = preiseFuer(p, form.preisart.value);
    if (!p.ekHand) feld(z, "ek").value = preisFeld(p.r.ek);
    if (!p.vkHand) {
      const ek = zahl(feld(z, "ek").value);
      feld(z, "vk").value = preisFeld(p.r.auf ? (ek != null ? r2(ek * (1 + (zahl(form.aufschlag.value) || 0) / 100)) : null) : p.r.vk);
    }
  };
  const lesen = (z) => {
    const p = pos[z.dataset.i];
    return {
      p,
      an: feld(z, "an").checked,
      name: feld(z, "name").value.trim(),
      menge: zahl(feld(z, "menge").value) || 0,
      einheit: feld(z, "einheit").value.trim() || "Stk",
      ek: zahl(feld(z, "ek").value),
      vk: zahl(feld(z, "vk").value),
      umstellen: !!p.m && feld(z, "aktion").value === "status",
    };
  };
  // Was sich an einem schon eingetragenen Eintrag ändert (Status nur vorwärts; Preise aus dem Dokument oder von Hand)
  const mengeMit = mitPreisart || erg.dokumentart === "auftragsbestaetigung";
  const gleichPreis = (a, b) => a != null && b != null && Math.abs(a - b) < 0.005;
  const aenderung = (x, status) => {
    const alt = x.p.m, neu = {}, txt = [];
    const st = weiter(mStatus(alt), status);
    if (st !== mStatus(alt)) Object.assign(neu, { status: st }, st === "bestellt" ? { bestelltAm: heute() } : {});
    const altEk = zahl(alt.preis), altVk = zahl(alt.vk);
    if (x.ek != null && x.ek !== altEk && (x.p.r.ekDok || x.p.ekHand || altEk == null)) {
      neu.preis = preisFeld(x.ek);
      if (altEk != null) txt.push(`Einkauf bisher ${preisFeld(altEk)}`);
    }
    if (x.vk != null && x.vk !== altVk && (x.p.r.vkDok || x.p.vkHand || altVk == null)) {
      neu.vk = preisFeld(x.vk);
      neu.vkQuelle = x.p.r.vkQ || "";
      if (altVk != null) txt.push(`Kunde bisher ${preisFeld(altVk)}`);
    } else if (x.p.r.vkDok && x.vk === altVk && (alt.vkQuelle || "") !== x.p.r.vkQ) neu.vkQuelle = x.p.r.vkQ;
    // Listen-/Rabattpreis merken, wenn er neu ist (steht er schon als Kundenpreis drin, ist er bekannt)
    const bekannt = (f, q) => zahl(alt[f]) ?? (alt.vkQuelle === q ? altVk : null);
    if (x.p.r.liste != null && !gleichPreis(x.p.r.liste, bekannt("listenpreis", "liste"))) {
      neu.listenpreis = preisFeld(x.p.r.liste);
      if (x.p.r.bleibt) txt.push(`Listenpreis ${preisFeld(x.p.r.liste)} wird für die Kontrolle gemerkt`);
    }
    if (x.p.r.rabatt != null && !gleichPreis(x.p.r.rabatt, bekannt("rabattpreis", "rabatt"))) neu.rabattpreis = preisFeld(x.p.r.rabatt);
    // Der frühere „Kundenpreis“ war dein Einkauf: nicht mehr als Rabatt-/Listenpreis führen
    if (x.p.r.altWeg) {
      const f = x.p.r.altWeg === "rabatt" ? "rabattpreis" : "listenpreis";
      if (neu[f] === undefined && zahl(alt[f]) != null && gleichPreis(zahl(alt[f]), altVk)) neu[f] = "";
      txt.push(`${preisFeld(altVk)} war dein Einkauf`);
    }
    // Geändertes Angebot / Auftragsbestätigung: neue Menge übernehmen (Lieferschein und Rechnung nicht – Teillieferungen).
    // Verglichen wird mit der Menge vom letzten Beleg, damit eine von Hand geänderte Menge bleibt, solange der Lieferant nichts ändert.
    if (mengeMit && x.menge) {
      const altM = zahl(alt.menge), basis = zahl(alt.belegMenge) ?? altM;
      if (basis == null || Math.abs(x.menge - basis) > 1e-6) {
        neu.belegMenge = feldZahl(x.menge, 3);
        if (altM == null || Math.abs(x.menge - altM) > 1e-6) {
          neu.menge = feldZahl(x.menge, 3);
          if (altM != null) txt.push(`Menge bisher ${fmt(altM)} ${alt.einheit || ""}`.trim());
        }
      }
    }
    if (!alt.artnr && x.p.artikelnummer) neu.artnr = x.p.artikelnummer;
    // Charge/Kaliber für den Steckbrief; eine andere Charge als bisher heißt: Farbton kann abweichen
    for (const [f, name] of [["charge", "Charge"], ["kaliber", "Kaliber"]]) {
      const wert = String(x.p[f] || "").trim();
      const bisher = String(alt[f] || "").split(",").map((t) => t.trim()).filter(Boolean);
      if (!wert || bisher.some((t) => t.toLowerCase() === wert.toLowerCase())) continue;
      neu[f] = [...bisher, wert].join(", ");
      txt.push(bisher.length ? `${ic("triangle-alert")} andere ${name} als bisher (${bisher.join(", ")})` : `${name} ${wert} wird gemerkt`);
    }
    return { neu, txt };
  };
  const wesentlich = (neu) => Object.keys(neu).some((k) => !["artnr", "vkQuelle", "belegMenge"].includes(k));
  const sammelPreisAus = () => {
    const art = form.preisart.value;
    const alt = (zahl(art === "netto" ? sammel.preis : sammel.vk) ?? null);
    const altGesamt = alt == null ? null : r2(alt * (zahl(sammel.menge) || 1));
    // Kundenpreis vom Rabattangebot nicht mit dem Listenpreis überschreiben; gleicher Betrag = nichts zu tun
    return (art === "listenpreis" && (sammel.vkQuelle === "rabatt" || sammel.vkQuelle === "hand")) || altGesamt === preisSumme ? null : { art, altGesamt };
  };
  const info = () => {
    const art = form.preisart.value;
    const alle = zeilen().map(lesen);
    zeilen().forEach((z, i) => {
      const x = alle[i];
      z.querySelector("[data-ohne-vk]").hidden = !x.an || x.umstellen || x.vk != null;
      const aend = x.umstellen ? aenderung(x, form.status.value) : null;
      const hin = aend && x.an ? aend.txt : [];
      if (x.p.r.bleibt) hin.push(x.p.r.bleibt);
      else if (aend && !wesentlich(aend.neu)) hin.push("dort ist schon alles gleich eingetragen");
      z.querySelector("[data-preisinfo]").textContent = hin.join(" · ");
    });
    const r = alle.filter((x) => x.an && !x.umstellen);
    const um = alle.filter((x) => x.an && x.umstellen && wesentlich(aenderung(x, form.status.value).neu));
    const ek = r.reduce((s, x) => s + x.menge * (x.ek || 0), 0), vk = r.reduce((s, x) => s + x.menge * (x.vk || 0), 0);
    const ra = ab.gewaehlt(form);
    const st = statusName(form.status.value);
    form.querySelectorAll("[data-statusname]").forEach((el) => (el.textContent = st));
    $("[data-info]", form).textContent = (r.length ? `${r.length} neu · Einkauf ${euro(ek)} · Kunde ${euro(vk)}` : "Nichts Neues angehakt") +
      (um.length ? ` · bei ${um.length} schon eingetragenen: ${[...new Set(um.flatMap((x) => Object.keys(aenderung(x, form.status.value).neu)))]
        .map((k) => ({ status: `Status „${st}“`, preis: "Einkauf", vk: "Kundenpreis", menge: "Menge", listenpreis: "Listenpreis", rabattpreis: "Rabattpreis", charge: "Charge", kaliber: "Kaliber" })[k]).filter(Boolean).join(", ")}` : "") +
      (ra.length ? ` · dazu Arbeit ${euro(ab.summe(ra))}` : "");
    form.querySelector("[data-nur-einzeln]").hidden = form.modus.value !== "einzeln";
    form.querySelector("[data-nur-netto]").hidden = art !== "netto";
    const fr = form.querySelector("[data-frueher]");
    if (fr) fr.hidden = art === "netto";
    $("[data-preistext]", form).innerHTML = PREISTEXT[art] || PREISTEXT.netto;
    if (sammelPreis) {
      const sp = sammelPreisAus();
      form.querySelector("[data-sammel-preis]").hidden = !sp;
      if (sp) $("[data-sammel-preis-text]", form).textContent = `Dort ${art === "netto" ? "den Einkauf" : `den Kundenpreis (${PREISART[art].kurz})`} auf ${euro(preisSumme)} setzen${sp.altGesamt != null ? ` – bisher ${euro(sp.altGesamt)}` : ""}`;
    }
  };
  // Schon eingetragene Positionen nur anhaken, wenn sich dort etwas ändert (z.B. Listenpreis, wo schon der Rabattpreis steht: nichts)
  const anhaken = () => zeilen().forEach((z) => {
    const x = lesen(z);
    if (x.umstellen) feld(z, "an").checked = wesentlich(aenderung(x, form.status.value).neu);
  });
  ab.verknuepfen(form, info);
  form.addEventListener("input", (e) => {
    const z = e.target.closest(".ki-zeile[data-i]");
    if (z && e.target.name === "vk") pos[z.dataset.i].vkHand = e.target.value !== "";
    if (z && e.target.name === "ek") { pos[z.dataset.i].ekHand = true; preiseSetzen(z); }
    if (e.target.name === "aufschlag") zeilen().forEach(preiseSetzen);
    info();
  });
  form.addEventListener("change", (e) => {
    if (e.target.name === "preisart" || e.target.name === "frueherNetto") { zeilen().forEach(preiseSetzen); anhaken(); }
    // „Was tun?“ gewählt → Zeile anhaken
    if (e.target.name === "aktion") e.target.closest(".ki-zeile").querySelector("[name=an]").checked = true;
    info();
  });
  zeilen().forEach(preiseSetzen);
  if (!eigeneFirma) anhaken();
  $("[data-abbrechen]", form).onclick = () => dialog.close();
  form.querySelector("[data-als-eigen]")?.addEventListener("click", async () => {
    dialog.close();
    const { einlesen } = await import("./altangebot.js");
    einlesen({ vorgabe: b.id, dateien: [beleg.original], fertig: (id) => { location.hash = `#/dok/${id}/angebot`; } });
  });
  form.querySelector("[data-original]")?.addEventListener("click", () => {
    if (beleg.dateiId) return dateiOeffnen(store.get(beleg.dateiId), { neuerTab: true });
    const url = URL.createObjectURL(beleg.original);
    window.open(url, "_blank");
    setTimeout(() => URL.revokeObjectURL(url), 5 * 60 * 1000);
  });

  // Das Dokument selbst bei der Baustelle ablegen (aus dem E-Mail-Eingang liegt es schon dort)
  const belegName = (a) => {
    if (!a.lieferant) return "";
    const endung = (beleg.name.match(/\.[a-z0-9]{2,4}$/i) || [""])[0];
    return [a.lieferant, dok.name, a.nummer, mitPreisart && PREISART[a.preisart]?.kurz].filter(Boolean).join(" ").replace(/[\\/:*?"<>|]/g, "-") + endung;
  };
  const belegAblegen = async (art) => {
    const angaben = { lieferant: erg.lieferant || "", dokumentart: erg.dokumentart || "angebot", preisart: mitPreisart ? art : "netto", nummer: erg.angebotsnummer || "", belegDatum: erg.datum || "" };
    try {
      if (beleg?.dateiId) {
        const d = store.get(beleg.dateiId);
        if (d) await store.speichern({ ...d, ...angaben });
      } else if (beleg?.datei) {
        await sync.jetzt(); // damit der Server die (evtl. ganz neue) Baustelle schon kennt
        const res = await sync.roh("/api/datei/neu", {
          method: "POST", headers: { "Content-Type": "application/json" },
          // Sprechender Dateiname (auch im Kundenordner auf dem PC), z.B. „Innerhofer AG Angebot AN-4712 Listenpreis.pdf“
          body: JSON.stringify({ baustelleId: b.id, name: belegName(angaben) || beleg.name, mime: beleg.mime, datei: beleg.datei, ...angaben }),
        }, 120000);
        const j = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(j.fehler || "Fehler " + res.status);
        sync.bald();
      }
    } catch (e) {
      alert("Das Dokument selbst konnte nicht bei der Baustelle abgelegt werden – " +
        (e.message === "Failed to fetch" || e.name === "AbortError" ? "der Server zu Hause ist gerade nicht erreichbar." : e.message) + "\n\nDie Positionen sind trotzdem übernommen.");
    }
  };
  let laeuft = false;
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (laeuft) return;
    const art = form.preisart.value;
    const alle = zeilen().map(lesen).filter((x) => x.an && x.name);
    const r = alle.filter((x) => !x.umstellen), um = alle.filter((x) => x.umstellen);
    const ra = ab.gewaehlt(form);
    const sammelUm = sammelOffen && form.sammelStatus?.checked;
    const sammelPreisSetzen = sammelPreis && form.sammelPreis?.checked && !!sammelPreisAus();
    if (!ab.pruefen(ra)) return;
    const abschliessen = async () => {
      const knopf = form.querySelector("button[type=submit]");
      knopf.disabled = true;
      knopf.textContent = "Speichert …";
      await belegAblegen(art);
      dialog.close();
      await fertig?.();
      neuZeichnen();
    };
    if (!alle.length && !ra.length && !sammelUm && !sammelPreisSetzen) {
      // z.B. Rechnung über schon eingetragene Ware: nichts zu tun
      if (!confirm(`Es ist nichts angehakt – alles steht schon auf der Baustelle?\n\nOK = Fenster schließen${beleg ? ", das Dokument kommt zu den Belegen der Baustelle" : ""}${fertig ? " und der Vorschlag ist erledigt" : ""}.`)) return;
      laeuft = true;
      return abschliessen();
    }
    laeuft = true;
    const status = form.status.value;
    // Lieferschein/Rechnung: Datum der Lieferung; sonst heute
    const tag = (["lieferschein", "rechnung"].includes(erg.dokumentart) && isoDatum(erg.datum)) || heute();
    const extra = { status, datum: tag, ...(status === "bestellt" ? { bestelltAm: heute() } : {}) };
    const notiz = [lieferant, `${dok.name}${erg.angebotsnummer ? " Nr. " + erg.angebotsnummer : ""}`].join(", ");
    // „Innerhofer AG, Angebot Nr. 1“ + Nr. 2 → „Innerhofer AG, Angebot Nr. 1, 2“ (statt alles doppelt)
    const notizDazu = (alt) => {
      if (!alt) return notiz;
      const kopf = `${lieferant}, ${dok.name} Nr. `, i = alt.lastIndexOf(kopf);
      if (i < 0 || !erg.angebotsnummer) return alt.includes(notiz) ? alt : `${alt} · ${notiz}`;
      const e = alt.indexOf(" · ", i), ende = e < 0 ? alt.length : e;
      if (alt.slice(i + kopf.length, ende).split(", ").includes(erg.angebotsnummer)) return alt;
      return `${alt.slice(0, ende)}, ${erg.angebotsnummer}${alt.slice(ende)}`;
    };
    // Vorhandene Einträge nur aktualisieren (Status, Preise) – nichts doppelt
    for (const x of um) {
      const alt = store.get(x.p.m.id);
      if (!alt) continue;
      await store.speichern({ ...alt, ...aenderung({ ...x, p: { ...x.p, m: alt } }, status).neu, notiz: notizDazu(alt.notiz) });
    }
    // Das frühere „Kunden“-Angebot war dein Einkauf: bei den Belegen richtig beschriften
    if (art !== "netto" && um.some((x) => x.p.r.altWeg)) {
      const falsch = frueher.quelle === "rabatt" ? "rabattpreis" : "listenpreis";
      for (const d of belege(b)) {
        if (d.preisart === falsch && norm(d.lieferant) === norm(erg.lieferant) && d.nummer !== erg.angebotsnummer) await store.speichern({ ...d, preisart: "netto" });
      }
    }
    if (sammelUm || sammelPreisSetzen) {
      const alt = store.get(sammel.id);
      if (alt) {
        const neu = { ...alt, notiz: notizDazu(alt.notiz) };
        if (sammelUm) {
          neu.status = weiter(mStatus(alt), status);
          if (neu.status === "bestellt" && alt.status !== "bestellt") neu.bestelltAm = heute();
        }
        if (sammelPreisSetzen) {
          const je = preisFeld(preisSumme / (zahl(alt.menge) || 1));
          if (art === "netto") neu.preis = je;
          else Object.assign(neu, { vk: je, vkQuelle: art === "rabattpreis" ? "rabatt" : "liste", [art === "rabattpreis" ? "rabattpreis" : "listenpreis"]: je });
        }
        await store.speichern(neu);
      }
    }
    if (r.length && form.modus.value === "sammel") {
      const ek = r2(r.reduce((s, x) => s + x.menge * (x.ek || 0), 0)), vk = r2(r.reduce((s, x) => s + x.menge * (x.vk || 0), 0));
      await store.speichern({
        typ: "material", baustelleId: b.id, art: "material", bezeichnung: `Material laut ${lieferant}`, menge: "1", einheit: "pauschal",
        preis: preisFeld(ek), vk: preisFeld(vk), notiz: `${notiz} (${r.length} Positionen)`,
        ...(art !== "netto" ? { vkQuelle: art === "rabattpreis" ? "rabatt" : "liste", [art === "rabattpreis" ? "rabattpreis" : "listenpreis"]: preisFeld(vk) } : {}), ...extra,
      });
    } else {
      for (const x of r) {
        let artikelId = x.p.artikel?.id || x.p.m?.artikelId || "";
        if (!artikelId && form.inListe.checked) {
          const a = await store.speichern({ typ: "artikel", name: x.name, einheit: x.einheit, ek: preisFeld(x.ek), vk: preisFeld(x.vk), artnr: x.p.artikelnummer || "", kategorie: lieferant, art: "material" });
          artikelId = a.id;
        }
        await store.speichern({
          typ: "material", baustelleId: b.id, art: "material", artikelId, bezeichnung: x.name, menge: feldZahl(x.menge, 3), einheit: x.einheit,
          preis: preisFeld(x.ek), vk: preisFeld(x.vk), notiz, ...(mengeMit ? { belegMenge: feldZahl(x.menge, 3) } : {}),
          ...(x.p.r.liste != null ? { listenpreis: preisFeld(x.p.r.liste) } : {}), ...(x.p.r.rabatt != null ? { rabattpreis: preisFeld(x.p.r.rabatt) } : {}),
          ...(x.p.artikelnummer ? { artnr: x.p.artikelnummer } : {}), ...(x.p.r.vkQ ? { vkQuelle: x.p.r.vkQ } : {}),
          ...(x.p.charge ? { charge: String(x.p.charge).trim() } : {}), ...(x.p.kaliber ? { kaliber: String(x.p.kaliber).trim() } : {}), ...extra,
        });
      }
    }
    await ab.speichern(ra, "passend zu " + notiz);
    await abschliessen();
  };
  dialog.onclose = null;
  info();
  dialog.showModal();
}

// =====================================================================
//  Vorschläge aus dem E-Mail-Eingang oder über Claude (vom Server schon ausgewertet)
// =====================================================================
export function vorschlagPruefen(b, v) {
  const fertig = () => store.loeschen(v.id);
  if (v.art === "plan") {
    if (!v.daten?.raeume?.length) return alert("In diesem Plan wurden keine Räume erkannt.");
    planVorschau(b, v.daten, { fertig });
  } else {
    if (!v.daten?.positionen?.length) return alert("In diesem Dokument wurden keine Positionen erkannt.");
    angebotVorschau(b, v.daten, { fertig, beleg: v.dateiId ? { dateiId: v.dateiId } : null });
  }
}

// ---------- E-Mail-Eingang: Einstellungen ----------
export async function mailStatus() {
  try {
    const res = await sync.roh("/api/mail/status", {}, 8000);
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}
export async function mailEinstellungen(daten) {
  const res = await sync.roh("/api/mail/einstellungen", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(daten) }, 60000);
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.fehler || "Fehler " + res.status);
  return j;
}
export async function mailPruefen() {
  const res = await sync.roh("/api/mail/pruefen", { method: "POST" }, 15000);
  return res.json().catch(() => null);
}

// ---------- Kundenordner auf dem PC ----------
async function ordnerAnfrage(pfad, daten) {
  const res = await sync.roh(pfad, daten ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(daten) } : {}, 120000);
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.fehler || "Fehler " + res.status);
  return j;
}
export const ordnerStatus = () => ordnerAnfrage("/api/ordner/status").catch(() => null);
export const ordnerEinstellungen = (daten) => ordnerAnfrage("/api/ordner/einstellungen", daten);
export const ordnerAbgleichen = () => ordnerAnfrage("/api/ordner/abgleichen", {});

// ---------- Sicherung in die Cloud ----------
export const cloudStatus = () => ordnerAnfrage("/api/cloud/status").catch(() => null);
export const cloudEinstellungen = (daten) => ordnerAnfrage("/api/cloud/einstellungen", daten);
export const cloudSichern = () => ordnerAnfrage("/api/cloud/sichern", {});
