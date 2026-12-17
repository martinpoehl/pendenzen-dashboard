// «Jetzt wichtig» und Zusammenfassung (ohne Obsidian-Import, damit testbar).
import { seitTagen } from "../kern/datum";
import type { Gruppen } from "../kern/gruppen";
import { bereichVon } from "../kern/sammeln";
import type { Datum, Einstellungen, Pendenz, Quelle } from "../kern/typen";
import { t, tn } from "../i18n";
import { seitText } from "./anzeige";

/** Projekt-Deadlines bis so viele Tage voraus erscheinen in «Jetzt wichtig». */
export const DEADLINE_TAGE = 7;

export interface Zusammenfassung { ueberfaellig: number; heute: number; bald: number }
export interface ZusammenfassungTeil { art: "ueberfaellig" | "heute" | "bald" | "nichts"; text: string }

/** Anzahlen aus derselben Gruppierung wie die Listen (also nur eigene Fristen). */
export function zusammenfassung(g: Gruppen): Zusammenfassung {
  return { ueberfaellig: g.ueberfaellig.length, heute: g.heute.length, bald: g.bald.length };
}

/** Teile der Zusammenfassungszeile ohne Nullwerte; alles null ergibt «Nichts fällig». */
export function zusammenfassungTeile(z: Zusammenfassung): ZusammenfassungTeil[] {
  const teile: ZusammenfassungTeil[] = [];
  if (z.ueberfaellig > 0) teile.push({ art: "ueberfaellig", text: t("{n} überfällig", { n: z.ueberfaellig }) });
  if (z.heute > 0) teile.push({ art: "heute", text: t("{n} heute", { n: z.heute }) });
  if (z.bald > 0) teile.push({ art: "bald", text: t("{n} in 14 Tagen", { n: z.bald }) });
  return teile.length > 0 ? teile : [{ art: "nichts", text: t("Nichts fällig") }];
}

/** tage = Tage von heute bis zur Frist (negativ = vorbei). */
export function fristText(tage: number): string {
  if (tage < 0) return seitText(-tage);
  if (tage === 0) return t("heute");
  if (tage === 1) return t("morgen");
  return tn(tage, "in {n} Tag", "in {n} Tagen");
}

export interface DeadlineZeile { quelle: Quelle; tage: number }

/** Laufende Projekte (ziele) mit Deadline bis heute + 7 Tage, auch vergangene; nach Deadline sortiert.
 * quellePfad gesetzt: nur dieses Projekt, Bereichsfilter egal. Sonst Bereichsfilter. */
export function deadlineZeilen(ziele: Quelle[], e: Einstellungen, filter: string[] | "alle", heute: Datum, quellePfad: string | null = null): DeadlineZeile[] {
  const r: DeadlineZeile[] = [];
  for (const q of ziele) {
    if (q.art !== "projekt" || q.deadline === null) continue;
    if (quellePfad !== null) {
      if (q.pfad !== quellePfad) continue;
    } else if (filter !== "alle" && !filter.includes(bereichVon(q, e))) continue;
    const tage = seitTagen(heute, q.deadline);
    if (tage <= DEADLINE_TAGE) r.push({ quelle: q, tage });
  }
  return r.sort((a, b) => a.tage - b.tage || a.quelle.name.localeCompare(b.quelle.name, "de"));
}

export interface WichtigZeile { p: Pendenz; art: "ueberfaellig" | "heute" }

/** Pendenzen für «Jetzt wichtig»: Überfällige (älteste zuerst), dann Heute. Prio allein reicht nicht. */
export function jetztWichtig(g: Gruppen): WichtigZeile[] {
  return [
    ...g.ueberfaellig.map((p) => ({ p, art: "ueberfaellig" as const })),
    ...g.heute.map((p) => ({ p, art: "heute" as const })),
  ];
}
