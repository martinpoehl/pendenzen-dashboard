// Suche in der Ansicht (ohne Obsidian-Import, damit testbar).
import { type Gruppen, gruppieren, vergleiche } from "../kern/gruppen";
import type { Datum, Pendenz } from "../kern/typen";
import { anzeigeText, type GruppenSchluessel } from "./anzeige";

/** Klein und ohne diakritische Zeichen, damit «ubersicht» auch «Übersicht» findet. */
export function normalisieren(s: string): string {
  return s.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("de");
}

function begriffe(begriff: string): string[] {
  return normalisieren(begriff).split(/\s+/).filter((t) => t !== "");
}

/** Leerer oder nur aus Leerraum bestehender Begriff schaltet die Suche aus. */
export function sucheAktiv(begriff: string): boolean {
  return begriffe(begriff).length > 0;
}

/** Alle Pendenzen und Brain-Dump-Einträge, deren Anzeigetext plus Quellname jeden Begriff enthält; sortiert wie die Gruppen. */
export function suchen(pendenzen: Pendenz[], brainDump: Pendenz[], begriff: string): Pendenz[] {
  const t = begriffe(begriff);
  if (t.length === 0) return [];
  return [...pendenzen, ...brainDump]
    .filter((p) => {
      const heu = normalisieren(`${anzeigeText(p.text)} ${p.quelle.name}`);
      return t.every((x) => heu.includes(x));
    })
    .sort(vergleiche);
}

/** Gruppe, in der ein Treffer ohne Suche stünde (für den grauen Zusatz und die Farbe von «seit»). */
export function gruppeVon(p: Pendenz, heute: Datum, ausBrainDump: boolean): GruppenSchluessel {
  if (ausBrainDump) return "brainDump";
  const g = gruppieren([p], heute, "alle");
  return (Object.keys(g) as (keyof Gruppen)[]).find((k) => g[k].length > 0) ?? "ohneDatum";
}
