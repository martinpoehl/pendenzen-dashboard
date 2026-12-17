// Hauptansicht: Kopfzeile, Filter, Gruppen, aufklappbare Pendenzen mit Aktionen.
import { type App, ItemView, MarkdownView, type Menu, Modal, Notice, setIcon, type WorkspaceLeaf } from "obsidian";
import { heuteLokal } from "../kern/datum";
import { FristDialog } from "./fristDialog";
import type { Gruppen } from "../kern/gruppen";
import type { Datum, Eintrag, Pendenz, Quelle, Stand } from "../kern/typen";
import type PendenzenPlugin from "../main";
import { t } from "../i18n";
import { bereichVon } from "../kern/sammeln";
import { filterInfo, filterUmbenennen, zuletztAktualisieren } from "./einstellungenLogik";
import { PROTOKOLL_FEHLER, ProtokollFehler } from "./schreiber";
import { anzeigeText, datumLang, filterBereinigen, type GruppenSchluessel, kopfDatum, zusatz } from "./anzeige";
import { gruppeVon, sucheAktiv } from "./suche";
import { type DeadlineZeile, fristText, jetztWichtig, zusammenfassungTeile } from "./dringend";
import { type Ansichtsfilter, ansichtDaten, bereichGewaehlt, quelleBereinigen, quelleGewaehlt, startFilter } from "./projektFilter";
import { ProjektFilterDialog } from "./zielAuswahl";

export const ANSICHT_TYP = "pendenzen-ansicht";

const SCHLUESSEL_GRUPPEN = "pendenzen-gruppen";
const FOLGEZEILEN_HINWEIS = "Hat Unterpunkte, in Obsidian öffnen"; // über t()
const SUCHE_VERZOEGERUNG = 150;

const GRUPPEN: { s: GruppenSchluessel; titel: string; offen: boolean }[] = [
  { s: "bald", titel: "Nächste 14 Tage", offen: true },
  { s: "spaeter", titel: "Später", offen: false },
  { s: "ohneDatum", titel: "Ohne Datum", offen: false },
  { s: "brainDump", titel: "Inbox", offen: false },
];

type Art = "erledigt" | "entfallen" | "geloescht";
const ERFOLG: Record<Art, string> = { erledigt: "Erledigt", entfallen: "Entfällt", geloescht: "Gelöscht" };

type LokalApp = App & { loadLocalStorage?: (k: string) => unknown; saveLocalStorage?: (k: string, v: unknown) => void };

/** Lokal (nicht synchronisiert) laden; Rückfall auf window.localStorage. */
function lokalLaden(app: App, k: string): unknown {
  try {
    const a = app as LokalApp;
    if (typeof a.loadLocalStorage === "function") return a.loadLocalStorage(k);
    const roh = window.localStorage.getItem(k);
    return roh === null ? null : JSON.parse(roh);
  } catch {
    return null;
  }
}

function lokalSpeichern(app: App, k: string, v: unknown): void {
  try {
    const a = app as LokalApp;
    if (typeof a.saveLocalStorage === "function") a.saveLocalStorage(k, v);
    else window.localStorage.setItem(k, JSON.stringify(v));
  } catch {
    // Anzeigezustand ist verzichtbar
  }
}

const schluessel = (p: Pendenz) => `${p.pfad}\n${p.zeile}\n${p.roh}`;

class BestaetigenModal extends Modal {
  private ergebnis = false;
  constructor(app: App, private titel: string, private frage: string, private bestaetigen: string, private fertig: (ok: boolean) => void) {
    super(app);
  }
  onOpen() {
    this.titleEl.setText(this.titel);
    this.contentEl.createEl("p", { text: this.frage, cls: "pendenzen-frage" });
    const leiste = this.contentEl.createDiv({ cls: "pendenzen-modal-knoepfe" });
    leiste.createEl("button", { text: t("Abbrechen"), cls: "pendenzen-knopf" }).addEventListener("click", () => this.close());
    const ja = leiste.createEl("button", { text: this.bestaetigen, cls: "pendenzen-knopf mod-warning" });
    ja.addEventListener("click", () => {
      this.ergebnis = true;
      this.close();
    });
  }
  onClose() {
    this.contentEl.empty();
    this.fertig(this.ergebnis);
  }
}

export function bestaetigen(app: App, frage: string, knopf: string, titel?: string): Promise<boolean> {
  return new Promise((r) => new BestaetigenModal(app, titel ?? t("Pendenz löschen?"), frage, knopf, r).open());
}

export class PendenzenAnsicht extends ItemView {
  private stand: Stand | null = null;
  private fehler: string | null = null;
  // Bereichs- und Projektfilter: nur in dieser Ansicht, übersteht Neuladen, nicht Schliessen oder Neustart.
  private filter: Ansichtsfilter = startFilter();
  private gruppenOffen: Partial<Record<GruppenSchluessel, boolean>> = {};
  private aufgeklappt: string | null = null;
  private beschaeftigt = false;
  private ladeNr = 0;
  private geschlossen = false;
  // Suche: nur in dieser Ansicht, nicht gespeichert. eingabe = Feldinhalt, begriff = angewendet (verzögert).
  private sucheOffen = false;
  private eingabe = "";
  private begriff = "";
  private sucheTimer: number | null = null;
  private suchFeld: HTMLInputElement | null = null;
  private filterEl: HTMLElement | null = null;
  private zusammenfassungEl: HTMLElement | null = null;
  private listeEl: HTMLElement | null = null;

  constructor(leaf: WorkspaceLeaf, private plugin: PendenzenPlugin) {
    super(leaf);
  }

  getViewType() { return ANSICHT_TYP; }
  getDisplayText() { return t("Pendenzen"); }
  getIcon() { return "list-checks"; }

  async onOpen() {
    this.geschlossen = false;
    // Filter wird nicht gespeichert: jede neu geöffnete Ansicht startet bei «Alle» ohne Projektfilter
    this.filter = startFilter();
    const g = lokalLaden(this.app, SCHLUESSEL_GRUPPEN);
    if (g && typeof g === "object" && !Array.isArray(g)) this.gruppenOffen = g as Partial<Record<GruppenSchluessel, boolean>>;
    this.contentEl.addClass("pendenzen-ansicht");
    this.zeichnen();
    await this.laden();
  }

  /** Bereich umbenannt: aktuelle Filterauswahl übernimmt den neuen Namen. */
  bereichUmbenannt(alt: string, neu: string): void {
    const b = this.filter.bereich;
    if (b !== "alle") this.filter = { ...this.filter, bereich: filterUmbenennen(b, alt, neu) };
  }

  onPaneMenu(menu: Menu, source: string): void {
    menu.addItem((i) => i.setTitle(t("Zurückstellen…")).setIcon("history").onClick(() => this.plugin.zurueckOeffnen()));
    super.onPaneMenu(menu, source);
  }

  async onClose() {
    this.geschlossen = true;
    this.sucheTimerStoppen();
    this.ladeNr++;
    this.contentEl.empty();
  }

  /** Stand neu lesen; ältere, später fertig werdende Läufe werden verworfen. */
  async laden(): Promise<void> {
    if (this.geschlossen) return;
    const nr = ++this.ladeNr;
    try {
      const s = await this.plugin.quelle.lesenAlle(this.plugin.einstellungen);
      if (nr !== this.ladeNr) return;
      this.stand = s;
      this.fehler = null;
      // Bereiche können in den Einstellungen umbenannt oder gelöscht worden sein
      const bereich = filterBereinigen(this.filter.bereich === "alle" ? null : this.filter.bereich, this.plugin.einstellungen.bereiche.map((b) => b.name));
      // Projekt archiviert oder umbenannt: Projektfilter fällt still weg
      this.filter = quelleBereinigen({ ...this.filter, bereich }, s.ziele);
    } catch (e) {
      if (nr !== this.ladeNr) return;
      console.error("Pendenzen: Lesen fehlgeschlagen", e);
      this.fehler = t("Pendenzen konnten nicht gelesen werden.");
    }
    this.zeichnen();
  }

  private zeichnen(): void {
    if (this.geschlossen) return;
    const el = this.contentEl;
    const scroll = el.scrollTop;
    // Neuladen während des Tippens: Fokus und Cursor im Suchfeld behalten
    const f = this.suchFeld;
    const fokus = f !== null && el.ownerDocument.activeElement === f;
    const auswahl = fokus && f ? [f.selectionStart, f.selectionEnd] : null;
    el.empty();
    this.suchFeld = null;
    const heute = heuteLokal(new Date());

    const kopf = el.createDiv({ cls: "pendenzen-kopf" });
    kopf.createDiv({ cls: "pendenzen-datum", text: kopfDatum(heute) });
    const knoepfe = kopf.createDiv({ cls: "pendenzen-kopf-knoepfe" });
    const auffrischen = knoepfe.createEl("button", { cls: "pendenzen-knopf pendenzen-suchknopf pendenzen-auffrischen" });
    setIcon(auffrischen, "refresh-cw");
    auffrischen.setAttr("aria-label", t("Neu laden"));
    auffrischen.addEventListener("click", () => {
      auffrischen.addClass("is-laedt");
      void this.laden().then(() => new Notice(t("Pendenzen neu geladen")));
    });
    const lupe = knoepfe.createEl("button", { cls: "pendenzen-knopf pendenzen-suchknopf" + (this.sucheOffen ? " is-active" : "") });
    setIcon(lupe, "search");
    lupe.setAttr("aria-label", t("Suchen"));
    lupe.setAttr("aria-expanded", this.sucheOffen ? "true" : "false");
    lupe.addEventListener("click", () => (this.sucheOffen ? this.sucheSchliessen() : this.sucheOeffnen()));
    const neu = knoepfe.createEl("button", { cls: "pendenzen-knopf pendenzen-neu mod-cta", text: t("＋ Neu") });
    neu.addEventListener("click", () => this.plugin.neuOeffnen());

    if (this.sucheOffen) this.suchzeileZeichnen(el);
    this.zusammenfassungEl = el.createDiv({ cls: "pendenzen-zusammenfassung" });
    this.filterZeichnen(el);
    this.listeEl = el.createDiv({ cls: "pendenzen-inhalt" });
    this.listeZeichnen(heute);

    if (fokus && this.suchFeld) {
      const neuFeld: HTMLInputElement = this.suchFeld;
      neuFeld.focus();
      if (auswahl) neuFeld.setSelectionRange(auswahl[0], auswahl[1]);
    }
    el.scrollTop = scroll;
  }

  /** Nur den Teil unter Kopf und Filter neu aufbauen (beim Tippen bleibt das Suchfeld unangetastet). */
  private listeZeichnen(heute: Datum = heuteLokal(new Date())): void {
    const el = this.listeEl;
    if (!el || this.geschlossen) return;
    el.empty();
    const suche = sucheAktiv(this.begriff);
    this.filterEl?.toggleClass("is-ignoriert", suche);
    const zf = this.zusammenfassungEl;
    zf?.empty();
    zf?.toggleClass("is-hidden", true);

    if (this.fehler) {
      el.createDiv({ cls: "pendenzen-leer", text: this.fehler });
      return;
    }
    if (!this.stand) {
      el.createDiv({ cls: "pendenzen-leer", text: t("Wird geladen …") });
      return;
    }

    const d = ansichtDaten(this.stand, this.filter, this.begriff, this.plugin.einstellungen, heute);
    if (d.art === "suche") {
      this.trefferZeichnen(el, d.treffer, new Set(this.stand.brainDump), heute);
      return;
    }

    const g = d.gruppen;
    const listen: Record<GruppenSchluessel, Pendenz[]> = { ...g, brainDump: d.brainDump };
    if (zf) this.zusammenfassungZeichnen(zf, zusammenfassungTeile(d.zusammenfassung));
    this.jetztZeichnen(el, g, d.fristen, heute);
    if (this.stand.pendenzen.length === 0 && this.stand.brainDump.length === 0 && this.stand.ziele.length === 0) {
      const e = this.plugin.einstellungen;
      el.createDiv({
        cls: "pendenzen-leer",
        text: t("Keine Pendenzen gefunden. Gelesen werden die Ordner «{inbox}», «{projekte}» und «{bereiche}»; anpassen unter Einstellungen.", {
          inbox: e.inboxOrdner || "–", projekte: e.projekteOrdner || "–", bereiche: e.bereicheOrdner || "–",
        }),
      });
    }
    for (const d of GRUPPEN) {
      const liste = listen[d.s];
      if (liste.length > 0) this.gruppeZeichnen(el, d.s, t(d.titel), d.offen, liste, heute);
    }
  }

  private zusammenfassungZeichnen(el: HTMLElement, teile: ReturnType<typeof zusammenfassungTeile>): void {
    el.toggleClass("is-hidden", false);
    teile.forEach((t, i) => {
      if (i > 0) el.createSpan({ cls: "pendenzen-trenner", text: " · " });
      el.createSpan({ cls: `pendenzen-zf-${t.art}`, text: t.text });
    });
  }

  /** Immer offene Karte: Überfällige, Heute, dann Projekt-Deadlines bis in 7 Tagen. */
  private jetztZeichnen(el: HTMLElement, g: Gruppen, fristen: DeadlineZeile[], heute: Datum): void {
    const zeilen = jetztWichtig(g);
    const karte = el.createDiv({ cls: "pendenzen-jetzt" });
    const kopf = karte.createDiv({ cls: "pendenzen-jetzt-kopf" });
    kopf.createSpan({ cls: "pendenzen-jetzt-titel", text: t("Jetzt wichtig") });
    const anzahl = zeilen.length + fristen.length;
    if (anzahl === 0) {
      karte.addClass("is-leer");
      karte.createDiv({ cls: "pendenzen-jetzt-leer", text: t("Nichts Dringendes") });
      return;
    }
    kopf.createSpan({ cls: "pendenzen-anzahl", text: String(anzahl) });
    const ul = karte.createDiv({ cls: "pendenzen-liste" });
    for (const z of zeilen) this.pendenzZeichnen(ul, z.p, z.art, heute, z.art);
    for (const f of fristen) this.deadlineZeichnen(ul, f.quelle, f.tage);
  }

  /** Projekt-Deadline als Zeile ohne Aktionen; Antippen öffnet die Projektnotiz. */
  private deadlineZeichnen(el: HTMLElement, q: Quelle, tage: number): void {
    const farbe = tage < 0 ? "rot" : "orange";
    const item = el.createDiv({ cls: `pendenzen-item pendenzen-deadline pendenzen-balken-${farbe}` });
    const kopf = item.createDiv({ cls: "pendenzen-item-kopf" });
    kopf.setAttr("role", "button");
    kopf.setAttr("tabindex", "0");
    const text = kopf.createDiv({ cls: "pendenzen-text" });
    text.createSpan({ cls: "pendenzen-raute", text: "◆ ", attr: { "aria-hidden": "true" } });
    text.createSpan({ text: t("{name}: Projekt-Deadline", { name: q.name }) });
    const meta = kopf.createDiv({ cls: "pendenzen-meta" });
    const bereich = bereichVon(q, this.plugin.einstellungen);
    this.bereichZeichnen(meta, bereich);
    meta.createSpan({ cls: "pendenzen-trenner", text: "·" });
    meta.createSpan({ cls: tage < 0 ? "pendenzen-seit" : "pendenzen-bald", text: fristText(tage) });
    const oeffnen = () => void this.app.workspace.openLinkText(q.pfad, "", "tab");
    kopf.addEventListener("click", oeffnen);
    kopf.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" || ev.key === " ") {
        ev.preventDefault();
        oeffnen();
      }
    });
  }

  private bereichZeichnen(meta: HTMLElement, bereich: string): void {
    const b = meta.createSpan({ cls: "pendenzen-bereich" });
    const farbe = this.plugin.einstellungen.bereiche.find((x) => x.name === bereich)?.farbe;
    const punkt = b.createSpan({ cls: "pendenzen-punkt" });
    if (farbe) punkt.style.setProperty("--pendenzen-farbe", `var(--color-${farbe})`);
    b.createSpan({ text: bereich });
  }

  /** Suche über alle Bereiche inklusive Inbox, eine Gruppe «Treffer · N». */
  private trefferZeichnen(el: HTMLElement, treffer: Pendenz[], brain: Set<Pendenz>, heute: Datum): void {
    if (treffer.length === 0) {
      el.createDiv({ cls: "pendenzen-leer", text: t("Keine Treffer") });
      return;
    }
    const gruppe = el.createDiv({ cls: "pendenzen-gruppe pendenzen-gruppe-treffer is-open" });
    const kopf = gruppe.createDiv({ cls: "pendenzen-gruppenkopf pendenzen-trefferkopf" });
    kopf.createSpan({ cls: "pendenzen-gruppentitel", text: `${t("Treffer")} · ${treffer.length}` });
    const ul = gruppe.createDiv({ cls: "pendenzen-liste" });
    for (const p of treffer) this.pendenzZeichnen(ul, p, gruppeVon(p, heute, brain.has(p)), heute);
  }

  private suchzeileZeichnen(el: HTMLElement): void {
    const zeile = el.createDiv({ cls: "pendenzen-suchzeile" });
    const feld = zeile.createEl("input", {
      type: "search",
      cls: "pendenzen-eingabe pendenzen-suchfeld",
      attr: { placeholder: t("Pendenzen suchen"), "aria-label": t("Pendenzen suchen"), enterkeyhint: "search" },
    });
    feld.value = this.eingabe;
    this.suchFeld = feld;
    feld.addEventListener("input", () => {
      this.eingabe = feld.value;
      this.sucheTimerStoppen();
      this.sucheTimer = window.setTimeout(() => {
        this.sucheTimer = null;
        this.begriffAnwenden();
      }, SUCHE_VERZOEGERUNG);
    });
    feld.addEventListener("keydown", (ev) => {
      if (ev.key !== "Escape") return;
      ev.preventDefault();
      ev.stopPropagation();
      if (feld.value !== "") this.sucheLeeren(feld);
      else this.sucheSchliessen();
    });
    const leeren = zeile.createEl("button", { cls: "pendenzen-knopf pendenzen-suche-leeren", text: "×" });
    leeren.setAttr("aria-label", t("Suche leeren"));
    leeren.addEventListener("click", () => {
      if (feld.value !== "") this.sucheLeeren(feld);
      else this.sucheSchliessen();
    });
  }

  private sucheOeffnen(): void {
    this.sucheOffen = true;
    this.zeichnen();
    const f = this.suchFeld;
    if (f) window.setTimeout(() => f.focus(), 0);
  }

  /** Zeile ausblenden; ohne sichtbares Feld gibt es auch keine Suche. */
  private sucheSchliessen(): void {
    this.sucheTimerStoppen();
    this.sucheOffen = false;
    this.eingabe = "";
    this.begriff = "";
    this.zeichnen();
  }

  private sucheLeeren(feld: HTMLInputElement): void {
    feld.value = "";
    this.eingabe = "";
    this.sucheTimerStoppen();
    this.begriffAnwenden();
    feld.focus();
  }

  private begriffAnwenden(): void {
    if (this.begriff === this.eingabe) return;
    this.begriff = this.eingabe;
    this.aufgeklappt = null;
    this.listeZeichnen();
  }

  private sucheTimerStoppen(): void {
    if (this.sucheTimer !== null) window.clearTimeout(this.sucheTimer);
    this.sucheTimer = null;
  }

  private filterZeichnen(el: HTMLElement): void {
    const projekt = this.filter.quellePfad !== null ? this.stand?.ziele.find((q) => q.pfad === this.filter.quellePfad) ?? null : null;
    const leiste = el.createDiv({ cls: "pendenzen-filter" + (projekt ? " hat-projekt" : "") });
    this.filterEl = leiste;
    leiste.createDiv({ cls: "pendenzen-filter-titel", text: t("Filtern nach Bereich oder Projekt") });
    const bereich = this.filter.bereich;
    // Mit Projektfilter wirken die Bereich-Chips abgeschaltet; Antippen hebt den Projektfilter auf
    const chip = (text: string, aktiv: boolean, name: string | null, farbe?: string) => {
      const an = aktiv && !projekt;
      const c = leiste.createEl("button", { cls: "pendenzen-chip" + (an ? " is-active" : "") });
      c.setAttr("aria-pressed", an ? "true" : "false");
      if (farbe) c.createSpan({ cls: "pendenzen-punkt" }).style.setProperty("--pendenzen-farbe", `var(--color-${farbe})`);
      c.createSpan({ text });
      c.addEventListener("click", () => {
        this.filter = bereichGewaehlt(this.filter, name);
        this.zeichnen();
      });
    };
    chip(t("Alle"), bereich === "alle", null);
    for (const b of this.plugin.einstellungen.bereiche) chip(b.name, bereich !== "alle" && bereich.includes(b.name), b.name, b.farbe);

    leiste.createDiv({ cls: "pendenzen-filter-trenner", attr: { "aria-hidden": "true" } });
    if (projekt) {
      const c = leiste.createEl("button", { cls: "pendenzen-chip pendenzen-chip-projekt is-active" });
      c.setAttr("aria-label", t("Filter {name} aufheben", { name: projekt.name }));
      setIcon(c.createSpan({ cls: "pendenzen-chip-icon" }), "folder");
      c.createSpan({ cls: "pendenzen-chip-name", text: projekt.name });
      c.createSpan({ cls: "pendenzen-chip-x", text: "×", attr: { "aria-hidden": "true" } });
      c.addEventListener("click", () => {
        this.filter = quelleGewaehlt(this.filter, null);
        this.zeichnen();
      });
      return;
    }
    const wahl = leiste.createEl("button", { cls: "pendenzen-chip pendenzen-chip-projekt" });
    setIcon(wahl.createSpan({ cls: "pendenzen-chip-icon" }), "folder");
    wahl.createSpan({ text: t("Projekt …") });
    wahl.setAttr("aria-label", t("Nach Projekt oder Themenbereich filtern"));
    wahl.addEventListener("click", () => this.projektWaehlen());
  }

  private projektWaehlen(): void {
    const stand = this.stand;
    if (!stand) return;
    const e = this.plugin.einstellungen;
    new ProjektFilterDialog(
      this.app,
      { ziele: stand.ziele, zuletzt: () => e.zuletztZiele, aktiv: () => this.filter.quellePfad, info: (q) => filterInfo(q, e) },
      (q) => this.projektFiltern(q),
    ).open();
  }

  /** Projektfilter setzen; zählt als zuletzt benutzt (gleiche Liste wie «Gehört zu» im Erfassen). */
  private projektFiltern(q: Quelle): void {
    if (this.geschlossen) return;
    this.filter = quelleGewaehlt(this.filter, q.pfad);
    const e = this.plugin.einstellungen;
    e.zuletztZiele = zuletztAktualisieren(e.zuletztZiele, q.pfad);
    this.plugin.einstellungenSpeichern().catch((err) => console.warn("Pendenzen: Zuletzt nicht gespeichert", err));
    this.zeichnen();
  }

  /** Kurzwahl aus einer aufgeklappten Pendenz: laufende Suche schliessen, sonst wäre der Filter unsichtbar. */
  private projektKurzwahl(q: Quelle): void {
    if (sucheAktiv(this.begriff) || sucheAktiv(this.eingabe)) {
      this.sucheTimerStoppen();
      this.sucheOffen = false;
      this.eingabe = "";
      this.begriff = "";
    }
    this.projektFiltern(q);
  }

  private gruppeZeichnen(el: HTMLElement, s: GruppenSchluessel, titel: string, standardOffen: boolean, liste: Pendenz[], heute: Datum): void {
    const offen = this.gruppenOffen[s] ?? standardOffen;
    const gruppe = el.createDiv({ cls: `pendenzen-gruppe pendenzen-gruppe-${s}` + (offen ? " is-open" : "") });
    const kopf = gruppe.createEl("button", { cls: "pendenzen-gruppenkopf" });
    kopf.setAttr("aria-expanded", offen ? "true" : "false");
    setIcon(kopf.createSpan({ cls: "pendenzen-pfeil" }), offen ? "chevron-down" : "chevron-right");
    kopf.createSpan({ cls: "pendenzen-gruppentitel", text: titel });
    kopf.createSpan({ cls: "pendenzen-anzahl", text: String(liste.length) });
    kopf.addEventListener("click", () => {
      this.gruppenOffen[s] = !offen;
      lokalSpeichern(this.app, SCHLUESSEL_GRUPPEN, this.gruppenOffen);
      this.zeichnen();
    });
    if (!offen) return;
    const ul = gruppe.createDiv({ cls: "pendenzen-liste" });
    for (const p of liste) this.pendenzZeichnen(ul, p, s, heute);
  }

  /** wichtig: in «Jetzt wichtig» mit Farbbalken (rot überfällig, orange heute). */
  private pendenzZeichnen(el: HTMLElement, p: Pendenz, gruppe: GruppenSchluessel, heute: Datum, wichtig?: "ueberfaellig" | "heute"): void {
    const k = schluessel(p);
    const auf = this.aufgeklappt === k;
    const balken = wichtig === "ueberfaellig" ? " pendenzen-balken-rot" : wichtig === "heute" ? " pendenzen-balken-orange" : "";
    const item = el.createDiv({ cls: "pendenzen-item" + balken + (auf ? " is-expanded" : "") });
    const kopf = item.createDiv({ cls: "pendenzen-item-kopf" });
    kopf.setAttr("role", "button");
    kopf.setAttr("tabindex", "0");
    kopf.setAttr("aria-expanded", auf ? "true" : "false");
    kopf.createDiv({ cls: "pendenzen-text", text: anzeigeText(p.text) });

    const meta = kopf.createDiv({ cls: "pendenzen-meta" });
    // Aufgeklappt: Quellname filtert auf diese Quelle (nicht für Inbox; «Öffnen» bleibt der Weg zur Notiz)
    const ziel = auf && gruppe !== "brainDump" ? this.stand?.ziele.find((q) => q.pfad === p.quelle.pfad) : undefined;
    if (ziel) {
      const link = meta.createEl("button", { cls: "pendenzen-quelle-link", text: p.quelle.name });
      link.setAttr("aria-label", t("Nur {name} zeigen", { name: p.quelle.name }));
      link.addEventListener("click", (ev) => {
        ev.stopPropagation();
        this.projektKurzwahl(ziel);
      });
      link.addEventListener("keydown", (ev) => ev.stopPropagation());
    } else meta.createSpan({ text: p.quelle.name });
    meta.createSpan({ cls: "pendenzen-trenner", text: "·" });
    this.bereichZeichnen(meta, p.bereich);
    const z = wichtig === "heute" ? t("heute") : zusatz(p, gruppe, heute);
    if (z) {
      meta.createSpan({ cls: "pendenzen-trenner", text: "·" });
      meta.createSpan({ cls: gruppe === "ueberfaellig" ? "pendenzen-seit" : wichtig === "heute" ? "pendenzen-bald" : gruppe === "bald" ? "pendenzen-demnaechst" : "", text: z });
    }

    const umschalten = () => {
      this.aufgeklappt = auf ? null : k;
      this.zeichnen();
    };
    kopf.addEventListener("click", umschalten);
    kopf.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" || ev.key === " ") {
        ev.preventDefault();
        umschalten();
      }
    });

    if (!auf) return;
    const aktionen = item.createDiv({ cls: "pendenzen-aktionen" });
    const knopf = (text: string, cls: string, fn: () => void, gesperrt = false) => {
      const bt = aktionen.createEl("button", { cls: `pendenzen-knopf ${cls}`, text });
      bt.disabled = this.beschaeftigt || gesperrt;
      bt.addEventListener("click", (ev) => {
        ev.stopPropagation();
        fn();
      });
      return bt;
    };
    knopf(t("Erledigt"), "mod-cta", () => void this.ausfuehren(p, "erledigt"));
    knopf(t("Entfällt"), "", () => void this.ausfuehren(p, "entfallen"));
    const loeschen = knopf(t("Löschen"), "mod-warning", () => void this.loeschen(p), p.hatFolgezeilen);
    if (p.hatFolgezeilen) loeschen.setAttr("title", t(FOLGEZEILEN_HINWEIS));
    knopf(t("Verschieben…"), "", () => this.verschieben(p));
    knopf(t("Öffnen"), "pendenzen-oeffnen", () => void this.oeffnen(p));
    if (p.hatFolgezeilen) item.createDiv({ cls: "pendenzen-hinweis", text: t(FOLGEZEILEN_HINWEIS) });
  }

  private async loeschen(p: Pendenz): Promise<void> {
    if (this.beschaeftigt) return;
    this.sperren(true); // während der Rückfrage keine zweite Aktion
    const ok = await bestaetigen(this.app, t("«{text}» wird aus der Notiz entfernt.", { text: anzeigeText(p.text) }), t("Löschen"));
    this.beschaeftigt = false;
    if (ok) await this.ausfuehren(p, "geloescht");
    else this.zeichnen();
  }

  private verschieben(p: Pendenz): void {
    if (this.beschaeftigt) return;
    this.sperren(true);
    new FristDialog(this.app, p, (frist) => {
      this.beschaeftigt = false;
      if (frist === undefined) this.zeichnen();
      else void this.fristAendern(p, frist);
    }).open();
  }

  private async fristAendern(p: Pendenz, frist: Datum | null): Promise<void> {
    if (this.beschaeftigt) return;
    this.sperren(true);
    try {
      const r = await this.plugin.schreiber.fristAendern(p, frist);
      if (r.status === "ok" && r.eintrag) {
        this.aufgeklappt = null;
        this.rueckgaengigAnbieten(frist ? t("Fällig {datum}", { datum: datumLang(frist) }) : t("Datum entfernt"), r.eintrag);
      } else if (r.status === "frist-im-text") {
        new Notice(t("Die Frist steht im Text, bitte in der Notiz ändern"));
      } else if (r.status === "zeile-geaendert") {
        new Notice(t("Pendenz hat sich inzwischen geändert"));
      }
    } catch (e) {
      console.error("Pendenzen: Verschieben fehlgeschlagen", e);
      if (e instanceof ProtokollFehler) {
        this.aufgeklappt = null;
        new Notice(t(PROTOKOLL_FEHLER));
      } else new Notice(t("Verschieben fehlgeschlagen, nichts geändert"));
    } finally {
      this.beschaeftigt = false;
    }
    await this.laden();
  }

  private async ausfuehren(p: Pendenz, art: Art): Promise<void> {
    if (this.beschaeftigt) return;
    this.sperren(true);
    try {
      const r = await this.plugin.schreiber.aktionMitEintrag(p, art);
      if (r.status === "ok" && r.eintrag) {
        this.aufgeklappt = null;
        this.rueckgaengigAnbieten(t(ERFOLG[art]), r.eintrag);
      } else if (r.status === "zeile-geaendert") {
        new Notice(t("Pendenz hat sich inzwischen geändert"));
      } else if (r.status === "hat-folgezeilen") {
        new Notice(t(FOLGEZEILEN_HINWEIS));
      }
    } catch (e) {
      console.error("Pendenzen: Aktion fehlgeschlagen", e);
      if (e instanceof ProtokollFehler) {
        this.aufgeklappt = null;
        new Notice(t(PROTOKOLL_FEHLER));
      } else new Notice(t("Aktion fehlgeschlagen, nichts geändert"));
    } finally {
      this.beschaeftigt = false;
    }
    await this.laden();
  }

  private rueckgaengigAnbieten(text: string, eintrag: Eintrag): void {
    const frag = document.createDocumentFragment();
    const box = frag.createDiv({ cls: "pendenzen-notice" });
    box.createSpan({ text });
    const bt = box.createEl("button", { cls: "pendenzen-knopf", text: t("Rückgängig") });
    const n = new Notice(frag, 10000);
    let benutzt = false;
    bt.addEventListener("click", (ev) => {
      ev.stopPropagation();
      if (benutzt || this.geschlossen) return;
      if (this.beschaeftigt) {
        new Notice(t("Bitte warten, eine Aktion läuft noch"));
        return;
      }
      benutzt = true;
      n.hide();
      void this.zuruecknehmen(eintrag);
    });
  }

  private async zuruecknehmen(eintrag: Eintrag): Promise<void> {
    if (this.geschlossen || this.beschaeftigt) return;
    this.sperren(true);
    try {
      const r = await this.plugin.schreiber.zurueckstellen([eintrag]);
      new Notice(r.zurueck.length > 0 ? t("Rückgängig gemacht") : t("Nicht rückgängig gemacht, die Zeile hat sich inzwischen geändert"));
    } catch (e) {
      console.error("Pendenzen: Rückgängig fehlgeschlagen", e);
      new Notice(t("Rückgängig fehlgeschlagen"));
    } finally {
      this.beschaeftigt = false;
    }
    await this.laden();
  }

  private sperren(an: boolean): void {
    this.beschaeftigt = an;
    this.contentEl.querySelectorAll<HTMLButtonElement>(".pendenzen-aktionen button").forEach((b) => (b.disabled = an || b.disabled));
  }

  private async oeffnen(p: Pendenz): Promise<void> {
    await this.app.workspace.openLinkText(p.pfad, "", "tab");
    const v = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (!v || v.file?.path !== p.pfad) return;
    try {
      const pos = { line: p.zeile, ch: 0 };
      v.editor.setCursor(pos);
      v.editor.scrollIntoView({ from: pos, to: pos }, true);
    } catch {
      // Zeile gibt es nicht mehr: Notiz ist trotzdem offen
    }
  }
}
