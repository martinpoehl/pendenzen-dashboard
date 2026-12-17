// Dialog «Fälligkeit ändern»: dieselbe Schnellwahl wie beim Erfassen.
import { type App, Modal } from "obsidian";
import { t } from "../i18n";
import { heuteLokal, schnellwahl } from "../kern/datum";
import type { Datum, Pendenz } from "../kern/typen";
import { anzeigeText, datumLang } from "./anzeige";
import { type Wahl, WAHLEN } from "./neuDialog";

export class FristDialog extends Modal {
  private wahl: Wahl | null = null;
  private eigenesDatum: Datum | null = null;
  private erledigt = false;
  private datumEl!: HTMLElement;
  private speichernKnopf?: HTMLButtonElement;

  /** fertig: undefined = abgebrochen, null = ohne Datum, sonst neues Datum. */
  constructor(app: App, private p: Pendenz, private fertig: (frist: Datum | null | undefined) => void) {
    super(app);
  }

  onOpen() {
    this.modalEl.addClass("pendenzen-modal");
    this.titleEl.setText(t("Fälligkeit ändern"));
    const c = this.contentEl;
    c.createDiv({ cls: "pendenzen-frist-pendenz", text: anzeigeText(this.p.text) });
    const bisher = this.p.eigeneFrist && this.p.frist
      ? `${t("Bisher:")} 📅 ${datumLang(this.p.frist)}`
      : this.p.frist ? `${t("Bisher:")} ${t("Projekt-Deadline {datum}", { datum: datumLang(this.p.frist) })}` : `${t("Bisher:")} ${t("ohne Datum")}`;
    c.createDiv({ cls: "pendenzen-fristtext", text: bisher });
    c.createDiv({ cls: "pendenzen-abschnitt", text: t("Neu fällig bis") });
    this.datumEl = c.createDiv({ cls: "pendenzen-datumwahl" });
    this.datumZeichnen();
    const leiste = c.createDiv({ cls: "pendenzen-modal-knoepfe" });
    leiste.createEl("button", { text: t("Abbrechen"), cls: "pendenzen-knopf" }).addEventListener("click", () => this.close());
    this.speichernKnopf = leiste.createEl("button", { text: t("Speichern"), cls: "pendenzen-knopf mod-cta" });
    this.speichernKnopf.addEventListener("click", () => this.speichern());
    this.knopfAktualisieren();
  }

  onClose() {
    this.contentEl.empty();
    if (!this.erledigt) this.fertig(undefined);
  }

  private frist(): Datum | null | undefined {
    if (this.wahl === null) return undefined;
    if (this.wahl === "keins") return null;
    if (this.wahl === "datum") return this.eigenesDatum ?? undefined;
    return schnellwahl(this.wahl, heuteLokal(new Date()));
  }

  private datumZeichnen() {
    const el = this.datumEl;
    el.empty();
    const knoepfe = el.createDiv({ cls: "pendenzen-chips" });
    for (const { w, text } of WAHLEN) {
      if (w === "keins" && !this.p.eigeneFrist) continue;
      const aktiv = this.wahl === w;
      const b = knoepfe.createEl("button", { cls: "pendenzen-chip" + (aktiv ? " is-active" : ""), text: t(text) });
      b.setAttr("aria-pressed", aktiv ? "true" : "false");
      b.addEventListener("click", () => {
        this.wahl = w;
        this.datumZeichnen();
        if (w === "datum") {
          const i = this.datumEl.querySelector<HTMLInputElement>("input[type=date]");
          i?.focus();
          try {
            i?.showPicker?.();
          } catch {
            // nicht überall unterstützt
          }
        }
        this.knopfAktualisieren();
      });
    }
    if (this.wahl === "datum") {
      const i = el.createEl("input", { type: "date", cls: "pendenzen-eingabe pendenzen-datumfeld", attr: { "aria-label": t("Datum") } });
      i.value = this.eigenesDatum ?? this.p.frist ?? heuteLokal(new Date());
      this.eigenesDatum = i.value || null;
      const uebernehmen = () => {
        this.eigenesDatum = /^\d{4}-\d{2}-\d{2}$/.test(i.value) ? i.value : null;
        this.fristZeigen();
        this.knopfAktualisieren();
      };
      i.addEventListener("input", uebernehmen);
      i.addEventListener("change", uebernehmen);
    }
    el.createDiv({ cls: "pendenzen-fristtext pendenzen-fristtext-neu" });
    this.fristZeigen();
  }

  private fristZeigen() {
    const el = this.datumEl.querySelector(".pendenzen-fristtext-neu");
    const f = this.frist();
    el?.setText(f === undefined ? "" : f ? `${t("Neu:")} 📅 ${datumLang(f)}` : `${t("Neu:")} ${t("ohne Datum")}`);
  }

  private knopfAktualisieren() {
    const f = this.frist();
    if (this.speichernKnopf) this.speichernKnopf.disabled = f === undefined || (this.p.eigeneFrist && f === this.p.frist);
  }

  private speichern() {
    const f = this.frist();
    if (f === undefined || (this.p.eigeneFrist && f === this.p.frist)) return;
    this.erledigt = true;
    this.close();
    this.fertig(f);
  }
}
