// Aktionen ausführen: Schnappschuss, Änderung über Zugriff, Protokoll. Ohne Obsidian-Import, damit testbar.
import { einfuegen, entfallen, erledigen, fristSetzen, loeschen, type Ergebnis } from "../kern/aendern";
import { heuteLokal, zeitLokal } from "../kern/datum";
import { abgelaufen, ruecknehmenAn, umkehren, zusammenfuehren } from "../kern/protokoll";
import type { Datum, Eintrag, Pendenz, Quelle } from "../kern/typen";
import { lesen as zeilenLesen } from "../kern/zeilen";
import { aktuelleSprache } from "../i18n";

export const DATEN_ENDUNG = ".json";
export const PROTOKOLL_NAME = "protokoll";
export const SCHNAPPSCHUSS_NAME = "schnappschuss";

export interface Zugriff {
  lesen(pfad: string): Promise<string>;
  aendern(pfad: string, fn: (t: string) => string): Promise<void>;
  schreibenDaten(pfad: string, inhalt: string): Promise<void>;
  lesenDaten(pfad: string): Promise<string | null>;
  listeDaten(ordner: string): Promise<string[]>;
  loeschenDaten(pfad: string): Promise<void>;
  frontmatter(pfad: string, fn: (fm: Record<string, unknown>) => void): Promise<void>;
  /** Frontmatter nur lesen (ohne Schreiben); null, wenn die Datei fehlt. */
  frontmatterLesen(pfad: string): Promise<Record<string, unknown> | null>;
}

type Grund = "zeile-geaendert" | "hat-folgezeilen" | "frist-im-text" | "unveraendert";

/** Meldung, wenn die Notiz geändert ist, aber das Protokoll nicht geschrieben werden konnte. */
export const PROTOKOLL_FEHLER = "Geändert, aber Protokoll fehlgeschlagen";

/** Die Notiz ist geändert, nur der Protokolleintrag fehlt. Nicht wiederholen, sonst doppelt. */
export class ProtokollFehler extends Error {
  constructor(public ursache: unknown) {
    super(ursache instanceof Error ? ursache.message : String(ursache));
    this.name = "ProtokollFehler";
  }
}

/** Zufällige, eindeutige ID (randomUUID, sonst Math.random). */
export function neueId(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c && typeof c.randomUUID === "function") return c.randomUUID();
  const teil = () => Math.random().toString(36).slice(2, 10).padEnd(8, "0");
  return `${Date.now().toString(36)}-${teil()}-${teil()}`;
}

/** Wikilink auf den Themenbereich; löst auf X.md wie auf X/X.md auf. */
export function areaWert(themenbereich: string): string {
  return `[[${themenbereich}]]`;
}

function areaText(w: unknown): string {
  return w === undefined || w === null ? "" : typeof w === "string" ? w : String(w);
}

function name(pfad: string): string {
  return pfad.slice(pfad.lastIndexOf("/") + 1);
}

function parseListe(roh: string): Eintrag[] | null {
  try {
    const w: unknown = JSON.parse(roh);
    return Array.isArray(w) ? (w as Eintrag[]) : null;
  } catch {
    return null;
  }
}

export class Schreiber {
  private kette: Promise<unknown> = Promise.resolve();

  /** datenOrdner: liefert den aktuellen Datenordner (Einstellung kann sich ändern). */
  constructor(private z: Zugriff, private geraet: string, private jetzt: () => Date, private datenOrdner: () => string) {}

  private get protokollOrdner(): string {
    return `${this.datenOrdner()}/${PROTOKOLL_NAME}`;
  }

  private get schnappschussOrdner(): string {
    return `${this.datenOrdner()}/${SCHNAPPSCHUSS_NAME}`;
  }

  /** Kennung dieses Geräts (für die Anzeige im Zurückstellen-Dialog). */
  get geraetId(): string {
    return this.geraet;
  }

  /** Schreibvorgänge nacheinander; ein Fehler bricht die Kette für spätere Aufrufe nicht. */
  private seriell<T>(fn: () => Promise<T>): Promise<T> {
    const r = this.kette.then(fn);
    this.kette = r.catch(() => undefined);
    return r;
  }

  aktion(p: Pendenz, art: "erledigt" | "entfallen" | "geloescht"): Promise<"ok" | Grund> {
    return this.aktionMitEintrag(p, art).then((r) => r.status);
  }

  /** Wie aktion, liefert zusätzlich den geschriebenen Protokolleintrag (für «Rückgängig» über zurueckstellen). */
  aktionMitEintrag(p: Pendenz, art: "erledigt" | "entfallen" | "geloescht"): Promise<{ status: "ok" | Grund; eintrag: Eintrag | null }> {
    return this.seriell(() => this.aktionIntern(p, art));
  }

  neu(ziel: Quelle, text: string, frist: Datum | null): Promise<"ok"> {
    return this.seriell(() => this.neuIntern(ziel, text, frist));
  }

  /** Fälligkeit setzen, ändern oder entfernen (frist null). */
  fristAendern(p: Pendenz, frist: Datum | null): Promise<{ status: "ok" | Grund; eintrag: Eintrag | null }> {
    return this.seriell(() => this.textAenderung(p.pfad, (t) => fristSetzen(t, p.zeile, p.roh, frist)));
  }

  /** "schon-gesetzt": area ist inzwischen (per Sync oder von Hand) gesetzt, nichts geändert. */
  areaSetzen(projektPfad: string, themenbereich: string): Promise<"ok" | "schon-gesetzt"> {
    return this.seriell(() => this.areaSetzenIntern(projektPfad, themenbereich));
  }

  zurueckstellen(eintraege: Eintrag[]): Promise<{ zurueck: Eintrag[]; ausgelassen: Eintrag[] }> {
    return this.seriell(() => this.zurueckstellenIntern(eintraege));
  }

  aufraeumen(): Promise<void> {
    return this.seriell(() => this.aufraeumenIntern());
  }

  private async aktionIntern(p: Pendenz, art: "erledigt" | "entfallen" | "geloescht"): Promise<{ status: "ok" | Grund; eintrag: Eintrag | null }> {
    const kern = (t: string, heute: Datum): Ergebnis =>
      art === "erledigt" ? erledigen(t, p.zeile, p.roh, heute)
        : art === "entfallen" ? entfallen(t, p.zeile, p.roh, heute)
        : loeschen(t, p.zeile, p.roh);
    return this.textAenderung(p.pfad, kern);
  }

  private async neuIntern(ziel: Quelle, text: string, frist: Datum | null): Promise<"ok"> {
    const abschnitt = aktuelleSprache() === "de" ? "Pendenzen" : "Tasks";
    const r = await this.textAenderung(ziel.pfad, (t) => einfuegen(t, text, frist, abschnitt));
    if (r.status !== "ok") throw new Error(`Einfügen verweigert: ${r.status}`); // einfuegen verweigert nie
    return "ok";
  }

  private async areaSetzenIntern(projektPfad: string, themenbereich: string): Promise<"ok" | "schon-gesetzt"> {
    const jetzt = this.jetzt();
    const neuWert = areaWert(themenbereich);
    const vorFm = await this.z.frontmatterLesen(projektPfad);
    if (vorFm !== null && areaText(vorFm.area).trim() !== "") return "schon-gesetzt";
    await this.schnappschuss(projektPfad, heuteLokal(jetzt));
    let alt = "";
    let gesetzt = false;
    await this.z.frontmatter(projektPfad, (fm) => {
      alt = areaText(fm.area);
      if (alt.trim() !== "") return; // inzwischen gesetzt: nicht überschreiben
      fm.area = neuWert;
      gesetzt = true;
    });
    if (!gesetzt) return "schon-gesetzt";
    await this.protokollieren(this.eintrag(jetzt, projektPfad, { aktion: "area", zeile: 0, alt: [alt], neu: [neuWert], vorher: null, neueUeberschrift: null }));
    return "ok";
  }

  /** Nimmt die Einträge zurück, neueste zuerst; jede Rücknahme prüft den aktuellen Inhalt.
   *  Ausgelassen nur bei fehlender Datei, Verweigerung des Kerns oder geändertem Wert; andere Fehler werden geworfen. */
  private async zurueckstellenIntern(eintraege: Eintrag[]): Promise<{ zurueck: Eintrag[]; ausgelassen: Eintrag[] }> {
    const zurueck: Eintrag[] = [];
    const ausgelassen: Eintrag[] = [];
    for (const e of zusammenfuehren([eintraege]).reverse()) {
      const z = e.aktion === "area" ? await this.areaZurueck(e) : await this.textZurueck(e);
      if (z) zurueck.push(z);
      else ausgelassen.push(e);
    }
    return { zurueck, ausgelassen };
  }

  /** Löscht Protokolldateien und Schnappschuss-Tage älter als 30 Tage, nur im Datenordner. */
  private async aufraeumenIntern(): Promise<void> {
    const heute = heuteLokal(this.jetzt());
    for (const ordner of [this.protokollOrdner, this.schnappschussOrdner]) {
      for (const pfad of await this.z.listeDaten(ordner)) {
        if (!pfad.startsWith(ordner + "/")) continue;
        const m = /^(\d{4}-\d{2}-\d{2})/.exec(name(pfad));
        if (m && abgelaufen(m[1], heute)) await this.z.loeschenDaten(pfad);
      }
    }
  }

  /** Alle Protokolldateien aller Geräte, zeitlich aufsteigend. Ungültige Dateien werden übersprungen. */
  async protokollLesen(): Promise<Eintrag[]> {
    const dateien: Eintrag[][] = [];
    for (const pfad of (await this.z.listeDaten(this.protokollOrdner)).sort()) {
      if (!pfad.endsWith(DATEN_ENDUNG)) continue;
      const roh = await this.z.lesenDaten(pfad);
      const l = roh === null ? null : parseListe(roh);
      if (l) dateien.push(l);
    }
    return zusammenfuehren(dateien);
  }

  // --- intern ---

  /** Vorprüfung am aktuellen Text, dann Schnappschuss, dann atomare Änderung, dann Protokoll. */
  private async textAenderung(pfad: string, kern: (t: string, heute: Datum) => Ergebnis): Promise<{ status: "ok" | Grund; eintrag: Eintrag | null }> {
    const jetzt = this.jetzt();
    const heute = heuteLokal(jetzt);
    const vor = kern(await this.z.lesen(pfad), heute);
    if (!vor.ok) return { status: vor.grund, eintrag: null };
    await this.schnappschuss(pfad, heute);
    let r: Ergebnis | null = null;
    await this.z.aendern(pfad, (t) => {
      r = kern(t, heute);
      return r.ok ? r.text : t;
    });
    const erg = r as Ergebnis | null;
    if (!erg) throw new Error("Änderung nicht ausgeführt");
    if (!erg.ok) return { status: erg.grund, eintrag: null };
    const e = this.eintrag(jetzt, pfad, erg.eintrag);
    await this.protokollieren(e);
    return { status: "ok", eintrag: e };
  }

  private async textZurueck(e: Eintrag): Promise<Eintrag | null> {
    const jetzt = this.jetzt();
    const heute = heuteLokal(jetzt);
    let jetztText: string;
    try {
      jetztText = await this.z.lesen(e.pfad);
    } catch {
      return null; // Datei fehlt
    }
    if (!ruecknehmenAn(jetztText, e).ok) return null;
    await this.schnappschuss(e.pfad, heute);
    let ergebnis: { text: string; zeile: number } | null = null;
    await this.z.aendern(e.pfad, (t) => {
      const r = ruecknehmenAn(t, e);
      if (!r.ok) return t;
      ergebnis = { text: r.text, zeile: r.zeile };
      return r.text;
    });
    const erg = ergebnis as { text: string; zeile: number } | null;
    if (!erg) return null;
    const d = zeilenLesen(erg.text);
    const vorher = erg.zeile > 0 ? d.z[erg.zeile - 1] : null;
    const nachher = d.z[erg.zeile + e.alt.length] ?? null;
    const u = umkehren(e, erg.zeile, vorher, neueId(), zeitLokal(jetzt), this.geraet, nachher);
    await this.protokollieren(u);
    return u;
  }

  private async areaZurueck(e: Eintrag): Promise<Eintrag | null> {
    if (e.alt.length !== 1 || e.neu.length !== 1) return null;
    const vorFm = await this.z.frontmatterLesen(e.pfad);
    if (vorFm === null || areaText(vorFm.area) !== e.neu[0]) return null; // fehlt oder von Hand geändert: Notiz nicht anfassen
    const jetzt = this.jetzt();
    await this.schnappschuss(e.pfad, heuteLokal(jetzt));
    let ok = false;
    await this.z.frontmatter(e.pfad, (fm) => {
      if (areaText(fm.area) !== e.neu[0]) return;
      if (e.alt[0] === "") delete fm.area;
      else fm.area = e.alt[0];
      ok = true;
    });
    if (!ok) return null;
    // Bewusst aktion "area" (mit ruecknahmeVon): ein "zurueck" mit neu [""] würde sonst als Text
    // zurückgenommen und könnte eine Leerzeile der Notiz treffen. Kern verweigert "area" ohnehin.
    const u: Eintrag = { ...umkehren(e, 0, null, neueId(), zeitLokal(jetzt), this.geraet), aktion: "area" };
    await this.protokollieren(u);
    return u;
  }

  private eintrag(jetzt: Date, pfad: string, teil: Omit<Eintrag, "id" | "zeit" | "geraet" | "pfad">): Eintrag {
    return { id: neueId(), zeit: zeitLokal(jetzt), geraet: this.geraet, pfad, ...teil };
  }

  private async schnappschuss(pfad: string, heute: Datum): Promise<void> {
    const ziel = `${this.schnappschussOrdner}/${heute}/${pfad.split("/").join("∕")}${DATEN_ENDUNG}`;
    if ((await this.z.lesenDaten(ziel)) !== null) return;
    const text = await this.z.lesen(pfad);
    await this.z.schreibenDaten(ziel, JSON.stringify({ pfad, text }));
  }

  /** Protokolliert nach erfolgreichem Schreiben der Notiz; Fehler werden zu ProtokollFehler. */
  private async protokollieren(e: Eintrag): Promise<void> {
    try {
      await this.anhaengen(e);
    } catch (err) {
      throw new ProtokollFehler(err);
    }
  }

  /** Hängt an die Gerätedatei des Tages an; ungültige Dateien werden nie überschrieben (Ausweichdatei -2, -3 ...). */
  private async anhaengen(e: Eintrag): Promise<void> {
    const basis = `${this.protokollOrdner}/${e.zeit.slice(0, 10)}-${this.geraet}`;
    for (let n = 1; ; n++) {
      const pfad = `${basis}${n === 1 ? "" : `-${n}`}${DATEN_ENDUNG}`;
      const roh = await this.z.lesenDaten(pfad);
      const liste = roh === null ? [] : parseListe(roh);
      if (!liste) continue;
      liste.push(e);
      await this.z.schreibenDaten(pfad, JSON.stringify(liste, null, 1));
      return;
    }
  }
}
