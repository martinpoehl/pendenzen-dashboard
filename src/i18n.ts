// Oberflächentexte: Deutsch ist die Quelle, Englisch kommt aus EN. Schlüssel ist der deutsche Text,
// Platzhalter wie {name} werden in beiden Sprachen ersetzt.
import { EN } from "./i18n-en";

let sprache: "de" | "en" = "de";

/** Sprache setzen: "de" (auch de-CH usw.) bleibt Deutsch, alles andere wird Englisch. */
export function spracheSetzen(code: string | null | undefined): void {
  sprache = (code ?? "").toLowerCase().startsWith("de") ? "de" : "en";
}

export function aktuelleSprache(): "de" | "en" {
  return sprache;
}

export function t(de: string, werte?: Record<string, string | number>): string {
  const roh = sprache === "de" ? de : EN[de] ?? de;
  if (!werte) return roh;
  return roh.replace(/\{(\w+)\}/g, (m: string, k: string) => (k in werte ? String(werte[k]) : m));
}

/** Zahl mit Einzahl/Mehrzahl, z. B. tn(n, «seit {n} Tag», «seit {n} Tagen»). */
export function tn(n: number, eins: string, mehr: string, werte: Record<string, string | number> = {}): string {
  return t(n === 1 ? eins : mehr, { n, ...werte });
}
