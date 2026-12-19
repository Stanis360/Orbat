import { ic } from "./icons.js";
// Steckbrief einer Baustelle: was wurde verlegt (Fliese mit Charge/Kaliber, Fuge, Silikon, Kleber …)
// und was liegt noch beim Kunden – für Reparaturen und Nachbestellungen, auch Jahre später.
import * as store from "./store.js";
import * as preise from "./preise.js";
import { istFliese } from "./kontrolle.js";
import { $, esc, zahl, fmt, formular } from "./ui.js";

// Reihenfolge = Anzeige; die erste passende Gruppe gewinnt
const GRUPPEN = [
  ["fliesen", "Fliesen", (m) => istFliese(m)],
  ["sockel", "Sockel", (m) => /sockel/i.test(m.bezeichnung)],
  ["fuge", "Fuge", (m) => /fug/i.test(m.bezeichnung) && !/kreuz|keil|band/i.test(m.bezeichnung), "fugenfarbe"],
  ["silikon", "Silikon", (m) => /silikon|silicon/i.test(m.bezeichnung), "silikonfarbe"],
  ["kleber", "Kleber", (m) => /kleber|klebe|flex/i.test(m.bezeichnung)],
  ["abdichtung", "Abdichtung", (m) => /abdicht|dichtband|dichtecke|manschette|flüssigfolie|fluessigfolie|dichtschl/i.test(m.bezeichnung)],
  ["profile", "Profile", (m) => /profil|schiene|kante/i.test(m.bezeichnung)],
];
const lieferantVon = (m) => (m.artikelId && store.get(m.artikelId)?.lieferant) || String(m.notiz || "").split(",")[0].trim().replace(/^aus (Diktat|Maßen)$/i, "");
const chargen = (m) => String(m.charge || "").split(",").map((t) => t.trim()).filter(Boolean);

export function steckbrief(b) {
  const material = store.von("material", b.id).filter((m) => preise.artVon(m) === "material")
    .sort((x, y) => (x.datum || "").localeCompare(y.datum || "") || x.updatedAt - y.updatedAt);
  const gruppen = GRUPPEN.map(([k, name, passt, farbe]) => ({ k, name, farbe: farbe ? b[farbe] || "" : "", liste: [] }));
  for (const m of material) {
    const i = GRUPPEN.findIndex(([, , passt]) => passt(m));
    if (i >= 0) gruppen[i].liste.push(m);
  }
  return gruppen;
}

// Alles, was die Suche auf der Startseite finden soll (Material, Artikelnummer, Charge, Farben, Reste)
export function suchTeile(b) {
  const teile = store.von("material", b.id).filter((m) => preise.artVon(m) === "material")
    .map((m) => [m.bezeichnung, m.artnr && "Nr. " + m.artnr, m.charge && "Charge " + m.charge, m.kaliber && "Kal. " + m.kaliber].filter(Boolean).join(" · "));
  for (const [k, l] of [["fugenfarbe", "Fugenfarbe"], ["silikonfarbe", "Silikonfarbe"], ["reste", "Reste beim Kunden"], ["steckbriefNotiz", "Steckbrief"]]) if (b[k]) teile.push(`${l}: ${b[k]}`);
  return teile;
}

// Dasselbe Material aus mehreren Lieferungen (gleiche Artikelnummer oder gleicher Name) wird eine Zeile:
// Menge zusammen, alle Chargen zusammen – verschiedene Chargen heißt: Farbton kann abweichen
const nameNorm = (t) => String(t || "").toLowerCase().replace(/\b(cm|mm|rett|rektifiziert)\b/g, "").replace(/[^a-z0-9äöüß]/g, "");
function zusammenfassen(liste) {
  const nachNr = new Map(), eintraege = new Map();
  for (const m of liste) {
    const nr = String(m.artnr || "").replace(/\s/g, "").toLowerCase();
    const k = (nr && nachNr.get(nr)) || nameNorm(m.bezeichnung);
    if (nr && !nachNr.has(nr)) nachNr.set(nr, k);
    if (!eintraege.has(k)) eintraege.set(k, { name: m.bezeichnung, mengen: new Map(), chargen: new Set(), kaliber: new Set(), artnr: "", lieferant: "", ohneCharge: false });
    const e = eintraege.get(k);
    if (m.artnr && !e.artnr) { e.artnr = m.artnr; e.name = m.bezeichnung; } // Name aus dem Angebot (mit Artikelnummer) ist meist der vollständige
    const einh = m.einheit || "";
    e.mengen.set(einh, (e.mengen.get(einh) || 0) + (zahl(m.menge) || 0));
    chargen(m).forEach((c) => e.chargen.add(c));
    String(m.kaliber || "").split(",").map((x) => x.trim()).filter(Boolean).forEach((x) => e.kaliber.add(x));
    if (!m.charge) e.ohneCharge = true;
    e.lieferant ||= lieferantVon(m);
  }
  return [...eintraege.values()];
}
const zeile = (e) => {
  const ch = [...e.chargen], ka = [...e.kaliber];
  const teile = [[...e.mengen].map(([einh, mg]) => `${fmt(mg, 3)} ${einh}`.trim()).join(" + "), ch.length && `Charge ${ch.join(", ")}`, ka.length && `Kal. ${ka.join(", ")}`, e.artnr && `Nr. ${e.artnr}`, e.lieferant].filter(Boolean);
  return `<div class="sb-eintrag"><b>${esc(e.name)}</b><small class="leise">${esc(teile.join(" · "))}</small>
    ${ch.length > 1 ? `<small class="sb-warn">${ic("triangle-alert")} ${ch.length} verschiedene Chargen – Farbton kann abweichen, nicht gemischt verlegen</small>` : ""}
    ${ka.length > 1 ? `<small class="sb-warn">${ic("triangle-alert")} ${ka.length} verschiedene Kaliber – Fliesen sind nicht ganz gleich groß</small>` : ""}</div>`;
};

export function steckbriefKarte(b) {
  const gr = steckbrief(b).filter((g) => g.liste.length || g.farbe).map((g) => ({ ...g, eintraege: zusammenfassen(g.liste) }));
  const fliesenOhneCharge = gr.filter((g) => g.k === "fliesen" || g.k === "sockel").flatMap((g) => g.eintraege).filter((e) => !e.chargen.size).length;
  const leer = !gr.length && !b.reste && !b.steckbriefNotiz;
  return `<div class="karte steckbrief" id="steckbrief">
    <div class="zeile"><b>Steckbrief</b><button class="btn klein-btn" id="steckbrief-bearbeiten">${ic("pencil")} Ergänzen</button></div>
    <p class="leise klein">Was hier verlegt wurde – für Reparaturen und Nachbestellungen. Die Suche auf der Startseite findet es auch Jahre später (z.B. Fliese, Charge, Fugenfarbe).</p>
    ${leer ? `<p class="leise klein">Noch leer. Fliesen, Fuge, Silikon und Kleber kommen von selbst aus dem Material; Charge und Kaliber liest die KI vom Lieferschein.</p>` : ""}
    ${gr.map((g) => `<div class="sb-gruppe"><span class="sb-titel">${g.name}</span><div>
      ${g.eintraege.map(zeile).join("")}
      ${g.farbe ? `<div class="sb-eintrag"><b>Farbe: ${esc(g.farbe)}</b></div>` : ""}
    </div></div>`).join("")}
    ${b.reste ? `<div class="sb-gruppe"><span class="sb-titel">Reste beim Kunden</span><div><div class="sb-eintrag">${esc(b.reste)}</div></div></div>` : ""}
    ${b.steckbriefNotiz ? `<div class="sb-gruppe"><span class="sb-titel">Notiz</span><div><div class="sb-eintrag sb-notiz">${esc(b.steckbriefNotiz)}</div></div></div>` : ""}
    ${fliesenOhneCharge ? `<p class="leise klein">${ic("lightbulb")} Bei ${fliesenOhneCharge === 1 ? "einer Fliese" : fliesenOhneCharge + " Fliesen"} fehlt noch die Charge – steht auf dem Karton oder dem Lieferschein („${ic("pencil")} Ergänzen“).</p>` : ""}
  </div>`;
}

export async function steckbriefBearbeiten(b, nachher) {
  const gr = steckbrief(b);
  const fliesen = gr.filter((g) => g.k === "fliesen" || g.k === "sockel").flatMap((g) => g.liste);
  const kurz = (t) => (t.length > 38 ? t.slice(0, 36) + "…" : t);
  const werte = { fugenfarbe: b.fugenfarbe || "", silikonfarbe: b.silikonfarbe || "", reste: b.reste || "", steckbriefNotiz: b.steckbriefNotiz || "" };
  for (const m of fliesen) Object.assign(werte, { [`c_${m.id}`]: m.charge || "", [`k_${m.id}`]: m.kaliber || "" });
  const erg = await formular({
    titel: "Steckbrief ergänzen",
    werte,
    felder: [
      ...fliesen.flatMap((m) => [
        { n: `c_${m.id}`, l: `${kurz(m.bezeichnung)} (${fmt(zahl(m.menge) || 0, 3)} ${m.einheit || ""}${m.datum ? ", " + new Date(m.datum + "T12:00").toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" }) : ""}) – Charge`, halb: true, platzhalter: "z.B. L2611" },
        { n: `k_${m.id}`, l: "Kaliber", halb: true, platzhalter: "z.B. 3" },
      ]),
      { n: "fugenfarbe", l: "Fugenfarbe (Produkt und Farbe)", halb: true, platzhalter: "z.B. Mapei 112 Mittelgrau" },
      { n: "silikonfarbe", l: "Silikonfarbe", halb: true, platzhalter: "z.B. Sopro 15 grau" },
      { n: "reste", l: "Reste beim Kunden", platzhalter: "z.B. 1 Karton 60x60 und ½ Sack Fuge im Keller" },
      { n: "steckbriefNotiz", l: "Notiz (z.B. Verlegemuster, Fugenbreite, Abdichtung bis wohin)", typ: "textarea" },
    ],
  });
  if (!erg) return;
  for (const m of fliesen) {
    const akt = store.get(m.id);
    if (!akt) continue;
    const charge = erg[`c_${m.id}`], kaliber = erg[`k_${m.id}`];
    if (charge !== (akt.charge || "") || kaliber !== (akt.kaliber || "")) await store.speichern({ ...akt, charge, kaliber });
  }
  await store.speichern({ ...store.get(b.id), fugenfarbe: erg.fugenfarbe, silikonfarbe: erg.silikonfarbe, reste: erg.reste, steckbriefNotiz: erg.steckbriefNotiz });
  nachher?.();
}

export function steckbriefVerknuepfen(ziel, b, nachher) {
  const k = $("#steckbrief-bearbeiten", ziel);
  if (k) k.onclick = () => steckbriefBearbeiten(store.get(b.id), nachher);
}
