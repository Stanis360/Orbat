import { ic } from "./icons.js";
// E-Mails über den Server (dein Gmail) senden: Angebot an Kunden, Bestellung an Lieferanten
import * as sync from "./sync.js";
import { $, esc, dialog } from "./ui.js";

async function anfrage(pfad, daten, ms = 60000) {
  const res = await sync.roh(pfad, daten ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(daten) } : {}, ms);
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.fehler || "Fehler " + res.status);
  return j;
}
const nichtErreichbar = (e) => (e.message === "Failed to fetch" || e.name === "AbortError" ? "Der Server zu Hause ist gerade nicht erreichbar – E-Mails gehen nur, wenn der PC erreichbar ist." : e.message);

export async function mailEinstellungen() {
  try { return await anfrage("/api/mail/status", null, 8000); } catch { return null; }
}

// Dialog: Empfänger, Betreff, Text, Anhänge prüfen und senden.
// extra(form): optional, um weitere Felder einzubauen (z.B. Positionen bei der Bestellung)
// Gibt true zurück, wenn gesendet wurde.
export function mailDialog({ titel = "E-Mail senden", an = "", betreff = "", text = "", anhaenge = [], oben = "", beiStart, vorSenden }) {
  return new Promise((fertig) => {
    dialog.innerHTML = `
      <form method="dialog" class="dlg mail-dlg">
        <h3>${esc(titel)}</h3>
        ${oben}
        <label class="feld"><span>An</span><input name="an" type="email" multiple value="${esc(an)}" placeholder="name@beispiel.it" autocomplete="off"></label>
        <label class="feld"><span>Betreff</span><input name="betreff" value="${esc(betreff)}"></label>
        <label class="feld"><span>Text</span><textarea name="text" rows="10">${esc(text)}</textarea></label>
        ${anhaenge.length ? `<div class="feld"><span>Anhänge</span>${anhaenge.map((a, i) => `
          <label class="feld check"><input type="checkbox" name="anh" value="${i}" ${a.an ? "checked" : ""}><span>${esc(a.name)}</span></label>`).join("")}</div>` : ""}
        <p class="dlg-info" data-info></p>
        <div class="dlg-knoepfe"><span class="platz"></span>
          <button type="button" class="btn" data-abbrechen>Abbrechen</button>
          <button type="submit" class="btn primaer">${ic("send")} Senden</button>
        </div>
      </form>`;
    const form = $("form", dialog);
    let erledigt = false;
    const ende = (ok) => { if (erledigt) return; erledigt = true; if (dialog.open) dialog.close(); fertig(ok); };
    $("[data-abbrechen]", form).onclick = () => ende(false);
    dialog.onclose = () => ende(false);
    form.onsubmit = async (e) => {
      e.preventDefault();
      const knopf = form.querySelector("button[type=submit]");
      knopf.disabled = true; knopf.textContent = "Sende …";
      $("[data-info]", form).textContent = "";
      try {
        if (vorSenden && (await vorSenden(form)) === false) { knopf.disabled = false; knopf.innerHTML = ic("send") + " Senden"; return; }
        const dateiIds = [...form.querySelectorAll("[name=anh]:checked")].map((c) => anhaenge[c.value].id);
        await anfrage("/api/mail/senden", { an: form.an.value, betreff: form.betreff.value, text: form.text.value, dateiIds });
        ende(true);
      } catch (err) {
        $("[data-info]", form).textContent = nichtErreichbar(err);
        knopf.disabled = false; knopf.innerHTML = ic("send") + " Senden";
      }
    };
    beiStart?.(form);
    dialog.showModal();
  });
}
