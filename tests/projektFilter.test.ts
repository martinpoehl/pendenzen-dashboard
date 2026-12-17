import { describe, expect, it } from "vitest";
import {
  ansichtDaten, bereichGewaehlt, filterePendenzen, quelleBereinigen, quelleGewaehlt, startFilter, type Ansichtsfilter,
} from "../src/obsidian/projektFilter";
import { deadlineZeilen } from "../src/obsidian/dringend";
import { filterInfo, zielAbschnitte } from "../src/obsidian/einstellungenLogik";
import type { Einstellungen, Pendenz, Quelle, Stand } from "../src/kern/typen";

const HEUTE = "2026-11-22"; // Sonntag

const E: Einstellungen = {
  bereiche: [{ name: "Privat", farbe: "green" }, { name: "Arbeit", farbe: "blue" }],
  standardBereich: "Privat",
  zuordnung: { "IT Support": "Arbeit", Finanzen: "Privat" },
  zuletztZiele: [],
  inboxOrdner: "01 Inbox", projekteOrdner: "02 Projekte", bereicheOrdner: "03 Bereiche", datenOrdner: "",
};

const projekt = (name: string, deadline: string | null = null, themenbereich: string | null = null): Quelle => ({
  name, pfad: `02 Projekte/${name}/00 Übersicht.md`, ordner: `02 Projekte/${name}`, art: "projekt", status: "aktiv", themenbereich, prio: null, deadline,
});
const bereich = (name: string): Quelle => ({
  name, pfad: `03 Bereiche/${name}/${name}.md`, ordner: `03 Bereiche/${name}`, art: "bereich", status: "", themenbereich: name, prio: null, deadline: null,
});

const cx = projekt("3CX", "2026-11-24", "IT Support");
const markt = projekt("Marktstand", "2026-11-23");
const finanzen = bereich("Finanzen");
const inbox: Quelle = { name: "Inbox", pfad: "01 Inbox/Inbox.md", ordner: "01 Inbox", art: "bereich", status: "", themenbereich: null, prio: null, deadline: null };

let n = 0;
const p = (text: string, q: Quelle, b: string, frist: string | null = null): Pendenz => ({
  pfad: q.pfad, zeile: n++, roh: `- [ ] ${text}`, text, hatFolgezeilen: false, frist, eigeneFrist: frist !== null, prio: null, quelle: q, bereich: b,
});

const pendenzen = [
  p("Telefonie umstellen", cx, "Arbeit", "2026-11-20"),
  p("Lizenz prüfen", cx, "Arbeit", HEUTE),
  p("Shop Fotos", markt, "Privat", "2026-11-19"),
  p("Steuern", finanzen, "Privat", "2026-11-26"),
  p("Budget", finanzen, "Privat"),
];
const brainDump = [p("Idee Garten", inbox, "Privat")];
const stand: Stand = { pendenzen, brainDump, ziele: [cx, markt, finanzen], warnungen: [] };

const nurQuelle = (pfad: string): Ansichtsfilter => ({ bereich: "alle", quellePfad: pfad });

describe("startFilter", () => {
  it("Ansicht startet bei Alle und ohne Projektfilter", () => {
    expect(startFilter()).toEqual({ bereich: "alle", quellePfad: null });
  });
});

describe("filterePendenzen", () => {
  it("Projektfilter zeigt nur Pendenzen dieser Quelle", () => {
    expect(filterePendenzen(pendenzen, nurQuelle(cx.pfad)).map((x) => x.text)).toEqual(["Telefonie umstellen", "Lizenz prüfen"]);
    expect(filterePendenzen(pendenzen, nurQuelle(finanzen.pfad)).map((x) => x.text)).toEqual(["Steuern", "Budget"]);
  });
  it("Projektfilter geht vor dem Bereichsfilter", () => {
    expect(filterePendenzen(pendenzen, { bereich: ["Arbeit"], quellePfad: finanzen.pfad }).map((x) => x.text)).toEqual(["Steuern", "Budget"]);
  });
  it("ohne Projektfilter wirkt der Bereichsfilter", () => {
    expect(filterePendenzen(pendenzen, { bereich: ["Arbeit"], quellePfad: null })).toHaveLength(2);
    expect(filterePendenzen(pendenzen, startFilter())).toHaveLength(5);
  });
});

describe("Chips", () => {
  it("Bereich-Chip hebt den Projektfilter auf und wählt genau diesen Bereich", () => {
    const f: Ansichtsfilter = { bereich: ["Arbeit"], quellePfad: cx.pfad };
    expect(bereichGewaehlt(f, "Arbeit")).toEqual({ bereich: ["Arbeit"], quellePfad: null });
    expect(bereichGewaehlt(f, "Privat")).toEqual({ bereich: ["Privat"], quellePfad: null });
    expect(bereichGewaehlt(f, null)).toEqual({ bereich: "alle", quellePfad: null });
  });
  it("ohne Projektfilter schaltet der Bereich-Chip wie bisher um", () => {
    expect(bereichGewaehlt({ bereich: ["Arbeit"], quellePfad: null }, "Privat")).toEqual({ bereich: ["Arbeit", "Privat"], quellePfad: null });
    expect(bereichGewaehlt({ bereich: ["Arbeit"], quellePfad: null }, "Arbeit")).toEqual({ bereich: "alle", quellePfad: null });
  });
  it("Quelle wählen behält den Bereich im Hintergrund, × hebt nur den Projektfilter auf", () => {
    const f = quelleGewaehlt({ bereich: ["Arbeit"], quellePfad: null }, finanzen.pfad);
    expect(f).toEqual({ bereich: ["Arbeit"], quellePfad: finanzen.pfad });
    expect(quelleGewaehlt(f, null)).toEqual({ bereich: ["Arbeit"], quellePfad: null });
  });
});

describe("quelleBereinigen", () => {
  it("verschwundene Quelle (archiviert, umbenannt) hebt den Projektfilter auf", () => {
    expect(quelleBereinigen(nurQuelle(cx.pfad), [markt, finanzen])).toEqual({ bereich: "alle", quellePfad: null });
    expect(quelleBereinigen(nurQuelle(cx.pfad), stand.ziele)).toEqual(nurQuelle(cx.pfad));
    expect(quelleBereinigen(startFilter(), [])).toEqual(startFilter());
  });
});

describe("deadlineZeilen mit Quelle", () => {
  it("nur die Deadline des gewählten Projekts, Bereichsfilter egal", () => {
    expect(deadlineZeilen(stand.ziele, E, "alle", HEUTE).map((x) => x.quelle.name)).toEqual(["Marktstand", "3CX"]);
    expect(deadlineZeilen(stand.ziele, E, ["Privat"], HEUTE, cx.pfad).map((x) => x.quelle.name)).toEqual(["3CX"]);
    expect(deadlineZeilen(stand.ziele, E, "alle", HEUTE, finanzen.pfad)).toEqual([]);
  });
});

describe("ansichtDaten", () => {
  it("Projektfilter: Gruppen, Zusammenfassung und Deadlines nur dieser Quelle, Inbox leer", () => {
    const d = ansichtDaten(stand, nurQuelle(cx.pfad), "", E, HEUTE);
    if (d.art !== "gruppen") throw new Error("erwartet Gruppen");
    expect(d.gruppen.ueberfaellig.map((x) => x.text)).toEqual(["Telefonie umstellen"]);
    expect(d.gruppen.heute.map((x) => x.text)).toEqual(["Lizenz prüfen"]);
    expect(d.gruppen.bald).toEqual([]);
    expect(d.zusammenfassung).toEqual({ ueberfaellig: 1, heute: 1, bald: 0 });
    expect(d.fristen.map((x) => x.quelle.name)).toEqual(["3CX"]);
    expect(d.brainDump).toEqual([]);
  });
  it("ohne Projektfilter: Bereichsfilter auch für Inbox", () => {
    const d = ansichtDaten(stand, { bereich: ["Arbeit"], quellePfad: null }, "", E, HEUTE);
    if (d.art !== "gruppen") throw new Error("erwartet Gruppen");
    expect(d.brainDump).toEqual([]);
    expect(d.zusammenfassung).toEqual({ ueberfaellig: 1, heute: 1, bald: 0 });
    const alle = ansichtDaten(stand, startFilter(), "", E, HEUTE);
    if (alle.art !== "gruppen") throw new Error("erwartet Gruppen");
    expect(alle.brainDump).toHaveLength(1);
    expect(alle.zusammenfassung).toEqual({ ueberfaellig: 2, heute: 1, bald: 1 }); // Steuern 26.11.
  });
  it("Suche ignoriert den Projektfilter; nach dem Leeren gilt er wieder", () => {
    const f = nurQuelle(cx.pfad);
    const s = ansichtDaten(stand, f, "steuern", E, HEUTE);
    expect(s.art).toBe("suche");
    if (s.art === "suche") expect(s.treffer.map((x) => x.text)).toEqual(["Steuern"]);
    const g = ansichtDaten(stand, f, "  ", E, HEUTE);
    expect(g.art).toBe("gruppen");
    if (g.art === "gruppen") expect(g.gruppen.ohneDatum).toEqual([]);
  });
});

describe("Auswahlliste", () => {
  const ziele = [markt, cx, finanzen, projekt("Ärzte")];
  it("Zuletzt zuerst, dann alle alphabetisch (de)", () => {
    const a = zielAbschnitte(ziele, [finanzen.pfad, "weg.md", cx.pfad], "");
    expect(a.zuletzt.map((x) => x.name)).toEqual(["Finanzen", "3CX"]);
    expect(a.alle.map((x) => x.name)).toEqual(["3CX", "Ärzte", "Finanzen", "Marktstand"]);
  });
  it("mit Suchbegriff kein Zuletzt", () => {
    const a = zielAbschnitte(ziele, [finanzen.pfad], "mar");
    expect(a.zuletzt).toEqual([]);
    expect(a.alle.map((x) => x.name)).toEqual(["Marktstand"]);
  });
  it("Zusatzzeile im Filter: «Projekt · Bereich» bzw. «Themenbereich · Bereich»", () => {
    expect(filterInfo(cx, E)).toBe("Projekt · Arbeit");
    expect(filterInfo(finanzen, E)).toBe("Themenbereich · Privat");
  });
});
