import { ic } from "./icons.js";
// Diktieren: gesprochene Notizen → neue Baustelle/Kundendaten, Steckbrief, Stunden, Material & Arbeiten, Maße, Notiz
// (über den KI-Assistenten auf dem Server). Nichts wird gespeichert, bevor die Vorschau bestätigt ist.
import * as store from "./store.js";
import * as sync from "./sync.js";
import * as preise from "./preise.js";
import * as ki from "./ki.js";
import { $, esc, zahl, fmt, euro, heute, datum, dialog } from "./ui.js";

const ENTWURF = "diktatEntwurf";
const lesen = (k) => { try { return localStorage.getItem(k) || ""; } catch { return ""; } };
const merken = (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch {} };
const BSTATUS = { geplant: "Geplant", laufend: "Läuft", pausiert: "Pausiert", fertig: "Fertig" };
const BFELDER = [["name", "Bezeichnung"], ["kunde", "Kunde"], ["telefon", "Telefon", "tel"], ["email", "E-Mail", "email"], ["adresse", "Adresse"],
  ["status", "Status"], ["beginn", "Beginn", "date"], ["ende", "Fertig bis", "date"]];
const SFELDER = [["fugenfarbe", "Fugenfarbe"], ["silikonfarbe", "Silikonfarbe"], ["reste", "Reste beim Kunden"], ["notiz", "Für später"]];
const feldZahl = (n, st = 2) => (n == null || !isFinite(n) ? "" : Number(n).toLocaleString("de-DE", { maximumFractionDigits: st, useGrouping: false }));

export function diktieren(vorgabeId = "", { sofort = false } = {}) {
  const Erkennung = window.SpeechRecognition || window.webkitSpeechRecognition;
  const b = vorgabeId ? store.get(vorgabeId) : null;
  dialog.innerHTML = `
    <form method="dialog" class="dlg diktat">
      <h3>Diktieren${b ? ` – ${esc(b.name)}` : ""}</h3>
      <p class="leise klein">Einfach erzählen – alles in einem Rutsch oder Stück für Stück. Vor dem Speichern siehst du alles zum Prüfen.</p>
      <details class="d-beispiele klein"><summary>Was kann ich sagen?</summary><ul>
        <li><b>Neue Baustelle:</b> „Neue Baustelle Bad Huber, Kundin Maria Huber, Weidachstraße 7 in Gais, Telefon 0474 123456, wir fangen am Montag an.“</li>
        <li><b>Stunden, Material, Maße:</b> „Heute bei Huber von 7 bis halb drei, Wand abgedichtet, 3 Sack Kleber verbraucht, 2 Silikon grau bestellen, Bad 3,20 auf 2,50.“</li>
        <li><b>Arbeiten fürs Angebot:</b> „Boden verlegen 25 Quadratmeter, Sockel 18 Meter, Dusche abdichten.“</li>
        <li><b>Steckbrief:</b> „Fuge Mapei 113 zementgrau, Silikon grau, 2 Pakete Fliesen bleiben im Keller. Fliesen Charge L2611.“</li>
        <li><b>Kundendaten &amp; Status:</b> „Neue Nummer von Huber 347 1234567. Baustelle ist fertig.“</li>
      </ul></details>
      ${Erkennung ? `<button type="button" class="btn mikro" data-mikro>${ic("mic")} Aufnahme starten</button>` : ""}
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
  const stopp = () => { aktiv = false; try { rec?.stop(); } catch {} if (knopf) { knopf.innerHTML = ic("mic") + " Aufnahme starten"; knopf.classList.remove("an"); } };
  if (knopf) {
    knopf.onclick = () => {
      if (aktiv) return stopp();
      info.textContent = "";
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
      rec.onerror = (e) => {
        if (e.error === "no-speech" || e.error === "aborted") return; // nur Pause – weiter zuhören
        stopp(); // sonst nicht endlos neu starten
        info.textContent = ({
          "not-allowed": "Mikrofon nicht erlaubt – bitte in den Browser-Einstellungen freigeben oder das Mikrofon der Tastatur benutzen.",
          "service-not-allowed": "Mikrofon nicht erlaubt – bitte in den Browser-Einstellungen freigeben oder das Mikrofon der Tastatur benutzen.",
          "network": "Die Spracherkennung braucht Internet. Du kannst auch tippen oder das Mikrofon der Handy-Tastatur benutzen.",
          "audio-capture": "Kein Mikrofon gefunden. Du kannst auch tippen oder das Mikrofon der Handy-Tastatur benutzen.",
        }[e.error] || "Die Spracherkennung hat aufgehört (" + e.error + "). Nochmal auf „Aufnahme starten“ tippen oder tippen.");
      };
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
    if (!st) { info.textContent = "Der Server zu Hause ist nicht erreichbar. Der Text bleibt gespeichert – später nochmal „Auswerten“."; return; }
    if (!st.paket || !st.schluessel) { info.textContent = "Der KI-Assistent ist noch nicht eingerichtet (Mehr → KI-Assistent)."; return; }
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
          artikel: store.liste("artikel").map((a) => ({ name: a.name, einheit: a.einheit, art: preise.artikelArt(a) })),
          saetze: preise.saetze().map((x) => x.name),
          personen: [...new Set([store.getMeta("name", ""), ...store.liste("stunden").map((x) => x.person)].filter(Boolean))],
        }),
      }, 3 * 60 * 1000);
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.fehler || "Fehler " + res.status);
      vorschau(j, vorgabeId, text);
    } catch (err) {
      info.textContent = (err.message === "Failed to fetch" || err.name === "AbortError" ? "Der Server zu Hause ist nicht erreichbar. Der Text bleibt gespeichert." : err.message);
      sende.disabled = false; sende.textContent = "Auswerten";
    }
  };
  dialog.showModal();
  if (sofort) knopf ? knopf.click() : form.text.focus();
}

function vorschau(erg, vorgabeId, text) {
  const bst = erg.baustelle || {};
  const sb = erg.steckbrief || {};
  erg.stunden ||= []; erg.material ||= []; erg.masse ||= [];
  const baustellen = store.liste("baustelle").filter((x) => x.status !== "fertig" || x.id === vorgabeId || x.id === erg.baustelle_id)
    .sort((a, c) => a.name.localeCompare(c.name, "de"));
  const bid = bst.neu ? "__neu" : (erg.baustelle_id && store.get(erg.baustelle_id) ? erg.baustelle_id : vorgabeId) || "";
  const neuName = bst.name || (bst.kunde ? "Baustelle " + bst.kunde : "");
  const saetze = preise.saetze();
  const satzOpt = (name) => `<option value="">– ohne –</option>` + saetze.map((x) => `<option value="${x.id}" ${x.name === name ? "selected" : ""}>${esc(x.name)}</option>`).join("");
  const artikelNach = new Map(store.liste("artikel").map((a) => [a.name, a]));
  const hatBst = BFELDER.some(([k]) => bst[k]);
  const hatSb = SFELDER.some(([k]) => sb[k]);
  const leer = !erg.stunden.length && !erg.material.length && !erg.masse.length && !erg.notiz && !hatBst && !hatSb && !bst.neu;
  const anzahlArbeit = erg.material.filter((m) => m.art === "arbeit").length;
  dialog.innerHTML = `
    <form method="dialog" class="dlg ki-vorschau diktat-vorschau">
      <h3>Aus dem Diktat</h3>
      ${erg.unklar ? `<p class="hinweisbox klein">${esc(erg.unklar)}</p>` : ""}
      ${leer ? `<p class="warnbox klein">Im Diktat wurde nichts zum Eintragen gefunden.</p>` : ""}
      <label class="feld"><span>Baustelle</span><select name="baustelle"><option value="">– bitte wählen –</option>
        <option value="__neu" ${bid === "__neu" ? "selected" : ""}>＋ Neue Baustelle${neuName ? ": " + esc(neuName) : " anlegen"}</option>
        ${baustellen.map((x) => `<option value="${x.id}" ${x.id === bid ? "selected" : ""}>${esc(x.name)}${x.kunde && x.kunde !== x.name ? " – " + esc(x.kunde) : ""}</option>`).join("")}</select></label>
      <div data-bst></div>
      ${hatSb ? `<h4>Steckbrief</h4>${SFELDER.filter(([k]) => sb[k]).map(([k, l]) => `
        <div class="d-zeile d-feld" data-sb="${k}">
          <input type="checkbox" name="an" checked><span class="d-label">${l}</span>
          <input name="wert" class="breit" value="${esc(sb[k])}"><small class="leise" data-bisher></small>
        </div>`).join("")}` : ""}
      ${erg.stunden.length ? `<h4>Stunden</h4>${erg.stunden.map((s, i) => `
        <div class="d-zeile" data-art="stunden" data-i="${i}">
          <input type="checkbox" name="an" checked>
          <input type="date" name="datum" value="${esc(s.datum)}">
          <input name="person" value="${esc(s.person || store.getMeta("name", ""))}" placeholder="Wer">
          <span class="einh"><input name="stunden" inputmode="decimal" value="${feldZahl(s.stunden)}" placeholder="Std."> h</span>
          <select name="satz">${satzOpt(s.satz)}</select>
          <input name="taetigkeit" class="breit" value="${esc(s.taetigkeit || "")}" placeholder="Tätigkeit">
        </div>`).join("")}` : ""}
      ${erg.material.length ? `<h4>Material${anzahlArbeit ? " &amp; Arbeiten" : ""}</h4>${erg.material.map((m, i) => {
        const a = m.artikel && artikelNach.has(m.artikel) ? artikelNach.get(m.artikel) : null;
        const art = a ? preise.artikelArt(a) : m.art === "arbeit" ? "arbeit" : "material";
        return `
        <div class="d-zeile" data-art="material" data-i="${i}">
          <input type="checkbox" name="an" checked>
          <input name="bezeichnung" class="breit" value="${esc(a ? a.name : m.bezeichnung)}">
          <input name="menge" inputmode="decimal" value="${feldZahl(m.menge, 3)}">
          <input name="einheit" value="${esc(m.einheit)}">
          <select name="martart">${Object.entries(preise.ARTEN).map(([k, l]) => `<option value="${k}" ${k === art ? "selected" : ""}>${l}</option>`).join("")}</select>
          <select name="status" ${art === "arbeit" ? "hidden" : ""}>${Object.entries(preise.MSTATUS).map(([k, l]) => `<option value="${k}" ${k === (m.status || "vorhanden") ? "selected" : ""}>${l}</option>`).join("")}</select>
          ${m.charge || m.kaliber ? `<span class="einh">Charge <input name="charge" value="${esc(m.charge || "")}"></span><span class="einh">Kal. <input name="kaliber" value="${esc(m.kaliber || "")}"></span>` : ""}
          ${a ? `<small class="ki-quelle gut">aus deiner Preisliste${zahl(a.vk) != null ? " · " + euro(zahl(a.vk)) + " / " + esc(a.einheit || "") : ""}</small>` : ""}
        </div>`;
      }).join("")}` : ""}
      ${erg.masse.length ? `<h4>Maße</h4>${erg.masse.map((m, i) => `
        <div class="d-zeile" data-art="masse" data-i="${i}">
          <input type="checkbox" name="an" checked>
          <input name="bereich" value="${esc(m.bereich || "")}" placeholder="Raum">
          <input name="bezeichnung" value="${esc(m.bezeichnung)}" placeholder="Was">
          <span class="einh">L <input name="laenge" inputmode="decimal" value="${feldZahl(m.laenge, 3)}" placeholder="m"></span>
          <span class="einh">B <input name="breite" inputmode="decimal" value="${feldZahl(m.breite, 3)}" placeholder="m"></span>
          <span class="einh">H <input name="hoehe" inputmode="decimal" value="${feldZahl(m.hoehe, 3)}" placeholder="m"></span>
          <span class="einh">oder <input name="flaeche" inputmode="decimal" value="${feldZahl(m.flaeche)}" placeholder="m²"> m²</span>
        </div>`).join("")}` : ""}
      ${erg.notiz ? `<h4>Notiz</h4><label class="feld check"><input type="checkbox" name="notizAn" checked><span>Zur Baustelle dazuschreiben</span></label>
        <textarea name="notiz" rows="3">${esc(erg.notiz)}</textarea>` : ""}
      <div class="dlg-knoepfe">
        <button type="button" class="btn" data-zurueck>‹ Text ändern</button><span class="platz"></span>
        <button type="button" class="btn" data-abbrechen>Abbrechen</button>
        <button type="submit" class="btn primaer" ${leer ? "disabled" : ""}>Übernehmen</button>
      </div>
    </form>`;
  const form = $("form", dialog);
  const bstEl = $("[data-bst]", form);

  // Baustellen-Angaben: bei „Neu“ alle Felder zum Anlegen, sonst nur die diktierten Änderungen (mit bisherigem Wert)
  const bstZeichnen = () => {
    const wahl = form.baustelle.value;
    const alt = wahl && wahl !== "__neu" ? store.get(wahl) || {} : null;
    const eingabe = (k, typ, wert) => k === "status"
      ? `<select name="wert">${Object.entries(BSTATUS).map(([s, l]) => `<option value="${s}" ${s === wert ? "selected" : ""}>${l}</option>`).join("")}</select>`
      : `<input name="wert" class="breit" ${typ ? `type="${typ}"` : ""} value="${esc(wert || "")}">`;
    if (wahl === "__neu") {
      const start = { ...bst, name: neuName, status: bst.status || "laufend", beginn: bst.beginn || heute() };
      bstEl.innerHTML = `<h4>Neue Baustelle</h4>${BFELDER.map(([k, l, typ]) => `
        <div class="d-zeile d-feld" data-bfeld="${k}"><span class="d-label">${l}${k === "name" ? " *" : ""}</span>${eingabe(k, typ, start[k])}</div>`).join("")}`;
    } else {
      const felder = BFELDER.filter(([k]) => bst[k]);
      bstEl.innerHTML = felder.length ? `<h4>Baustelle ändern</h4>${felder.map(([k, l, typ]) => {
        const vorher = alt?.[k] || "";
        const gleich = String(vorher) === String(bst[k]);
        const an = !gleich && (!bst.neu || !vorher);
        return `<div class="d-zeile d-feld" data-bfeld="${k}"><input type="checkbox" name="an" ${an ? "checked" : ""}><span class="d-label">${l}</span>${eingabe(k, typ, bst[k])}
          ${alt ? `<small class="leise">${gleich ? "steht schon so drin" : vorher ? "bisher: " + esc(k === "status" ? BSTATUS[vorher] || vorher : typ === "date" ? datum(vorher) : vorher) : "bisher leer"}</small>` : ""}</div>`;
      }).join("")}` : "";
    }
    form.querySelectorAll("[data-sb]").forEach((z) => {
      const vorher = alt?.[z.dataset.sb === "notiz" ? "steckbriefNotiz" : z.dataset.sb] || "";
      $("[data-bisher]", z).textContent = !alt ? "" : z.dataset.sb === "notiz" ? (vorher ? "wird angehängt" : "") : vorher ? "bisher: " + vorher : "";
    });
  };
  bstZeichnen();
  form.baustelle.onchange = bstZeichnen;
  form.querySelectorAll("[name=martart]").forEach((sel) => (sel.onchange = () => { sel.nextElementSibling.hidden = sel.value === "arbeit"; }));
  $("[data-abbrechen]", form).onclick = () => dialog.close();
  $("[data-zurueck]", form).onclick = () => { merken(ENTWURF, text); diktieren(vorgabeId); };

  form.onsubmit = async (e) => {
    e.preventDefault();
    const wahl = form.baustelle.value;
    if (!wahl) { alert("Bitte die Baustelle auswählen."); return; }
    const wert = (z, n) => z.querySelector(`[name=${n}]`)?.value.trim() ?? "";
    // 1. Baustelle anlegen bzw. ändern, Steckbrief und Notiz gleich mit
    const patch = {};
    for (const z of bstEl.querySelectorAll("[data-bfeld]")) {
      const an = z.querySelector("[name=an]");
      if (an && !an.checked) continue;
      patch[z.dataset.bfeld] = wert(z, "wert");
    }
    if (wahl === "__neu" && !patch.name) { alert("Bitte eine Bezeichnung für die neue Baustelle eingeben, z.B. „Bad Huber“."); return; }
    const alt = wahl === "__neu" ? { typ: "baustelle" } : store.get(wahl);
    for (const z of form.querySelectorAll("[data-sb]")) {
      if (!z.querySelector("[name=an]").checked || !wert(z, "wert")) continue;
      if (z.dataset.sb === "notiz") patch.steckbriefNotiz = [alt.steckbriefNotiz, wert(z, "wert")].filter(Boolean).join("\n");
      else patch[z.dataset.sb] = wert(z, "wert");
    }
    if (form.notizAn?.checked && form.notiz.value.trim()) {
      patch.notiz = [alt.notiz, `${ic("file-pen-line")} ${new Date().toLocaleDateString("de-DE")}: ${form.notiz.value.trim()}`].filter(Boolean).join("\n");
    }
    let baustelleId = wahl;
    if (wahl === "__neu") baustelleId = (await store.speichern({ ...alt, ...patch })).id;
    else if (Object.keys(patch).length) await store.speichern({ ...alt, ...patch });

    // 2. Stunden, Material & Arbeiten, Maße
    for (const z of form.querySelectorAll(".d-zeile[data-art]")) {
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
        const art = wert(z, "martart") || (a ? preise.artikelArt(a) : "material");
        const charge = wert(z, "charge"), kaliber = wert(z, "kaliber");
        await store.speichern({
          typ: "material", baustelleId, bezeichnung: name, menge: wert(z, "menge"), einheit: wert(z, "einheit") || a?.einheit || "Stk",
          artikelId: a?.id || "", preis: a?.ek || "", vk: a?.vk || "", art,
          status: art === "arbeit" ? "vorhanden" : wert(z, "status") || "vorhanden", datum: heute(), notiz: "aus Diktat",
          ...(charge ? { charge } : {}), ...(kaliber ? { kaliber } : {}),
        });
      } else if (z.dataset.art === "masse") {
        await store.speichern({
          typ: "mass", baustelleId, bereich: wert(z, "bereich"), bezeichnung: wert(z, "bezeichnung"), anzahl: "1",
          laenge: wert(z, "laenge"), breite: wert(z, "breite"), hoehe: wert(z, "hoehe"), flaeche: wert(z, "flaeche"), notiz: "aus Diktat",
        });
      }
    }
    merken(ENTWURF, "");
    dialog.close();
    if (location.hash === `#/b/${baustelleId}`) window.dispatchEvent(new HashChangeEvent("hashchange"));
    else location.hash = `#/b/${baustelleId}`;
  };
  dialog.onclose = null;
  dialog.showModal();
}
