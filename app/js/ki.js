// KI-Assistent: Plan auslesen (Maße) und Lieferanten-Angebot einlesen (Material).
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
  const w = warten(pfad.endsWith("plan") ? "Plan wird ausgelesen …" : "Angebot wird eingelesen …");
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

function planVorschau(b, erg, { fertig } = {}) {
  const quelle = { beschriftet: ["im Plan", "gut"], berechnet: ["berechnet", "mittel"], geschaetzt: ["geschätzt", "unsicher"] };
  dialog.innerHTML = `
    <form method="dialog" class="dlg ki-vorschau">
      <h3>Aus dem Plan erkannt</h3>
      <p class="warnbox klein">Bitte prüfen: Die Werte liest die KI aus dem Plan. Fehler sind möglich – du kannst alles ändern.</p>
      ${erg.hinweise ? `<p class="hinweisbox klein">${esc(erg.hinweise)}</p>` : ""}
      <div class="ki-optionen">
        <label class="feld check"><input type="checkbox" name="boden" checked><span>Boden (m²)</span></label>
        <label class="feld check"><input type="checkbox" name="wand" checked><span>Wände (Umfang × Höhe)</span></label>
        <label class="feld check"><input type="checkbox" name="umfangAn" checked><span>Umfang (lfm, für Sockel/Silikon)</span></label>
        <label class="feld halb"><span>Raumhöhe, wenn nicht im Plan (m)</span><input name="hoeheStd" inputmode="decimal" value="2,50"></label>
      </div>
      <div class="ki-tabelle">
        <div class="ki-zeile ki-kopf"><span></span><span>Raum</span><span>Boden m²</span><span>Umfang m</span><span>Höhe m</span></div>
        ${erg.raeume.map((r, i) => `
          <div class="ki-zeile" data-i="${i}">
            <input type="checkbox" name="an" checked aria-label="übernehmen">
            <input name="name" value="${esc(r.name)}">
            <input name="flaeche" inputmode="decimal" value="${feldZahl(r.flaeche_m2 ?? (r.laenge_m && r.breite_m ? r.laenge_m * r.breite_m : null))}">
            <input name="umfang" inputmode="decimal" value="${feldZahl(r.umfang_m ?? (r.laenge_m && r.breite_m ? 2 * (r.laenge_m + r.breite_m) : null))}">
            <input name="hoehe" inputmode="decimal" value="${feldZahl(r.hoehe_m)}" placeholder="Std.">
            <small class="ki-quelle ${(quelle[r.quelle] || quelle.geschaetzt)[1]}">${(quelle[r.quelle] || quelle.geschaetzt)[0]}${r.hinweis ? " – " + esc(r.hinweis) : ""}</small>
          </div>`).join("")}
      </div>
      ${arbeitTeil}
      <p class="dlg-info" data-info></p>
      <div class="dlg-knoepfe"><span class="platz"></span>
        <button type="button" class="btn" data-abbrechen>Abbrechen</button>
        <button type="submit" class="btn primaer">Übernehmen</button>
      </div>
    </form>`;
  const form = $("form", dialog);
  const zeilen = () => [...form.querySelectorAll(".ki-zeile[data-i]")];
  const lesen = (z) => ({
    an: z.querySelector("[name=an]").checked,
    name: z.querySelector("[name=name]").value.trim() || "Raum",
    flaeche: zahl(z.querySelector("[name=flaeche]").value),
    umfang: zahl(z.querySelector("[name=umfang]").value),
    hoehe: zahl(z.querySelector("[name=hoehe]").value) ?? zahl(form.hoeheStd.value),
  });
  const info = () => {
    const r = zeilen().map(lesen).filter((x) => x.an);
    const boden = r.reduce((s, x) => s + (x.flaeche || 0), 0);
    const wand = r.reduce((s, x) => s + (x.umfang && x.hoehe ? x.umfang * x.hoehe : 0), 0);
    const um = r.reduce((s, x) => s + (x.umfang || 0), 0);
    $("[data-info]", form).textContent = `${r.length} Räume · Boden ${fmt(boden)} m² · Wände ${fmt(wand)} m² · Umfang ${fmt(um)} m`;
  };
  form.addEventListener("input", info);
  form.addEventListener("change", info);
  $("[data-abbrechen]", form).onclick = () => dialog.close();
  form.onsubmit = async (e) => {
    e.preventDefault();
    const notiz = "aus Plan (KI)";
    for (const z of zeilen()) {
      const x = lesen(z);
      if (!x.an) continue;
      const basis = { typ: "mass", baustelleId: b.id, bereich: x.name, anzahl: "1", notiz };
      if (form.boden.checked && x.flaeche) await store.speichern({ ...basis, bezeichnung: "Boden", flaeche: feldZahl(x.flaeche) });
      if (form.wand.checked && x.umfang && x.hoehe) await store.speichern({ ...basis, bezeichnung: "Wände", laenge: feldZahl(x.umfang), hoehe: feldZahl(x.hoehe) });
      if (form.umfangAn.checked && x.umfang) await store.speichern({ ...basis, bezeichnung: "Umfang (Sockel/Silikon)", laenge: feldZahl(x.umfang) });
    }
    dialog.close();
    await fertig?.();
    neuZeichnen();
  };
  dialog.onclose = null;
  info();
  dialog.showModal();
}

// =====================================================================
//  Lieferanten-Angebot einlesen → Material
// =====================================================================
export async function angebotEinlesen(b) {
  if (!(await bereitOderErklaeren())) return;
  const datei = await dateiWaehlen("application/pdf,image/*");
  if (!datei) return;
  // Die Arbeiten aus der Preisliste mitschicken, damit die KI die passende Arbeit vorschlagen kann
  const erg = await auswerten("/api/ki/angebot", datei, { arbeiten: preisArbeiten().map((a) => ({ name: a.name, einheit: a.einheit || "", kategorie: a.kategorie || "" })) });
  if (!erg) return;
  if (!erg.positionen?.length) { alert("Im Dokument wurden keine Positionen erkannt." + (erg.hinweise ? "\n\n" + erg.hinweise : "")); return; }
  angebotVorschau(b, erg);
}

const preisArbeiten = () => preise.artikel().filter((a) => preise.artikelArt(a) === "arbeit");

function treffer(p) {
  const alle = store.liste("artikel");
  const nr = String(p.artikelnummer || "").replace(/\s/g, "");
  return (nr && alle.find((a) => String(a.artnr || "").replace(/\s/g, "") === nr)) ||
    alle.find((a) => a.name.trim().toLowerCase() === p.bezeichnung.trim().toLowerCase()) || null;
}

function angebotVorschau(b, erg, { fertig } = {}) {
  const lieferant = erg.lieferant || "Lieferant";
  const aufschlagStd = zahl(store.getMeta("aufschlag", "20")) ?? 20;
  const pos = erg.positionen.map((p) => {
    const ek = p.einzelpreis_netto ?? (p.gesamt_netto != null && p.menge ? p.gesamt_netto / p.menge : null);
    const a = treffer(p);
    return { ...p, ek, artikel: a, vkHand: false };
  });
  const summeDok = erg.summe_netto;

  // Passende Arbeit (von der KI aus deiner Preisliste ausgesucht). Was schon auf der Baustelle steht, nicht vorab anhaken.
  const arbeitListe = preisArbeiten();
  const nachName = (n) => arbeitListe.find((a) => a.name.trim().toLowerCase() === String(n || "").trim().toLowerCase());
  const schon = new Map();
  for (const m of store.von("material", b.id)) if (m.artikelId) schon.set(m.artikelId, (schon.get(m.artikelId) || 0) + (zahl(m.menge) || 0));
  const arbeit = [];
  for (const v of erg.arbeiten || []) {
    const a = nachName(v.name);
    if (a && !arbeit.some((x) => x.artikel.id === a.id)) arbeit.push({ artikel: a, menge: v.menge, grund: v.grund || "" });
  }
  const arbeitOptionen = (id) => `<option value="">– Arbeit wählen –</option>` +
    arbeitListe.map((a) => `<option value="${a.id}" ${a.id === id ? "selected" : ""}>${esc(a.name)}${a.einheit ? ` (${esc(a.einheit)})` : ""}</option>`).join("");
  const arbeitZeile = (x = {}) => {
    const a = x.artikel, da = a ? schon.get(a.id) : null;
    const notiz = [x.grund, a && !(x.menge > 0) && "Menge bitte eintragen",
      da != null && `schon eingetragen: ${fmt(da)} ${a.einheit || ""}`.trim()].filter(Boolean).join(" · ");
    return `
          <div class="ki-zeile" data-arbeit>
            <input type="checkbox" name="aan" ${da == null && (x.menge > 0 || !a) ? "checked" : ""} aria-label="übernehmen">
            <select name="aid" aria-label="Arbeit">${arbeitOptionen(a?.id)}</select>
            <input name="amenge" inputmode="decimal" value="${feldZahl(x.menge, 3)}" placeholder="Menge" title="Menge">
            <span class="ki-einheit" data-einheit>${esc(a?.einheit || "")}</span>
            <input name="avk" inputmode="decimal" value="${preisFeld(zahl(a?.vk))}" placeholder="Kunde" title="Kundenpreis € je Einheit">
            ${notiz ? `<small class="ki-quelle ${da != null || (a && !(x.menge > 0)) ? "unsicher" : ""}">${esc(notiz)}</small>` : ""}
          </div>`;
  };
  const arbeitTeil = arbeitListe.length ? `
      <div class="ki-arbeit">
        <h4>🛠 Arbeit dazu <small class="leise">aus deiner Preisliste</small></h4>
        <p class="leise klein" ${arbeit.length ? "" : "hidden"} data-arbeit-tipp>Menge wie im Angebot (also mit Verschnitt) – bei Bedarf anpassen. Abhaken, was mit ins Angebot soll.</p>
        <p class="leise klein" data-arbeit-leer ${arbeit.length ? "hidden" : ""}>Keine passende Arbeit erkannt – bei Bedarf hier hinzufügen.</p>
        <div class="ki-tabelle arbeit" ${arbeit.length ? "" : "hidden"}>
          <div class="ki-zeile ki-kopf"><span></span><span>Arbeit</span><span>Menge</span><span>Einh.</span><span>Kunde €</span></div>
          ${arbeit.map(arbeitZeile).join("")}
        </div>
        <button type="button" class="btn klein" data-arbeit-neu>＋ Arbeit hinzufügen</button>
      </div>` : `
      <p class="leise klein ki-arbeit">Tipp: Lege in der Preisliste deine Arbeiten an (z.B. „Verlegen Bodenfliesen“, Art = Arbeit). Dann schlägt die App hier gleich die passende Arbeit mit derselben Menge vor.</p>`;

  dialog.innerHTML = `
    <form method="dialog" class="dlg ki-vorschau">
      <h3>Angebot von ${esc(lieferant)}</h3>
      <p class="leise klein">${esc([erg.angebotsnummer && "Nr. " + erg.angebotsnummer, erg.datum, summeDok != null && "Summe netto laut Dokument " + euro(summeDok)].filter(Boolean).join(" · "))}</p>
      <p class="warnbox klein">Bitte prüfen: Die Positionen liest die KI aus dem Dokument. Einkauf = dein Nettopreis, Kunde = Preis aus deiner Preisliste oder Einkauf + Aufschlag.</p>
      ${erg.hinweise ? `<p class="hinweisbox klein">${esc(erg.hinweise)}</p>` : ""}
      <div class="ki-optionen">
        <label class="feld check"><input type="radio" name="modus" value="einzeln" checked><span>Einzelne Positionen übernehmen</span></label>
        <label class="feld check"><input type="radio" name="modus" value="sammel"><span>Als eine Position „Material laut ${esc(lieferant)}“</span></label>
        <label class="feld halb"><span>Aufschlag % (ohne Preislisten-Treffer)</span><input name="aufschlag" inputmode="decimal" value="${feldZahl(aufschlagStd)}"></label>
        <label class="feld halb"><span>Status</span><select name="status">${Object.entries(preise.MSTATUS).map(([k, l]) => `<option value="${k}" ${k === "zu_bestellen" ? "selected" : ""}>${l}</option>`).join("")}</select></label>
        <label class="feld check" data-nur-einzeln><input type="checkbox" name="inListe"><span>Neue Artikel in die Preisliste aufnehmen</span></label>
      </div>
      <div class="ki-tabelle angebot">
        <div class="ki-zeile ki-kopf"><span></span><span>Material</span><span>Menge</span><span>Einh.</span><span>Einkauf €</span><span>Kunde €</span></div>
        ${pos.map((p, i) => `
          <div class="ki-zeile" data-i="${i}">
            <input type="checkbox" name="an" checked aria-label="übernehmen">
            <input name="name" value="${esc(p.artikel ? p.artikel.name : p.bezeichnung)}">
            <input name="menge" inputmode="decimal" value="${feldZahl(p.menge, 3)}" placeholder="Menge" title="Menge">
            <input name="einheit" value="${esc(p.einheit || "Stk")}" placeholder="Einh." title="Einheit">
            <input name="ek" inputmode="decimal" value="${preisFeld(p.ek)}" placeholder="Einkauf" title="Einkauf € je Einheit">
            <input name="vk" inputmode="decimal" value="" placeholder="Kunde" title="Kundenpreis € je Einheit">
            <small class="ki-quelle ${p.artikel ? "gut" : ""}">${p.artikel ? "aus deiner Preisliste" : ""}${p.artikelnummer ? `${p.artikel ? " · " : ""}Nr. ${esc(p.artikelnummer)}` : ""}${p.rabatt_prozent ? ` · −${fmt(p.rabatt_prozent)} %` : ""}</small>
          </div>`).join("")}
      </div>
      ${arbeitTeil}
      <p class="dlg-info" data-info></p>
      <div class="dlg-knoepfe"><span class="platz"></span>
        <button type="button" class="btn" data-abbrechen>Abbrechen</button>
        <button type="submit" class="btn primaer">Übernehmen</button>
      </div>
    </form>`;
  const form = $("form", dialog);
  const zeilen = () => [...form.querySelectorAll(".ki-zeile[data-i]")];
  // Kundenpreis vorschlagen: Preisliste, sonst Einkauf + Aufschlag (solange nicht von Hand geändert)
  const vkVorschlag = (z) => {
    const p = pos[z.dataset.i];
    if (p.vkHand) return;
    const ek = zahl(z.querySelector("[name=ek]").value);
    const vk = p.artikel && zahl(p.artikel.vk) != null ? zahl(p.artikel.vk) : ek != null ? r2(ek * (1 + (zahl(form.aufschlag.value) || 0) / 100)) : null;
    z.querySelector("[name=vk]").value = preisFeld(vk);
  };
  const lesen = (z) => ({
    p: pos[z.dataset.i],
    an: z.querySelector("[name=an]").checked,
    name: z.querySelector("[name=name]").value.trim(),
    menge: zahl(z.querySelector("[name=menge]").value) || 0,
    einheit: z.querySelector("[name=einheit]").value.trim() || "Stk",
    ek: zahl(z.querySelector("[name=ek]").value),
    vk: zahl(z.querySelector("[name=vk]").value),
  });
  const arbeitZeilen = () => [...form.querySelectorAll(".ki-zeile[data-arbeit]")];
  const arbeitLesen = (z) => ({
    z,
    an: z.querySelector("[name=aan]").checked,
    artikel: store.get(z.querySelector("[name=aid]").value) || null,
    menge: zahl(z.querySelector("[name=amenge]").value),
    vk: zahl(z.querySelector("[name=avk]").value),
  });
  const info = () => {
    const r = zeilen().map(lesen).filter((x) => x.an);
    const ek = r.reduce((s, x) => s + x.menge * (x.ek || 0), 0), vk = r.reduce((s, x) => s + x.menge * (x.vk || 0), 0);
    const ra = arbeitZeilen().map(arbeitLesen).filter((x) => x.an && x.artikel);
    const av = ra.reduce((s, x) => s + (x.menge || 0) * (x.vk || 0), 0);
    $("[data-info]", form).textContent = `${r.length} Positionen · Einkauf ${euro(ek)} · Kunde ${euro(vk)}` +
      (ra.length ? ` · dazu Arbeit ${euro(av)}` : "");
    form.querySelector("[data-nur-einzeln]").hidden = form.modus.value !== "einzeln";
  };
  form.addEventListener("input", (e) => {
    const z = e.target.closest(".ki-zeile[data-i]");
    if (z && e.target.name === "vk") pos[z.dataset.i].vkHand = e.target.value !== "";
    if (z && e.target.name === "ek") vkVorschlag(z);
    if (e.target.name === "aufschlag") zeilen().forEach(vkVorschlag);
    info();
  });
  form.addEventListener("change", (e) => {
    // Andere Arbeit gewählt → Einheit und Kundenpreis aus der Preisliste
    if (e.target.name === "aid") {
      const z = e.target.closest(".ki-zeile"), a = store.get(e.target.value);
      $("[data-einheit]", z).textContent = a?.einheit || "";
      z.querySelector("[name=avk]").value = preisFeld(zahl(a?.vk));
      if (a) z.querySelector("[name=aan]").checked = true;
    }
    info();
  });
  const neuKnopf = form.querySelector("[data-arbeit-neu]");
  if (neuKnopf) neuKnopf.onclick = () => {
    const tab = form.querySelector(".ki-tabelle.arbeit");
    tab.hidden = false;
    form.querySelector("[data-arbeit-leer]").hidden = true;
    form.querySelector("[data-arbeit-tipp]").hidden = false;
    tab.insertAdjacentHTML("beforeend", arbeitZeile());
    tab.lastElementChild.querySelector("[name=aid]").focus();
  };
  zeilen().forEach(vkVorschlag);
  $("[data-abbrechen]", form).onclick = () => dialog.close();
  let laeuft = false;
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (laeuft) return;
    const r = zeilen().map(lesen).filter((x) => x.an && x.name);
    const ra = arbeitZeilen().map(arbeitLesen).filter((x) => x.an && x.artikel);
    const ohneMenge = ra.find((x) => !(x.menge > 0));
    if (ohneMenge) {
      alert(`Bei „${ohneMenge.artikel.name}“ fehlt die Menge. Bitte eintragen oder den Haken wegnehmen.`);
      ohneMenge.z.querySelector("[name=amenge]").focus();
      return;
    }
    if (!r.length && !ra.length) return;
    laeuft = true;
    const status = form.status.value;
    const extra = { status, datum: heute(), ...(status === "bestellt" ? { bestelltAm: heute() } : {}) };
    const notiz = [lieferant, erg.angebotsnummer && "Angebot Nr. " + erg.angebotsnummer].filter(Boolean).join(", ");
    if (r.length && form.modus.value === "sammel") {
      const ek = r2(r.reduce((s, x) => s + x.menge * (x.ek || 0), 0)), vk = r2(r.reduce((s, x) => s + x.menge * (x.vk || 0), 0));
      await store.speichern({
        typ: "material", baustelleId: b.id, art: "material", bezeichnung: `Material laut ${lieferant}`, menge: "1", einheit: "pauschal",
        preis: preisFeld(ek), vk: preisFeld(vk), notiz: `${notiz} (${r.length} Positionen)`, ...extra,
      });
    } else {
      for (const x of r) {
        let artikelId = x.p.artikel?.id || "";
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
    // Arbeit muss nicht bestellt werden → gleich „vorhanden“
    for (const x of ra) {
      await store.speichern({
        typ: "material", baustelleId: b.id, art: "arbeit", artikelId: x.artikel.id, bezeichnung: x.artikel.name,
        menge: feldZahl(x.menge, 3), einheit: x.artikel.einheit || "Stk", preis: x.artikel.ek || "", vk: preisFeld(x.vk),
        status: "vorhanden", datum: heute(), notiz: "passend zu " + notiz,
      });
    }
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
    if (!v.daten?.positionen?.length) return alert("In diesem Angebot wurden keine Positionen erkannt.");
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
