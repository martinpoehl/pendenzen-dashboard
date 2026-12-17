// Reine Logik für den Zurückstellen-Dialog (ohne Obsidian-Import, damit testbar).
import { heuteLokal, plusTage } from "../kern/datum";
import { planen, zusammenfuehren } from "../kern/protokoll";
import type { Eintrag } from "../kern/typen";
import { t } from "../i18n";
import { anzeigeText, kurzDatum } from "./anzeige";

export const TAGE_ZURUECK = 30;

const LABEL: Record<Eintrag["aktion"], string> = {
  erledigt: "Erledigt",
  entfallen: "Entfällt",
  geloescht: "Gelöscht",
  neu: "Neu",
  area: "Themenbereich gesetzt",
  zurueck: "Zurückgestellt",
  frist: "Verschoben",
};

export interface Zeile { id: string; zeitpunkt: string; geraet: string; aktion: string; text: string; notiz: string }

/** Einträge der letzten 30 Tage, neueste zuerst. */
export function letzteTage(eintraege: Eintrag[], jetzt: Date): Eintrag[] {
  const ab = plusTage(heuteLokal(jetzt), -TAGE_ZURUECK);
  return zusammenfuehren([eintraege]).filter((e) => e.zeit.slice(0, 10) >= ab).reverse();
}

export function aktionLabel(e: Eintrag): string {
  return t(e.ruecknahmeVon && e.ruecknahmeVon.length > 0 ? LABEL.zurueck : LABEL[e.aktion] ?? e.aktion);
}

const TASK = /^[\s>]*(?:[-*+]|\d+[.)])\s+\[.\]\s*/;

/** Erste Task-Zeile aus neu, sonst aus alt, sonst erste nicht leere Zeile; Präfix und Datum entfernt. */
export function eintragText(e: Eintrag): string {
  const zeilen = [...e.neu, ...e.alt];
  const z = zeilen.find((l) => TASK.test(l)) ?? zeilen.find((l) => l.trim() !== "") ?? "";
  return anzeigeText(z.replace(TASK, "").replace(/^[\s>]*/, ""));
}

/** Basisname ohne .md. */
export function notizName(pfad: string): string {
  const teile = pfad.split("/");
  const n = teile[teile.length - 1];
  return n.toLowerCase().endsWith(".md") ? n.slice(0, -3) : n;
}

/** "YYYY-MM-DDTHH:mm..." zu "DD.MM. HH:MM" (Englisch "Nov 22 14:05"). */
export function zeitpunkt(zeit: string): string {
  return `${kurzDatum(zeit.slice(0, 10))} ${zeit.slice(11, 16)}`;
}

/** eigenesGeraet: Kennung dieses Geräts, wird als «Dieses Gerät» angezeigt. */
export function zeile(e: Eintrag, eigenesGeraet: string): Zeile {
  const geraet = e.geraet === eigenesGeraet ? t("Dieses Gerät") : e.geraet.slice(0, 4);
  return { id: e.id, zeitpunkt: zeitpunkt(e.zeit), geraet, aktion: aktionLabel(e), text: eintragText(e), notiz: notizName(e.pfad) };
}

/** «Ab hier»: dieser Eintrag und alle neueren, neueste zuerst. */
export function planAb(alle: Eintrag[], ab: Eintrag): Eintrag[] {
  return planen(alle, ab.zeit);
}

/** Ids eines Plans, zum Hervorheben genau der geplanten Zeilen. */
export function planIds(plan: Eintrag[]): Set<string> {
  return new Set(plan.map((e) => e.id));
}

/** Einzeln ausgewählte Einträge, neueste zuerst. */
export function planAuswahl(alle: Eintrag[], ids: ReadonlySet<string>): Eintrag[] {
  return zusammenfuehren([alle.filter((e) => ids.has(e.id))]).reverse();
}

export function anzahlText(n: number): string {
  return t("{n} zurückgenommen", { n });
}
