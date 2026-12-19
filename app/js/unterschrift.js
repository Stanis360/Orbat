import { ic } from "./icons.js";
// Unterschrift am Handy: Regiebericht (Stunden + Material) oder Abnahme vom Kunden unterschreiben lassen.
// Das unterschriebene Dokument wird sofort festgehalten und als PDF in der Baustelle abgelegt.
import * as store from "./store.js";
import * as preise from "./preise.js";
import * as sync from "./sync.js";
import { mailDialog } from "./senden.js";
import { $, esc, zahl, fmt, euro, heute, datum, dialog } from "./ui.js";

export const ARTEN = { regie: "Regiebericht", abnahme: "Abnahme" };
const kurzDatum = (d) => (d ? new Date(d + "T12:00").toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }) : "");
const tagDanach = (d) => { const x = new Date(d + "T12:00"); x.setDate(x.getDate() + 1); return x.toLocaleDateString("sv-SE"); };
const imZeitraum = (d, von, bis) => !!d && (!von || d >= von) && (!bis || d <= bis);

export const unterschriften = (bId) => store.von("unterschrift", bId).sort((x, y) => (y.datum || "").localeCompare(x.datum || "") || y.updatedAt - x.updatedAt);
// Tage, die schon in einem unterschriebenen Regiebericht stehen (für die Markierung bei den Stunden)
export const regieUnterschrieben = (bId, tag) => store.von("unterschrift", bId).some((u) => u.art === "regie" && imZeitraum(tag, u.von, u.bis));

// ---------- Inhalt ----------
function inhaltRegie(b, von, bis) {
  const std = store.von("stunden", b.id).filter((s) => imZeitraum(s.datum, von, bis)).sort((x, y) => (x.datum || "").localeCompare(y.datum || "") || (x.von || "").localeCompare(y.von || ""));
  const mat = store.von("material", b.id).filter((m) => preise.artVon(m) === "material" && (m.status || "vorhanden") === "vorhanden" && imZeitraum(m.datum, von, bis))
    .sort((x, y) => (x.datum || "").localeCompare(y.datum || ""));
  return { std, mat, summe: std.reduce((s, x) => s + (zahl(x.stunden) || 0), 0) };
}
const arbeiten = (b) => store.von("material", b.id).filter((m) => preise.artVon(m) === "arbeit")
  .sort((x, y) => (x.datum || "").localeCompare(y.datum || "") || x.updatedAt - y.updatedAt);

export function dokumentHtml(b, u) {
  const f = store.get("firma") || {};
  const kopf = `<div class="u-firma"><b>${esc(f.name || "")}</b>${f.adresse ? "<br>" + esc(f.adresse).replace(/\n/g, "<br>") : ""}${f.kontakt ? "<br>" + esc(f.kontakt) : ""}</div>`;
  const zeit = u.von || u.bis ? (u.von === u.bis ? kurzDatum(u.von) : `${kurzDatum(u.von)} – ${kurzDatum(u.bis)}`) : "";
  const kunde = [b.kunde, b.adresse].filter(Boolean).join(" · ");
  let teil = "", satz = "";
  if (u.art === "regie") {
    const { std, mat, summe } = inhaltRegie(b, u.von, u.bis);
    const p = !!u.mitPreisen;
    const stdVk = std.reduce((s, x) => s + (preise.stdVk(x) || 0), 0), matVk = mat.reduce((s, x) => s + (preise.matVk(x) || 0), 0);
    teil = `<h3>Arbeitszeit (${fmt(summe)} h)</h3>
      ${std.length ? `<table><tr><th>Datum</th><th>Wer</th><th>Tätigkeit</th><th class="r">Std.</th>${p ? `<th class="r">€/h</th><th class="r">Betrag</th>` : ""}</tr>
      ${std.map((s) => `<tr><td>${kurzDatum(s.datum)}${s.von && s.bis ? `<br><small>${esc(s.von)}–${esc(s.bis)}</small>` : ""}</td><td>${esc(s.person || "")}</td><td>${esc(s.taetigkeit || "")}</td><td class="r">${fmt(zahl(s.stunden))}</td>${p ? `<td class="r">${zahl(s.stundenpreis) != null ? euro(zahl(s.stundenpreis)) : ""}</td><td class="r">${preise.stdVk(s) != null ? euro(preise.stdVk(s)) : ""}</td>` : ""}</tr>`).join("")}
      <tr class="summe"><td colspan="3">Summe</td><td class="r">${fmt(summe)}</td>${p ? `<td></td><td class="r">${euro(stdVk)}</td>` : ""}</tr></table>` : "<p>Keine Stunden in diesem Zeitraum.</p>"}
      <h3>Material</h3>
      ${mat.length ? `<table><tr><th>Datum</th><th>Material</th><th class="r">Menge</th>${p ? `<th class="r">€/Einh.</th><th class="r">Betrag</th>` : ""}</tr>
      ${mat.map((m) => `<tr><td>${kurzDatum(m.datum)}</td><td>${esc(m.bezeichnung)}</td><td class="r">${fmt(zahl(m.menge) || 0, 3)} ${esc(m.einheit || "")}</td>${p ? `<td class="r">${zahl(m.vk) != null ? euro(zahl(m.vk)) : ""}</td><td class="r">${preise.matVk(m) != null ? euro(preise.matVk(m)) : ""}</td>` : ""}</tr>`).join("")}
      ${p ? `<tr class="summe"><td colspan="4">Summe</td><td class="r">${euro(matVk)}</td></tr>` : ""}</table>` : "<p>Kein Material in diesem Zeitraum.</p>"}
      ${p && stdVk + matVk ? `<table class="endsumme"><tr class="summe"><td>Summe netto</td><td class="r">${euro(stdVk + matVk)}</td></tr></table>` : ""}`;
    satz = "Die oben aufgeführten Arbeitsstunden und Materialien werden bestätigt.";
  } else {
    const ar = arbeiten(b);
    teil = `<h3>Ausgeführte Arbeiten</h3>
      ${ar.length ? `<table><tr><th>Leistung</th><th class="r">Menge</th></tr>${ar.map((m) => `<tr><td>${esc(m.bezeichnung)}</td><td class="r">${fmt(zahl(m.menge) || 0, 3)} ${esc(m.einheit || "")}</td></tr>`).join("")}</table>`
        : `<p>${esc(b.angebotText || b.rechnungText || "Fliesenarbeiten laut Auftrag")}</p>`}
      <h3>Mängel / Restarbeiten</h3>
      <p class="u-maengel">${u.maengel ? esc(u.maengel).replace(/\n/g, "<br>") : "keine"}</p>`;
    satz = u.maengel ? "Die Arbeiten werden mit den oben genannten Mängeln / Restarbeiten abgenommen." : "Die Arbeiten wurden fertiggestellt und ohne Mängel abgenommen.";
  }
  return `<article class="bericht u-dok">
    ${kopf}
    <h1>${u.art === "regie" ? "Regiebericht" : "Abnahmeprotokoll"}</h1>
    <p><b>Baustelle:</b> ${esc(b.name)}${kunde ? `<br><b>Auftraggeber:</b> ${esc(kunde)}` : ""}${zeit ? `<br><b>Zeitraum:</b> ${zeit}` : ""}</p>
    ${teil}
    <p class="u-satz">${satz}</p>
    <div class="u-unterschrift">
      <div class="u-feld"><img src="${u.bild}" alt="Unterschrift"><div class="u-linie">${esc(u.name)}</div>
        <small>Unterschrift Auftraggeber · ${kurzDatum(u.datum)}${u.zeit ? ", " + esc(u.zeit) + " Uhr" : ""}</small></div>
    </div>
  </article>`;
}

// ---------- Unterschriftsfeld ----------
function feld(canvas) {
  const ctx = canvas.getContext("2d");
  let striche = 0, malt = false, letzter = null;
  const einrichten = () => {
    const r = canvas.getBoundingClientRect(), d = window.devicePixelRatio || 1;
    canvas.width = Math.round(r.width * d); canvas.height = Math.round(r.height * d);
    ctx.setTransform(d, 0, 0, d, 0, 0);
    Object.assign(ctx, { lineWidth: 2.4, lineCap: "round", lineJoin: "round", strokeStyle: "#111", fillStyle: "#111" });
    striche = 0;
  };
  const punkt = (e) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  canvas.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    malt = true; letzter = punkt(e);
    ctx.beginPath(); ctx.arc(letzter.x, letzter.y, 1.2, 0, Math.PI * 2); ctx.fill();
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!malt) return;
    for (const ev of e.getCoalescedEvents?.() || [e]) {
      const p = punkt(ev), mitte = { x: (letzter.x + p.x) / 2, y: (letzter.y + p.y) / 2 };
      ctx.beginPath(); ctx.moveTo(letzter.mx ?? letzter.x, letzter.my ?? letzter.y);
      ctx.quadraticCurveTo(letzter.x, letzter.y, mitte.x, mitte.y); ctx.stroke();
      letzter = { ...p, mx: mitte.x, my: mitte.y };
    }
  });
  const ende = () => { if (malt) striche++; malt = false; };
  canvas.addEventListener("pointerup", ende);
  canvas.addEventListener("pointercancel", ende);
  einrichten();
  return {
    leer: () => striche === 0,
    loeschen: einrichten,
    // Auf max. 640 px Breite verkleinert (reicht für den Druck), durchsichtiger Hintergrund
    bild() {
      const b = Math.min(640, canvas.width), h = Math.round((canvas.height * b) / canvas.width);
      const c = document.createElement("canvas"); c.width = b; c.height = h;
      c.getContext("2d").drawImage(canvas, 0, 0, b, h);
      return c.toDataURL("image/png");
    },
  };
}

// ---------- PDF ablegen ----------
export async function pdfAblegen(u) {
  const b = store.get(u.baustelleId);
  const html = u.html || dokumentHtml(b, u);
  await sync.jetzt();
  const res = await sync.roh("/api/dokument/pdf", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ baustelleId: b.id, art: "unterschrift", nummer: u.id, datum: u.datum, titel: titel(b, u), html }),
  }, 120000);
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.fehler || "Fehler " + res.status);
  // Das PDF ist jetzt die feste Fassung – die HTML-Kopie wird nicht mehr gebraucht
  await store.speichern({ ...(store.get(u.id) || u), html: "", dateiId: j.id });
  sync.bald();
  return j;
}
const titel = (b, u) => `${u.art === "regie" ? "Regiebericht" : "Abnahmeprotokoll"} ${u.art === "regie" && u.von ? (u.von === u.bis ? kurzDatum(u.von) : `${kurzDatum(u.von)}-${kurzDatum(u.bis)}`) : kurzDatum(u.datum)} – ${b.name} (unterschrieben)`;
const fehlerText = (e) => (e.message === "Failed to fetch" || e.name === "AbortError" ? "der Server zu Hause ist gerade nicht erreichbar" : e.message);

async function senden(b, u, datei) {
  const f = store.get("firma") || {};
  const was = u.art === "regie" ? "den unterschriebenen Regiebericht" : "das unterschriebene Abnahmeprotokoll";
  return mailDialog({
    titel: `${ARTEN[u.art]} an Kunden senden`,
    an: b.email || "",
    betreff: `${u.art === "regie" ? "Regiebericht" : "Abnahmeprotokoll"} – ${b.name}`,
    text: `Guten Tag${b.kunde ? " " + b.kunde : ""},\n\nanbei erhalten Sie ${was} für „${b.name}“ zu Ihren Unterlagen.\n\nMit freundlichen Grüßen\n${[f.name, f.kontakt].filter(Boolean).join("\n")}`,
    anhaenge: [{ id: datei.id, name: datei.name, an: true }],
    oben: b.email ? "" : `<p class="warnbox klein">Für diese Baustelle ist noch keine E-Mail-Adresse eingetragen.</p>`,
  });
}

// ---------- Dialog ----------
export function unterschreiben(b, nachher) {
  const alle = unterschriften(b.id);
  const letzteRegie = alle.filter((u) => u.art === "regie" && u.bis).sort((x, y) => y.bis.localeCompare(x.bis))[0];
  const tage = store.von("stunden", b.id).map((s) => s.datum).filter(Boolean).sort();
  const vonStd = letzteRegie ? tagDanach(letzteRegie.bis) : tage[0] || b.beginn || heute();
  const bisStd = [heute(), tage.at(-1) || ""].sort().at(-1);
  dialog.innerHTML = `
    <form method="dialog" class="dlg u-dlg">
      <h3>Unterschreiben lassen</h3>
      <div class="filter" role="radiogroup">
        <label class="chip"><input type="radio" name="art" value="regie" checked hidden> Regiebericht</label>
        <label class="chip"><input type="radio" name="art" value="abnahme" hidden> Abnahme</label>
      </div>
      <div class="felder">
        <label class="feld halb" data-nur="regie"><span>Von</span><input type="date" name="von" value="${esc(vonStd)}"></label>
        <label class="feld halb" data-nur="regie"><span>Bis</span><input type="date" name="bis" value="${esc(bisStd)}"></label>
        <label class="feld check" data-nur="regie"><input type="checkbox" name="mitPreisen"><span>Mit Preisen</span></label>
        <label class="feld" data-nur="abnahme" hidden><span>Mängel / Restarbeiten (leer = keine)</span><textarea name="maengel" rows="2" placeholder="z.B. 1 Fliese Wand Dusche tauschen, Silikon WC nachziehen"></textarea></label>
      </div>
      <details class="u-vorschau" open><summary>Das wird unterschrieben</summary><div data-vorschau></div></details>
      <label class="feld"><span>Name des Unterzeichners</span><input name="name" value="${esc(b.kunde || "")}" autocomplete="off" required></label>
      <div class="u-flaeche"><canvas aria-label="Hier unterschreiben"></canvas><span class="u-hinweis">Hier mit dem Finger unterschreiben</span>
        <button type="button" class="btn klein-btn" data-leeren>Löschen</button></div>
      <p class="dlg-info" data-info></p>
      <div class="dlg-knoepfe"><span class="platz"></span>
        <button type="button" class="btn" data-abbrechen>Abbrechen</button>
        <button type="submit" class="btn primaer">${ic("check")} Unterschrift speichern</button>
      </div>
    </form>`;
  const form = $("form", dialog);
  const canvas = $("canvas", form);
  dialog.showModal();
  const f = feld(canvas);
  const info = (t) => ($("[data-info]", form).textContent = t);
  const art = () => form.querySelector("[name=art]:checked").value;
  const vorschau = () => {
    const a = art();
    form.querySelectorAll(".filter .chip").forEach((c) => c.classList.toggle("aktiv", c.querySelector("input").checked));
    form.querySelectorAll("[data-nur]").forEach((el) => (el.hidden = el.dataset.nur !== a));
    let html;
    if (a === "regie") {
      const { std, mat, summe } = inhaltRegie(b, form.von.value, form.bis.value);
      html = `<p><b>${fmt(summe)} h</b> an ${new Set(std.map((s) => s.datum)).size} Tag(en)${mat.length ? `, ${mat.length} Material` : ""}</p>
        <ul>${std.map((s) => `<li>${esc(datum(s.datum))} · ${esc(s.person || "")} · ${fmt(zahl(s.stunden))} h${s.taetigkeit ? " · " + esc(s.taetigkeit) : ""}</li>`).join("")}
        ${mat.map((m) => `<li>${esc(m.bezeichnung)} · ${fmt(zahl(m.menge) || 0, 3)} ${esc(m.einheit || "")}</li>`).join("")}</ul>`;
      if (!std.length && !mat.length) html = `<p class="warn">In diesem Zeitraum sind keine Stunden und kein Material eingetragen.</p>`;
      const doppelt = alle.filter((u) => u.art === "regie" && u.von <= form.bis.value && u.bis >= form.von.value);
      if (doppelt.length) html += `<p class="warn klein">${ic("triangle-alert")} Ein Teil dieses Zeitraums ist schon unterschrieben (${doppelt.map((u) => kurzDatum(u.von) + "–" + kurzDatum(u.bis)).join(", ")}).</p>`;
    } else {
      const ar = arbeiten(b);
      html = ar.length ? `<ul>${ar.map((m) => `<li>${esc(m.bezeichnung)} · ${fmt(zahl(m.menge) || 0, 3)} ${esc(m.einheit || "")}</li>`).join("")}</ul>` : `<p>Fliesenarbeiten laut Auftrag (keine einzelnen Arbeiten eingetragen).</p>`;
      html += `<p class="klein">${form.maengel.value.trim() ? "Abnahme mit den eingetragenen Mängeln / Restarbeiten." : "Abnahme ohne Mängel."}</p>`;
    }
    $("[data-vorschau]", form).innerHTML = html;
  };
  form.addEventListener("change", vorschau);
  form.addEventListener("input", (e) => { if (e.target.name === "maengel") vorschau(); });
  $("[data-leeren]", form).onclick = () => f.loeschen();
  canvas.addEventListener("pointerdown", () => info(""));
  $("[data-abbrechen]", form).onclick = () => dialog.close();
  dialog.onclose = null;
  vorschau();
  let laeuft = false;
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (laeuft) return;
    if (f.leer()) return info("Bitte zuerst im Feld unterschreiben lassen.");
    if (!form.name.value.trim()) return info("Bitte den Namen des Unterzeichners eintragen.");
    const a = art();
    if (a === "regie" && (!form.von.value || !form.bis.value || form.von.value > form.bis.value)) return info("Bitte den Zeitraum prüfen.");
    laeuft = true;
    const knopf = form.querySelector("button[type=submit]");
    knopf.disabled = true; knopf.textContent = "Speichert …";
    const jetzt = new Date();
    const u = {
      typ: "unterschrift", baustelleId: b.id, art: a, name: form.name.value.trim(), datum: heute(),
      zeit: jetzt.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }), bild: f.bild(),
      ...(a === "regie" ? { von: form.von.value, bis: form.bis.value, mitPreisen: form.mitPreisen.checked } : { maengel: form.maengel.value.trim() }),
    };
    // Inhalt jetzt festhalten: was unterschrieben wurde, ändert sich nicht mehr, auch wenn später Stunden geändert werden
    u.html = dokumentHtml(store.get(b.id), u);
    const rec = await store.speichern(u);
    let datei = null, fehler = "";
    try { datei = await pdfAblegen(rec); } catch (err) { fehler = fehlerText(err); }
    ergebnis(store.get(b.id), store.get(rec.id), datei, fehler, nachher);
  };
}

// Nach dem Unterschreiben: senden, Baustelle auf fertig setzen
function ergebnis(b, u, datei, fehler, nachher) {
  const fertigFrage = u.art === "abnahme" && b.status !== "fertig";
  dialog.innerHTML = `
    <form method="dialog" class="dlg">
      <h3>✓ Unterschrieben</h3>
      <p>${esc(ARTEN[u.art])} von ${esc(u.name)}, ${kurzDatum(u.datum)} ${esc(u.zeit || "")}.</p>
      ${datei ? `<p class="leise klein">Als PDF „${esc(datei.name)}“ bei der Baustelle abgelegt (Anhänge und Kundenordner).</p>`
        : `<p class="warnbox klein">Die Unterschrift ist gespeichert, aber das PDF ist noch nicht abgelegt: ${esc(fehler)}. Das geht später bei der Baustelle unter „Unterschrieben“ → „PDF ablegen“.</p>`}
      <div class="dlg-knoepfe u-ende"><span class="platz"></span>
        ${fertigFrage ? `<button type="button" class="btn" data-fertig>Baustelle auf „Fertig“</button>` : ""}
        ${datei ? `<button type="button" class="btn" data-senden>${ic("mail")} An Kunden senden</button>` : ""}
        <button type="submit" class="btn primaer">Schließen</button>
      </div>
    </form>`;
  const form = $("form", dialog);
  form.onsubmit = (e) => { e.preventDefault(); dialog.close(); };
  dialog.onclose = () => { dialog.onclose = null; nachher?.(); };
  $("[data-fertig]", form)?.addEventListener("click", async (e) => {
    await store.speichern({ ...store.get(b.id), status: "fertig", ende: store.get(b.id).ende || heute() });
    e.target.disabled = true; e.target.textContent = "✓ Fertig";
  });
  $("[data-senden]", form)?.addEventListener("click", async () => {
    dialog.onclose = null;
    dialog.close();
    const ok = await senden(b, u, datei);
    if (ok) await store.speichern({ ...store.get(u.id), gesendet: heute() });
    nachher?.();
  });
}

// ---------- Liste bei der Baustelle ----------
export function unterschriftenKarte(b) {
  const alle = unterschriften(b.id);
  if (!alle.length) return "";
  return `<h2>Unterschrieben (${alle.length})</h2>
    <div class="karte liste-kompakt">${alle.map((u) => `<div class="zeile datei" data-u="${u.id}" role="button" tabindex="0">
      <span class="datei-name">${u.art === "regie" ? ic("timer") : ic("circle-check")} ${esc(ARTEN[u.art])}${u.art === "regie" && u.von ? ` ${kurzDatum(u.von)}${u.bis !== u.von ? "–" + kurzDatum(u.bis) : ""}` : ""}
        <small class="leise">${esc([`von ${u.name}`, `${kurzDatum(u.datum)} ${u.zeit || ""}`.trim(), u.art === "abnahme" && (u.maengel ? "mit Mängeln" : "ohne Mängel"), u.gesendet && "gesendet " + kurzDatum(u.gesendet)].filter(Boolean).join(" · "))}</small></span>
      ${u.dateiId ? "" : `<button class="btn klein-btn" data-u-pdf="${u.id}">PDF ablegen</button>`}
    </div>`).join("")}</div>`;
}

export function unterschriftenVerknuepfen(ziel, oeffnen, nachher) {
  ziel.querySelectorAll("[data-u]").forEach((el) => (el.onclick = (e) => {
    if (e.target.closest("[data-u-pdf]")) return;
    const u = store.get(el.dataset.u);
    const d = u?.dateiId && store.get(u.dateiId);
    if (d) oeffnen(d);
    else alert("Das PDF ist noch nicht abgelegt – bitte „PDF ablegen“ antippen, sobald der Server zu Hause erreichbar ist.");
  }));
  ziel.querySelectorAll("[data-u-pdf]").forEach((el) => (el.onclick = async () => {
    el.disabled = true; el.textContent = "Legt ab …";
    try { await pdfAblegen(store.get(el.dataset.uPdf)); nachher?.(); }
    catch (err) { alert("PDF nicht abgelegt: " + fehlerText(err)); el.disabled = false; el.textContent = "PDF ablegen"; }
  }));
}
