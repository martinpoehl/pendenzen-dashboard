// Auswahl eines Projekts oder Themenbereichs: Suchfeld plus Liste mit «Zuletzt».
// Gemeinsam für «Gehört zu» im Erfassen-Dialog und den Projektfilter der Ansicht.
import { type App, Modal, Platform } from "obsidian";
import { t } from "../i18n";
import type { Quelle } from "../kern/typen";
import { zielAbschnitte } from "./einstellungenLogik";

export interface ZielAuswahlOptionen {
  ziele: Quelle[];
  /** Pfade, beim Zeichnen gelesen. */
  zuletzt: () => string[];
  /** Pfad der markierten Zeile oder null. */
  aktiv: () => string | null;
  info: (q: Quelle) => string;
  waehlen: (q: Quelle) => void;
}

export class ZielAuswahl {
  private suche = "";
  readonly sucheEl: HTMLInputElement;
  private listeEl: HTMLElement;

  constructor(parent: HTMLElement, private o: ZielAuswahlOptionen) {
    const feld = parent.createEl("input", { type: "search", cls: "pendenzen-eingabe", attr: { placeholder: t("Projekt oder Themenbereich suchen"), "aria-label": t("Projekt oder Themenbereich suchen") } });
    feld.addEventListener("input", () => {
      this.suche = feld.value;
      this.zeichnen();
    });
    this.sucheEl = feld;
    this.listeEl = parent.createDiv({ cls: "pendenzen-ziele" });
    this.zeichnen();
  }

  zeichnen(): void {
    const el = this.listeEl;
    el.empty();
    const aktiv = this.o.aktiv();
    const zeile = (q: Quelle) => {
      const an = aktiv === q.pfad;
      const b = el.createEl("button", { cls: "pendenzen-ziel" + (an ? " is-active" : "") });
      b.setAttr("aria-pressed", an ? "true" : "false");
      b.createDiv({ cls: "pendenzen-ziel-name", text: q.name });
      b.createDiv({ cls: "pendenzen-ziel-info", text: this.o.info(q) });
      b.addEventListener("click", () => this.o.waehlen(q));
    };
    const a = zielAbschnitte(this.o.ziele, this.o.zuletzt(), this.suche);
    if (a.zuletzt.length > 0) {
      el.createDiv({ cls: "pendenzen-unterkopf", text: t("Zuletzt") });
      a.zuletzt.forEach(zeile);
      el.createDiv({ cls: "pendenzen-unterkopf", text: t("Alle") });
    }
    if (a.alle.length === 0) el.createDiv({ cls: "pendenzen-leer", text: t("Kein Projekt oder Themenbereich gefunden") });
    a.alle.forEach(zeile);
  }
}

/** Projektfilter wählen. Auf dem Handy ohne Autofokus, damit die Tastatur «Zuletzt» nicht verdeckt. */
export class ProjektFilterDialog extends Modal {
  constructor(app: App, private o: Omit<ZielAuswahlOptionen, "waehlen">, private fertig: (q: Quelle) => void) {
    super(app);
  }

  onOpen() {
    this.modalEl.addClass("pendenzen-modal");
    this.titleEl.setText(t("Nach Projekt oder Themenbereich filtern"));
    const auswahl = new ZielAuswahl(this.contentEl, {
      ...this.o,
      waehlen: (q) => {
        this.close();
        this.fertig(q);
      },
    });
    const leiste = this.contentEl.createDiv({ cls: "pendenzen-modal-knoepfe" });
    leiste.createEl("button", { text: t("Abbrechen"), cls: "pendenzen-knopf" }).addEventListener("click", () => this.close());
    if (!Platform.isMobile) window.setTimeout(() => auswahl.sucheEl.focus(), 0);
  }

  onClose() {
    this.contentEl.empty();
  }
}
