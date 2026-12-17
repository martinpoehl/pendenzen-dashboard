// Bereichs- und Projektfilter der Ansicht (ohne Obsidian-Import, damit testbar).
// Beides lebt nur in der offenen Ansicht und wird nicht gespeichert.
import { type Gruppen, gruppieren } from "../kern/gruppen";
import type { Datum, Einstellungen, Pendenz, Quelle, Stand } from "../kern/typen";
import { filterUmschalten } from "./anzeige";
import { type DeadlineZeile, deadlineZeilen, type Zusammenfassung, zusammenfassung } from "./dringend";
import { sucheAktiv, suchen } from "./suche";

/** quellePfad gesetzt: nur diese Quelle (Projekt oder Themenbereich), der Bereichsfilter ruht. */
export interface Ansichtsfilter { bereich: string[] | "alle"; quellePfad: string | null }

export function startFilter(): Ansichtsfilter {
  return { bereich: "alle", quellePfad: null };
}

export function filterePendenzen(pendenzen: Pendenz[], f: Ansichtsfilter): Pendenz[] {
  if (f.quellePfad !== null) return pendenzen.filter((p) => p.quelle.pfad === f.quellePfad);
  const b = f.bereich;
  return b === "alle" ? pendenzen : pendenzen.filter((p) => b.includes(p.bereich));
}

/** Bereich-Chip (null = «Alle»): hebt einen Projektfilter auf und zeigt dann genau diesen Bereich, sonst Umschalten wie bisher. */
export function bereichGewaehlt(f: Ansichtsfilter, bereich: string | null): Ansichtsfilter {
  if (f.quellePfad !== null) return { bereich: bereich === null ? "alle" : [bereich], quellePfad: null };
  return { bereich: filterUmschalten(f.bereich, bereich), quellePfad: null };
}

/** Quelle wählen oder mit null («×») aufheben; der Bereichsfilter bleibt im Hintergrund erhalten. */
export function quelleGewaehlt(f: Ansichtsfilter, pfad: string | null): Ansichtsfilter {
  return { bereich: f.bereich, quellePfad: pfad };
}

/** Gibt es die gewählte Quelle nicht mehr unter den laufenden Zielen, fällt der Projektfilter still weg. */
export function quelleBereinigen(f: Ansichtsfilter, ziele: Quelle[]): Ansichtsfilter {
  if (f.quellePfad === null || ziele.some((q) => q.pfad === f.quellePfad)) return f;
  return { bereich: f.bereich, quellePfad: null };
}

export type AnsichtDaten =
  | { art: "suche"; treffer: Pendenz[] }
  | { art: "gruppen"; gruppen: Gruppen; brainDump: Pendenz[]; fristen: DeadlineZeile[]; zusammenfassung: Zusammenfassung };

/** Was die Liste zeigt: bei aktiver Suche alle Treffer ohne Filter, sonst gefilterte Gruppen, Inbox und Deadlines. */
export function ansichtDaten(stand: Stand, f: Ansichtsfilter, begriff: string, e: Einstellungen, heute: Datum): AnsichtDaten {
  if (sucheAktiv(begriff)) return { art: "suche", treffer: suchen(stand.pendenzen, stand.brainDump, begriff) };
  const gruppen = gruppieren(filterePendenzen(stand.pendenzen, f), heute, "alle");
  return {
    art: "gruppen",
    gruppen,
    brainDump: filterePendenzen(stand.brainDump, f),
    fristen: deadlineZeilen(stand.ziele, e, f.bereich, heute, f.quellePfad),
    zusammenfassung: zusammenfassung(gruppen),
  };
}
