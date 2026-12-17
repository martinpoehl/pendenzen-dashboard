// Erfassen: Text, «Gehört zu» (Ziel, Pflicht), «Fällig bis». Logik in einstellungenLogik.ts.
import { type App, Modal, Notice } from "obsidian";
import { heuteLokal, schnellwahl } from "../kern/datum";
import type { Datum, Quelle, Stand } from "../kern/typen";
import type PendenzenPlugin from "../main";
import { t } from "../i18n";
import { datumLang } from "./anzeige";
import { PROTOKOLL_FEHLER, ProtokollFehler } from "./schreiber";
import { speichernMoeglich, zielInfo, zuletztAktualisieren } from "./einstellungenLogik";
import { ZielAuswahl } from "./zielAuswahl";

const ZIEL_FEHLT = "Bitte wählen, wozu die Pendenz gehört";

export type Wahl = "heute" | "morgen" | "naechsteWoche" | "in14Tagen" | "keins" | "datum";
export const WAHLEN: { w: Wahl; text: string }[] = [
  { w: "heute", text: "Heute" },
  { w: "morgen", text: "Morgen" },
  { w: "naechsteWoche", text: "Nächste Woche" },
  { w: "in14Tagen", text: "In 14 Tagen" },
  { w: "keins", text: "Ohne Datum" },
  { w: "datum", text: "Datum…" },
];

export class NeuDialog extends Modal {
  private text = "";
  private ziel: Quelle | null = null;
  private wahl: Wahl = "keins";
  private eigenesDatum: Datum | null = null;
  private speichert = false;

  private auswahl!: ZielAuswahl;
  private datumEl!: HTMLElement;
  private speichernKnopf!: HTMLButtonElement;

  constructor(app: App, private plugin: PendenzenPlugin, private stand: Stand) {
    super(app);
  }

  onOpen() {
    this.modalEl.addClass("pendenzen-modal");
    this.titleEl.setText(t("Neue Pendenz"));
    const c = this.contentEl;

    const eingabe = c.createEl("input", { type: "text", cls: "pendenzen-eingabe", attr: { placeholder: t("Was ist zu tun?"), "aria-label": t("Pendenz") } });
    eingabe.addEventListener("input", () => {
      this.text = eingabe.value;
      this.knopfAktualisieren();
    });
    eingabe.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" && !ev.isComposing) {
        ev.preventDefault();
        if (this.text.trim() && !this.ziel) new Notice(t(ZIEL_FEHLT));
        else void this.speichern();
      }
    });

    c.createDiv({ cls: "pendenzen-abschnitt", text: t("Gehört zu") });
    this.auswahl = new ZielAuswahl(c, {
      ziele: this.stand.ziele,
      zuletzt: () => this.plugin.einstellungen.zuletztZiele,
      aktiv: () => this.ziel?.pfad ?? null,
      info: (q) => zielInfo(q, this.plugin.einstellungen),
      waehlen: (q) => {
        this.ziel = q;
        this.auswahl.zeichnen();
        this.knopfAktualisieren();
      },
    });

    c.createDiv({ cls: "pendenzen-abschnitt", text: t("Fällig bis") });
    this.datumEl = c.createDiv({ cls: "pendenzen-datumwahl" });
    this.datumZeichnen();

    const leiste = c.createDiv({ cls: "pendenzen-modal-knoepfe" });
    leiste.createEl("button", { text: t("Abbrechen"), cls: "pendenzen-knopf" }).addEventListener("click", () => this.close());
    this.speichernKnopf = leiste.createEl("button", { text: t("Speichern"), cls: "pendenzen-knopf mod-cta" });
    this.speichernKnopf.addEventListener("click", () => void this.speichern());
    this.knopfAktualisieren();

    window.setTimeout(() => eingabe.focus(), 0);
  }

  onClose() {
    this.contentEl.empty();
  }

  private frist(): Datum | null {
    const heute = heuteLokal(new Date());
    if (this.wahl === "keins") return null;
    if (this.wahl === "datum") return this.eigenesDatum;
    return schnellwahl(this.wahl, heute);
  }

  private datumZeichnen(): void {
    const el = this.datumEl;
    el.empty();
    const knoepfe = el.createDiv({ cls: "pendenzen-chips" });
    for (const { w, text } of WAHLEN) {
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
            // showPicker nicht überall erlaubt
          }
        }
        this.knopfAktualisieren();
      });
    }
    if (this.wahl === "datum") {
      const i = el.createEl("input", { type: "date", cls: "pendenzen-eingabe pendenzen-datumfeld", attr: { "aria-label": t("Datum") } });
      i.value = this.eigenesDatum ?? heuteLokal(new Date());
      this.eigenesDatum = i.value || null;
      const uebernehmen = () => {
        this.eigenesDatum = /^\d{4}-\d{2}-\d{2}$/.test(i.value) ? i.value : null;
        this.fristZeigen();
        this.knopfAktualisieren();
      };
      i.addEventListener("input", uebernehmen);
      i.addEventListener("change", uebernehmen);
    }
    el.createDiv({ cls: "pendenzen-fristtext" });
    this.fristZeigen();
  }

  private fristZeigen(): void {
    const el = this.datumEl.querySelector(".pendenzen-fristtext");
    const f = this.frist();
    el?.setText(f ? `📅 ${datumLang(f)}` : t("Ohne Datum"));
  }

  private knopfAktualisieren(): void {
    if (this.speichernKnopf) this.speichernKnopf.disabled = this.speichert || !speichernMoeglich(this.text, this.ziel) || (this.wahl === "datum" && !this.eigenesDatum);
  }

  private async speichern(): Promise<void> {
    const ziel = this.ziel;
    if (this.speichert || !ziel || !speichernMoeglich(this.text, ziel)) return;
    if (this.wahl === "datum" && !this.eigenesDatum) return;
    this.speichert = true;
    this.knopfAktualisieren();
    try {
      await this.plugin.schreiber.neu(ziel, this.text.trim(), this.frist());
    } catch (e) {
      console.error("Pendenzen: Speichern fehlgeschlagen", e);
      if (e instanceof ProtokollFehler) {
        // Pendenz steht schon in der Notiz: schliessen, damit kein zweites Einfügen passiert
        new Notice(t(PROTOKOLL_FEHLER));
        this.abschliessen(ziel);
        return;
      }
      new Notice(t("Speichern fehlgeschlagen"));
      this.speichert = false;
      this.knopfAktualisieren();
      return;
    }
    new Notice(t("Gespeichert in {name}", { name: ziel.name }));
    this.abschliessen(ziel);
  }

  private abschliessen(ziel: Quelle): void {
    this.close();
    this.plugin.ansichtenNeuLaden();
    // «Zuletzt» ist verzichtbar: ein Fehler hier darf nicht zu doppeltem Speichern verleiten
    this.plugin.einstellungen.zuletztZiele = zuletztAktualisieren(this.plugin.einstellungen.zuletztZiele, ziel.pfad);
    this.plugin.einstellungenSpeichern().catch((e) => console.warn("Pendenzen: Zuletzt nicht gespeichert", e));
  }
}
