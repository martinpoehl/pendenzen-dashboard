// Vault lesen: Markdown-Dateien in Inbox, Projekten, Bereichen; Text-Cache pro Datei nach mtime.
import type { App, TFile } from "obsidian";
import { imOrdner, ordnerNorm, sammeln } from "../kern/sammeln";
import type { Einstellungen, NotizEingabe, Stand } from "../kern/typen";

export class VaultQuelle {
  private cache = new Map<string, { mtime: number; text: string }>();

  constructor(private app: App) {}

  async lesenAlle(e: Einstellungen): Promise<Stand> {
    const ordner = [e.inboxOrdner, e.projekteOrdner, e.bereicheOrdner].map(ordnerNorm);
    const dateien = this.app.vault.getMarkdownFiles().filter((f) => ordner.some((o) => imOrdner(f.path, o)));
    const gesehen = new Set<string>();
    const notizen: NotizEingabe[] = [];
    for (const f of dateien) {
      gesehen.add(f.path);
      const meta = (this.app.metadataCache.getFileCache(f)?.frontmatter ?? {}) as Record<string, unknown>;
      notizen.push({ pfad: f.path, meta, text: await this.text(f) });
    }
    for (const p of [...this.cache.keys()]) if (!gesehen.has(p)) this.cache.delete(p);
    return sammeln(notizen, e);
  }

  private async text(f: TFile): Promise<string> {
    const c = this.cache.get(f.path);
    if (c && c.mtime === f.stat.mtime) return c.text;
    const text = await this.app.vault.cachedRead(f);
    this.cache.set(f.path, { mtime: f.stat.mtime, text });
    return text;
  }
}
