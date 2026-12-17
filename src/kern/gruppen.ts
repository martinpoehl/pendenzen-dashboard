// Gruppierung nach eigener Frist und Sortierung.
import type { Datum, Pendenz } from "./typen";
import { plusTage } from "./datum";

/** «Nächste 14 Tage»: eigene Frist nach heute bis heute + so viele Tage. */
export const BALD_TAGE = 14;

export interface Gruppen {
  ueberfaellig: Pendenz[]; heute: Pendenz[]; bald: Pendenz[]; spaeter: Pendenz[]; ohneDatum: Pendenz[];
}

const PRIO = { hoch: 0, mittel: 1, tief: 2 } as const;
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Frist (ohne zuletzt), dann Prio (hoch, mittel, tief, keine), dann Pfad und Zeile. */
export function vergleiche(a: Pendenz, b: Pendenz): number {
  if (a.frist !== b.frist) {
    if (a.frist === null) return 1;
    if (b.frist === null) return -1;
    return cmp(a.frist, b.frist);
  }
  const pa = a.prio ? PRIO[a.prio] : 3;
  const pb = b.prio ? PRIO[b.prio] : 3;
  if (pa !== pb) return pa - pb;
  return cmp(a.pfad, b.pfad) || a.zeile - b.zeile;
}

export function gruppieren(p: Pendenz[], heute: Datum, filter: string[] | "alle"): Gruppen {
  const g: Gruppen = { ueberfaellig: [], heute: [], bald: [], spaeter: [], ohneDatum: [] };
  const grenze = plusTage(heute, BALD_TAGE);
  for (const x of [...p].sort(vergleiche)) {
    if (filter !== "alle" && !filter.includes(x.bereich)) continue;
    const f = x.eigeneFrist ? x.frist : null;
    if (f === null) g.ohneDatum.push(x);
    else if (f < heute) g.ueberfaellig.push(x);
    else if (f === heute) g.heute.push(x);
    else if (f <= grenze) g.bald.push(x);
    else g.spaeter.push(x);
  }
  return g;
}
