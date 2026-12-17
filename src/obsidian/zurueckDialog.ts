// Zurückstellen: Protokoll der letzten 30 Tage, Auswahl, Vorschau, Bestätigen, Ergebnis. Logik in zurueckLogik.ts.
import { type App, Modal, Notice } from "obsidian";
import type { Eintrag } from "../kern/typen";
import type PendenzenPlugin from "../main";
import { t } from "../i18n";
import { anzahlText, letzteTage, planAb, planAuswahl, planIds, TAGE_ZURUECK, zeile } from "./zurueckLogik";

type Schritt = "liste" | "vorschau" | "laeuft" | "ergebnis";

export class ZurueckDialog extends Modal {
  private alle: Eintrag[] = [];
  private liste: Eintrag[] = [];
  private schritt: Schritt = "liste";
  private ab: Eintrag | null = null;
  private auswahl = new Set<string>();
  private plan: Eintrag[] = [];
  private ergebnis: { zurueck: Eintrag[]; ausgelassen: Eintrag[] } | null = null;
  private fehler: string | null = null;
  private geladen = false;

  constructor(app: App, private plugin: PendenzenPlugin) {
    super(app);
  }

  async onOpen() {
    this.modalEl.addClass("pendenzen-modal");
    this.titleEl.setText(t("Zurückstellen"));
    this.zeichnen();
    try {
      this.alle = await this.plugin.schreiber.protokollLesen();
      this.liste = letzteTage(this.alle, new Date());
    } catch (e) {
      console.error("Pendenzen: Protokoll lesen fehlgeschlagen", e);
      this.fehler = t("Protokoll konnte nicht gelesen werden.");
    }
    this.geladen = true;
    this.zeichnen();
  }

  onClose() {
    this.contentEl.empty();
  }

  private zeichnen(): void {
    const c = this.contentEl;
    c.empty();
    if (this.fehler) {
      c.createDiv({ cls: "pendenzen-leer", text: this.fehler });
      this.knoepfe(c, [{ text: t("Schliessen"), fn: () => this.close() }]);
      return;
    }
    if (!this.geladen) {
      c.createDiv({ cls: "pendenzen-leer", text: t("Wird geladen …") });
      return;
    }
    if (this.schritt === "liste") this.listeZeichnen(c);
    else if (this.schritt === "vorschau") this.vorschauZeichnen(c);
    else if (this.schritt === "laeuft") c.createDiv({ cls: "pendenzen-leer", text: t("Wird zurückgestellt …") });
    else this.ergebnisZeichnen(c);
  }

  private zeileZeichnen(el: HTMLElement, e: Eintrag, cls = ""): HTMLElement {
    const z = zeile(e, this.plugin.schreiber.geraetId);
    const r = el.createDiv({ cls: `pendenzen-protokoll ${cls}` });
    const kopf = r.createDiv({ cls: "pendenzen-protokoll-kopf" });
    kopf.createSpan({ cls: "pendenzen-protokoll-aktion", text: z.aktion });
    kopf.createSpan({ cls: "pendenzen-protokoll-zeit", text: `${z.zeitpunkt} · ${z.geraet}` });
    if (z.text) r.createDiv({ cls: "pendenzen-protokoll-text", text: z.text });
    r.createDiv({ cls: "pendenzen-protokoll-notiz", text: z.notiz });
    return r;
  }

  private listeZeichnen(c: HTMLElement): void {
    if (this.liste.length === 0) {
      c.createDiv({ cls: "pendenzen-leer", text: t("Keine Aktionen in den letzten {n} Tagen.", { n: TAGE_ZURUECK }) });
      this.knoepfe(c, [{ text: t("Schliessen"), fn: () => this.close() }]);
      return;
    }
    c.createDiv({ cls: "pendenzen-hinweis-text", text: t("Eintrag antippen: ab hier zurückstellen. Häkchen: nur einzelne Einträge.") });
    const abPlan = this.ab ? planAb(this.alle, this.ab) : [];
    const geplant = planIds(abPlan);
    const box = c.createDiv({ cls: "pendenzen-protokoll-liste" });
    this.liste.forEach((e) => {
      const reihe = box.createDiv({ cls: "pendenzen-protokoll-reihe" + (geplant.has(e.id) ? " is-active" : "") + (this.auswahl.has(e.id) ? " is-selected" : "") });
      const label = reihe.createEl("label", { cls: "pendenzen-protokoll-haken" });
      const cb = label.createEl("input", { type: "checkbox", attr: { "aria-label": t("Einzeln auswählen") } });
      cb.checked = this.auswahl.has(e.id);
      cb.addEventListener("change", () => {
        if (cb.checked) this.auswahl.add(e.id);
        else this.auswahl.delete(e.id);
        this.ab = null;
        this.zeichnen();
      });
      const inhalt = reihe.createDiv({ cls: "pendenzen-protokoll-knopf", attr: { role: "button", tabindex: "0" } });
      this.zeileZeichnen(inhalt, e);
      const tippen = () => {
        this.ab = this.ab === e ? null : e;
        this.auswahl.clear();
        this.zeichnen();
      };
      inhalt.addEventListener("click", tippen);
      inhalt.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter" || ev.key === " ") {
          ev.preventDefault();
          tippen();
        }
      });
    });
    this.knoepfe(c, [
      { text: t("Abbrechen"), fn: () => this.close() },
      { text: abPlan.length ? `${t("Ab hier zurückstellen")} (${abPlan.length})` : t("Ab hier zurückstellen"), cta: true, aus: !this.ab, fn: () => this.vorschau(abPlan) },
      { text: this.auswahl.size ? `${t("Auswahl zurückstellen")} (${this.auswahl.size})` : t("Auswahl zurückstellen"), cta: true, aus: this.auswahl.size === 0, fn: () => this.vorschau(planAuswahl(this.alle, this.auswahl)) },
    ]);
  }

  private vorschau(plan: Eintrag[]): void {
    if (plan.length === 0) return;
    this.plan = plan;
    this.schritt = "vorschau";
    this.zeichnen();
  }

  private vorschauZeichnen(c: HTMLElement): void {
    c.createDiv({ cls: "pendenzen-hinweis-text", text: t("Wird zurückgenommen, neueste zuerst ({n}):", { n: this.plan.length }) });
    const box = c.createDiv({ cls: "pendenzen-protokoll-liste" });
    for (const e of this.plan) this.zeileZeichnen(box, e, "is-vorschau");
    this.knoepfe(c, [
      { text: t("Zurück"), fn: () => { this.schritt = "liste"; this.zeichnen(); } },
      { text: t("Bestätigen"), cta: true, fn: () => void this.ausfuehren() },
    ]);
  }

  private async ausfuehren(): Promise<void> {
    if (this.schritt !== "vorschau") return;
    this.schritt = "laeuft";
    this.zeichnen();
    try {
      this.ergebnis = await this.plugin.schreiber.zurueckstellen(this.plan);
      const n = this.ergebnis.zurueck.length;
      const aus = this.ergebnis.ausgelassen.length;
      new Notice(aus ? t("{text}, {n} ausgelassen", { text: anzahlText(n), n: aus }) : anzahlText(n));
    } catch (e) {
      console.error("Pendenzen: Zurückstellen fehlgeschlagen", e);
      new Notice(t("Zurückstellen abgebrochen, ein Teil kann schon zurückgenommen sein"));
      this.fehler = t("Zurückstellen abgebrochen. Protokoll erneut öffnen, um den Stand zu sehen.");
    }
    this.schritt = "ergebnis";
    this.zeichnen();
    this.plugin.ansichtenNeuLaden();
  }

  private ergebnisZeichnen(c: HTMLElement): void {
    const r = this.ergebnis;
    if (!r) return;
    c.createDiv({ cls: "pendenzen-ergebnis", text: anzahlText(r.zurueck.length) });
    if (r.ausgelassen.length > 0) {
      c.createDiv({ cls: "pendenzen-hinweis-text", text: t("Ausgelassen ({n}):", { n: r.ausgelassen.length }) });
      const box = c.createDiv({ cls: "pendenzen-protokoll-liste" });
      for (const e of r.ausgelassen) this.zeileZeichnen(box, e, "is-ausgelassen").createDiv({ cls: "pendenzen-protokoll-grund", text: t("(hat sich inzwischen geändert)") });
    }
    this.knoepfe(c, [{ text: t("Schliessen"), cta: true, fn: () => this.close() }]);
  }

  private knoepfe(c: HTMLElement, liste: { text: string; fn: () => void; cta?: boolean; aus?: boolean }[]): void {
    const leiste = c.createDiv({ cls: "pendenzen-modal-knoepfe" });
    for (const k of liste) {
      const b = leiste.createEl("button", { text: k.text, cls: "pendenzen-knopf" + (k.cta ? " mod-cta" : "") });
      b.disabled = !!k.aus;
      b.addEventListener("click", k.fn);
    }
  }
}
