// Maße → Angebot: aus den Maßen einer Baustelle Positionen mit Menge machen
// (z.B. Boden verlegen in m², Wände in m², Sockel und Silikon in m).
// Preise kommen aus der Preisliste. Was schon auf der Baustelle steht, wird
// ersetzt statt doppelt eingetragen – so kann man nach geänderten Maßen einfach
// noch einmal übernehmen. Angebot und Aufstellung lesen dieselben Positionen.
import * as store from "./store.js";
import * as preise from "./preise.js";
import { istFliese } from "./kontrolle.js";
import { $, esc, zahl, fmt, euro, heute, dialog } from "./ui.js";

const feldZahl = (n, st = 2) => (n == null || !isFinite(n) ? "" : Number(n).toLocaleString("de-DE", { minimumFractionDigits: 0, maximumFractionDigits: st, useGrouping: false }));
const preisFeld = (n) => (n == null || !isFinite(n) ? "" : Number(n).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false }));
const r2 = (n) => Math.round(n * 100) / 100;

const M2 = /^(m²|m2|qm|mq|m\^2)$/i;
const LFM = /^(m|lm|lfm|ml|lfdm|mtl)$/i;
// Welche Maße passen zur Einheit: Fläche (m²) oder Länge (m)
const einheitTyp = (e) => { const t = String(e || "").trim(); return M2.test(t) ? "m2" : LFM.test(t) ? "m" : ""; };

const ABZUG = /fenster|tür|tuer|öffnung|oeffnung|abzug|aussparung/i;
const BODEN = /boden|fu(ß|ss)boden|estrich|terrasse|balkon/i;
const WAND = /wand|wände|waende|spiegel/i;
export const ZWECKE = { boden: "Boden", wand: "Wand", sockel: "Sockel", silikon: "Silikon", abdichtung: "Abdichtung" };
// Welche Maße zu welcher Position gehören (Vorauswahl – im Fenster änderbar)
const ZWECK_TYP = { boden: "m2", wand: "m2", abdichtung: "m2", sockel: "m", silikon: "m" };
const PASST = { boden: ["boden"], wand: ["wand", "abzug"], sockel: ["sockel", "umfang"], silikon: ["silikon"], abdichtung: ["abdichtung"] };

const FLIESEN_ARBEIT = /fliese|verleg|format/i;
const NICHT_VERLEGEN = /abdicht|grundier|podest|stufe|sockel|silikon|spachtel|ausgleich|abbruch|gehrung/i;
// Fliesenformat aus dem Text, Seiten sortiert: „60 × 120 cm“ und „120x60“ → „60x120“
const FORMAT = /(\d{1,3}(?:[.,]\d)?)\s*[x×\/*]\s*(\d{1,3}(?:[.,]\d)?)/i;
const formatVon = (t) => { const f = FORMAT.exec(t || ""); return f ? [zahl(f[1]), zahl(f[2])].sort((a, b) => a - b).join("x") : ""; };
const formateIn = (t) => [...String(t || "").matchAll(new RegExp(FORMAT.source, "gi"))].map((f) => [zahl(f[1]), zahl(f[2])].sort((a, b) => a - b).join("x"));

// Wofür ist eine Arbeit (am Namen erkannt)?
function zweckVon(text) {
  const n = String(text || "");
  if (/sockel/i.test(n)) return "sockel";
  if (/silikon|dehnfug|elastisch/i.test(n)) return "silikon";
  if (/abdicht/i.test(n)) return "abdichtung";
  if (WAND.test(n)) return "wand";
  if (BODEN.test(n)) return "boden";
  return "";
}

// Dinge, die man in Metern abrechnet (Silikon, Acryl, Schiene, Jolly, Sockel, Stufen …)
export const LINEAR = /silikon|acryl|schiene|jolly|profil|sockel|leiste|kante|fuge|umfang|gehrung|stufe|dichtband/i;
// Länge eines solchen Maßes: Länge × Anzahl (eine zweite Angabe wie die Sockelhöhe zählt nicht mit),
// sonst der eingetragene Wert (z.B. im Feld „Fläche direkt“)
export function laengeVon(m) {
  const n = zahl(m.anzahl) || 1;
  const w = [m.laenge, m.flaeche, m.breite, m.hoehe].map(zahl).find((x) => x != null);
  return w != null ? w * n : null;
}
// Passen Maß und Arbeit vom Namen her zusammen? („Jolly“ ↔ „Jolly-Profil“, „Acryl“ ↔ „Acrylfugen“)
const STOPP = new Set(["wand", "wände", "boden", "fliesen", "verlegen", "meter", "raum", "decke"]);
const woerter = (t) => (String(t || "").toLowerCase().match(/[a-zäöüß]{4,}/g) || []).filter((w) => !STOPP.has(w));
const wortPasst = (bez, name) => {
  const n = String(name || "").toLowerCase(), b = String(bez || "").toLowerCase();
  return woerter(bez).some((w) => n.includes(w)) || woerter(name).some((w) => w.length >= 5 && b.includes(w));
};

// ---------- Maße lesen ----------
// Jedes Maß wird zu einem „Teil“ mit Wert in m² oder m. Boden mit Länge × Breite
// liefert zusätzlich den Umfang (für den Sockel, wenn kein Umfang gemessen ist).
export function teileVon(bId) {
  const teile = [];
  const masse = store.von("mass", bId).sort((x, y) => (x.bereich || "").localeCompare(y.bereich || "", "de") || x.updatedAt - y.updatedAt);
  for (const m of masse) {
    const l = zahl(m.laenge), b = zahl(m.breite), h = zahl(m.hoehe), f = zahl(m.flaeche), n = zahl(m.anzahl) || 1;
    const bez = (m.bezeichnung || "").trim(), raum = (m.bereich || "").trim();
    const name = [raum, bez].filter(Boolean).join(" · ") || "Maß";
    let flaeche = null, laenge = null, umfang = null, wandig = false;
    if (f != null && (l == null || b == null)) flaeche = f * n;
    else if (l != null && b != null) { flaeche = l * b * n; umfang = 2 * (l + b) * n; }
    else if (l != null && h != null) { flaeche = l * h * n; wandig = true; }
    else if (l != null) laenge = l * n;
    if (LINEAR.test(bez) && laengeVon(m)) {
      const art = /silikon/i.test(bez) ? "silikon" : /sockel/i.test(bez) ? "sockel" : /umfang/i.test(bez) ? "umfang" : "laenge";
      teile.push({ id: m.id, typ: "m", art, raum, name, bez, wert: r2(laengeVon(m)) });
    } else if (flaeche) {
      const art = ABZUG.test(bez) ? "abzug" : /abdicht/i.test(bez) ? "abdichtung" : /decke/i.test(bez) ? "decke"
        : BODEN.test(bez) ? "boden" : WAND.test(bez) || wandig ? "wand" : "boden";
      teile.push({ id: m.id, typ: "m2", art, raum, name, bez, wert: r2(flaeche) });
      if (umfang && art === "boden") teile.push({ id: m.id + ":u", typ: "m", art: "umfangBoden", raum, name: `${name} (Umfang)`, wert: r2(umfang) });
    } else if (laenge) {
      const art = /silikon/i.test(bez) ? "silikon" : /sockel/i.test(bez) ? "sockel" : /umfang/i.test(bez) ? "umfang" : "laenge";
      teile.push({ id: m.id, typ: "m", art, raum, name, bez, wert: r2(laenge) });
    }
  }
  return teile;
}

// Kurze Übersicht für den Maße-Reiter: „Boden 28 m² · Wand 18 m² · Umfang 18 m“
export function uebersicht(bId) {
  const t = teileVon(bId);
  const s = (f) => r2(t.filter(f).reduce((a, x) => a + x.wert, 0));
  return [["Boden", s((x) => x.art === "boden"), "m²"], ["Wand", s((x) => x.art === "wand"), "m²"], ["Abzüge", s((x) => x.art === "abzug"), "m²"],
    ["Sockel/Umfang", s((x) => ["sockel", "umfang"].includes(x.art)), "m"], ["Silikon", s((x) => x.art === "silikon"), "m"]]
    .concat([...t.filter((x) => x.art === "laenge").reduce((g, x) => { const k = x.bez || "Länge"; g.set(k, (g.get(k) || 0) + x.wert); return g; }, new Map())]
      .map(([k, w]) => [k, r2(w), "m"]))
    .filter(([, w]) => w).map(([l, w, e]) => `${l} ${fmt(w)} ${e}`).join(" · ");
}

// =====================================================================
//  Fenster „Maße ins Angebot“
// =====================================================================
export function insAngebot(b, { fertig } = {}) {
  const teile = teileVon(b.id);
  if (!teile.length) { alert("Auf dieser Baustelle sind noch keine Maße mit Länge, Fläche oder Höhe eingetragen."); return; }
  const artikel = preise.artikel();
  const arbeiten = artikel.filter((a) => preise.artikelArt(a) === "arbeit");
  const material = store.von("material", b.id);
  const wandRaeume = new Set(teile.filter((t) => t.art === "wand").map((t) => t.raum));
  const gemerkt = store.getMeta("massArbeit", {}) || {};
  const genommen = new Set(); // bisherige Zeilen, die schon einer Position zugeordnet sind

  // Vorauswahl der Maße für eine Position
  const standardAn = (zweck, typ, a) => {
    if (!zweck) return new Set(a ? teile.filter((t) => t.typ === typ && t.art === "laenge" && wortPasst(t.bez, a.name)).map((t) => t.id) : []);
    let l = teile.filter((t) => t.typ === typ && (PASST[zweck] || []).includes(t.art));
    if (zweck === "wand") l = l.filter((t) => t.art !== "abzug" || wandRaeume.has(t.raum));
    if (zweck === "sockel" && !l.length) l = teile.filter((t) => t.art === "umfangBoden");
    return new Set(l.map((t) => t.id));
  };
  // Bisherige Zeilen derselben Arbeit (nicht doppelt verrechnen)
  const bestandFuer = (aid, zweck) => {
    if (!aid) return [];
    const l = material.filter((m) => m.artikelId === aid && !genommen.has(m.id));
    const passend = l.filter((m) => m.ausMassen ? (m.massZweck || "") === zweck : !zweck || !zweckVon(m.bezeichnung) || zweckVon(m.bezeichnung) === zweck);
    passend.forEach((m) => genommen.add(m.id));
    return passend;
  };
  const textVon = (a, zweck) => !a ? "" : a.name + ((zweck === "boden" || zweck === "wand") && zweckVon(a.name) !== zweck ? ` – ${ZWECKE[zweck]}` : "");
  const ohneRaum = (m) => (m.massRaum && m.bezeichnung?.endsWith(` – ${m.massRaum}`) ? m.bezeichnung.slice(0, -(m.massRaum.length + 3)) : m.bezeichnung);

  // Maße zur Einheit der Arbeit; ohne Arbeit nach dem Zweck (Boden/Wand m², Sockel/Silikon m)
  const typVon = (a, zweck) => (a ? einheitTyp(a.einheit) : ZWECK_TYP[zweck] || "");
  const neueZeile = ({ zweck = "", aid = "", bestand = [], an } = {}) => {
    const a = store.get(aid);
    const typ = typVon(a, zweck);
    const alt = bestand[0];
    const z = {
      zweck, aid, bestand, ersetzen: true,
      // Bisherigen Text behalten – außer Boden/Wand fehlt darin (z.B. diktiert „Fliesen 60 × 60 cm“)
      text: alt && (alt.ausMassen || !["boden", "wand"].includes(zweck) || zweckVon(alt.bezeichnung) === zweck) ? ohneRaum(alt) : textVon(a, zweck), textHand: false,
      vk: alt && zahl(alt.vk) != null ? zahl(alt.vk) : zahl(a?.vk),
      zuschlag: alt?.zuschlag ?? (a && preise.artikelArt(a) === "material" ? zahl(store.getMeta("verschnitt", "10")) : null),
      // Einheit ohne Maße (z.B. Stk, pauschal): bisherige Menge stehen lassen
      menge: a && !typ && alt ? zahl(alt.menge) : null, mengeHand: !!a && !typ && !!alt,
      an: an || standardAn(zweck, typ, a),
    };
    // Beim letzten Mal ab- oder zugewählte Maße wieder so übernehmen
    if (alt?.ausMassen) {
      for (const id of alt.massAus || []) z.an.delete(id);
      for (const id of alt.massIds || []) if (teile.some((t) => t.id === id)) z.an.add(id);
    }
    z.aktiv = !!a;
    return z;
  };

  // ---------- Positionen vorschlagen ----------
  const zeilen = [];
  // 1. Was schon einmal aus den Maßen übernommen wurde
  const frueher = new Map();
  for (const m of material) if (m.ausMassen && m.artikelId) {
    const k = `${m.artikelId}|${m.massZweck || ""}`;
    if (!frueher.has(k)) frueher.set(k, []);
    frueher.get(k).push(m);
  }
  for (const [k, l] of frueher) {
    const [aid, zweck] = k.split("|");
    l.forEach((m) => genommen.add(m.id));
    zeilen.push(neueZeile({ zweck, aid, bestand: l }));
  }
  // 2. Für jede Art von Maß eine Position (Boden, Wand, Sockel …)
  // Fliesen verlegen heißt in der Preisliste oft nur nach dem Format („Fliesen 60 × 60 cm“):
  // dann passt sie für Boden und Wand, gewählt wird nach dem Format der Fliesen auf der Baustelle.
  const fuerZweck = (name, zweck) => zweckVon(name) === zweck
    || ((zweck === "boden" || zweck === "wand") && !zweckVon(name) && FLIESEN_ARBEIT.test(name) && !NICHT_VERLEGEN.test(name));
  const formate = (zweck) => {
    const l = material.filter(istFliese), eigene = l.filter((m) => zweckVon(m.bezeichnung) === zweck);
    const fo = new Set((eigene.length ? eigene : l.filter((m) => !zweckVon(m.bezeichnung))).map((m) => formatVon(m.bezeichnung)).filter(Boolean));
    if (fo.size) return fo;
    // Sonst aus dem Text der Maße („Boden 60x60“, Notiz) und der Baustelle (Notiz, Steckbrief)
    const ids = new Set(teile.filter((t) => t.art === zweck).map((t) => t.id));
    const texte = store.von("mass", b.id).filter((m) => ids.has(m.id)).map((m) => `${m.bezeichnung || ""} ${m.notiz || ""}`);
    for (const t of [b.notiz, b.steckbriefNotiz, b.angebotText]) if (t && (!zweckVon(t) || zweckVon(t) === zweck)) texte.push(t);
    return new Set(texte.flatMap(formateIn));
  };
  for (const zweck of Object.keys(ZWECKE)) {
    if (zeilen.some((z) => z.zweck === zweck)) continue;
    if (!teile.some((t) => (PASST[zweck] || []).includes(t.art) && t.art !== "abzug")) continue;
    const typ = zweck === "sockel" || zweck === "silikon" ? "m" : "m2";
    const passt = (a) => !!a && einheitTyp(a.einheit) === typ;
    const genau = (t) => zweckVon(t) === zweck;
    // a) steht schon auf der Baustelle (z.B. diktiert oder aus dem Plan) – mit „Boden“/„Wand“ im Text zuerst
    const da = material.filter((m) => !genommen.has(m.id) && m.artikelId && preise.artVon(m) === "arbeit" && passt(store.get(m.artikelId)) && fuerZweck(m.bezeichnung, zweck))
      .sort((x, y) => genau(y.bezeichnung) - genau(x.bezeichnung))[0];
    let a = da ? store.get(da.artikelId) : null;
    // b) beim letzten Mal gewählt
    if (!a && passt(store.get(gemerkt[zweck]))) a = store.get(gemerkt[zweck]);
    // c) am Namen in der Preisliste erkannt, sonst am Fliesenformat
    if (!a) {
      const l = arbeiten.filter((x) => passt(x) && fuerZweck(x.name, zweck));
      a = l.filter((x) => genau(x.name)).sort((x, y) => /verleg|fliese/i.test(y.name) - /verleg|fliese/i.test(x.name))[0] || null;
      if (!a) {
        const fo = formate(zweck), nachFormat = l.filter((x) => fo.has(formatVon(x.name)));
        a = nachFormat.length === 1 ? nachFormat[0] : l.length === 1 ? l[0] : null;
      }
    }
    zeilen.push(neueZeile({ zweck, aid: a?.id || "", bestand: bestandFuer(a?.id, zweck) }));
  }
  // 3. Weitere Längen (Acryl, Schiene, Jolly …): wenn eine Arbeit in Metern vom Namen her passt
  const gefunden = new Map();
  for (const t of teile.filter((x) => x.art === "laenge")) {
    if (zeilen.some((z) => z.an.has(t.id))) continue;
    const a = arbeiten.find((x) => einheitTyp(x.einheit) === "m" && wortPasst(t.bez, x.name));
    if (a && !zeilen.some((z) => z.aid === a.id)) gefunden.set(a.id, a);
  }
  for (const a of gefunden.values()) zeilen.push(neueZeile({ aid: a.id, bestand: bestandFuer(a.id, "") }));

  let jeRaum = !!store.getMeta("massJeRaum", false);

  // ---------- Rechnen ----------
  const artikelVon = (z) => store.get(z.aid) || null;
  const rechnen = (z) => {
    const a = artikelVon(z), typ = typVon(a, z.zweck);
    const faktor = 1 + (zahl(z.zuschlag) || 0) / 100;
    const gew = typ ? teile.filter((t) => t.typ === typ && z.an.has(t.id)) : [];
    const raeume = new Map();
    for (const t of gew) raeume.set(t.raum, (raeume.get(t.raum) || 0) + (t.art === "abzug" ? -t.wert : t.wert));
    for (const [k, v] of raeume) raeume.set(k, r2(Math.max(0, v) * faktor));
    const auto = r2([...raeume.values()].reduce((s, v) => s + v, 0));
    const teilen = jeRaum && typ && raeume.size > 0;
    const menge = teilen || !z.mengeHand ? (typ ? auto : zahl(z.menge)) : zahl(z.menge);
    return { a, typ, gew, raeume, menge, teilen };
  };
  const posten = (z) => {
    const r = rechnen(z);
    if (!r.teilen) return [{ raum: "", menge: r.menge, text: z.text }];
    return [...r.raeume].filter(([, v]) => v > 0).map(([raum, menge]) => ({ raum, menge, text: raum ? `${z.text} – ${raum}` : z.text }));
  };

  // ---------- Anzeigen ----------
  const passendFuer = (zweck) => (zweck ? arbeiten.filter((a) => einheitTyp(a.einheit) === ZWECK_TYP[zweck] && fuerZweck(a.name, zweck)) : []);
  const optionen = (z) => {
    const gruppe = (titel, l) => (l.length ? `<optgroup label="${titel}">${l.map((a) => `<option value="${a.id}" ${a.id === z.aid ? "selected" : ""}>${esc(a.name)}${a.einheit ? ` (${esc(a.einheit)})` : ""}</option>`).join("")}</optgroup>` : "");
    const passend = passendFuer(z.zweck);
    return `<option value="">– ${z.zweck ? "Welche Arbeit? Bitte wählen" : "Arbeit aus der Preisliste wählen"} –</option>${gruppe("Passt dazu", passend)}`
      + `${gruppe(passend.length ? "Weitere Arbeiten" : "Arbeit", arbeiten.filter((a) => !passend.includes(a)))}${gruppe("Material", artikel.filter((a) => preise.artikelArt(a) !== "arbeit"))}`;
  };
  // Boden/Wand ohne gewählte Arbeit: Fliesenformate zum Antippen
  const formatKnoepfe = (z) => {
    if (z.aid || !["boden", "wand"].includes(z.zweck)) return "";
    const l = passendFuer(z.zweck);
    return l.length ? `<div class="am-formate"><span>Welche Fliesen?</span>${l.map((a) => `<button type="button" class="chip" data-wahl="${a.id}">${esc(a.name.replace(/^Fliesen\s+/i, ""))}</button>`).join("")}</div>` : "";
  };
  const zeileHtml = (z, i) => {
    const r = rechnen(z);
    const chips = r.typ ? teile.filter((t) => t.typ === r.typ) : [];
    return `
      <div class="am-pos ${z.aktiv || !z.aid ? "" : "aus"}" data-i="${i}">
        ${ZWECKE[z.zweck] ? `<div class="am-zweck">${ZWECKE[z.zweck]}</div>` : ""}
        <div class="am-kopf">
          <input type="checkbox" name="aktiv" ${z.aktiv ? "checked" : ""} aria-label="übernehmen">
          <select name="aid" aria-label="Arbeit">${optionen(z)}</select>
        </div>
        ${formatKnoepfe(z)}
        <input class="am-text" name="text" value="${esc(z.text)}" placeholder="Text im Angebot" aria-label="Text im Angebot">
        <div class="am-werte">
          <label>Menge <input name="menge" inputmode="decimal" value="${feldZahl(r.menge, 2)}" ${r.teilen ? "readonly" : ""}></label>
          <span class="am-einheit">${esc(r.a?.einheit || { m2: "m²", m: "m" }[r.typ] || "")}</span>
          <label>× € <input name="vk" inputmode="decimal" value="${preisFeld(zahl(z.vk))}" placeholder="Preis"></label>
          ${r.typ && r.a && (preise.artikelArt(r.a) === "material" || zahl(z.zuschlag)) ? `<label title="Zuschlag, z.B. Verschnitt bei Fliesen">+ <input name="zuschlag" inputmode="decimal" value="${feldZahl(zahl(z.zuschlag))}" placeholder="0"> % Verschnitt</label>` : ""}
          <b class="am-betrag" data-betrag></b>
        </div>
        ${chips.length ? `<div class="am-masse">${chips.map((t) => `
          <label class="am-chip ${t.art === "abzug" ? "abzug" : ""}"><input type="checkbox" name="teil" value="${esc(t.id)}" ${z.an.has(t.id) ? "checked" : ""}><span>${t.art === "abzug" ? "− " : ""}${esc(t.name)} <b>${fmt(t.wert)}</b></span></label>`).join("")}
        </div>` : ""}
        <small class="am-hinweis" data-hinweis></small>
        ${z.bestand.length ? `<label class="am-ersetzen"><input type="checkbox" name="ersetzen" ${z.ersetzen ? "checked" : ""}><span data-bestand></span></label>` : ""}
      </div>`;
  };

  const zeichnen = () => {
    $("[data-liste]", form).innerHTML = zeilen.map(zeileHtml).join("") || `<p class="leise klein">Keine Position – unten eine hinzufügen.</p>`;
    zeilen.forEach((z, i) => aktualisieren(z, i));
  };
  // Zahlen und Hinweise einer Zeile auffrischen, ohne sie neu aufzubauen (Eingabe bleibt im Feld)
  const aktualisieren = (z, i) => {
    const el = form.querySelector(`.am-pos[data-i="${i}"]`);
    if (!el) return;
    const r = rechnen(z);
    const mengeFeld = el.querySelector("[name=menge]");
    if (document.activeElement !== mengeFeld) mengeFeld.value = feldZahl(r.menge, 2);
    const vk = zahl(z.vk);
    el.querySelector("[data-betrag]").textContent = r.menge != null && vk != null ? `= ${euro(r.menge * vk)}` : "";
    const raum = r.teilen ? [...r.raeume].filter(([, v]) => v > 0).map(([k, v]) => `${k || "ohne Raum"} ${fmt(v)}`).join(" · ") : "";
    const hin = [
      !r.a && (z.zweck === "boden" || z.zweck === "wand" ? "Fliesenformat antippen oder oben die Arbeit wählen – dann kommt die Zeile ins Angebot" : "Arbeit aus der Preisliste wählen"),
      r.a && !r.typ && `Einheit „${r.a.einheit || "–"}“ – Menge bitte selbst eintragen`,
      r.typ && !r.gew.length && "Kein Maß angehakt",
      raum && `je Raum: ${raum}`,
      r.a && vk == null && "ohne Kundenpreis – kommt erst aufs Angebot, wenn ein Preis drin ist",
      z.zweck === "sockel" && r.gew.some((t) => t.art === "umfangBoden") && "Umfang aus dem Boden – Türen sind nicht abgezogen",
    ].filter(Boolean);
    const h = el.querySelector("[data-hinweis]");
    h.textContent = hin.join(" · ");
    h.classList.toggle("unsicher", !r.a || (z.aktiv && !(r.menge > 0)));
    const be = el.querySelector("[data-bestand]");
    if (be) {
      const summe = z.bestand.reduce((s, m) => s + (zahl(m.menge) || 0), 0);
      be.textContent = `Steht schon drin: ${fmt(summe)} ${z.bestand[0].einheit || ""}${z.bestand.length > 1 ? ` (${z.bestand.length} Zeilen)` : ""} – ersetzen` + (z.ersetzen ? "" : " (sonst kommt es dazu)");
    }
    info();
  };
  const info = () => {
    const akt = zeilen.filter((z) => z.aktiv && z.aid);
    const p = akt.flatMap((z) => posten(z).map((x) => ({ ...x, vk: zahl(z.vk) })));
    const summe = p.reduce((s, x) => s + (x.menge > 0 && x.vk != null ? x.menge * x.vk : 0), 0);
    $("[data-info]", form).textContent = akt.length ? `${p.length} ${p.length === 1 ? "Position" : "Positionen"} ins Angebot · ${euro(summe)}` : "Keine Position ausgewählt";
  };

  dialog.innerHTML = `
    <form method="dialog" class="dlg aufmass">
      <h3>📐 Maße ins Angebot</h3>
      <p class="leise klein">Aus deinen Maßen werden Positionen mit Menge – für Angebot, Rechnung und Aufstellung. Was schon drin ist, wird ersetzt statt doppelt gezählt.</p>
      ${arbeiten.length ? "" : `<p class="warnbox klein">In deiner Preisliste ist noch keine Arbeit (Art = Arbeit), z.B. „Boden verlegen“ in m². <a class="link" href="#/preise/arbeit">Preisliste öffnen</a></p>`}
      <label class="feld check"><input type="checkbox" name="jeRaum" ${jeRaum ? "checked" : ""}><span>Je Raum eine eigene Zeile (z.B. „Boden verlegen – Bad“)</span></label>
      <div class="am-liste" data-liste></div>
      <button type="button" class="btn klein" data-neu>＋ Weitere Position</button>
      <p class="dlg-info" data-info></p>
      <div class="dlg-knoepfe"><span class="platz"></span>
        <button type="button" class="btn" data-abbrechen>Abbrechen</button>
        <button type="submit" class="btn primaer">Ins Angebot</button>
      </div>
    </form>`;
  const form = $("form", dialog);
  const zeileVon = (e) => { const el = e.target.closest(".am-pos"); return el ? [zeilen[+el.dataset.i], +el.dataset.i] : []; };

  form.addEventListener("input", (e) => {
    const [z, i] = zeileVon(e);
    if (!z) return;
    const n = e.target.name;
    if (n === "text") { z.text = e.target.value; z.textHand = true; info(); return; }
    if (n === "menge") { z.menge = e.target.value; z.mengeHand = true; }
    if (n === "vk") z.vk = zahl(e.target.value);
    if (n === "zuschlag") z.zuschlag = e.target.value;
    if (["menge", "vk", "zuschlag"].includes(n)) aktualisieren(z, i);
  });
  form.addEventListener("change", (e) => {
    if (e.target.name === "jeRaum") { jeRaum = e.target.checked; zeichnen(); return; }
    const [z, i] = zeileVon(e);
    if (!z) return;
    const n = e.target.name;
    if (n === "aktiv") { z.aktiv = e.target.checked; e.target.closest(".am-pos").classList.toggle("aus", !z.aktiv && !!z.aid); aktualisieren(z, i); }
    else if (n === "ersetzen") { z.ersetzen = e.target.checked; aktualisieren(z, i); }
    else if (n === "teil") { e.target.checked ? z.an.add(e.target.value) : z.an.delete(e.target.value); z.mengeHand = false; aktualisieren(z, i); }
    else if (n === "aid") waehlen(i, e.target.value);
  });
  form.addEventListener("click", (e) => {
    const k = e.target.closest("[data-wahl]");
    if (!k) return;
    const [, i] = zeileVon(e);
    waehlen(i, k.dataset.wahl);
  });
  // Andere Arbeit: Text, Preis, Einheit und bisherige Zeilen neu – angehakte Maße bleiben, wenn die Einheit passt
  const waehlen = (i, aid) => {
    const z = zeilen[i], a = store.get(aid);
    z.bestand.forEach((m) => genommen.delete(m.id));
    const zweck = z.zweck || zweckVon(a?.name);
    const neu = neueZeile({ zweck, aid: a?.id || "", bestand: bestandFuer(a?.id, zweck) });
    if (typVon(a, zweck) === typVon(artikelVon(z), z.zweck) && !neu.bestand.some((m) => m.ausMassen)) neu.an = z.an;
    if (z.textHand) { neu.text = z.text; neu.textHand = true; }
    neu.aktiv = !!a;
    zeilen[i] = neu;
    zeichnen();
  };
  $("[data-neu]", form).onclick = () => {
    zeilen.push(neueZeile());
    zeichnen();
    form.querySelector(`.am-pos[data-i="${zeilen.length - 1}"] [name=aid]`).focus();
  };
  $("[data-abbrechen]", form).onclick = () => dialog.close();

  let laeuft = false;
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (laeuft) return;
    const akt = zeilen.filter((z) => z.aktiv);
    const ohne = akt.find((z) => !z.aid);
    if (ohne) { alert("Bei einer Position fehlt noch die Arbeit aus der Preisliste. Bitte wählen oder den Haken wegnehmen."); return; }
    const leer = akt.find((z) => !posten(z).some((x) => x.menge > 0));
    if (leer) { alert(`Bei „${leer.text || artikelVon(leer)?.name}“ ist die Menge 0. Bitte Maße anhaken, Menge eintragen oder den Haken wegnehmen.`); return; }
    if (!akt.length) { alert("Noch keine Position ausgewählt. Bitte bei Boden/Wand das Fliesenformat antippen (oder die Arbeit wählen)."); return; }
    laeuft = true;
    for (const z of akt) {
      const a = artikelVon(z), r = rechnen(z);
      const sichtbar = r.typ ? teile.filter((t) => t.typ === r.typ) : [];
      const merk = {
        ausMassen: true, massZweck: z.zweck || "", massIds: r.gew.map((t) => t.id),
        massAus: sichtbar.filter((t) => !z.an.has(t.id)).map((t) => t.id), zuschlag: z.zuschlag ?? null,
      };
      const pool = z.ersetzen ? [...z.bestand] : [];
      for (const p of posten(z).filter((x) => x.menge > 0)) {
        const daten = {
          ...merk, artikelId: a.id, art: preise.artikelArt(a), bezeichnung: p.text, massRaum: p.raum,
          menge: feldZahl(p.menge, 3), einheit: a.einheit || "Stk", vk: preisFeld(zahl(z.vk)),
        };
        const alt = pool.find((m) => (m.massRaum || "") === p.raum) || pool[0];
        if (alt) {
          pool.splice(pool.indexOf(alt), 1);
          await store.speichern({ ...alt, ...daten });
        } else {
          await store.speichern({
            typ: "material", baustelleId: b.id, ...daten, preis: a.ek || "",
            status: daten.art === "arbeit" ? "vorhanden" : "zu_bestellen", datum: heute(), notiz: "aus Maßen",
          });
        }
      }
      // Übrige bisherige Zeilen derselben Arbeit fallen weg (sonst doppelt verrechnet)
      for (const m of pool) await store.loeschen(m.id);
      // Merken nur, wenn die Arbeit allgemein passt (nicht „Fliesen 60 × 60“ – das hängt von der Baustelle ab)
      if (z.zweck && zweckVon(a.name) === z.zweck) gemerkt[z.zweck] = a.id;
      if (preise.artikelArt(a) === "material" && z.zuschlag != null && z.zuschlag !== "") store.setMeta("verschnitt", String(z.zuschlag));
    }
    await store.setMeta("massArbeit", { ...gemerkt });
    await store.setMeta("massJeRaum", jeRaum);
    dialog.close();
    await fertig?.();
  };
  dialog.onclose = null;
  zeichnen();
  dialog.showModal();
}
