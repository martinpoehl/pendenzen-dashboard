export type Datum = string;                       // "YYYY-MM-DD", lokal
export interface NotizEingabe { pfad: string; meta: Record<string, unknown>; text: string }
export interface TaskZeile { zeile: number; roh: string; text: string; hatFolgezeilen: boolean }
/** Projekt oder Bereich. ordner null: Quelle ist eine einzelne Notiz. ohneNotiz: nur aus dem Ordner abgeleitet
 *  (keine Hauptnotiz), darum kein Ziel für neue Pendenzen. */
export interface Quelle { name: string; pfad: string; ordner: string | null; art: "projekt" | "bereich";
  status: string; themenbereich: string | null; prio: Prio | null; deadline: Datum | null; ohneNotiz?: boolean }
export type Prio = "hoch" | "mittel" | "tief";
export interface Pendenz { pfad: string; zeile: number; roh: string; text: string; hatFolgezeilen: boolean;
  frist: Datum | null; eigeneFrist: boolean; prio: Prio | null; quelle: Quelle; bereich: string }
export interface Einstellungen { bereiche: { name: string; farbe: string }[]; standardBereich: string;
  zuordnung: Record<string, string>; zuletztZiele: string[];
  /** Ordner im Vault; leer = nicht verwenden. */
  inboxOrdner: string; projekteOrdner: string; bereicheOrdner: string;
  /** Ordner für Protokoll und Schnappschüsse; leer = Plugin-Ordner (nicht synchronisiert). */
  datenOrdner: string }   // Themenbereich -> Bereich; Ziel = Quelle.pfad
export interface Stand { pendenzen: Pendenz[]; brainDump: Pendenz[]; ziele: Quelle[]; warnungen: string[] }
export type Aktion = "erledigt" | "entfallen" | "geloescht" | "neu" | "area" | "zurueck" | "frist";
export interface Eintrag { id: string; zeit: string; geraet: string; pfad: string; aktion: Aktion;
  zeile: number; alt: string[]; neu: string[]; vorher: string | null; nachher?: string | null; neueUeberschrift: string | null;
  ruecknahmeVon?: string[] }
