// Abgleich mit dem Server zu Hause.
// Klappt nur, wenn der Server erreichbar ist (z.B. im Heimnetz). Sonst wird es
// still später erneut versucht – die Daten bleiben solange auf dem Gerät.
import * as store from "./store.js";

const status = { zustand: "nie", text: "", zuletzt: null, wartend: 0 };
const hoerer = new Set();
let laeuft = false;
let nochmal = false;
let timer;

export function beiStatus(fn) { hoerer.add(fn); fn(status); return () => hoerer.delete(fn); }
function setzen(teil) {
  Object.assign(status, teil, { wartend: store.ungesendet().length + store.getMeta("fotoUpload", []).length });
  for (const fn of hoerer) fn(status);
}

export function serverAdresse() {
  const eingestellt = store.getMeta("server", "").trim().replace(/\/+$/, "");
  if (eingestellt) return /^https?:\/\//.test(eingestellt) ? eingestellt : "http://" + eingestellt;
  // Standard: der Server, von dem die App geladen wurde
  return location.protocol.startsWith("http") ? location.origin : "";
}

export async function roh(pfad, optionen = {}, ms = 60000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(serverAdresse() + pfad, {
      ...optionen,
      headers: { ...(optionen.headers || {}), "X-Passwort": store.getMeta("passwort", "") },
      signal: ctrl.signal,
      cache: "no-store",
    });
  } finally {
    clearTimeout(t);
  }
}

// Fotos: eigene hochladen, fehlende von anderen Geräten holen
let fotosLaufen = false;
async function fotosAbgleichen() {
  if (fotosLaufen) return;
  fotosLaufen = true;
  try {
    const hoch = store.getMeta("fotoUpload", []);
    let n = 0;
    for (const id of hoch) {
      setzen({ fotos: `Fotos hochladen ${++n}/${hoch.length}` });
      const rec = store.get(id);
      const blob = rec && (await store.fotoHolen(id));
      if (blob) {
        const res = await roh("/api/foto/" + id, { method: "PUT", body: blob, headers: { "Content-Type": "image/jpeg" } }, 90000);
        if (!res.ok) throw new Error("Foto-Upload fehlgeschlagen " + res.status);
      }
      await store.fotoHochgeladen(id);
    }
    const da = await store.fotoVorhanden();
    const fehlend = store.liste("foto", (f) => !da.has(f.id)).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 30);
    n = 0;
    for (const f of fehlend) {
      setzen({ fotos: `Fotos laden ${++n}/${fehlend.length}` });
      try {
        const res = await roh("/api/foto/" + f.id, {}, 45000);
        if (res.ok) await store.fotoSpeichern(f.id, await res.blob(), false);
      } catch {
        // dieses Foto beim nächsten Sync noch einmal versuchen
      }
    }
  } catch {
    // Upload hat nicht geklappt – beim nächsten Sync erneut
  } finally {
    fotosLaufen = false;
    setzen({ fotos: "" });
  }
}

// ---------- Belege und Pläne aufs Handy ----------
// Die Dateien der offenen Baustellen (laufende zuerst, neueste zuerst) kommen beim Abgleich zu Hause
// mit aufs Gerät – auf der Baustelle gehen sie dann auch ohne Verbindung auf. Fertige Baustellen
// werden wieder freigeräumt. Standard: an auf Handy/Tablet, aus am PC (der ist ja zu Hause).
const DATEI_MAX = 25 * 1024 * 1024;
const DATEIEN_GESAMT = 300 * 1024 * 1024;
export const dateienOffline = () => store.getMeta("dateienOffline", matchMedia("(pointer: coarse)").matches);
export let dateienDa = new Set(); // was zuletzt auf dem Gerät lag (für die Anzeige)

export function gewuenschteDateien() {
  const offen = new Map(store.liste("baustelle", (b) => b.status !== "fertig").map((b) => [b.id, b]));
  const rang = (d) => (offen.get(d.baustelleId).status === "laufend" ? 0 : 1);
  let summe = 0;
  return store.liste("datei", (d) => offen.has(d.baustelleId) && /^(application\/pdf|image\/(jpeg|png|webp|gif)|text\/plain)/.test(d.mime || "") && (d.groesse || 0) <= DATEI_MAX)
    .sort((x, y) => rang(x) - rang(y) || (y.datum || "").localeCompare(x.datum || "") || y.updatedAt - x.updatedAt)
    .filter((d) => (summe += d.groesse || 0) <= DATEIEN_GESAMT);
}

let dateienLaufen = false;
export async function dateienAbgleichen() {
  if (dateienLaufen) return;
  dateienLaufen = true;
  try {
    const da = await store.dateienAufGeraet();
    const soll = dateienOffline() ? gewuenschteDateien() : [];
    const sollIds = new Set(soll.map((d) => d.id));
    for (const id of da) if (!sollIds.has(id)) { await store.dateiEntfernen(id); da.delete(id); }
    dateienDa = da;
    const fehlend = soll.filter((d) => !da.has(d.id));
    if (fehlend.length) navigator.storage?.persist?.().catch(() => {}); // Handy soll sie nicht von selbst wegräumen
    let n = 0;
    for (const d of fehlend) {
      setzen({ fotos: `Belege aufs Gerät ${++n}/${fehlend.length}` });
      try {
        const res = await roh("/api/datei/" + d.id, {}, 120000);
        if (!res.ok) continue; // z.B. auf dem Server nicht (mehr) vorhanden
        await store.dateiSpeichern(d.id, await res.blob());
        da.add(d.id);
      } catch (e) {
        if (e.name === "AbortError" || e instanceof TypeError) break; // Verbindung weg – beim nächsten Sync weiter
        if (e.name === "QuotaExceededError") break; // Speicher voll
      }
    }
  } catch {
    // beim nächsten Sync noch einmal
  } finally {
    dateienLaufen = false;
    setzen({ fotos: "" });
  }
}

async function anfrage(pfad, daten, ms = 8000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(serverAdresse() + pfad, {
      method: daten ? "POST" : "GET",
      headers: { "Content-Type": "application/json", "X-Passwort": store.getMeta("passwort", "") },
      body: daten ? JSON.stringify(daten) : undefined,
      signal: ctrl.signal,
      cache: "no-store",
    });
    if (res.status === 401) throw Object.assign(new Error("Falsches Sync-Passwort"), { passwort: true });
    if (!res.ok) throw new Error("Server-Fehler " + res.status);
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

export async function jetzt() {
  if (!serverAdresse()) return setzen({ zustand: "aus", text: "Kein Server eingestellt" });
  if (laeuft) { nochmal = true; return; }
  laeuft = true;
  setzen({ zustand: "laeuft", text: "Synchronisiere …" });
  try {
    do {
      nochmal = false;
      const gesendet = store.ungesendet();
      // Der Server liefert große Datenmengen in Portionen ("mehr")
      let erg;
      let teil = 0;
      do {
        erg = await anfrage("/api/sync", { since: store.getMeta("seq", 0), changes: teil ? [] : gesendet }, 60000);
        await store.syncErgebnis(teil ? [] : gesendet, erg.records || []);
        await store.setMeta("seq", erg.seq);
        if (erg.mehr) setzen({ text: `Synchronisiere … (${erg.rest} offen)` });
        teil++;
      } while (erg.mehr);
    } while (nochmal);
    const zuletzt = new Date();
    await store.setMeta("zuletztSync", zuletzt.toISOString());
    setzen({ zustand: "ok", text: "Synchronisiert", zuletzt });
    // Fotos in voller Größe danach im Hintergrund – blockiert den Daten-Sync nicht
    fotosAbgleichen().then(dateienAbgleichen);
  } catch (e) {
    setzen({
      zustand: "offline",
      text: e.passwort ? e.message : "PC zu Hause nicht erreichbar – wird später abgeglichen",
    });
  } finally {
    laeuft = false;
  }
}

// Nach lokalen Änderungen kurz warten und dann senden
export function bald() {
  clearTimeout(timer);
  setzen({});
  timer = setTimeout(jetzt, 1500);
}

export function starten() {
  const z = store.getMeta("zuletztSync");
  if (z) status.zuletzt = new Date(z);
  store.dateienAufGeraet().then((da) => (dateienDa = da)).catch(() => {});
  store.beiAenderung((quelle) => { if (quelle === "lokal") bald(); });
  window.addEventListener("online", jetzt);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) jetzt(); });
  setInterval(() => { if (!document.hidden) jetzt(); }, 30000);
  jetzt();
}

export async function testen(adresse, passwort) {
  const alt = [store.getMeta("server", ""), store.getMeta("passwort", "")];
  await store.setMeta("server", adresse);
  await store.setMeta("passwort", passwort);
  try {
    await anfrage("/api/ping", null, 5000);
    return { ok: true };
  } catch (e) {
    await store.setMeta("server", alt[0]);
    await store.setMeta("passwort", alt[1]);
    return { ok: false, text: e.passwort ? e.message : "Nicht erreichbar" };
  }
}
