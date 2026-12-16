// Alte eigene Angebote (PDF, z.B. aus dem Google Drive) einlesen: Die KI liest Kunde, Nummer, Datum
// und alle Positionen. Die App sucht die Baustelle am Namen (oder legt eine neue an) und
// übernimmt die Positionen, sodass das Angebot in der App neu entsteht.
import * as store from "./store.js";
import * as sync from "./sync.js";
import * as preise from "./preise.js";
import { bereitOderErklaeren, auswerten, dateienWaehlen } from "./ki.js";
import { $, esc, zahl, fmt, euro, heute, datum, dialog } from "./ui.js";

const STATUS = { geplant: "Geplant", laufend: "Läuft", pausiert: "Pausiert", fertig: "Fertig" };
// Wie steht es um das alte Angebot? → Felder der Baustelle
const STAND = {
  offen: { l: "Offen – Antwort steht noch aus (kommt zum Nachfassen)", antwort: "", status: "geplant" },
  angenommen: { l: "Angenommen – Baustelle kommt noch / läuft", antwort: "angenommen", status: "geplant" },
  erledigt: { l: "Erledigt – schon gemacht und abgerechnet", antwort: "angenommen", status: "fertig", keineRechnung: true },
  abgelehnt: { l: "Abgelehnt / nicht gekommen", antwort: "abgelehnt", status: "fertig", keineRechnung: true },
};
const OFFEN_TAGE = 45; // jüngere Angebote sind vermutlich noch offen

const feldZahl = (n, st = 2) => (n == null || !isFinite(n) ? "" : Number(n).toLocaleString("de-DE", { minimumFractionDigits: 0, maximumFractionDigits: st, useGrouping: false }));
const preisFeld = (n) => (n == null || !isFinite(n) ? "" : Number(n).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false }));
const r2 = (n) => Math.round(n * 100) / 100;
const isoOk = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(d || "") && !isNaN(new Date(d + "T12:00")) ? d : "");
const tageSeit = (d) => (d ? Math.floor((Date.now() - new Date(d + "T12:00")) / 86400000) : null);

// ---------- Baustelle am Namen finden ----------
const STOPP = /^(herr|frau|herrn|fam|familie|firma|ditta|sig|sigra|signor|signora|dott|geom|arch|ing|und|der|die|das|von|bad|via|str|strasse|kuche|wohnung|haus|neubau|sanierung)$/;
const woerter = (t) => (String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ß/g, "ss")
  .match(/[a-z0-9]{3,}/g) || []).filter((w) => !STOPP.test(w));
function punkte(b, erg) {
  const kunde = new Set([...woerter(erg.kunde), ...woerter(erg.titel)]), adr = new Set(woerter(erg.adresse));
  let p = 0;
  for (const w of new Set(woerter(`${b.kunde || ""} ${b.name || ""}`))) if (kunde.has(w)) p += /^\d+$/.test(w) ? 0 : 2;
  for (const w of new Set(woerter(b.adresse))) if (adr.has(w)) p += 1;
  return p;
}

// Positions-Artikel aus der Preisliste (genauer Name von der KI, sonst gleicher Name)
const artikelNachName = (name) => {
  const n = String(name || "").trim().toLowerCase();
  return n ? store.liste("artikel", (a) => a.name.trim().toLowerCase() === n)[0] || null : null;
};

// =====================================================================
// dateien: schon gewählt (z.B. aus „Angebot einlesen“ umgeleitet, wenn es dein eigenes war)
export async function einlesen({ vorgabe = "", fertig, dateien: vorher } = {}) {
  if (!(await bereitOderErklaeren())) return;
  const dateien = vorher?.length ? vorher : await dateienWaehlen("application/pdf,image/*");
  if (!dateien.length) return;
  let zuletzt = null, uebernommen = 0;
  for (let i = 0; i < dateien.length; i++) {
    const datei = dateien[i];
    const mehrere = dateien.length > 1 ? ` (${i + 1} von ${dateien.length})` : "";
    const ablage = {};
    const erg = await auswerten("/api/ki/eigenes-angebot", datei, {
      firma: store.get("firma")?.name || "",
      baustellen: store.liste("baustelle").map((b) => ({ id: b.id, name: b.name, kunde: b.kunde || "", adresse: b.adresse || "" })),
      artikel: preise.artikel().map((a) => ({ name: a.name, einheit: a.einheit || "", art: preise.artikelArt(a) })),
    }, ablage, `Angebot wird gelesen …${mehrere}`);
    if (erg && !erg.positionen?.length) alert(`In „${datei.name}“ wurden keine Positionen erkannt.` + (erg.hinweise ? "\n\n" + erg.hinweise : ""));
    if (erg?.positionen?.length) {
      const name = ablage.mime === "image/jpeg" && !/\.jpe?g$/i.test(datei.name) ? (datei.name || "Foto").replace(/\.[^.]*$/, "") + ".jpg" : datei.name || "Angebot.pdf";
      const id = await vorschau(erg, { vorgabe, ablage, name, mehrere });
      if (id === null && i < dateien.length - 1 && !confirm("Mit dem nächsten Angebot weitermachen?")) break;
      if (id) { zuletzt = id; uebernommen++; }
    } else if (i < dateien.length - 1 && !confirm("Mit dem nächsten Angebot weitermachen?")) break;
  }
  if (dateien.length > 1 && uebernommen) alert(`${uebernommen} von ${dateien.length} Angeboten übernommen.`);
  if (zuletzt) await fertig?.(zuletzt);
}

// Vorschau zum Prüfen; liefert die id der Baustelle (übernommen) oder null (übersprungen)
function vorschau(erg, { vorgabe, ablage, name, mehrere }) {
  return new Promise((fertigMit) => {
    const baustellen = store.liste("baustelle");
    const bewertet = baustellen.map((b) => ({ b, p: punkte(b, erg) })).sort((x, y) => y.p - x.p || x.b.name.localeCompare(y.b.name, "de"));
    const kiTreffer = baustellen.find((b) => b.id === erg.baustelle_id);
    const bester = bewertet[0]?.p >= 2 ? bewertet[0].b : null;
    const start = store.get(vorgabe) ? vorgabe : kiTreffer?.id || bester?.id || "__neu";
    const titel = erg.titel || [erg.kunde && "Baustelle", erg.kunde].filter(Boolean).join(" ") || "Neue Baustelle";
    const angDatum = isoOk(erg.datum);
    const standStart = angDatum && tageSeit(angDatum) <= OFFEN_TAGE ? "offen" : "erledigt";
    const pos = erg.positionen.map((p) => {
      // Preisliste: genauer Name von der KI, sonst gleicher Text – nur bei gleicher Art
      const a = [artikelNachName(p.artikel), artikelNachName(p.text)].find((x) => x && preise.artikelArt(x) === (p.art === "arbeit" ? "arbeit" : "material")) || null;
      return {
        an: !p.optional, text: p.text || "", menge: p.menge ?? (p.einheit && /pausch/i.test(p.einheit) ? 1 : null), einheit: p.einheit || a?.einheit || "Stk",
        preis: p.einzelpreis ?? (p.gesamt != null && p.menge ? r2(p.gesamt / p.menge) : null), art: p.art === "arbeit" ? "arbeit" : "material", artikel: a, optional: !!p.optional,
      };
    });

    dialog.innerHTML = `
      <form method="dialog" class="dlg altangebot">
        <h3>📄 Altes Angebot übernehmen${esc(mehrere)}</h3>
        <p class="leise klein">${esc(name)} – bitte kurz prüfen. Alles lässt sich ändern.</p>
        ${erg.hinweise ? `<p class="hinweisbox klein">${esc(erg.hinweise)}</p>` : ""}
        <div class="felder">
          <label class="feld"><span>Baustelle</span><select name="baustelle">
            <option value="__neu">＋ Neue Baustelle: ${esc(titel)}</option>
            ${bewertet.map(({ b, p }) => `<option value="${b.id}">${p >= 2 ? "✓ " : ""}${esc(b.name)}${b.kunde ? " – " + esc(b.kunde) : ""}</option>`).join("")}
          </select></label>
        </div>
        <div data-bst></div>
        <div class="felder">
          <label class="feld halb"><span>Angebots-Nr.</span><input name="nr" value="${esc(erg.angebotsnummer || "")}"></label>
          <label class="feld halb"><span>Datum</span><input name="datum" type="date" value="${esc(angDatum)}"></label>
          <label class="feld"><span>Einleitung</span><input name="einleitung" value="${esc(erg.einleitung || "")}" placeholder="z.B. Liefern und verlegen der Bodenfliesen"></label>
          <label class="feld"><span>Wie steht es um das Angebot?</span><select name="stand">${Object.entries(STAND).map(([k, s]) => `<option value="${k}" ${k === standStart ? "selected" : ""}>${s.l}</option>`).join("")}</select></label>
        </div>
        <p class="warnbox klein" data-schon hidden></p>
        <h4>Positionen</h4>
        <div class="am-liste" data-pos>${pos.map((p, i) => `
          <div class="am-pos ${p.an ? "" : "aus"}" data-i="${i}">
            <div class="am-kopf"><input type="checkbox" name="an" ${p.an ? "checked" : ""} aria-label="übernehmen"><input name="text" value="${esc(p.text)}" aria-label="Text"></div>
            <div class="am-werte">
              <label>Menge <input name="menge" inputmode="decimal" value="${feldZahl(p.menge, 3)}"></label>
              <input name="einheit" class="am-me" value="${esc(p.einheit)}" aria-label="Einheit">
              <label>× € <input name="preis" inputmode="decimal" value="${preisFeld(p.preis)}" placeholder="Preis"></label>
              <select name="art" aria-label="Material oder Arbeit">${Object.entries(preise.ARTEN).map(([k, l]) => `<option value="${k}" ${k === p.art ? "selected" : ""}>${l}</option>`).join("")}</select>
              <b class="am-betrag" data-betrag></b>
            </div>
            ${p.artikel || p.optional ? `<small class="am-hinweis">${[p.optional && "Alternativ-/Optionalposition – nicht angehakt", p.artikel && `aus deiner Preisliste: ${esc(p.artikel.name)}`].filter(Boolean).join(" · ")}</small>` : ""}
          </div>`).join("")}
        </div>
        <div class="felder">
          <label class="feld halb"><span>Nachlass Material %</span><input name="nachlassMaterial" inputmode="decimal" value="${feldZahl(erg.nachlass_material_prozent)}" placeholder="0"></label>
          <label class="feld halb"><span>Nachlass Arbeit %</span><input name="nachlassArbeit" inputmode="decimal" value="${feldZahl(erg.nachlass_arbeit_prozent)}" placeholder="0"></label>
          <label class="feld check"><input type="checkbox" name="pdf" checked><span>PDF bei der Baustelle ablegen</span></label>
        </div>
        <p class="dlg-info" data-info></p>
        <div class="dlg-knoepfe"><span class="platz"></span>
          <button type="button" class="btn" data-abbrechen>${mehrere ? "Überspringen" : "Abbrechen"}</button>
          <button type="submit" class="btn primaer">Übernehmen</button>
        </div>
      </form>`;
    const form = $("form", dialog);
    form.baustelle.value = start;

    // Baustelle: neue mit allen Feldern, bestehende mit „fehlende Daten ergänzen“
    const bstZeichnen = () => {
      const b = store.get(form.baustelle.value);
      const ziel = $("[data-bst]", form);
      if (!b) {
        ziel.innerHTML = `<div class="felder">
          <label class="feld"><span>Bezeichnung *</span><input name="bname" value="${esc(titel)}" required></label>
          <label class="feld"><span>Kunde</span><input name="bkunde" value="${esc(erg.kunde || "")}"></label>
          <label class="feld"><span>Adresse</span><input name="badresse" value="${esc(erg.adresse || "")}"></label>
          <label class="feld halb"><span>Telefon</span><input name="btelefon" type="tel" value="${esc(erg.telefon || "")}"></label>
          <label class="feld halb"><span>E-Mail</span><input name="bemail" type="email" value="${esc(erg.email || "")}"></label>
        </div>`;
      } else {
        const fehlt = [["kunde", erg.kunde, "Kunde"], ["adresse", erg.adresse, "Adresse"], ["telefon", erg.telefon, "Telefon"], ["email", erg.email, "E-Mail"]].filter(([k, v]) => v && !b[k]);
        const mat = store.von("material", b.id);
        ziel.innerHTML = `<p class="leise klein">${esc([b.kunde, b.adresse, STATUS[b.status] || "Geplant"].filter(Boolean).join(" · "))}${b.angebotNr ? ` · bisher Angebot Nr. ${esc(b.angebotNr)}${b.angebotDatum ? " vom " + datum(b.angebotDatum) : ""}` : ""}</p>
          ${fehlt.length ? `<label class="feld check"><input type="checkbox" name="ergaenzen" checked><span>Fehlendes ergänzen: ${esc(fehlt.map(([, v, l]) => `${l} ${v}`).join(", "))}</span></label>` : ""}
          ${mat.length ? `<p class="hinweisbox klein">Auf dieser Baustelle stehen schon ${mat.length} Positionen – die eingelesenen kommen dazu.</p>` : ""}`;
      }
      schonPruefen();
    };
    // Schon einmal eingelesen? Dann nichts vorab anhaken (sonst doppelt)
    const schonPruefen = () => {
      const b = store.get(form.baustelle.value), nr = form.nr.value.trim();
      const schon = b && nr && store.von("material", b.id).some((m) => m.altAngebot === nr);
      const el = $("[data-schon]", form);
      el.hidden = !schon;
      el.textContent = schon ? `Angebot Nr. ${nr} wurde bei dieser Baustelle schon eingelesen – noch einmal übernehmen würde doppelt zählen. Darum ist nichts angehakt.` : "";
      if (schon !== !!form.dataset.schon) {
        form.dataset.schon = schon ? "1" : "";
        form.querySelectorAll(".am-pos").forEach((z) => { z.querySelector("[name=an]").checked = !schon && pos[z.dataset.i].an; z.classList.toggle("aus", !z.querySelector("[name=an]").checked); });
        rechnen();
      }
    };
    const lesen = (z) => ({
      an: z.querySelector("[name=an]").checked, text: z.querySelector("[name=text]").value.trim(),
      menge: zahl(z.querySelector("[name=menge]").value), einheit: z.querySelector("[name=einheit]").value.trim(),
      preis: zahl(z.querySelector("[name=preis]").value), art: z.querySelector("[name=art]").value, artikel: pos[z.dataset.i].artikel,
    });
    const zeilen = () => [...form.querySelectorAll(".am-pos")];
    const rechnen = () => {
      const summe = { material: 0, arbeit: 0 };
      for (const z of zeilen()) {
        const x = lesen(z);
        const betrag = x.menge != null && x.preis != null ? x.menge * x.preis : null;
        z.querySelector("[data-betrag]").textContent = betrag != null ? `= ${euro(betrag)}` : "";
        if (x.an && betrag != null) summe[x.art] += betrag;
      }
      const nm = zahl(form.nachlassMaterial.value) || 0, na = zahl(form.nachlassArbeit.value) || 0;
      const netto = r2(summe.material * (1 - nm / 100) + summe.arbeit * (1 - na / 100));
      const anzahl = zeilen().filter((z) => lesen(z).an).length;
      const soll = anzahl ? erg.summe_netto : null;
      const passt = soll != null && Math.abs(soll - netto) < 0.05;
      $("[data-info]", form).innerHTML = `${anzahl} Positionen · ${euro(netto)} netto`
        + (soll != null ? ` · im Angebot ${euro(soll)} ${passt ? "✓" : `<span class="warn">– weicht ab, bitte prüfen</span>`}` : "");
    };
    form.addEventListener("input", (e) => { if (e.target.name === "nr") schonPruefen(); rechnen(); });
    form.addEventListener("change", (e) => {
      if (e.target.name === "baustelle") bstZeichnen();
      if (e.target.name === "an") e.target.closest(".am-pos").classList.toggle("aus", !e.target.checked);
      rechnen();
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
      const r = zeilen().map(lesen).filter((x) => x.an && x.text);
      const ohne = r.find((x) => x.menge == null);
      if (ohne) { alert(`Bei „${ohne.text.slice(0, 60)}“ fehlt die Menge. Bitte eintragen oder den Haken wegnehmen.`); return; }
      if (!r.length && !confirm("Keine Position angehakt. Trotzdem nur Baustelle und Angebotsdaten übernehmen?")) return;
      laeuft = true;
      const st = STAND[form.stand.value];
      const nr = form.nr.value.trim(), dat = isoOk(form.datum.value);
      let b = store.get(form.baustelle.value);
      const neu = !b;
      if (neu) {
        const bname = form.bname.value.trim();
        if (!bname) { laeuft = false; form.bname.focus(); return; }
        b = await store.speichern({
          typ: "baustelle", name: bname, kunde: form.bkunde.value.trim(), adresse: form.badresse.value.trim(),
          telefon: form.btelefon.value.trim(), email: form.bemail.value.trim(), status: st.status,
          ...(erg.mwst_prozent != null && erg.mwst_prozent !== preise.mwst(null) ? { mwst: String(erg.mwst_prozent).replace(".", ",") } : {}),
        });
      }
      const patch = {};
      if (!neu && form.ergaenzen?.checked) for (const [k, v] of [["kunde", erg.kunde], ["adresse", erg.adresse], ["telefon", erg.telefon], ["email", erg.email]]) if (v && !b[k]) patch[k] = v;
      // Angebotsdaten: bei einer bestehenden Baustelle mit eigenem (anderem) Angebot nicht überschreiben
      const fremd = !neu && b.angebotNr && b.angebotNr !== nr;
      if (nr && !fremd) {
        const netto = r2(r.reduce((s, x) => s + (x.preis != null ? x.menge * x.preis * (1 - (zahl(x.art === "arbeit" ? form.nachlassArbeit.value : form.nachlassMaterial.value) || 0) / 100) : 0), 0));
        Object.assign(patch, {
          angebotNr: nr, angebotDatum: dat || b.angebotDatum || heute(), angebotGesendet: dat || b.angebotGesendet || "", angebotAntwort: st.antwort,
          angebotBetrag: erg.summe_netto ?? netto,
          ...(form.einleitung.value.trim() && !b.angebotText ? { angebotText: form.einleitung.value.trim() } : {}),
          ...(st.keineRechnung && !b.rechnungNr ? { keineRechnung: true } : {}),
          // Erledigt/abgelehnt: die Baustelle ist damit auch fertig
          ...(!neu && st.status === "fertig" && b.status !== "fertig" ? { status: "fertig" } : {}),
        });
      }
      for (const [k, f] of [["nachlassMaterial", form.nachlassMaterial], ["nachlassArbeit", form.nachlassArbeit]]) if (zahl(f.value) && !zahl(b[k])) patch[k] = f.value.trim();
      if (Object.keys(patch).length) b = await store.speichern({ ...store.get(b.id), ...patch });

      for (const x of r) {
        await store.speichern({
          typ: "material", baustelleId: b.id, art: x.art, ...(x.artikel ? { artikelId: x.artikel.id } : {}),
          bezeichnung: x.text, menge: feldZahl(x.menge, 3), einheit: x.einheit || "Stk", preis: x.artikel?.ek || "", vk: preisFeld(x.preis),
          // Altes Angebot: nichts mehr zu bestellen
          status: "vorhanden", datum: dat || heute(), notiz: nr ? `aus Angebot ${nr}` : "aus altem Angebot", altAngebot: nr || name,
        });
      }
      // Fortlaufende Nummer: neue Angebote in der App nach der höchsten eingelesenen weiterzählen
      const n = /^\d+$/.test(nr) ? Number(nr) : null;
      const f = store.get("firma") || { id: "firma", typ: "firma" };
      if (n != null && n >= (zahl(f.nr_angebot) || 1)) await store.speichern({ ...f, nr_angebot: String(n + 1) });

      if (form.pdf.checked && ablage.datei) {
        try {
          await sync.jetzt(); // damit der Server die (evtl. neue) Baustelle kennt
          const res = await sync.roh("/api/datei/neu", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              baustelleId: b.id, art: "altangebot", mime: ablage.mime, datei: ablage.datei,
              name: nr ? `Angebot ${nr}${b.kunde ? " " + b.kunde : ""}${ablage.mime === "application/pdf" ? ".pdf" : ".jpg"}` : name,
              nummer: nr, belegDatum: dat ? dat.split("-").reverse().join(".") : "",
            }),
          }, 120000);
          const j = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(j.fehler || "Fehler " + res.status);
          sync.bald();
        } catch (e2) {
          alert("Das PDF selbst konnte nicht abgelegt werden – " + (e2.message === "Failed to fetch" || e2.name === "AbortError" ? "der Server zu Hause ist gerade nicht erreichbar." : e2.message) + "\n\nDie Positionen sind trotzdem übernommen.");
        }
      }
      ende(b.id);
    };
    bstZeichnen();
    rechnen();
    dialog.showModal();
  });
}
