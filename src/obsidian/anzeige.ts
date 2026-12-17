// Reine Anzeige-Helfer für die Ansicht (ohne Obsidian-Import, damit testbar).
import { aktuelleSprache, t, tn } from "../i18n";
import { deutsch, seitTagen, wochentag } from "../kern/datum";
import type { Datum, Einstellungen, Pendenz } from "../kern/typen";
import { imOrdner, ordnerNorm } from "../kern/sammeln";

/** Nur Markdown-Dateien in den drei Quellordnern lösen ein Neuladen aus, nie der Datenordner. */
export function relevanterPfad(pfad: string, e: Einstellungen, datenOrdner: string): boolean {
  if (datenOrdner && (pfad === datenOrdner || pfad.startsWith(datenOrdner + "/"))) return false;
  const ordner = [e.inboxOrdner, e.projekteOrdner, e.bereicheOrdner].map(ordnerNorm);
  return pfad.toLowerCase().endsWith(".md") && ordner.some((o) => imOrdner(pfad, o));
}

/** Filterauswahl der offenen Ansicht auf vorhandene Bereiche beschränken; leer wird "alle". */
export function filterBereinigen(auswahl: unknown, bereiche: string[]): string[] | "alle" {
  if (!Array.isArray(auswahl)) return "alle";
  const f = auswahl.filter((x): x is string => typeof x === "string" && bereiche.includes(x));
  return f.length === 0 ? "alle" : f;
}

const TAGE = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export type GruppenSchluessel = "ueberfaellig" | "heute" | "bald" | "spaeter" | "ohneDatum" | "brainDump";

/** Wikilinks als Anzeigetext, 📅-Datum entfernt, Leerraum zusammengefasst. */
export function anzeigeText(text: string): string {
  return text
    .replace(/!?\[\[([^\]|]*)\|([^\]]*)\]\]/g, "$2")
    .replace(/!?\[\[([^\]]*)\]\]/g, "$1")
    .replace(/📅️?\s*\d{4}-\d{2}-\d{2}/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** "DD.MM." bzw. "Nov 22" */
export function kurzDatum(d: Datum): string {
  const [, m, tag] = d.split("-");
  if (aktuelleSprache() === "de") return `${tag}.${m}.`;
  return `${MONTHS[Number(m) - 1]} ${Number(tag)}`;
}

/** Kopfzeile, z. B. "Sa 22.11." bzw. "Sat Nov 22" */
export function kopfDatum(d: Datum): string {
  return `${(aktuelleSprache() === "de" ? TAGE : DAYS)[wochentag(d)]} ${kurzDatum(d)}`;
}

/** Ganzes Datum: "22.11.2026" bzw. "Nov 22, 2026" */
export function datumLang(d: Datum): string {
  return aktuelleSprache() === "de" ? deutsch(d) : `${kurzDatum(d)}, ${d.slice(0, 4)}`;
}

export function seitText(tage: number): string {
  return tn(tage, "seit {n} Tag", "seit {n} Tagen");
}

/** Zusatz in der grauen Zeile je nach Gruppe; null, wenn nichts anzuzeigen ist. */
export function zusatz(p: Pendenz, gruppe: GruppenSchluessel, heute: Datum): string | null {
  if (gruppe === "ueberfaellig" && p.frist) return seitText(seitTagen(p.frist, heute));
  if ((gruppe === "bald" || gruppe === "spaeter") && p.frist) return kopfDatum(p.frist);
  if ((gruppe === "ohneDatum" || gruppe === "brainDump") && p.frist && !p.eigeneFrist) return t("Projekt-Deadline {datum}", { datum: kurzDatum(p.frist) });
  return null;
}

/** Neue Filterauswahl nach Antippen eines Chips (null = «Alle»). Leere Auswahl wird zu "alle". */
export function filterUmschalten(filter: string[] | "alle", bereich: string | null): string[] | "alle" {
  if (bereich === null) return "alle";
  const aktuell = filter === "alle" ? [] : filter;
  const neu = aktuell.includes(bereich) ? aktuell.filter((b) => b !== bereich) : [...aktuell, bereich];
  return neu.length === 0 ? "alle" : neu;
}
