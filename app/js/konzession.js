import { ic } from "./icons.js";
// Baukonzession einlesen (Foto oder PDF): Die KI liest Bauvorhaben, Bauparzelle und alle Bauherren
// mit Steuernummer und Wohnadresse. Für jeden Bauherrn entsteht eine eigene Baustelle (eigener
// Kundenordner). Danach lässt sich für jede Baustelle gleich der Werkvertrag machen.
import * as store from "./store.js";
import * as sync from "./sync.js";
import { bereitOderErklaeren, auswerten, dateienWaehlen, vorbereiten } from "./ki.js";
import { MWST, steuernummerOk } from "./werkvertrag.js";
import { $, esc, dialog } from "./ui.js";

const steuernummerSauber = (x) => String(x || "").toUpperCase().replace(/\s+/g, "");

// ---------- Baustelle zum Bauherrn finden ----------
const woerter = (t) => new Set((String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ß/g, "ss").match(/[a-z]{3,}/g) || []));
function passendeBaustelle(bh, baustellen) {
  const ki = baustellen.find((b) => b.id === bh.baustelle_id);
  if (ki) return ki;
  const cf = steuernummerSauber(bh.steuernummer);
  if (cf) { const t = baustellen.find((b) => steuernummerSauber(b.kundeSteuernr) === cf); if (t) return t; }
  // Nachname und ein Vorname müssen im Kunden vorkommen
  const name = [...woerter(bh.name)];
  if (name.length < 2) return null;
  const treffer = baustellen.filter((b) => {
    const k = woerter(`${b.kunde || ""} ${b.name || ""}`);
    return k.has(name[0]) && name.slice(1).some((w) => k.has(w));
  });
  return treffer.length === 1 ? treffer[0] : null;
}

// =====================================================================
// baustelleId: aus einer Baustelle heraus (z.B. beim Angebot) – dann kommen die Daten in diese Baustelle
export async function einlesen({ fertig, baustelleId } = {}) {
  if (!(await bereitOderErklaeren())) return;
  const dateien = await dateienWaehlen("image/*,application/pdf");
  if (!dateien.length) return;
  // Weitere Seiten (mehrere Fotos) schon vorbereiten; die erste macht auswerten()
  let seiten = [];
  try {
    seiten = await Promise.all(dateien.slice(1, 10).map(vorbereiten));
  } catch (e) {
    alert("Ein Foto konnte nicht gelesen werden: " + e.message);
    return;
  }
  const ablage = {};
  const baustellen = store.liste("baustelle");
  const erg = await auswerten("/api/ki/konzession", dateien[0], {
    seiten,
    firma: store.get("firma")?.name || "",
    baustellen: baustellen.map((b) => ({ id: b.id, name: b.name, kunde: b.kunde || "", adresse: b.adresse || "" })),
  }, ablage, dateien.length > 1 ? `Baukonzession wird gelesen (${dateien.length} Seiten) …` : "Baukonzession wird gelesen …");
  if (!erg) return;
  if (!erg.bauherren?.length) {
    alert("Auf dem Dokument wurde kein Bauherr gefunden." + (erg.hinweise ? "\n\n" + erg.hinweise : ""));
    return;
  }
  const alleSeiten = [ablage, ...seiten].filter((s) => s.datei);
  const ids = await vorschau(erg, alleSeiten, baustelleId);
  if (!ids?.length) return;
  if (baustelleId && ids.length === 1 && ids[0] === baustelleId) { fertig?.(ids); return; }
  ergebnis(ids, fertig);
}

// ---------- Vorschau zum Prüfen ----------
function vorschau(erg, alleSeiten, baustelleId) {
  return new Promise((fertigMit) => {
    const baustellen = store.liste("baustelle").sort((x, y) => x.name.localeCompare(y.name, "de"));
    const bh = erg.bauherren.map((x) => ({ ...x, steuernummer: steuernummerSauber(x.steuernummer), treffer: passendeBaustelle(x, baustellen) }));
    // Aus einer Baustelle heraus: passt kein Bauherr zu ihr, kommt der erste hinein
    const ziel = baustelleId && store.get(baustelleId);
    if (ziel && !bh.some((x) => x.treffer?.id === ziel.id)) {
      const frei = bh.find((x) => !x.treffer) || bh[0];
      frei.treffer = ziel;
    }
    const adresseStart = erg.objekt_adresse || "";
    const kat = erg.mwst_kategorie && MWST.some((m) => m.k === erg.mwst_kategorie) ? erg.mwst_kategorie : "";
    const cfHinweis = (cf) => {
      const ok = steuernummerOk(cf);
      return ok === false ? `<small class="warn" data-cf>${ic("triangle-alert")} Prüfzeichen stimmt nicht – Steuernummer bitte mit dem Dokument vergleichen</small>`
        : ok ? `<small class="leise" data-cf>✓ Steuernummer geprüft</small>` : `<small class="leise" data-cf></small>`;
    };

    dialog.innerHTML = `
      <form method="dialog" class="dlg altangebot konzession">
        <h3>Baukonzession übernehmen</h3>
        <p class="leise klein">${ziel ? `Die Kundendaten kommen in die Baustelle „${esc(ziel.name)}“ (nur leere Felder werden ausgefüllt). Weitere Bauherren bekommen auf Wunsch eine eigene Baustelle.` : "Für jeden angehakten Bauherrn wird eine eigene Baustelle angelegt."} Bitte kurz prüfen – alles lässt sich ändern.</p>
        ${erg.hinweise ? `<p class="hinweisbox klein">${esc(erg.hinweise)}</p>` : ""}
        <div class="felder">
          <label class="feld"><span>Bauvorhaben (Projekttitel)</span><textarea name="projekt" rows="3">${esc(erg.projekt || "")}</textarea></label>
          <label class="feld halb"><span>Baugenehmigung (Nr. / Datum)</span><input name="baugenehmigung" value="${esc(erg.baukonzession || "")}"></label>
          <label class="feld halb"><span>Bauparzelle / K.G.</span><input name="bauparzelle" value="${esc(erg.bauparzelle || "")}"></label>
          <label class="feld"><span>Adresse der Baustelle</span><input name="adresse" value="${esc(adresseStart)}" placeholder="leer = Wohnadresse des Bauherrn"></label>
          <label class="feld"><span>MwSt.-Erklärung im Werkvertrag</span><select name="mwst">
            <option value="">– noch offen –</option>
            ${MWST.map((m) => `<option value="${m.k}" ${m.k === kat ? "selected" : ""}>${esc(m.kurz)} (${esc(m.satz)})</option>`).join("")}
          </select>${erg.mwst_begruendung ? `<small class="leise">${esc(erg.mwst_begruendung)}</small>` : ""}</label>
        </div>
        <h4>Bauherren (${bh.length})</h4>
        <div class="am-liste">${bh.map((x, i) => `
          <div class="am-pos ${ziel && x.treffer?.id !== ziel.id ? "aus" : ""}" data-i="${i}">
            <div class="am-kopf"><input type="checkbox" name="an" ${!ziel || x.treffer?.id === ziel.id ? "checked" : ""} aria-label="übernehmen"><input name="kunde" value="${esc(x.name)}" aria-label="Name"></div>
            ${x.anteil || x.geburtsdatum ? `<small class="leise">${esc([x.anteil, x.geburtsdatum && `geb. ${x.geburtsdatum}${x.geburtsort ? " in " + x.geburtsort : ""}`].filter(Boolean).join(" · "))}</small>` : ""}
            <div class="felder">
              <label class="feld halb"><span>Steuernummer</span><input name="steuernr" value="${esc(x.steuernummer)}" autocapitalize="characters">${cfHinweis(x.steuernummer)}</label>
              <label class="feld halb"><span>Wohnadresse</span><input name="wohnadresse" value="${esc(x.adresse || "")}"></label>
              <label class="feld"><span>Baustelle</span><select name="baustelle">
                <option value="__neu">＋ Neue Baustelle</option>
                ${baustellen.map((b) => `<option value="${b.id}" ${x.treffer?.id === b.id ? "selected" : ""}>${x.treffer?.id === b.id ? "✓ " : ""}${esc(b.name)}${b.kunde ? " – " + esc(b.kunde) : ""}</option>`).join("")}
              </select></label>
              <label class="feld" data-neu ${x.treffer ? "hidden" : ""}><span>Bezeichnung der neuen Baustelle</span><input name="bname" value="${esc(x.baustelle_name || "Baustelle " + x.name)}"></label>
            </div>
          </div>`).join("")}
        </div>
        <label class="feld check"><input type="checkbox" name="foto" checked><span>Baukonzession bei jeder Baustelle ablegen (Anhänge und Kundenordner)</span></label>
        <div class="dlg-knoepfe"><span class="platz"></span>
          <button type="button" class="btn" data-abbrechen>Abbrechen</button>
          <button type="submit" class="btn primaer">Übernehmen</button>
        </div>
      </form>`;
    const form = $("form", dialog);
    const zeilen = () => [...form.querySelectorAll(".am-pos")];
    form.addEventListener("change", (e) => {
      const z = e.target.closest(".am-pos");
      if (e.target.name === "an") z.classList.toggle("aus", !e.target.checked);
      if (e.target.name === "baustelle") z.querySelector("[data-neu]").hidden = e.target.value !== "__neu";
    });
    form.addEventListener("input", (e) => {
      if (e.target.name !== "steuernr") return;
      const ok = steuernummerOk(e.target.value);
      const el = e.target.parentElement.querySelector("[data-cf]");
      el.className = ok === false ? "warn" : "leise";
      el.textContent = ok === false ? "Prüfzeichen stimmt nicht – bitte mit dem Dokument vergleichen" : ok ? "✓ Steuernummer geprüft" : "";
    });

    let erledigt = false;
    const ende = (wert) => { if (erledigt) return; erledigt = true; dialog.close(); fertigMit(wert); };
    $("[data-abbrechen]", form).onclick = () => ende(null);
    // Das „Wird gelesen …“-Fenster meldet sein Schließen erst danach – dann ist dieses hier schon offen
    dialog.onclose = () => { if (!dialog.open) ende(null); };

    let laeuft = false;
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (laeuft) return;
      const gewaehlt = zeilen().filter((z) => z.querySelector("[name=an]").checked);
      if (!gewaehlt.length) { alert("Kein Bauherr angehakt."); return; }
      const falsch = gewaehlt.filter((z) => steuernummerOk(z.querySelector("[name=steuernr]").value) === false);
      if (falsch.length && !confirm(`Bei ${falsch.map((z) => z.querySelector("[name=kunde]").value).join(", ")} stimmt das Prüfzeichen der Steuernummer nicht – vermutlich verlesen.\n\nTrotzdem so übernehmen?`)) return;
      laeuft = true;
      const gemeinsam = {
        projekt: form.projekt.value.replace(/\s+/g, " ").trim(),
        baugenehmigung: form.baugenehmigung.value.trim(),
        bauparzelle: form.bauparzelle.value.trim(),
        mwstKategorie: form.mwst.value,
      };
      const ids = [];
      for (const z of gewaehlt) {
        const v = (n) => z.querySelector(`[name=${n}]`).value.trim();
        const kunde = v("kunde"), wohn = v("wohnadresse");
        const eigen = { kunde, kundeSteuernr: steuernummerSauber(v("steuernr")), kundeAdresse: wohn };
        let b = store.get(v("baustelle"));
        if (!b) {
          b = await store.speichern({
            typ: "baustelle", name: v("bname") || `Baustelle ${kunde}`, status: "geplant",
            adresse: form.adresse.value.trim() || wohn, ...eigen, ...gemeinsam,
          });
        } else {
          // Bestehende Baustelle: nur Fehlendes ergänzen, nichts überschreiben
          const patch = {};
          for (const [k, x] of Object.entries({ ...eigen, ...gemeinsam, adresse: form.adresse.value.trim() })) if (x && !b[k]) patch[k] = x;
          if (Object.keys(patch).length) b = await store.speichern({ ...b, ...patch });
        }
        ids.push(b.id);
      }
      if (form.foto.checked && alleSeiten.length) await konzessionAblegen(ids, alleSeiten);
      ende(ids);
    };
    dialog.showModal();
  });
}

async function konzessionAblegen(ids, seiten) {
  try {
    await sync.jetzt(); // damit der Server die neuen Baustellen kennt
    for (const id of ids) {
      for (let i = 0; i < seiten.length; i++) {
        const s = seiten[i];
        const res = await sync.roh("/api/datei/neu", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            baustelleId: id, art: "konzession", mime: s.mime, datei: s.datei,
            name: `Baukonzession${seiten.length > 1 ? " Seite " + (i + 1) : ""}.${s.mime === "application/pdf" ? "pdf" : "jpg"}`,
          }),
        }, 120000);
        const j = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(j.fehler || "Fehler " + res.status);
      }
    }
    sync.bald();
  } catch (e) {
    alert("Die Baukonzession selbst konnte nicht abgelegt werden – " + (e.message === "Failed to fetch" || e.name === "AbortError" ? "der Server zu Hause ist gerade nicht erreichbar." : e.message) + "\n\nDie Baustellen sind trotzdem angelegt.");
  }
}

// ---------- Fertig: je Baustelle gleich zum Werkvertrag ----------
function ergebnis(ids, fertig) {
  const bs = ids.map((id) => store.get(id)).filter(Boolean);
  fertig?.(ids); // Liste dahinter gleich auffrischen
  dialog.innerHTML = `
    <div class="dlg">
      <h3>✓ ${bs.length === 1 ? "Baustelle angelegt" : `${bs.length} Baustellen angelegt`}</h3>
      <div class="karte liste-kompakt">${bs.map((b) => `<div class="zeile">
        <span>${esc(b.name)}${b.kunde && b.kunde !== b.name ? `<br><small class="leise">${esc(b.kunde)}</small>` : ""}</span>
        <span class="knoepfe konz-knoepfe"><a class="btn primaer klein-btn" href="#/werkvertrag/${b.id}">${ic("file-pen-line")} Werkvertrag</a><a class="btn klein-btn" href="#/b/${b.id}">Öffnen</a></span>
      </div>`).join("")}</div>
      <div class="dlg-knoepfe"><span class="platz"></span><button class="btn" data-zu>Schließen</button></div>
    </div>`;
  dialog.querySelectorAll("a").forEach((a) => a.addEventListener("click", () => dialog.close()));
  $("[data-zu]", dialog).onclick = () => dialog.close();
  dialog.onclose = null;
  dialog.showModal();
}
