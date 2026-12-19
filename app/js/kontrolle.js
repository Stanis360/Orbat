import { ic } from "./icons.js";
// Kontrolle beim Angebot (und bei Rechnung/Aufstellung): Preise gegen die Belege der Lieferanten,
// Fliesenmenge gegen die Maße. Nur zum Prüfen – kommt nicht aufs Dokument.
import * as store from "./store.js";
import * as preise from "./preise.js";
import { esc, zahl, fmt, euro } from "./ui.js";

const r2 = (n) => Math.round(n * 100) / 100;
const pf = (n) => Number(n).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const preisFeld = (n) => Number(n).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false });
const gleich = (a, b) => a != null && b != null && Math.abs(a - b) < 0.005;
const prozent = (ek, vk) => (ek ? Math.round(((vk - ek) / ek) * 100) : null);

// ---------- Preise ----------
// Listen- und Rabattpreis: gemerkt beim Einlesen; ältere Einträge haben nur den Kundenpreis mit Quelle
export const listeVon = (m) => zahl(m.listenpreis) ?? (m.vkQuelle === "liste" ? zahl(m.vk) : null);
export const rabattVon = (m) => zahl(m.rabattpreis) ?? (m.vkQuelle === "rabatt" ? zahl(m.vk) : null);

function preisPruefung(m) {
  const ek = zahl(m.preis), vk = zahl(m.vk), liste = listeVon(m), rabatt = rabattVon(m);
  const menge = zahl(m.menge) || 0, belegMenge = zahl(m.belegMenge);
  const hand = m.vkQuelle === "hand";
  const hin = [];
  // Retouren: die Menge ist schon abgezogen – zum Vergleich mit dem Beleg wieder dazurechnen
  const zurueck = retourMenge(m);
  // Kundenpreis: Rabattpreis vor Listenpreis
  const soll = rabatt != null ? { vk: rabatt, q: "rabatt", name: "Rabattangebot" } : liste != null ? { vk: liste, q: "liste", name: "Listenpreis" } : null;
  if (vk == null) {
    if (soll) hin.push({ stufe: "warn", text: `ohne Kundenpreis – fehlt im Dokument (${soll.name}: ${pf(soll.vk)})`, vorschlag: soll });
  } else if (soll && !gleich(vk, soll.vk)) {
    const text = soll.q === "rabatt" ? `laut Rabattangebot ${pf(soll.vk)}` : `Listenpreis wäre ${pf(soll.vk)}`;
    hin.push({ stufe: hand ? "info" : "warn", text: hand ? `von Hand gesetzt – ${text}` : text, vorschlag: soll });
  }
  if (vk != null && ek != null && vk < ek - 0.005) hin.push({ stufe: "warn", text: `Kundenpreis unter dem Einkauf (${pf(ek)})` });
  if (ek == null && vk != null) hin.push({ stufe: "info", text: liste != null || rabatt != null ? "Einkauf fehlt – Netto-Angebot noch nicht eingelesen?" : "ohne Einkaufspreis" });
  if (zurueck) hin.push({ stufe: "info", text: `↩ ${fmt(zurueck, 3)} ${m.einheit || ""} zurück zum Lieferanten – nicht verrechnet` });
  if (belegMenge != null && Math.abs(belegMenge - menge - zurueck) > 1e-6) hin.push({ stufe: "info", text: `Menge laut Lieferant ${fmt(belegMenge, 3)} ${m.einheit || ""}`.trim() });
  return { m, ek, vk, liste, rabatt, menge, hin, auf: ek != null && vk != null ? prozent(ek, vk) : null };
}

// ---------- Fliesen gegen Maße ----------
const NICHT_FLAECHE = /sockel|umfang|silikon|acryl|jolly|leiste|stufe|abdicht|hochzug|kante|profil|schiene|fuge|gehrung|dichtband/i;
const BODEN = /boden|fu(ß|ss)boden|estrich|terrasse|balkon/i;
const WAND = /wand|wände|waende|spiegel/i;
const FLIESE_NICHT = /kleber|klebe|fug|silikon|abdicht|dicht|matte|profil|sockel|leiste|stufe|grundier|ausgleich|estrich|band|schiene|entkoppl|dämm|daemm|primer|spachtel|mörtel|moertel|reinig|verlegen|arbeit/i;
const M2 = /^(m²|m2|qm|mq|m\^2)$/i;
// Fliese = Material in m², das kein Kleber, Fugenmörtel, Profil usw. ist
export const istFliese = (m) => preise.artVon(m) === "material" && M2.test(String(m.einheit || "").trim()) && !FLIESE_NICHT.test(m.bezeichnung || "");
export const retourMenge = (m) => store.liste("retour", (r) => r.materialId === m.id).reduce((s, r) => s + (zahl(r.menge) || 0), 0);
const FORMAT = /(\d{1,3}(?:[.,]\d)?)\s*[x×\/*]\s*(\d{1,3}(?:[.,]\d)?)/i;
const formatVon = (t) => { const f = FORMAT.exec(t || ""); return f ? `${zahl(f[1])}x${zahl(f[2])}` : ""; };

// Fläche eines Maßes in m² (wie bei den Maßen: Fläche × Anzahl, Länge × Breite, Wand = Länge × Höhe)
function massFlaeche(m) {
  const l = zahl(m.laenge), b = zahl(m.breite), h = zahl(m.hoehe), n = zahl(m.anzahl) ?? 1, f = zahl(m.flaeche);
  if (f != null && (l == null || b == null)) return { f: f * n, wand: false };
  if (l != null && b != null) return { f: l * b * n, wand: false };
  if (l != null && h != null) return { f: l * h * n, wand: true };
  return null;
}

export function fliesenCheck(b) {
  const gemessen = { boden: { summe: 0, teile: new Map() }, wand: { summe: 0, teile: new Map() } };
  for (const m of store.von("mass", b.id)) {
    const text = `${m.bereich || ""} ${m.bezeichnung || ""}`;
    if (NICHT_FLAECHE.test(m.bezeichnung || "")) continue;
    const w = massFlaeche(m);
    if (!w || !w.f) continue;
    const art = BODEN.test(m.bezeichnung || "") ? "boden" : WAND.test(m.bezeichnung || "") ? "wand" : w.wand ? "wand" : BODEN.test(text) ? "boden" : WAND.test(text) ? "wand" : "boden";
    const g = gemessen[art];
    g.summe += w.f;
    const k = m.bereich || m.bezeichnung || "ohne Bereich";
    g.teile.set(k, (g.teile.get(k) || 0) + w.f);
  }
  const material = store.von("material", b.id);
  // Format → Boden/Wand aus anderen Einträgen (z.B. „Verlegen Bodenfliesen 60x60“)
  const formate = new Map();
  for (const m of material) {
    const fo = formatVon(m.bezeichnung);
    if (!fo) continue;
    const art = BODEN.test(m.bezeichnung) ? "boden" : WAND.test(m.bezeichnung) ? "wand" : "";
    if (art) formate.set(fo, formate.has(fo) && formate.get(fo) !== art ? "beides" : art);
  }
  const fliesen = { boden: [], wand: [], offen: [] };
  for (const m of material) {
    if (!istFliese(m)) continue;
    const menge = zahl(m.menge) || 0;
    if (!menge) continue;
    const fo = formate.get(formatVon(m.bezeichnung));
    const art = BODEN.test(m.bezeichnung) ? "boden" : WAND.test(m.bezeichnung) ? "wand" : fo === "boden" || fo === "wand" ? fo : "offen";
    fliesen[art].push({ m, menge });
  }
  // Nicht zuzuordnen: gehören dorthin, wo gemessen ist, aber noch keine Fliesen sind (z.B. nur Wandfliesen mit „Wand“ im Namen → Rest ist Boden)
  const leer = ["boden", "wand"].filter((a) => gemessen[a].summe && !fliesen[a].length);
  const nurGemessen = ["boden", "wand"].filter((a) => gemessen[a].summe);
  const ziel = leer.length === 1 ? leer[0] : nurGemessen.length === 1 ? nurGemessen[0] : "";
  if (ziel) fliesen[ziel].push(...fliesen.offen.splice(0));
  const zeilen = [];
  const summe = (l) => l.reduce((s, x) => s + x.menge, 0);
  const vergleich = (name, g, f, liste, extra = "") => {
    const teile = [...g.teile].map(([k, v]) => `${k} ${fmt(v)}`).join(" · ");
    const z = { name, gemessen: g.summe, fliesen: f, namen: liste.map((x) => x.m.bezeichnung), teile, extra };
    if (!g.summe) Object.assign(z, { stufe: "info", text: `keine Maße für ${name === "Wand" ? "die Wände" : "den Boden"} – Vergleich nicht möglich` });
    else if (!f) Object.assign(z, { stufe: "info", text: `noch keine ${name}fliesen im Material (in m²)` });
    else {
      const p = ((f - g.summe) / g.summe) * 100;
      z.prozent = p;
      if (p < -0.5) Object.assign(z, { stufe: "warn", text: `zu wenig – es fehlen ${fmt(g.summe - f)} m²` });
      else if (p < 5) Object.assign(z, { stufe: "warn", text: `knapp – nur ${fmt(Math.max(p, 0), 0)} % Verschnitt` });
      else if (p > 25) Object.assign(z, { stufe: "warn", text: `viel – ${fmt(p, 0)} % mehr als gemessen. Stimmt die Menge?` });
      else Object.assign(z, { stufe: "gut", text: `${fmt(p, 0)} % Verschnitt` });
    }
    zeilen.push(z);
  };
  const gB = gemessen.boden, gW = gemessen.wand;
  if (fliesen.offen.length && gB.summe && gW.summe) {
    // Nicht zuzuordnen: Boden und Wand zusammen vergleichen
    const alle = [...fliesen.boden, ...fliesen.offen, ...fliesen.wand];
    const g = { summe: gB.summe + gW.summe, teile: new Map([["Boden", gB.summe], ["Wand", gW.summe]]) };
    vergleich("Boden + Wand", g, summe(alle), alle, "Tipp: „Boden“ oder „Wand“ in den Namen der Fliese schreiben, dann wird getrennt geprüft.");
  } else {
    if (gB.summe || fliesen.boden.length) vergleich("Boden", gB, summe(fliesen.boden), fliesen.boden);
    if (gW.summe || fliesen.wand.length) vergleich("Wand", gW, summe(fliesen.wand), fliesen.wand);
    if (fliesen.offen.length) vergleich("Fliesen", { summe: 0, teile: new Map() }, summe(fliesen.offen), fliesen.offen);
  }
  // Nur Infos und kein einziger Vergleich: nichts anzeigen
  return zeilen.some((z) => z.fliesen) ? zeilen : [];
}

// ---------- Karte ----------
export function kontrolle(b) {
  const pos = store.von("material", b.id).filter((m) => preise.artVon(m) === "material")
    .sort((x, y) => (x.datum || "").localeCompare(y.datum || "") || x.updatedAt - y.updatedAt)
    .map(preisPruefung);
  const fl = fliesenCheck(b);
  const warn = pos.filter((p) => p.hin.some((h) => h.stufe === "warn")).length + fl.filter((z) => z.stufe === "warn").length;
  const mitBeiden = pos.filter((p) => p.ek != null && p.vk != null);
  const ek = r2(mitBeiden.reduce((s, p) => s + p.menge * p.ek, 0)), vk = r2(mitBeiden.reduce((s, p) => s + p.menge * p.vk, 0));
  const nachlass = zahl(b.nachlassMaterial) || 0;
  const vkN = r2(vk * (1 - nachlass / 100));
  return { pos, fl, warn, ek, vk, vkN, nachlass, ohneEk: pos.filter((p) => p.vk != null && p.ek == null).length };
}

export function kontrolleKarte(b) {
  const k = kontrolle(b);
  if (!k.pos.length && !k.fl.length) return "";
  const spalten = { liste: k.pos.some((p) => p.liste != null), rabatt: k.pos.some((p) => p.rabatt != null) };
  const zahlTeil = (l, v, klasse = "") => (v == null ? "" : `<span class="${klasse}"><small>${l}</small> ${pf(v)}</span>`);
  const posZeile = (p) => {
    const warnt = p.hin.some((h) => h.stufe === "warn");
    const abw = p.hin.find((h) => h.vorschlag);
    return `<div class="k-zeile ${warnt ? "auffaellig" : ""}" data-mat="${p.m.id}" role="button" tabindex="0" title="Antippen zum Bearbeiten">
      <div class="zeile"><b>${esc(p.m.bezeichnung)}</b><span class="leise">${fmt(p.menge, 3)} ${esc(p.m.einheit || "")}</span></div>
      <div class="k-preise">
        ${zahlTeil("Netto", p.ek)}${spalten.liste ? zahlTeil("Liste", p.liste) : ""}${spalten.rabatt ? zahlTeil("Rabatt", p.rabatt) : ""}
        ${p.vk != null ? zahlTeil("Kunde", p.vk, abw && abw.stufe === "warn" ? "falsch" : "kunde") : `<span class="falsch"><small>Kunde</small> –</span>`}
        ${p.auf != null ? `<span class="${p.auf < 0 ? "falsch" : ""}"><small>Aufschlag</small> ${p.auf > 0 ? "+" : ""}${p.auf} %</span>` : ""}
      </div>
      ${p.hin.map((h) => `<div class="k-hin ${h.stufe}">${h.stufe === "warn" ? ic("triangle-alert") : ic("info")} ${esc(h.text)}${h.vorschlag ? ` <button class="btn klein-btn" data-uebernehmen="${p.m.id}" data-vk="${h.vorschlag.vk}" data-q="${h.vorschlag.q}">Kunde ${pf(h.vorschlag.vk)} übernehmen</button>` : ""}</div>`).join("")}
    </div>`;
  };
  const flZeile = (z) => `<div class="k-zeile ${z.stufe === "warn" ? "auffaellig" : ""}">
      <div class="zeile"><b>${esc(z.name)}</b><span class="k-hin ${z.stufe}">${z.stufe === "warn" ? ic("triangle-alert") : z.stufe === "gut" ? ic("check") : ic("info")} ${esc(z.text)}</span></div>
      <div class="k-preise">${z.gemessen ? `<span><small>gemessen</small> ${fmt(z.gemessen)} m²</span>` : ""}${z.fliesen ? `<span><small>Fliesen</small> ${fmt(z.fliesen)} m²</span>` : ""}</div>
      ${z.teile ? `<small class="leise">Maße: ${esc(z.teile)}</small>` : ""}
      ${z.namen.length ? `<small class="leise">Material: ${z.namen.map(esc).join(", ")}</small>` : ""}
      ${z.extra ? `<small class="leise">${esc(z.extra)}</small>` : ""}
    </div>`;
  const auf = k.ek ? prozent(k.ek, k.vk) : null, aufN = k.ek ? prozent(k.ek, k.vkN) : null;
  return `<details class="karte kontrolle nicht-drucken" id="kontrolle" ${k.warn || store.getMeta("kontrolleOffen", false) ? "open" : ""}>
    <summary><b>Kontrolle: Preise und Mengen</b>
      <small class="leise">${k.warn ? `<span class="k-warn">${k.warn} auffällig</span>` : "✓ alles stimmig"}${auf != null ? ` · Material-Aufschlag ${auf > 0 ? "+" : ""}${auf} %` : ""} – kommt nicht aufs Dokument</small>
    </summary>
    ${k.fl.length ? `<h4>Fliesen gegen Maße</h4>${k.fl.map(flZeile).join("")}` : ""}
    ${k.pos.length ? `<h4>Material: Einkauf und Kundenpreis</h4>${k.pos.map(posZeile).join("")}` : ""}
    ${k.ek ? `<p class="k-summe">Material${k.ohneEk ? ` (ohne ${k.ohneEk} Pos. ohne Einkauf)` : ""}: Einkauf ${euro(k.ek)} · Kunde ${euro(k.vk)} · Aufschlag ${euro(k.vk - k.ek)} (${auf > 0 ? "+" : ""}${auf} %)
      ${k.nachlass ? `<br>nach ${fmt(k.nachlass)} % Nachlass: Kunde ${euro(k.vkN)} · Aufschlag ${euro(k.vkN - k.ek)} (${aufN > 0 ? "+" : ""}${aufN} %)` : ""}</p>` : ""}
  </details>`;
}

export function kontrolleVerknuepfen(ziel, b, neu) {
  const karte = ziel.querySelector("#kontrolle");
  if (!karte) return;
  karte.ontoggle = () => store.setMeta("kontrolleOffen", karte.open);
  karte.querySelectorAll("[data-uebernehmen]").forEach((el) => (el.onclick = async (e) => {
    e.stopPropagation();
    const m = store.get(el.dataset.uebernehmen);
    if (!m) return;
    await store.speichern({ ...m, vk: preisFeld(Number(el.dataset.vk)), vkQuelle: el.dataset.q });
    neu();
  }));
  karte.querySelectorAll("[data-mat]").forEach((el) => {
    const auf = () => { const m = store.get(el.dataset.mat); if (m) preise.materialBearbeiten(b, m); };
    el.onclick = auf;
    el.onkeydown = (e) => { if (e.key === "Enter" && e.target === el) auf(); };
  });
}
