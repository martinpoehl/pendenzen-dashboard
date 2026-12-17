// Protokolleinträge: Rücknahme, Zusammenführen, Planen, Ablauf. Im Zweifel verweigern.
import { seitTagen } from "./datum";
import type { Datum, Eintrag } from "./typen";
import { type Doc, lesen, schreiben } from "./zeilen";

export type Rueck = { ok: true; text: string } | { ok: false };
/** Wie Rueck, zusätzlich `zeile`: erste Zeile des wiederhergestellten alt-Blocks bzw. Einfügeposition. */
export type RueckAn = { ok: true; text: string; zeile: number } | { ok: false };
const NEIN = { ok: false } as const;

function passtAn(d: Doc, i: number, block: string[]): boolean {
  if (i < 0 || i + block.length > d.z.length) return false;
  return block.every((l, k) => d.z[i + k] === l);
}

/** Startindex des Blocks: an `zeile`, sonst einzige Fundstelle, sonst -1. */
function finde(d: Doc, zeile: number, block: string[]): number {
  if (block.length === 0) return -1;
  if (passtAn(d, zeile, block)) return zeile;
  const treffer: number[] = [];
  for (let i = 0; i + block.length <= d.z.length; i++) if (passtAn(d, i, block)) treffer.push(i);
  return treffer.length === 1 ? treffer[0] : -1;
}

/** Position für das Wiedereinfügen: mit `nachher` muss das Paar (vorher, nachher) dort aneinandergrenzen. */
function einfuegePosition(d: Doc, e: Eintrag): number {
  if (e.nachher === undefined) {
    if (e.vorher === null) return e.zeile === 0 ? 0 : -1;
    if (e.zeile > 0 && passtAn(d, e.zeile - 1, [e.vorher])) return e.zeile;
    const i = finde(d, -1, [e.vorher]);
    return i < 0 ? -1 : i + 1;
  }
  const nachher = e.nachher;
  const passt = (pos: number): boolean =>
    pos >= 0 && pos <= d.z.length &&
    (pos === 0 ? e.vorher === null : e.vorher !== null && d.z[pos - 1] === e.vorher) &&
    (pos === d.z.length ? nachher === null : nachher !== null && d.z[pos] === nachher);
  if (passt(e.zeile)) return e.zeile;
  const treffer: number[] = [];
  for (let pos = 0; pos <= d.z.length; pos++) if (passt(pos)) treffer.push(pos);
  return treffer.length === 1 ? treffer[0] : -1;
}

/** Gemeinsamer Kern: `neu`-Block durch `alt` ersetzen; ist `neu` leer, `alt` nach `vorher` einfügen. */
export function ruecknehmen(text: string, e: Eintrag): Rueck {
  const r = ruecknehmenAn(text, e);
  return r.ok ? { ok: true, text: r.text } : NEIN;
}

/** Wie ruecknehmen, meldet zusätzlich, wo die Änderung jetzt sitzt. */
export function ruecknehmenAn(text: string, e: Eintrag): RueckAn {
  if (e.aktion === "area") return NEIN; // Obsidian-Schicht
  const d = lesen(text);
  if (e.neu.length > 0) {
    const i = finde(d, e.zeile, e.neu);
    if (i < 0) return NEIN;
    const crs = e.alt.map((_, k) => (k < e.neu.length ? d.cr[i + k] : d.cr[i + e.neu.length - 1]));
    d.z.splice(i, e.neu.length, ...e.alt);
    d.cr.splice(i, e.neu.length, ...crs);
    if (!d.endNl && d.z.length && i + e.alt.length >= d.z.length) d.cr[d.z.length - 1] = false;
    return { ok: true, text: schreiben(d), zeile: i };
  }
  if (e.alt.length === 0) return NEIN;
  const pos = einfuegePosition(d, e);
  if (pos < 0) return NEIN;
  const crlf = text.includes("\r\n");
  let crNeu: boolean;
  if (pos < d.z.length && (d.endNl || pos < d.z.length - 1)) crNeu = d.cr[pos];
  else if (pos < d.z.length) crNeu = pos > 0 ? d.cr[pos - 1] : crlf; // letzte Zeile ohne Umbruch sagt nichts
  else if (pos > 0) crNeu = d.endNl ? d.cr[pos - 1] : crlf;
  else crNeu = false;
  const amEndeOhneNl = pos === d.z.length && !d.endNl;
  if (amEndeOhneNl && pos > 0) d.cr[pos - 1] = crlf;
  d.z.splice(pos, 0, ...e.alt);
  d.cr.splice(pos, 0, ...e.alt.map(() => crNeu));
  if (amEndeOhneNl) d.cr[d.z.length - 1] = false;
  return { ok: true, text: schreiben(d), zeile: pos };
}

/** Baut den zurueck-Eintrag zu `e` (nachherJetzt: Zeile direkt nach der Stelle, null am Dateiende; nötig, wenn `e.neu` leer wird); zeileJetzt/vorherJetzt: wo die Änderung jetzt sitzt. */
export function umkehren(e: Eintrag, zeileJetzt: number, vorherJetzt: string | null, id: string, zeit: string, geraet: string, nachherJetzt?: string | null): Eintrag {
  return { id, zeit, geraet, pfad: e.pfad, aktion: "zurueck", zeile: zeileJetzt, alt: [...e.neu], neu: [...e.alt], vorher: vorherJetzt, ...(nachherJetzt !== undefined ? { nachher: nachherJetzt } : {}), neueUeberschrift: null, ruecknahmeVon: [e.id] };
}

/** Alle Geräte, nach Zeit aufsteigend (stabil). `zeit` hat das feste Format "YYYY-MM-DDTHH:mm:ss.SSS" (lokale Zeit), daher ist der Stringvergleich korrekt. */
export function zusammenfuehren(dateien: Eintrag[][]): Eintrag[] {
  return dateien.flat().map((e, i) => ({ e, i })).sort((a, b) => (a.e.zeit < b.e.zeit ? -1 : a.e.zeit > b.e.zeit ? 1 : a.i - b.i)).map((x) => x.e);
}

/** Alle Einträge ab Zeitpunkt, neueste zuerst, ohne Auslassen: jede Rücknahme prüft den Inhalt selbst. */
export function planen(eintraege: Eintrag[], ab: string): Eintrag[] {
  return zusammenfuehren([eintraege]).filter((e) => e.zeit >= ab).reverse();
}

/** Älter als 30 Tage. */
export function abgelaufen(dateiDatum: Datum, heute: Datum): boolean {
  return seitTagen(dateiDatum, heute) > 30;
}
