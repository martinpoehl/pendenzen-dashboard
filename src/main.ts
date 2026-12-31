import { debounce, getLanguage, normalizePath, Notice, Plugin, type TAbstractFile, TFile } from "obsidian";
import { spracheSetzen, t } from "./i18n";
import { ordnerNorm } from "./kern/sammeln";
import { heuteLokal } from "./kern/datum";
import type { Datum, Einstellungen } from "./kern/typen";
import { ANSICHT_TYP, PendenzenAnsicht } from "./obsidian/ansicht";
import { VaultQuelle } from "./obsidian/quelle";
import { relevanterPfad } from "./obsidian/anzeige";
import { Schreiber } from "./obsidian/schreiber";
import { geraetId, ObsidianZugriff } from "./obsidian/zugriff";
import { einstellungenAusDaten, standardEinstellungen } from "./obsidian/einstellungenLogik";
import { PendenzenEinstellungen } from "./obsidian/einstellungen";
import { NeuDialog } from "./obsidian/neuDialog";
import { ZurueckDialog } from "./obsidian/zurueckDialog";

export { standardEinstellungen };

export default class PendenzenPlugin extends Plugin {
  einstellungen: Einstellungen = standardEinstellungen();
  quelle!: VaultQuelle;
  schreiber!: Schreiber;
  private tag: Datum | null = null;

  async onload() {
    spracheSetzen(getLanguage());
    await this.einstellungenLaden();
    this.quelle = new VaultQuelle(this.app);
    this.schreiber = new Schreiber(new ObsidianZugriff(this.app, () => this.datenOrdner()), geraetId(this.app), () => new Date(), () => this.datenOrdner());

    this.registerView(ANSICHT_TYP, (leaf) => new PendenzenAnsicht(leaf, this));
    this.addRibbonIcon("list-checks", t("Pendenzen öffnen"), () => void this.oeffnen());
    this.addCommand({ id: "open", name: t("Übersicht öffnen"), callback: () => void this.oeffnen() });
    this.addCommand({ id: "reload", name: t("Neu laden"), callback: () => this.ansichtenNeuLaden() });
    this.addCommand({ id: "new", name: t("Neue Pendenz erfassen"), callback: () => this.neuOeffnen() });
    this.addCommand({ id: "revert", name: t("Änderungen zurückstellen"), callback: () => this.zurueckOeffnen() });
    this.addSettingTab(new PendenzenEinstellungen(this.app, this));

    this.tagPruefen(new Date());
    this.registerInterval(window.setInterval(() => this.tagPruefen(new Date()), 60_000));

    const neuLaden = debounce(() => this.ansichtenNeuLaden(), 500, true);
    this.register(() => neuLaden.cancel());
    const datei = (f: TAbstractFile, alt?: string) => {
      if (!(f instanceof TFile) || f.extension !== "md") return;
      const d = this.datenOrdner();
      if (relevanterPfad(f.path, this.einstellungen, d) || (alt !== undefined && relevanterPfad(alt, this.einstellungen, d))) neuLaden();
    };
    // Erst nach dem Start: sonst feuert "create" beim Laden des Vaults für jede Datei.
    this.app.workspace.onLayoutReady(() => {
      this.registerEvent(this.app.vault.on("modify", (f) => datei(f)));
      this.registerEvent(this.app.vault.on("create", (f) => datei(f)));
      this.registerEvent(this.app.vault.on("delete", (f) => datei(f)));
      this.registerEvent(this.app.vault.on("rename", (f, alt) => datei(f, alt)));
      // Frontmatter (area, status, deadline) kommt aus dem metadataCache, der nach "modify" nachzieht.
      this.registerEvent(this.app.metadataCache.on("changed", (f) => datei(f)));
      // "resolved" nur einmal beim Start (Frontmatter vollständig); danach genügen "changed" und Vault-Ereignisse.
      const einmal = this.app.metadataCache.on("resolved", () => {
        this.app.metadataCache.offref(einmal);
        neuLaden();
      });
      this.registerEvent(einmal);
      this.schreiber.aufraeumen().catch((e) => console.warn("Pendenzen: Aufräumen fehlgeschlagen", e));
    });
  }

  /** Datenordner für Protokoll und Schnappschüsse: Einstellung oder der eigene Plugin-Ordner. */
  datenOrdner(): string {
    const eigen = ordnerNorm(this.einstellungen.datenOrdner);
    return normalizePath(eigen || `${this.manifest.dir ?? `${this.app.vault.configDir}/plugins/${this.manifest.id}`}/data`);
  }

  async einstellungenLaden() {
    const d = (await this.loadData()) as Partial<Einstellungen> | null;
    this.einstellungen = einstellungenAusDaten(d);
  }

  /** data.json wurde von aussen geändert (Obsidian Sync): übernehmen, sonst überschreibt dieses Gerät sie beim nächsten Speichern. */
  async onExternalSettingsChange() {
    await this.einstellungenLaden();
    this.ansichtenNeuLaden();
  }

  /** Über Mitternacht offene Ansicht: «Heute» und «überfällig» neu rechnen. */
  tagPruefen(jetzt: Date) {
    const heute = heuteLokal(jetzt);
    const gewechselt = !!this.tag && this.tag !== heute;
    this.tag = heute;
    if (gewechselt) this.ansichtenNeuLaden();
  }

  async einstellungenSpeichern() {
    await this.saveData(this.einstellungen);
  }

  /** Bestehende Ansicht zeigen, sonst neuen Tab im Hauptbereich öffnen. */
  async oeffnen() {
    const ws = this.app.workspace;
    const vorhanden = ws.getLeavesOfType(ANSICHT_TYP)[0];
    if (vorhanden) {
      await ws.revealLeaf(vorhanden);
      return;
    }
    const leaf = ws.getLeaf(true);
    await leaf.setViewState({ type: ANSICHT_TYP, active: true });
    await ws.revealLeaf(leaf);
  }

  /** Erfassen-Dialog mit frisch gelesenen Zielen. */
  neuOeffnen() {
    void (async () => {
      try {
        const stand = await this.quelle.lesenAlle(this.einstellungen);
        new NeuDialog(this.app, this, stand).open();
      } catch (e) {
        console.error("Pendenzen: Ziele lesen fehlgeschlagen", e);
        new Notice(t("Projekte und Bereiche konnten nicht gelesen werden"));
      }
    })();
  }

  zurueckOeffnen() {
    new ZurueckDialog(this.app, this).open();
  }

  /** Filterauswahl in offenen Ansichten auf den neuen Bereichsnamen ziehen (gespeichert wird sie nicht). */
  bereichUmbenannt(alt: string, neu: string) {
    for (const leaf of this.app.workspace.getLeavesOfType(ANSICHT_TYP)) {
      const v = leaf.view;
      if (v instanceof PendenzenAnsicht) v.bereichUmbenannt(alt, neu);
    }
  }

  ansichtenNeuLaden() {
    for (const leaf of this.app.workspace.getLeavesOfType(ANSICHT_TYP)) {
      const v = leaf.view;
      if (v instanceof PendenzenAnsicht) void v.laden();
    }
  }
}
