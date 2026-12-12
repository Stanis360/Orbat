// Diktieren: gesprochene Notizen → Stunden, Material, Maße, Notiz (über den KI-Assistenten auf dem Server)
import * as store from "./store.js";
import * as sync from "./sync.js";
import * as preise from "./preise.js";
import * as ki from "./ki.js";
import { $, esc, zahl, fmt, heute, dialog } from "./ui.js";

const ENTWURF = "diktatEntwurf";
const lesen = (k) => { try { return localStorage.getItem(k) || ""; } catch { return ""; } };
const merken = (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch {} };
const feldZahl = (n, st = 2) => (n == null || !isFinite(n) ? "" : Number(n).toLocaleString("de-DE", { maximumFractionDigits: st, useGrouping: false }));

export function diktieren(vorgabeId = "") {
  const Erkennung = window.SpeechRecognition || window.webkitSpeechRecognition;
  const b = vorgabeId ? store.get(vorgabeId) : null;
  dialog.innerHTML = `
    <form method="dialog" class="dlg diktat">
      <h3>🎤 Diktieren${b ? ` – ${esc(b.name)}` : ""}</h3>
      <p class="leise klein">Einfach erzählen, was war: Stunden, verbrauchtes Material, was noch fehlt, Maße, Absprachen.
        z.B. „Heute bei Huber 7 Stunden, Wand abgedichtet, 3 Sack Kleber verbraucht, 2 Silikon grau bestellen, Bad 3,20 auf 2,50“.</p>
      ${Erkennung ? `<button type="button" class="btn mikro" data-mikro>🎤 Aufnahme starten</button>` : ""}
      <textarea name="text" rows="7" placeholder="${Erkennung ? "Hier erscheint der Text – oder selbst tippen / das Mikrofon der Tastatur benutzen" : "Tippen oder das Mikrofon der Handy-Tastatur benutzen"}">${esc(lesen(ENTWURF))}</textarea>
      <p class="dlg-info" data-info></p>
      <div class="dlg-knoepfe">
        <button type="button" class="btn" data-leeren>Leeren</button><span class="platz"></span>
        <button type="button" class="btn" data-abbrechen>Abbrechen</button>
        <button type="submit" class="btn primaer">Auswerten</button>
      </div>
    </form>`;
  const form = $("form", dialog);
  const info = $("[data-info]", form);
  form.text.addEventListener("input", () => merken(ENTWURF, form.text.value));
  $("[data-leeren]", form).onclick = () => { form.text.value = ""; merken(ENTWURF, ""); };

  // Spracherkennung des Browsers (falls vorhanden)
  let rec = null, aktiv = false, basis = "";
  const knopf = $("[data-mikro]", form);
  const stopp = () => { aktiv = false; try { rec?.stop(); } catch {} if (knopf) { knopf.textContent = "🎤 Aufnahme starten"; knopf.classList.remove("an"); } };
  if (knopf) {
    knopf.onclick = () => {
      if (aktiv) return stopp();
      rec = new Erkennung();
      rec.lang = "de-DE";
      rec.continuous = true;
      rec.interimResults = true;
      basis = form.text.value ? form.text.value.replace(/\s*$/, " ") : "";
      rec.onresult = (e) => {
        let fertig = "", zwischen = "";
        for (let i = e.resultIndex; i < e.results.length; i++) (e.results[i].isFinal ? (fertig += e.results[i][0].transcript) : (zwischen += e.results[i][0].transcript));
        if (fertig) { basis += fertig.trim() + " "; merken(ENTWURF, basis); }
        form.text.value = basis + zwischen;
      };
      rec.onerror = (e) => { if (e.error === "not-allowed") info.textContent = "⚠ Mikrofon nicht erlaubt – bitte in den Browser-Einstellungen freigeben oder das Mikrofon der Tastatur benutzen."; };
      rec.onend = () => { if (aktiv) { try { rec.start(); } catch { stopp(); } } }; // nach Sprechpausen weiter zuhören
      aktiv = true;
      rec.start();
      knopf.textContent = "⏹ Aufnahme beenden";
      knopf.classList.add("an");
    };
  }
  $("[data-abbrechen]", form).onclick = () => { stopp(); dialog.close(); };
  dialog.onclose = () => stopp();
  form.onsubmit = async (e) => {
    e.preventDefault();
    stopp();
    const text = form.text.value.trim();
    if (!text) { info.textContent = "Bitte zuerst etwas diktieren oder tippen."; return; }
    const st = await ki.status();
    if (!st) { info.textContent = "⚠ Der Server zu Hause ist nicht erreichbar. Der Text bleibt gespeichert – später nochmal „Auswerten“."; return; }
    if (!st.paket || !st.schluessel) { info.textContent = "⚠ Der KI-Assistent ist noch nicht eingerichtet (Mehr → KI-Assistent)."; return; }
    const sende = form.querySelector("button[type=submit]");
    sende.disabled = true; sende.textContent = "Wertet aus …";
    info.textContent = "Das dauert meist 10–30 Sekunden.";
    try {
      const baustellen = store.liste("baustelle").filter((x) => x.status !== "fertig" || x.id === vorgabeId);
      const res = await sync.roh("/api/ki/diktat", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text, heute: new Date().toLocaleDateString("sv-SE") + " (" + new Date().toLocaleDateString("de-DE", { weekday: "long" }) + ")", baustelleId: vorgabeId,
          baustellen: baustellen.map((x) => ({ id: x.id, name: x.name, kunde: x.kunde, adresse: x.adresse })),
          artikel: store.liste("artikel").map((a) => ({ name: a.name, einheit: a.einheit })),
          saetze: preise.saetze().map((x) => x.name),
          personen: [...new Set([store.getMeta("name", ""), ...store.liste("stunden").map((x) => x.person)].filter(Boolean))],
        }),
      }, 3 * 60 * 1000);
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.fehler || "Fehler " + res.status);
      vorschau(j, vorgabeId, text);
    } catch (err) {
      info.textContent = "⚠ " + (err.message === "Failed to fetch" || err.name === "AbortError" ? "Der Server zu Hause ist nicht erreichbar. Der Text bleibt gespeichert." : err.message);
      sende.disabled = false; sende.textContent = "Auswerten";
    }
  };
  dialog.showModal();
}

function vorschau(erg, vorgabeId, text) {
  const baustellen = store.liste("baustelle").filter((x) => x.status !== "fertig" || x.id === vorgabeId || x.id === erg.baustelle_id)
    .sort((a, c) => a.name.localeCompare(c.name, "de"));
  const bid = (erg.baustelle_id && store.get(erg.baustelle_id) ? erg.baustelle_id : vorgabeId) || "";
  const saetze = preise.saetze();
  const satzOpt = (name) => `<option value="">– ohne –</option>` + saetze.map((x) => `<option value="${x.id}" ${x.name === name ? "selected" : ""}>${esc(x.name)}</option>`).join("");
  const artikelNach = new Map(store.liste("artikel").map((a) => [a.name, a]));
  const leer = !erg.stunden.length && !erg.material.length && !erg.masse.length && !erg.notiz;
  dialog.innerHTML = `
    <form method="dialog" class="dlg ki-vorschau diktat-vorschau">
      <h3>Aus dem Diktat</h3>
      ${erg.unklar ? `<p class="hinweisbox klein">${esc(erg.unklar)}</p>` : ""}
      ${leer ? `<p class="warnbox klein">Im Diktat wurde nichts zum Eintragen gefunden.</p>` : ""}
      <label class="feld"><span>Baustelle</span><select name="baustelle"><option value="">– bitte wählen –</option>
        ${baustellen.map((x) => `<option value="${x.id}" ${x.id === bid ? "selected" : ""}>${esc(x.name)}${x.kunde && x.kunde !== x.name ? " – " + esc(x.kunde) : ""}</option>`).join("")}</select></label>
      ${erg.stunden.length ? `<h4>⏱ Stunden</h4>${erg.stunden.map((s, i) => `
        <div class="d-zeile" data-art="stunden" data-i="${i}">
          <input type="checkbox" name="an" checked>
          <input type="date" name="datum" value="${esc(s.datum)}">
          <input name="person" value="${esc(s.person || store.getMeta("name", ""))}" placeholder="Wer">
          <span class="einh"><input name="stunden" inputmode="decimal" value="${feldZahl(s.stunden)}" placeholder="Std."> h</span>
          <select name="satz">${satzOpt(s.satz)}</select>
          <input name="taetigkeit" class="breit" value="${esc(s.taetigkeit || "")}" placeholder="Tätigkeit">
        </div>`).join("")}` : ""}
      ${erg.material.length ? `<h4>📦 Material</h4>${erg.material.map((m, i) => `
        <div class="d-zeile" data-art="material" data-i="${i}">
          <input type="checkbox" name="an" checked>
          <input name="bezeichnung" class="breit" value="${esc(m.artikel && artikelNach.has(m.artikel) ? m.artikel : m.bezeichnung)}">
          <input name="menge" inputmode="decimal" value="${feldZahl(m.menge, 3)}">
          <input name="einheit" value="${esc(m.einheit)}">
          <select name="status">${Object.entries(preise.MSTATUS).map(([k, l]) => `<option value="${k}" ${k === m.status ? "selected" : ""}>${l}</option>`).join("")}</select>
          ${m.artikel && artikelNach.has(m.artikel) ? `<small class="ki-quelle gut">aus deiner Preisliste</small>` : ""}
        </div>`).join("")}` : ""}
      ${erg.masse.length ? `<h4>📐 Maße</h4>${erg.masse.map((m, i) => `
        <div class="d-zeile" data-art="masse" data-i="${i}">
          <input type="checkbox" name="an" checked>
          <input name="bereich" value="${esc(m.bereich || "")}" placeholder="Raum">
          <input name="bezeichnung" value="${esc(m.bezeichnung)}" placeholder="Was">
          <span class="einh">L <input name="laenge" inputmode="decimal" value="${feldZahl(m.laenge, 3)}" placeholder="m"></span>
          <span class="einh">B <input name="breite" inputmode="decimal" value="${feldZahl(m.breite, 3)}" placeholder="m"></span>
          <span class="einh">H <input name="hoehe" inputmode="decimal" value="${feldZahl(m.hoehe, 3)}" placeholder="m"></span>
          <span class="einh">oder <input name="flaeche" inputmode="decimal" value="${feldZahl(m.flaeche)}" placeholder="m²"> m²</span>
        </div>`).join("")}` : ""}
      ${erg.notiz ? `<h4>📝 Notiz</h4><label class="feld check"><input type="checkbox" name="notizAn" checked><span>Zur Baustelle dazuschreiben</span></label>
        <textarea name="notiz" rows="3">${esc(erg.notiz)}</textarea>` : ""}
      <div class="dlg-knoepfe">
        <button type="button" class="btn" data-zurueck>‹ Text ändern</button><span class="platz"></span>
        <button type="button" class="btn" data-abbrechen>Abbrechen</button>
        <button type="submit" class="btn primaer" ${leer ? "disabled" : ""}>Übernehmen</button>
      </div>
    </form>`;
  const form = $("form", dialog);
  $("[data-abbrechen]", form).onclick = () => dialog.close();
  $("[data-zurueck]", form).onclick = () => { merken(ENTWURF, text); diktieren(vorgabeId); };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const baustelleId = form.baustelle.value;
    if (!baustelleId) { alert("Bitte die Baustelle auswählen."); return; }
    const wert = (z, n) => z.querySelector(`[name=${n}]`)?.value.trim() ?? "";
    for (const z of form.querySelectorAll(".d-zeile")) {
      if (!z.querySelector("[name=an]").checked) continue;
      if (z.dataset.art === "stunden") {
        const satz = store.get(wert(z, "satz"));
        await store.speichern({
          typ: "stunden", baustelleId, datum: wert(z, "datum") || heute(), person: wert(z, "person"),
          stunden: String(zahl(wert(z, "stunden")) ?? ""), taetigkeit: wert(z, "taetigkeit"),
          von: erg.stunden[z.dataset.i].von || "", bis: erg.stunden[z.dataset.i].bis || "",
          satzId: satz?.id || "", satz: satz?.name || "", stundenpreis: satz?.preis || "",
        });
      } else if (z.dataset.art === "material") {
        const name = wert(z, "bezeichnung");
        const a = store.liste("artikel", (x) => x.name.toLowerCase() === name.toLowerCase())[0];
        const status = wert(z, "status");
        await store.speichern({
          typ: "material", baustelleId, bezeichnung: name, menge: wert(z, "menge"), einheit: wert(z, "einheit") || a?.einheit || "Stk",
          artikelId: a?.id || "", preis: a?.ek || "", vk: a?.vk || "", art: a ? preise.artikelArt(a) : "material",
          status, datum: heute(), notiz: "aus Diktat",
        });
      } else if (z.dataset.art === "masse") {
        await store.speichern({
          typ: "mass", baustelleId, bereich: wert(z, "bereich"), bezeichnung: wert(z, "bezeichnung"), anzahl: "1",
          laenge: wert(z, "laenge"), breite: wert(z, "breite"), hoehe: wert(z, "hoehe"), flaeche: wert(z, "flaeche"), notiz: "aus Diktat",
        });
      }
    }
    if (form.notizAn?.checked && form.notiz.value.trim()) {
      const b = store.get(baustelleId);
      await store.speichern({ ...b, notiz: [b.notiz, `📝 ${new Date().toLocaleDateString("de-DE")}: ${form.notiz.value.trim()}`].filter(Boolean).join("\n") });
    }
    merken(ENTWURF, "");
    dialog.close();
    if (location.hash === `#/b/${baustelleId}`) window.dispatchEvent(new HashChangeEvent("hashchange"));
    else location.hash = `#/b/${baustelleId}`;
  };
  dialog.onclose = null;
  dialog.showModal();
}
