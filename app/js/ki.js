// KI-Assistent: Plan auslesen (Maße) und Lieferschein/Angebot/Rechnung einlesen (Material).
// Die eigentliche Auswertung macht der Server zu Hause (Claude); hier: Datei
// auswählen, hochschicken und das Ergebnis zum Prüfen und Übernehmen anzeigen.
import * as store from "./store.js";
import * as sync from "./sync.js";
import * as preise from "./preise.js";
import { bildLaden, skalieren } from "./fotos.js";
import { $, esc, zahl, fmt, euro, heute, dialog } from "./ui.js";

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
function dateiWaehlen(accept) {
  return new Promise((fertig) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.onchange = () => fertig(input.files[0] || null);
    input.click();
  });
}

async function vorbereiten(datei) {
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

async function bereitOderErklaeren() {
  const s = await status();
  if (!s) { alert("Der Server zu Hause ist gerade nicht erreichbar. Der KI-Assistent läuft über den Server – bitte später noch einmal (PC an, Tailscale/WLAN verbunden)."); return false; }
  if (!s.paket) { alert("Auf dem PC fehlt noch das KI-Paket. Bitte den Server einmal mit start-windows.bat neu starten (der PC braucht dafür Internet)."); return false; }
  if (!s.schluessel) {
    if (confirm("Für den KI-Assistenten braucht es einen API-Schlüssel von Anthropic. Jetzt in den Einstellungen eintragen?")) location.hash = "#/einstellungen/ki";
    return false;
  }
  return true;
}

async function auswerten(pfad, datei, extra = {}) {
  const w = warten(pfad.endsWith("plan") ? "Plan wird ausgelesen …" : "Dokument wird eingelesen …");
  try {
    const daten = { ...(await vorbereiten(datei)), ...extra };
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
        <h4>🛠 Arbeit dazu <small class="leise">aus deiner Preisliste</small></h4>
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
  if (!(await bereitOderErklaeren())) return;
  const datei = await dateiWaehlen("image/*,application/pdf");
  if (!datei) return;
  const hinweis = prompt("Optional: Hinweis für die Auswertung (z.B. „nur Bad und WC“, „Maße in cm“). Sonst einfach OK.", "") || "";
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
              ${liste.length ? `<label><input type="checkbox" name="abd" ${r.nassraum ?? NASS.test(r.name || "") ? "checked" : ""}><span>💧 Abdichtung</span></label>` : ""}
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
      "kein Raum mit „💧 Abdichtung“");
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
  if (!(await bereitOderErklaeren())) return;
  const datei = await dateiWaehlen("application/pdf,image/*");
  if (!datei) return;
  // Mitschicken: die Arbeiten aus der Preisliste (für passende Arbeit) und das Material,
  // das schon auf der Baustelle steht (damit nichts doppelt eingetragen wird)
  const erg = await auswerten("/api/ki/angebot", datei, {
    arbeiten: preisArbeiten().map((a) => ({ name: a.name, einheit: a.einheit || "", kategorie: a.kategorie || "" })),
    vorhanden: materialAufBaustelle(b).map((m) => ({ id: m.id, bezeichnung: m.bezeichnung, menge: m.menge, einheit: m.einheit, status: mStatus(m) })),
  });
  if (!erg) return;
  if (!erg.positionen?.length) { alert("Im Dokument wurden keine Positionen erkannt." + (erg.hinweise ? "\n\n" + erg.hinweise : "")); return; }
  angebotVorschau(b, erg);
}

// Art des Belegs → Name und Status, der vorgewählt wird
export const DOKART = {
  angebot: { name: "Angebot", status: "zu_bestellen" },
  auftragsbestaetigung: { name: "Auftragsbestätigung", status: "bestellt" },
  lieferschein: { name: "Lieferschein", status: "vorhanden" },
  rechnung: { name: "Rechnung", status: "vorhanden" },
  sonstiges: { name: "Dokument", status: "zu_bestellen" },
};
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

function angebotVorschau(b, erg, { fertig } = {}) {
  const lieferant = erg.lieferant || "Lieferant";
  const dok = dokArt(erg);
  const aufschlagStd = zahl(store.getMeta("aufschlag", "20")) ?? 20;

  // Abgleich mit dem Material, das schon auf der Baustelle steht (Angebot → Lieferschein → Rechnung)
  const da = materialAufBaustelle(b);
  const vergeben = new Set();
  const sammel = da.find((m) => norm(m.bezeichnung) === norm(`Material laut ${lieferant}`));
  if (sammel) vergeben.add(sammel.id);
  const bezugVon = (p, a) => {
    let m = p.bezug && da.find((x) => x.id === p.bezug && !vergeben.has(x.id));
    if (!m) {
      const namen = [p.bezeichnung, a?.name].filter(Boolean).map(norm);
      const k = da.filter((x) => !vergeben.has(x.id) && ((a && x.artikelId === a.id) || namen.includes(norm(x.bezeichnung))));
      m = k.find((x) => mStatus(x) !== "vorhanden") || k[0];
    }
    if (m) vergeben.add(m.id);
    return m || null;
  };
  // Was tun mit einer Position, die schon auf der Baustelle steht?
  //   status = dort nur den Status ändern (z.B. bestellt → geliefert), neu = zusätzlich eintragen (Nachlieferung), nein = nichts
  const aktionVon = (m) => {
    const offen = mStatus(m) !== "vorhanden";
    if (erg.dokumentart === "lieferschein") return offen ? "status" : "neu";
    if (erg.dokumentart === "rechnung") return offen ? "status" : "nein";
    if (erg.dokumentart === "auftragsbestaetigung") return mStatus(m) === "zu_bestellen" ? "status" : "nein";
    return "nein";
  };
  // Steht schon „Material laut <Lieferant>“ drin, sind die Positionen meist darin enthalten
  const sammelOffen = sammel && mStatus(sammel) !== dok.status && mStatus(sammel) !== "vorhanden";
  const ohneBezugAn = !sammel || (erg.dokumentart === "lieferschein" && mStatus(sammel) === "vorhanden");

  const pos = erg.positionen.map((p) => {
    const a = treffer(p);
    const m = bezugVon(p, a);
    // Lieferscheine haben oft keine Preise → Preise vom Eintrag auf der Baustelle
    const ek = p.einzelpreis_netto ?? (p.gesamt_netto != null && p.menge ? p.gesamt_netto / p.menge : null) ?? (m ? zahl(m.preis) : null);
    const aktion = m ? aktionVon(m) : null;
    return { ...p, ek, artikel: a, m, aktion, an: m ? aktion !== "nein" : ohneBezugAn, vkHand: false };
  });
  const summeDok = erg.summe_netto;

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

  dialog.innerHTML = `
    <form method="dialog" class="dlg ki-vorschau">
      <h3>${esc(dok.name)} von ${esc(lieferant)}</h3>
      <p class="leise klein">${esc([erg.angebotsnummer && "Nr. " + erg.angebotsnummer, erg.datum, summeDok != null && "Summe netto laut Dokument " + euro(summeDok)].filter(Boolean).join(" · "))}</p>
      <p class="warnbox klein">Bitte prüfen: Die Positionen liest die KI aus dem Dokument. Einkauf = dein Nettopreis, Kunde = Preis aus deiner Preisliste oder Einkauf + Aufschlag.${erg.dokumentart ? ` Erkannt als <b>${esc(dok.name)}</b> – darum ist der Status „${esc(statusName(dok.status))}“ vorgewählt.` : ""}</p>
      ${erg.hinweise ? `<p class="hinweisbox klein">${esc(erg.hinweise)}</p>` : ""}
      ${sammel ? `<div class="hinweisbox klein">Auf der Baustelle steht schon „${esc(sammel.bezeichnung)}“ (${fmt(zahl(sammel.menge) || 0)} ${esc(sammel.einheit || "")}, ${esc(statusName(mStatus(sammel)))}).
        ${sammelOffen ? `<label class="feld check"><input type="checkbox" name="sammelStatus" checked><span>Dort den Status auf „<span data-statusname>${esc(statusName(dok.status))}</span>“ setzen</span></label>` : ""}
        ${ohneBezugAn ? "Die Positionen unten kommen als Nachlieferung dazu." : "Die Positionen unten sind darum nicht angehakt, damit nichts doppelt verrechnet wird."}</div>` : ""}
      <div class="ki-optionen">
        <label class="feld check"><input type="radio" name="modus" value="einzeln" checked><span>Einzelne Positionen übernehmen</span></label>
        <label class="feld check"><input type="radio" name="modus" value="sammel"><span>Als eine Position „Material laut ${esc(lieferant)}“</span></label>
        <label class="feld halb"><span>Aufschlag % (ohne Preislisten-Treffer)</span><input name="aufschlag" inputmode="decimal" value="${feldZahl(aufschlagStd)}"></label>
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
            <input name="ek" inputmode="decimal" value="${preisFeld(p.ek)}" placeholder="Einkauf" title="Einkauf € je Einheit">
            <input name="vk" inputmode="decimal" value="" placeholder="Kunde" title="Kundenpreis € je Einheit">
            <small class="ki-quelle ${p.artikel ? "gut" : ""}">${p.artikel ? "aus deiner Preisliste" : ""}${p.artikelnummer ? `${p.artikel ? " · " : ""}Nr. ${esc(p.artikelnummer)}` : ""}${p.rabatt_prozent ? ` · −${fmt(p.rabatt_prozent)} %` : ""}</small>
            ${p.m ? `<span class="ki-bezug">Schon auf der Baustelle: ${fmt(zahl(p.m.menge) || 0)} ${esc(p.m.einheit || "")}, ${esc(statusName(mStatus(p.m)))} →
              <select name="aktion" aria-label="Was tun?">
                <option value="status" ${p.aktion === "status" ? "selected" : ""}>dort nur den Status ändern</option>
                <option value="neu" ${p.aktion !== "status" ? "selected" : ""}>zusätzlich eintragen</option>
              </select></span>` : ""}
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
  // Kundenpreis vorschlagen: Preisliste, sonst Eintrag auf der Baustelle, sonst Einkauf + Aufschlag (solange nicht von Hand geändert)
  const vkVorschlag = (z) => {
    const p = pos[z.dataset.i];
    if (p.vkHand) return;
    const ek = zahl(z.querySelector("[name=ek]").value);
    const vk = p.artikel && zahl(p.artikel.vk) != null ? zahl(p.artikel.vk)
      : p.m && zahl(p.m.vk) != null ? zahl(p.m.vk)
      : ek != null ? r2(ek * (1 + (zahl(form.aufschlag.value) || 0) / 100)) : null;
    z.querySelector("[name=vk]").value = preisFeld(vk);
  };
  const lesen = (z) => {
    const p = pos[z.dataset.i];
    return {
      p,
      an: z.querySelector("[name=an]").checked,
      name: z.querySelector("[name=name]").value.trim(),
      menge: zahl(z.querySelector("[name=menge]").value) || 0,
      einheit: z.querySelector("[name=einheit]").value.trim() || "Stk",
      ek: zahl(z.querySelector("[name=ek]").value),
      vk: zahl(z.querySelector("[name=vk]").value),
      umstellen: !!p.m && z.querySelector("[name=aktion]").value === "status",
    };
  };
  const info = () => {
    const alle = zeilen().map(lesen);
    zeilen().forEach((z, i) => (z.querySelector("[data-ohne-vk]").hidden = !alle[i].an || alle[i].umstellen || alle[i].vk != null));
    const r = alle.filter((x) => x.an && !x.umstellen), um = alle.filter((x) => x.an && x.umstellen);
    const ek = r.reduce((s, x) => s + x.menge * (x.ek || 0), 0), vk = r.reduce((s, x) => s + x.menge * (x.vk || 0), 0);
    const ra = ab.gewaehlt(form);
    const st = statusName(form.status.value);
    form.querySelectorAll("[data-statusname]").forEach((el) => (el.textContent = st));
    $("[data-info]", form).textContent = (r.length ? `${r.length} neu · Einkauf ${euro(ek)} · Kunde ${euro(vk)}` : "Nichts Neues angehakt") +
      (um.length ? ` · ${um.length} auf „${st}“ gesetzt` : "") + (ra.length ? ` · dazu Arbeit ${euro(ab.summe(ra))}` : "");
    form.querySelector("[data-nur-einzeln]").hidden = form.modus.value !== "einzeln";
  };
  ab.verknuepfen(form, info);
  form.addEventListener("input", (e) => {
    const z = e.target.closest(".ki-zeile[data-i]");
    if (z && e.target.name === "vk") pos[z.dataset.i].vkHand = e.target.value !== "";
    if (z && e.target.name === "ek") vkVorschlag(z);
    if (e.target.name === "aufschlag") zeilen().forEach(vkVorschlag);
    info();
  });
  form.addEventListener("change", (e) => {
    // „Was tun?“ gewählt → Zeile anhaken
    if (e.target.name === "aktion") e.target.closest(".ki-zeile").querySelector("[name=an]").checked = true;
    info();
  });
  zeilen().forEach(vkVorschlag);
  $("[data-abbrechen]", form).onclick = () => dialog.close();
  let laeuft = false;
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (laeuft) return;
    const alle = zeilen().map(lesen).filter((x) => x.an && x.name);
    const r = alle.filter((x) => !x.umstellen), um = alle.filter((x) => x.umstellen);
    const ra = ab.gewaehlt(form);
    const sammelUm = sammelOffen && form.sammelStatus?.checked;
    if (!ab.pruefen(ra)) return;
    if (!alle.length && !ra.length && !sammelUm) {
      // z.B. Rechnung über schon eingetragene Ware: nichts zu tun
      if (!confirm(`Es ist nichts angehakt – alles steht schon auf der Baustelle?\n\nOK = Fenster schließen${fertig ? " und den Vorschlag als erledigt entfernen" : ""}.`)) return;
      dialog.close();
      await fertig?.();
      neuZeichnen();
      return;
    }
    laeuft = true;
    const status = form.status.value;
    // Lieferschein/Rechnung: Datum der Lieferung; sonst heute
    const tag = (["lieferschein", "rechnung"].includes(erg.dokumentart) && isoDatum(erg.datum)) || heute();
    const extra = { status, datum: tag, ...(status === "bestellt" ? { bestelltAm: heute() } : {}) };
    const notiz = [lieferant, `${dok.name}${erg.angebotsnummer ? " Nr. " + erg.angebotsnummer : ""}`].join(", ");
    // Vorhandene Einträge nur umstellen (z.B. bestellt → geliefert); fehlende Preise ergänzen
    for (const x of um) {
      const alt = store.get(x.p.m.id);
      if (!alt) continue;
      await store.speichern({
        ...alt, status,
        ...(status === "bestellt" && alt.status !== "bestellt" ? { bestelltAm: heute() } : {}),
        ...(zahl(alt.preis) == null && x.ek != null ? { preis: preisFeld(x.ek) } : {}),
        ...(zahl(alt.vk) == null && x.vk != null ? { vk: preisFeld(x.vk) } : {}),
        notiz: [alt.notiz, notiz].filter(Boolean).join(" · "),
      });
    }
    if (sammelUm) {
      const alt = store.get(sammel.id);
      if (alt) await store.speichern({ ...alt, status, ...(status === "bestellt" && alt.status !== "bestellt" ? { bestelltAm: heute() } : {}), notiz: [alt.notiz, notiz].filter(Boolean).join(" · ") });
    }
    if (r.length && form.modus.value === "sammel") {
      const ek = r2(r.reduce((s, x) => s + x.menge * (x.ek || 0), 0)), vk = r2(r.reduce((s, x) => s + x.menge * (x.vk || 0), 0));
      await store.speichern({
        typ: "material", baustelleId: b.id, art: "material", bezeichnung: `Material laut ${lieferant}`, menge: "1", einheit: "pauschal",
        preis: preisFeld(ek), vk: preisFeld(vk), notiz: `${notiz} (${r.length} Positionen)`, ...extra,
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
          preis: preisFeld(x.ek), vk: preisFeld(x.vk), notiz, ...extra,
        });
      }
    }
    await ab.speichern(ra, "passend zu " + notiz);
    dialog.close();
    await fertig?.();
    neuZeichnen();
  };
  dialog.onclose = null;
  info();
  dialog.showModal();
}

// =====================================================================
//  Vorschläge aus dem E-Mail-Eingang (vom Server schon ausgewertet)
// =====================================================================
export function vorschlagPruefen(b, v) {
  const fertig = () => store.loeschen(v.id);
  if (v.art === "plan") {
    if (!v.daten?.raeume?.length) return alert("In diesem Plan wurden keine Räume erkannt.");
    planVorschau(b, v.daten, { fertig });
  } else {
    if (!v.daten?.positionen?.length) return alert("In diesem Dokument wurden keine Positionen erkannt.");
    angebotVorschau(b, v.daten, { fertig });
  }
}

// Anhang (vom Server) öffnen – PDF/Bild im neuen Tab
export async function dateiOeffnen(d) {
  // Am Handy PDFs mit richtigem Namen speichern (die Handy-Browser laden sie ohnehin herunter);
  // sonst im neuen Tab anzeigen. Das Fenster muss sofort beim Tippen geöffnet werden.
  const anzeigbar = /^image\/(jpeg|png|webp|gif)/.test(d.mime || "") || /^text\/plain/.test(d.mime || "") || d.mime === "application/pdf";
  const speichern = !anzeigbar || (d.mime === "application/pdf" && matchMedia("(pointer: coarse)").matches);
  const fenster = speichern ? null : window.open("", "_blank");
  try {
    const res = await sync.roh("/api/datei/" + d.id, {}, 60000);
    if (!res.ok) throw new Error(res.status === 404 ? "Die Datei ist auf dem Server nicht (mehr) vorhanden." : "Fehler " + res.status);
    const url = URL.createObjectURL(await res.blob());
    if (fenster) fenster.location = url;
    else { const a = document.createElement("a"); a.href = url; a.download = d.name || "datei"; a.click(); }
    setTimeout(() => URL.revokeObjectURL(url), 5 * 60 * 1000);
  } catch (e) {
    fenster?.close();
    alert(e.message === "Failed to fetch" || e.name === "AbortError" ? "Die Datei liegt auf dem Server zu Hause – der ist gerade nicht erreichbar." : e.message);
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
