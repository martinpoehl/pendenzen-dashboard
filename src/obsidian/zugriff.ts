// Zugriff auf das echte Vault: Inhalte nur über vault.process, Frontmatter nur über processFrontMatter,
// eigene Daten nur innerhalb des Datenordners. Liegt er im Vault, über die Vault-API (damit Obsidian Sync
// ihn mitnimmt); im Konfigurationsordner (Standard) über den Adapter, weil der nicht im Vault-Index ist.
import { type App, normalizePath, TFile, TFolder } from "obsidian";
import { neueId, SCHNAPPSCHUSS_NAME, type Zugriff } from "./schreiber";

const GERAET_SCHLUESSEL = "pendenzen-geraet";

/** Gerätekennung: einmalig zufällig erzeugt, lokal (nicht synchronisiert) gespeichert. */
export function geraetId(app: App): string {
  const a = app as App & { loadLocalStorage?: (k: string) => unknown; saveLocalStorage?: (k: string, v: unknown) => void };
  const laden = (): unknown =>
    typeof a.loadLocalStorage === "function" ? a.loadLocalStorage(GERAET_SCHLUESSEL) : window.localStorage.getItem(GERAET_SCHLUESSEL);
  const vorhanden = laden();
  if (typeof vorhanden === "string" && vorhanden) return vorhanden;
  const id = neueId();
  if (typeof a.saveLocalStorage === "function") a.saveLocalStorage(GERAET_SCHLUESSEL, id);
  else window.localStorage.setItem(GERAET_SCHLUESSEL, id);
  return id;
}

/** Nur echte Unterpfade des Datenordners, ohne ".."-Segmente. */
export function imDatenordner(p: string, daten: string): boolean {
  return daten !== "" && p.startsWith(daten + "/") && !p.split("/").includes("..");
}

/** Ordner löschen nur für Schnappschuss-Tage: <Datenordner>/schnappschuss/YYYY-MM-DD. */
export function schnappschussTag(p: string, daten: string): boolean {
  const s = `${daten}/${SCHNAPPSCHUSS_NAME}`;
  return p.startsWith(s + "/") && /^\d{4}-\d{2}-\d{2}$/.test(p.slice(s.length + 1));
}

export class ObsidianZugriff implements Zugriff {
  /** datenOrdner: aktueller, normalisierter Datenordner. */
  constructor(private app: App, private datenOrdner: () => string) {}

  private get daten(): string {
    return normalizePath(this.datenOrdner());
  }

  /** Datenordner im Konfigurationsordner (.obsidian): nur über den Adapter erreichbar. */
  private get imKonfig(): boolean {
    const k = this.app.vault.configDir;
    return this.daten === k || this.daten.startsWith(k + "/");
  }

  private datei(pfad: string): TFile {
    const f = this.app.vault.getAbstractFileByPath(normalizePath(pfad));
    if (!(f instanceof TFile)) throw new Error(`Datei nicht gefunden: ${pfad}`);
    return f;
  }

  private pruefen(pfad: string): string {
    const p = normalizePath(pfad);
    if (!imDatenordner(p, this.daten)) throw new Error(`Ausserhalb des Datenordners: ${pfad}`);
    return p;
  }

  async lesen(pfad: string): Promise<string> {
    return this.app.vault.read(this.datei(pfad));
  }

  async aendern(pfad: string, fn: (t: string) => string): Promise<void> {
    await this.app.vault.process(this.datei(pfad), fn);
  }

  /** Ordnerkette anlegen (Vault-API); auf der Platte vorhandene, nicht indexierte Ordner bleiben. */
  private async ordnerAnlegen(p: string): Promise<void> {
    const { vault } = this.app;
    const teile = p.split("/").slice(0, -1);
    for (let i = 1; i <= teile.length; i++) {
      const ordner = teile.slice(0, i).join("/");
      const f = vault.getAbstractFileByPath(ordner);
      if (f instanceof TFolder) continue;
      if (f) throw new Error(`Kein Ordner: ${ordner}`);
      if (await vault.adapter.exists(ordner)) continue;
      if (this.imKonfig) await vault.adapter.mkdir(ordner);
      else await vault.createFolder(ordner);
    }
  }

  async schreibenDaten(pfad: string, inhalt: string): Promise<void> {
    const p = this.pruefen(pfad);
    const { vault } = this.app;
    const f = vault.getAbstractFileByPath(p);
    if (f instanceof TFile) return vault.modify(f, inhalt);
    if (f) throw new Error(`Keine Datei: ${pfad}`);
    await this.ordnerAnlegen(p);
    if (this.imKonfig || (await vault.adapter.exists(p))) return vault.adapter.write(p, inhalt); // nicht im Index
    await vault.create(p, inhalt);
  }

  async lesenDaten(pfad: string): Promise<string | null> {
    const p = this.pruefen(pfad);
    const { vault } = this.app;
    const f = vault.getAbstractFileByPath(p);
    if (f instanceof TFile) return vault.read(f);
    if (f) return null; // Ordner
    return (await vault.adapter.exists(p)) ? vault.adapter.read(p) : null;
  }

  async listeDaten(ordner: string): Promise<string[]> {
    const p = normalizePath(ordner);
    if (p !== this.daten && !imDatenordner(p, this.daten)) throw new Error(`Ausserhalb des Datenordners: ${ordner}`);
    const { vault } = this.app;
    const f = vault.getAbstractFileByPath(p);
    const aus = new Set<string>(f instanceof TFolder ? f.children.map((k) => k.path) : []);
    if (f && !(f instanceof TFolder)) return [];
    // Ergänzend die Platte: Dateien, die (noch) nicht im Index sind
    if (await vault.adapter.exists(p)) {
      const l = await vault.adapter.list(p);
      for (const k of [...l.files, ...l.folders]) aus.add(normalizePath(k));
    }
    return [...aus];
  }

  async loeschenDaten(pfad: string): Promise<void> {
    const p = this.pruefen(pfad);
    const { vault } = this.app;
    const f = vault.getAbstractFileByPath(p);
    if (f instanceof TFile) return vault.delete(f);
    if (f instanceof TFolder) {
      if (!schnappschussTag(p, this.daten)) throw new Error(`Ordner nicht löschbar: ${pfad}`);
      return vault.delete(f, true);
    }
    const s = await vault.adapter.stat(p);
    if (!s) return;
    if (s.type === "folder") {
      if (!schnappschussTag(p, this.daten)) throw new Error(`Ordner nicht löschbar: ${pfad}`);
      await vault.adapter.rmdir(p, true);
    } else await vault.adapter.remove(p);
  }

  async frontmatter(pfad: string, fn: (fm: Record<string, unknown>) => void): Promise<void> {
    await this.app.fileManager.processFrontMatter(this.datei(pfad), fn);
  }

  async frontmatterLesen(pfad: string): Promise<Record<string, unknown> | null> {
    const f = this.app.vault.getAbstractFileByPath(normalizePath(pfad));
    if (!(f instanceof TFile)) return null;
    return (this.app.metadataCache.getFileCache(f)?.frontmatter ?? {}) as Record<string, unknown>;
  }
}
