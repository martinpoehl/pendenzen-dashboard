// Einstellungen: Ordner, Bereiche, Zuordnung der Themenbereiche, Projekte ohne area. Logik in einstellungenLogik.ts.
import { AbstractInputSuggest, type App, Notice, PluginSettingTab, Setting, TFolder } from "obsidian";
import { t } from "../i18n";
import { ordnerNorm } from "../kern/sammeln";
import type { Einstellungen, Quelle } from "../kern/typen";
import type PendenzenPlugin from "../main";
import { bestaetigen } from "./ansicht";
import { PROTOKOLL_FEHLER, ProtokollFehler } from "./schreiber";
import {
  bereichHinzufuegen, bereichLoeschen, bereichUmbenennen, FARBEN, farbeSetzen, farbName, projekteOhneArea,
  themenbereicheAus, zuordnungSetzen, zuordnungWert,
} from "./einstellungenLogik";

/** Ordnervorschläge beim Tippen. */
class OrdnerVorschlag extends AbstractInputSuggest<TFolder> {
  constructor(app: App, private input: HTMLInputElement, private gewaehlt: (pfad: string) => void) {
    super(app, input);
  }

  getSuggestions(q: string): TFolder[] {
    const s = q.toLowerCase();
    return this.app.vault.getAllLoadedFiles()
      .filter((f): f is TFolder => f instanceof TFolder && !f.isRoot() && f.path.toLowerCase().includes(s))
      .sort((a, b) => a.path.localeCompare(b.path))
      .slice(0, 50);
  }

  renderSuggestion(f: TFolder, el: HTMLElement): void {
    el.setText(f.path);
  }

  selectSuggestion(f: TFolder): void {
    this.input.value = f.path;
    this.gewaehlt(f.path);
    this.close();
  }
}

export class PendenzenEinstellungen extends PluginSettingTab {
  /** Gerade gesetzte Projekte; der metadataCache zieht verzögert nach. */
  private gesetzt = new Set<string>();
  private projekte: Quelle[] | null = null;
  private laufNr = 0;

  constructor(app: App, private plugin: PendenzenPlugin) {
    super(app, plugin);
  }

  display(): void {
    this.zeichnen();
    void this.projekteLaden();
  }

  hide(): void {
    this.laufNr++;
    this.gesetzt.clear();
    this.projekte = null;
  }

  private async aendern(e: Einstellungen): Promise<void> {
    this.plugin.einstellungen = e;
    await this.plugin.einstellungenSpeichern();
    this.plugin.ansichtenNeuLaden();
    this.zeichnen();
  }

  private zeichnen(): void {
    const c = this.containerEl;
    const scroll = c.scrollTop;
    c.empty();
    c.addClass("pendenzen-einstellungen");
    const e = this.plugin.einstellungen;

    // --- Ordner (ohne Überschrift, ganz oben) ---
    const ordnerFeld = (name: string, desc: string, schluessel: "inboxOrdner" | "projekteOrdner" | "bereicheOrdner" | "datenOrdner", platzhalter: string) => {
      new Setting(c).setName(name).setDesc(desc).addText((tx) => {
        tx.setPlaceholder(platzhalter).setValue(e[schluessel]);
        const speichern = (v: string) => {
          const neu = ordnerNorm(v);
          if (neu === this.plugin.einstellungen[schluessel]) return;
          this.plugin.einstellungen = { ...this.plugin.einstellungen, [schluessel]: neu };
          void this.plugin.einstellungenSpeichern().then(() => {
            this.plugin.ansichtenNeuLaden();
            this.zeichnen();
            void this.projekteLaden();
          });
        };
        tx.inputEl.addEventListener("change", () => speichern(tx.getValue()));
        new OrdnerVorschlag(this.app, tx.inputEl, speichern);
      });
    };
    ordnerFeld(t("Inbox-Ordner"), t("Pendenzen hier erscheinen in der Gruppe «Inbox». Leer lassen, um keinen zu verwenden."), "inboxOrdner", "Inbox");
    ordnerFeld(
      t("Projekt-Ordner"),
      t("Jede Notiz direkt darin und jeder Unterordner ist ein Projekt. Status, Deadline, Priorität und area stehen in der Projektnotiz (Ordnernotiz X/X.md oder type: project)."),
      "projekteOrdner", "Projects",
    );
    ordnerFeld(t("Themenbereich-Ordner"), t("Jede Notiz direkt darin (X.md) und jeder Unterordner ist ein Themenbereich."), "bereicheOrdner", "Areas");
    ordnerFeld(
      t("Datenordner"),
      t("Protokoll und Schnappschüsse für «Rückgängig» und «Zurückstellen» (30 Tage). Leer: im Plugin-Ordner. Für mehrere Geräte einen Ordner im Vault wählen, damit er synchronisiert wird."),
      "datenOrdner", t("Plugin-Ordner"),
    );

    // --- Bereiche ---
    new Setting(c).setName(t("Bereiche")).setDesc(t("Farbige Gruppen für den Filter, zum Beispiel Privat und Arbeit.")).setHeading();
    for (const b of e.bereiche) {
      const s = new Setting(c).setClass("pendenzen-bereich-zeile");
      s.addText((tx) => {
        tx.setValue(b.name);
        tx.inputEl.setAttr("aria-label", t("Name"));
        tx.inputEl.addEventListener("change", () => {
          const r = bereichUmbenennen(this.plugin.einstellungen, b.name, tx.getValue());
          if (!r.ok) {
            new Notice(r.meldung);
            tx.setValue(b.name);
            return;
          }
          if (r.e === this.plugin.einstellungen) return;
          this.plugin.bereichUmbenannt(b.name, tx.getValue().trim());
          void this.aendern(r.e);
        });
      });
      s.addDropdown((d) => {
        for (const f of FARBEN) d.addOption(f.wert, farbName(f.wert));
        if (!FARBEN.some((f) => f.wert === b.farbe)) d.addOption(b.farbe, b.farbe);
        d.setValue(b.farbe);
        d.onChange((v) => void this.aendern(farbeSetzen(this.plugin.einstellungen, b.name, v)));
      });
      s.addExtraButton((x) =>
        x.setIcon("trash-2").setTooltip(t("Bereich löschen")).setDisabled(e.bereiche.length <= 1).onClick(() => void this.loeschen(b.name)),
      );
    }
    new Setting(c).addButton((b) =>
      b.setButtonText(t("Bereich hinzufügen")).onClick(() => void this.aendern(bereichHinzufuegen(this.plugin.einstellungen))),
    );
    new Setting(c)
      .setName(t("Standardbereich"))
      .setDesc(t("Für Themenbereiche ohne Zuordnung und Projekte ohne area."))
      .addDropdown((d) => {
        for (const b of e.bereiche) d.addOption(b.name, b.name);
        d.setValue(e.standardBereich);
        d.onChange((v) => void this.aendern({ ...this.plugin.einstellungen, standardBereich: v }));
      });

    // --- Zuordnung ---
    const themen = this.themenbereiche();
    new Setting(c).setName(t("Zuordnung der Themenbereiche")).setHeading();
    if (themen.length === 0) {
      c.createDiv({
        cls: "setting-item-description",
        text: e.bereicheOrdner ? t("Keine Themenbereiche in «{ordner}» gefunden.", { ordner: e.bereicheOrdner }) : t("Kein Themenbereich-Ordner gesetzt."),
      });
    }
    for (const th of themen) {
      new Setting(c).setName(th).addDropdown((d) => {
        d.addOption("", t("(Standard)"));
        for (const b of e.bereiche) d.addOption(b.name, b.name);
        d.setValue(zuordnungWert(e, th));
        d.onChange((v) => void this.aendern(zuordnungSetzen(this.plugin.einstellungen, th, v || null)));
      });
    }

    // --- Projekte ohne area ---
    new Setting(c).setName(t("Projekte ohne Themenbereich")).setDesc(t("Setzt das Feld area in der Projektnotiz.")).setHeading();
    const box = c.createDiv({ cls: "pendenzen-ohne-area" });
    this.projekteZeichnen(box, themen);

    c.scrollTop = scroll;
  }

  private projekteZeichnen(box: HTMLElement, themen: string[]): void {
    box.empty();
    if (this.projekte === null) {
      box.createDiv({ cls: "setting-item-description", text: t("Wird geladen …") });
      return;
    }
    const liste = this.projekte.filter((q) => !this.gesetzt.has(q.pfad));
    if (liste.length === 0) {
      box.createDiv({ cls: "setting-item-description", text: t("Alle aktiven Projekte haben einen Themenbereich.") });
      return;
    }
    for (const q of liste) {
      let wahl = "";
      let laeuft = false;
      let knopf: HTMLButtonElement | null = null;
      new Setting(box)
        .setName(q.name)
        .addDropdown((d) => {
          d.addOption("", t("Themenbereich wählen"));
          for (const th of themen) d.addOption(th, th);
          d.onChange((v) => {
            wahl = v;
            if (knopf) knopf.disabled = laeuft || !v;
          });
        })
        .addButton((b) => {
          knopf = b.buttonEl;
          b.setButtonText(t("Setzen")).setCta().setDisabled(true).onClick(async () => {
            if (!wahl || laeuft) return;
            laeuft = true;
            b.setDisabled(true);
            try {
              const r = await this.plugin.schreiber.areaSetzen(q.pfad, wahl);
              this.gesetzt.add(q.pfad);
              new Notice(r === "schon-gesetzt" ? t("Themenbereich wurde inzwischen gesetzt") : `${q.name}: ${wahl}`);
              this.plugin.ansichtenNeuLaden();
            } catch (err) {
              console.error("Pendenzen: area setzen fehlgeschlagen", err);
              if (err instanceof ProtokollFehler) {
                this.gesetzt.add(q.pfad);
                new Notice(t(PROTOKOLL_FEHLER));
                this.plugin.ansichtenNeuLaden();
              } else new Notice(t("Themenbereich setzen fehlgeschlagen"));
            }
            this.projekteZeichnen(box, themen);
          });
        });
    }
  }

  private async projekteLaden(): Promise<void> {
    const nr = ++this.laufNr;
    try {
      const s = await this.plugin.quelle.lesenAlle(this.plugin.einstellungen);
      if (nr !== this.laufNr) return;
      this.projekte = projekteOhneArea(s.ziele);
    } catch (e) {
      console.error("Pendenzen: Projekte lesen fehlgeschlagen", e);
      if (nr !== this.laufNr) return;
      this.projekte = [];
    }
    const box = this.containerEl.querySelector<HTMLElement>(".pendenzen-ohne-area");
    if (box) this.projekteZeichnen(box, this.themenbereiche());
  }

  private themenbereiche(): string[] {
    return themenbereicheAus(this.app.vault.getMarkdownFiles().map((f) => f.path), this.plugin.einstellungen.bereicheOrdner);
  }

  private async loeschen(name: string): Promise<void> {
    const r = bereichLoeschen(this.plugin.einstellungen, name);
    if (!r.ok) {
      new Notice(r.meldung);
      return;
    }
    const ok = await bestaetigen(this.app, t("Zugeordnete Themenbereiche fallen auf den Standardbereich zurück."), t("Löschen"), t("Bereich «{name}» löschen?", { name }));
    if (!ok) return;
    const r2 = bereichLoeschen(this.plugin.einstellungen, name); // Stand kann sich während der Rückfrage geändert haben
    if (r2.ok) await this.aendern(r2.e);
    else new Notice(r2.meldung);
  }
}
