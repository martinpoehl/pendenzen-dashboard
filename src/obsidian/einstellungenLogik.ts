// Reine Logik für Einstellungen und Erfassen-Dialog (ohne Obsidian-Import, damit testbar).
import { t } from "../i18n";
import { bereichVon, imOrdner, ordnerNorm } from "../kern/sammeln";
import type { Einstellungen, Quelle } from "../kern/typen";

export const FARBEN: { wert: string; name: string }[] = [
  { wert: "green", name: "Grün" },
  { wert: "blue", name: "Blau" },
  { wert: "purple", name: "Violett" },
  { wert: "red", name: "Rot" },
  { wert: "orange", name: "Orange" },
  { wert: "yellow", name: "Gelb" },
  { wert: "cyan", name: "Türkis" },
  { wert: "pink", name: "Pink" },
];

/** Farbname in der aktuellen Sprache. */
export function farbName(wert: string): string {
  const f = FARBEN.find((x) => x.wert === wert);
  return f ? t(f.name) : wert;
}

export const ZULETZT_MAX = 5;

const nachName = (a: string, b: string) => a.localeCompare(b, "de", { sensitivity: "base" });

/** Standardwerte; Bereichsnamen in der aktuellen Sprache (nur bei frischer Installation relevant). */
export function standardEinstellungen(): Einstellungen {
  const privat = t("Privat");
  return {
    bereiche: [
      { name: privat, farbe: "green" },
      { name: t("Arbeit"), farbe: "blue" },
    ],
    standardBereich: privat,
    zuordnung: {},
    zuletztZiele: [],
    inboxOrdner: "Inbox",
    projekteOrdner: "Projects",
    bereicheOrdner: "Areas",
    datenOrdner: "",
  };
}

/** Gespeicherte Daten über die Standardwerte legen; ungültige Werte fallen auf den Standard zurück. */
export function einstellungenAusDaten(d: Partial<Einstellungen> | null | undefined): Einstellungen {
  const s = standardEinstellungen();
  const e: Einstellungen = { ...s, ...(d ?? {}) };
  const z = e.zuordnung as unknown;
  if (!z || typeof z !== "object" || Array.isArray(z)) e.zuordnung = s.zuordnung;
  if (!Array.isArray(e.bereiche) || e.bereiche.length === 0) e.bereiche = s.bereiche;
  if (!e.bereiche.some((b) => b.name === e.standardBereich)) e.standardBereich = e.bereiche[0].name;
  if (!Array.isArray(e.zuletztZiele)) e.zuletztZiele = [];
  for (const k of ["inboxOrdner", "projekteOrdner", "bereicheOrdner", "datenOrdner"] as const) {
    if (typeof e[k] !== "string") e[k] = s[k];
  }
  return e;
}

// --- Bereiche ---

export type Ergebnis = { ok: true; e: Einstellungen } | { ok: false; meldung: string };

function kopie(e: Einstellungen): Einstellungen {
  return { ...e, bereiche: e.bereiche.map((b) => ({ ...b })), zuordnung: { ...e.zuordnung }, zuletztZiele: [...e.zuletztZiele] };
}

/** Neuer Bereich mit freiem Namen «Neuer Bereich», «Neuer Bereich 2» ... und einer noch unbenutzten Farbe. */
export function bereichHinzufuegen(e: Einstellungen): Einstellungen {
  const n = kopie(e);
  const namen = new Set(n.bereiche.map((b) => b.name));
  let name = t("Neuer Bereich");
  for (let i = 2; namen.has(name); i++) name = `${t("Neuer Bereich")} ${i}`;
  const benutzt = new Set(n.bereiche.map((b) => b.farbe));
  const farbe = FARBEN.find((f) => !benutzt.has(f.wert))?.wert ?? FARBEN[0].wert;
  n.bereiche.push({ name, farbe });
  return n;
}

/** Umbenennen inklusive Zuordnung und Standardbereich. Leere oder doppelte Namen werden abgelehnt. */
export function bereichUmbenennen(e: Einstellungen, alt: string, neuRoh: string): Ergebnis {
  const neu = neuRoh.trim();
  if (!e.bereiche.some((b) => b.name === alt)) return { ok: false, meldung: t("Bereich nicht gefunden") };
  if (neu === alt) return { ok: true, e };
  if (!neu) return { ok: false, meldung: t("Name darf nicht leer sein") };
  if (e.bereiche.some((b) => b.name === neu)) return { ok: false, meldung: t("Bereich «{name}» gibt es schon", { name: neu }) };
  const n = kopie(e);
  for (const b of n.bereiche) if (b.name === alt) b.name = neu;
  for (const t of Object.keys(n.zuordnung)) if (n.zuordnung[t] === alt) n.zuordnung[t] = neu;
  if (n.standardBereich === alt) n.standardBereich = neu;
  return { ok: true, e: n };
}

/** Löschen: Zuordnungen auf diesen Bereich fallen weg (also Standard); der letzte Bereich bleibt. */
export function bereichLoeschen(e: Einstellungen, name: string): Ergebnis {
  if (!e.bereiche.some((b) => b.name === name)) return { ok: false, meldung: t("Bereich nicht gefunden") };
  if (e.bereiche.length <= 1) return { ok: false, meldung: t("Der letzte Bereich kann nicht gelöscht werden") };
  const n = kopie(e);
  n.bereiche = n.bereiche.filter((b) => b.name !== name);
  for (const t of Object.keys(n.zuordnung)) if (n.zuordnung[t] === name) delete n.zuordnung[t];
  if (n.standardBereich === name || !n.bereiche.some((b) => b.name === n.standardBereich)) n.standardBereich = n.bereiche[0].name;
  return { ok: true, e: n };
}

/** Gespeicherte Filterauswahl nach Umbenennen: alt wird neu, ohne Doppel; anderes bleibt unverändert. */
export function filterUmbenennen<T>(filter: T, alt: string, neu: string): T | string[] {
  if (!Array.isArray(filter)) return filter;
  const r: string[] = [];
  for (const x of filter) {
    const w = x === alt ? neu : x;
    if (typeof w === "string" && !r.includes(w)) r.push(w);
  }
  return r;
}

export function farbeSetzen(e: Einstellungen, name: string, farbe: string): Einstellungen {
  const n = kopie(e);
  for (const b of n.bereiche) if (b.name === name) b.farbe = farbe;
  return n;
}

/** bereich null oder unbekannt = «(Standard)», also Eintrag entfernen. */
export function zuordnungSetzen(e: Einstellungen, themenbereich: string, bereich: string | null): Einstellungen {
  const n = kopie(e);
  if (bereich && n.bereiche.some((b) => b.name === bereich)) n.zuordnung[themenbereich] = bereich;
  else delete n.zuordnung[themenbereich];
  return n;
}

/** Aktueller Wert fürs Dropdown: Bereichsname oder "" für «(Standard)». */
export function zuordnungWert(e: Einstellungen, themenbereich: string): string {
  const b = Object.prototype.hasOwnProperty.call(e.zuordnung, themenbereich) ? e.zuordnung[themenbereich] : "";
  return e.bereiche.some((x) => x.name === b) ? b : "";
}

// --- Themenbereiche und Projekte ---

/** Themenbereiche im Bereichsordner: Notizen direkt darin (X.md) und Ordner der ersten Ebene (X/…), sortiert. */
export function themenbereicheAus(dateiPfade: string[], bereicheOrdner: string): string[] {
  const w = ordnerNorm(bereicheOrdner);
  const aus = new Set<string>();
  for (const p of dateiPfade) {
    if (!imOrdner(p, w) || !p.toLowerCase().endsWith(".md")) continue;
    const teile = p.slice(w.length + 1).split("/");
    const name = teile.length === 1 ? teile[0].replace(/\.md$/i, "") : teile[0];
    if (name) aus.add(name);
  }
  return [...aus].sort(nachName);
}

export function projekteOhneArea(ziele: Quelle[]): Quelle[] {
  return ziele.filter((q) => q.art === "projekt" && q.themenbereich === null && !q.ohneNotiz).sort((a, b) => nachName(a.name, b.name));
}

// --- Ziele im Erfassen-Dialog ---

/** Zuletzt benutzte Ziele, die es noch gibt, in gespeicherter Reihenfolge, höchstens fünf. */
export function zuletztZiele(ziele: Quelle[], zuletzt: string[]): Quelle[] {
  const nachPfad = new Map(ziele.map((q) => [q.pfad, q]));
  const r: Quelle[] = [];
  for (const p of zuletzt) {
    const q = nachPfad.get(p);
    if (q && !r.includes(q)) r.push(q);
    if (r.length >= ZULETZT_MAX) break;
  }
  return r;
}

/** Alle Ziele, deren Name die Suche enthält (Gross/Klein egal), nach Name sortiert. */
export function zieleFiltern(ziele: Quelle[], suche: string): Quelle[] {
  const s = suche.trim().toLocaleLowerCase("de");
  return ziele.filter((q) => !s || q.name.toLocaleLowerCase("de").includes(s)).sort((a, b) => nachName(a.name, b.name));
}

/** Abschnitte der Auswahlliste (Erfassen und Projektfilter): «Zuletzt» nur ohne Suchbegriff, darunter alle passenden nach Name. */
export function zielAbschnitte(ziele: Quelle[], zuletzt: string[], suche: string): { zuletzt: Quelle[]; alle: Quelle[] } {
  return { zuletzt: suche.trim() ? [] : zuletztZiele(ziele, zuletzt), alle: zieleFiltern(ziele, suche) };
}

/** Pfad nach vorne, ohne Doppel, höchstens fünf. */
export function zuletztAktualisieren(zuletzt: string[], pfad: string): string[] {
  return [pfad, ...zuletzt.filter((p) => p !== pfad)].slice(0, ZULETZT_MAX);
}

/** Graue Zusatzzeile eines Ziels, z. B. «Projekt · Arbeit». */
export function zielInfo(q: Quelle, e: Einstellungen): string {
  return `${q.art === "projekt" ? t("Projekt") : t("Themenbereich")} · ${bereichVon(q, e)}`;
}

/** Graue Zusatzzeile im Projektfilter, z. B. «Projekt · Arbeit». */
export function filterInfo(q: Quelle, e: Einstellungen): string {
  return zielInfo(q, e);
}

/** Speichern erst mit Text und Ziel. */
export function speichernMoeglich(text: string, ziel: Quelle | null): boolean {
  return text.trim() !== "" && ziel !== null;
}
