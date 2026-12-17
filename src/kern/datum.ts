// Lokale Daten (nie toISOString) und Schnellwahl.
import type { Datum } from "./typen";

const p2 = (n: number) => String(n).padStart(2, "0");

export function heuteLokal(jetzt: Date): Datum {
  return `${jetzt.getFullYear()}-${p2(jetzt.getMonth() + 1)}-${p2(jetzt.getDate())}`;
}

function tage(d: Datum): number {
  const [j, m, t] = d.split("-").map(Number);
  return Math.round(Date.UTC(j, m - 1, t) / 86400000);
}

function ausTagen(n: number): Datum {
  const d = new Date(n * 86400000);
  return `${String(d.getUTCFullYear()).padStart(4, "0")}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}`;
}

export function plusTage(d: Datum, n: number): Datum {
  return ausTagen(tage(d) + n);
}

/** Wochentag, 0 = Montag ... 6 = Sonntag. */
export function wochentag(d: Datum): number {
  return (((tage(d) + 3) % 7) + 7) % 7;
}

/** Tage von frist bis heute (positiv = Frist liegt in der Vergangenheit). */
export function seitTagen(frist: Datum, heute: Datum): number {
  return tage(heute) - tage(frist);
}

export function schnellwahl(art: "heute" | "morgen" | "naechsteWoche" | "in14Tagen", heute: Datum): Datum {
  if (art === "heute") return heute;
  if (art === "morgen") return plusTage(heute, 1);
  if (art === "in14Tagen") return plusTage(heute, 14);
  return plusTage(heute, 7 - wochentag(heute));
}

export function deutsch(d: Datum): string {
  const [j, m, t] = d.split("-");
  return `${t}.${m}.${j}`;
}

/** Zeitstempel fürs Protokoll, lokal, feste Breite: "YYYY-MM-DDTHH:mm:ss.SSS" (ohne Versatz). */
export function zeitLokal(jetzt: Date): string {
  const ms = String(jetzt.getMilliseconds()).padStart(3, "0");
  return `${heuteLokal(jetzt)}T${p2(jetzt.getHours())}:${p2(jetzt.getMinutes())}:${p2(jetzt.getSeconds())}.${ms}`;
}
