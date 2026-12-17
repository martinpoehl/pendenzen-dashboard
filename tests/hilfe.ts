import type { Einstellungen } from "../src/kern/typen";

/** Ordner wie in einem typischen PARA-Vault, für die Tests. */
export const ORDNER = { inboxOrdner: "01 Inbox", projekteOrdner: "02 Projekte", bereicheOrdner: "03 Bereiche", datenOrdner: "Daten" };
export const DATEN = "Daten";

export function einst(e: Partial<Einstellungen> = {}): Einstellungen {
  return { bereiche: [], standardBereich: "Privat", zuordnung: {}, zuletztZiele: [], ...ORDNER, ...e };
}
