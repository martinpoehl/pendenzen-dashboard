import { describe, expect, it } from "vitest";
import { anzeigeText, filterUmschalten, kopfDatum, kurzDatum, seitText, zusatz } from "../src/obsidian/anzeige";
import type { Pendenz, Quelle } from "../src/kern/typen";

const q: Quelle = { name: "P", pfad: "p.md", ordner: "02 Projekte/P", art: "projekt", status: "aktiv", themenbereich: null, prio: null, deadline: null };
const p = (frist: string | null, eigeneFrist: boolean): Pendenz => ({ pfad: "p.md", zeile: 0, roh: "- [ ] a", text: "a", hatFolgezeilen: false, frist, eigeneFrist, prio: null, quelle: q, bereich: "Privat" });

describe("anzeigeText", () => {
  it("Wikilinks werden zum Anzeigetext", () => {
    expect(anzeigeText("Mail an [[Personen/Alex|Alex]] wegen [[Budget]]")).toBe("Mail an Alex wegen Budget");
  });
  it("📅-Datum wird entfernt, Leerraum zusammengefasst", () => {
    expect(anzeigeText("Steuern 📅 2026-11-30 ⏫")).toBe("Steuern ⏫");
    expect(anzeigeText("Steuern 📅2026-11-30")).toBe("Steuern");
  });
});

describe("Datum", () => {
  it("Kopfzeile mit Wochentag", () => {
    expect(kopfDatum("2026-11-22")).toBe("So 22.11.");
    expect(kopfDatum("2026-11-21")).toBe("Sa 21.11.");
    expect(kopfDatum("2026-11-23")).toBe("Mo 23.11.");
    expect(kurzDatum("2026-01-05")).toBe("05.01.");
  });
  it("seit X Tagen, Einzahl bei 1", () => {
    expect(seitText(1)).toBe("seit 1 Tag");
    expect(seitText(3)).toBe("seit 3 Tagen");
  });
});

describe("zusatz", () => {
  it("überfällig: seit X Tagen", () => {
    expect(zusatz(p("2026-11-20", true), "ueberfaellig", "2026-11-22")).toBe("seit 2 Tagen");
    expect(zusatz(p("2026-11-21", true), "ueberfaellig", "2026-11-22")).toBe("seit 1 Tag");
  });
  it("ohne Datum mit Projekt-Deadline", () => {
    expect(zusatz(p("2026-12-24", false), "ohneDatum", "2026-11-22")).toBe("Projekt-Deadline 24.12.");
    expect(zusatz(p(null, false), "ohneDatum", "2026-11-22")).toBeNull();
  });
  it("heute ohne Zusatz, Woche und später mit Datum", () => {
    expect(zusatz(p("2026-11-22", true), "heute", "2026-11-22")).toBeNull();
    expect(zusatz(p("2026-11-27", true), "bald", "2026-11-22")).toBe("Fr 27.11.");
  });
});

describe("filterUmschalten", () => {
  it("mehrfach wählbar, leer wird Alle", () => {
    let f = filterUmschalten("alle", "Arbeit");
    expect(f).toEqual(["Arbeit"]);
    f = filterUmschalten(f, "Privat");
    expect(f).toEqual(["Arbeit", "Privat"]);
    f = filterUmschalten(f, "Arbeit");
    expect(f).toEqual(["Privat"]);
    expect(filterUmschalten(f, "Privat")).toBe("alle");
    expect(filterUmschalten(["Privat"], null)).toBe("alle");
  });
});

describe("Nachbesserung Review", () => {
  it("relevanterPfad: nur Markdown in den drei Quellordnern, nie Datenordner", async () => {
    const { relevanterPfad } = await import("../src/obsidian/anzeige");
    const { einst } = await import("./hilfe");
    const e = einst();
    const D = "Ablage/Pendenzen Daten";
    expect(relevanterPfad("02 Projekte/P/00 Übersicht.md", e, D)).toBe(true);
    expect(relevanterPfad("01 Inbox/Notizen.md", e, D)).toBe(true);
    expect(relevanterPfad("03 Bereiche/Finanzen/Finanzen.md", e, D)).toBe(true);
    expect(relevanterPfad("02 Projekte/P/bild.png", e, D)).toBe(false);
    expect(relevanterPfad("04 Ressourcen/x.md", e, D)).toBe(false);
    expect(relevanterPfad(`${D}/protokoll/2026-11-22-mac.json`, e, D)).toBe(false);
    expect(relevanterPfad(`${D}/x.md`, e, D)).toBe(false);
    expect(relevanterPfad("02 Projekte/x.md", { ...e, datenOrdner: "02 Projekte" }, "02 Projekte")).toBe(false);
    expect(relevanterPfad("02 Projekte/x.md", { ...e, projekteOrdner: "" }, D)).toBe(false);
  });
  it("filterBereinigen: unbekannte Bereiche fallen weg, leer wird Alle", async () => {
    const { filterBereinigen } = await import("../src/obsidian/anzeige");
    const b = ["Privat", "Arbeit"];
    expect(filterBereinigen(["Arbeit", "Alt"], b)).toEqual(["Arbeit"]);
    expect(filterBereinigen(["Alt"], b)).toBe("alle");
    expect(filterBereinigen(null, b)).toBe("alle");
    expect(filterBereinigen("Arbeit", b)).toBe("alle");
    expect(filterBereinigen([1, "Privat"], b)).toEqual(["Privat"]);
  });
});
