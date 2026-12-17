import { describe, expect, it } from "vitest";
import { gruppeVon, normalisieren, sucheAktiv, suchen } from "../src/obsidian/suche";
import type { Pendenz, Quelle } from "../src/kern/typen";

const quelle = (name: string): Quelle => ({ name, pfad: `02 Projekte/${name}/00 Übersicht.md`, ordner: `02 Projekte/${name}`, art: "projekt", status: "aktiv", themenbereich: null, prio: null, deadline: null });
let n = 0;
const p = (text: string, opt: Partial<Pendenz> = {}): Pendenz => {
  const q = opt.quelle ?? quelle("Haushalt");
  return { pfad: q.pfad, zeile: n++, roh: `- [ ] ${text}`, text, hatFolgezeilen: false, frist: null, eigeneFrist: false, prio: null, quelle: q, bereich: "Privat", ...opt };
};

describe("normalisieren", () => {
  it("klein und ohne Akzente", () => {
    expect(normalisieren("Übersicht Café")).toBe("ubersicht cafe");
  });
});

describe("sucheAktiv", () => {
  it("leer oder nur Leerraum ist keine Suche", () => {
    expect(sucheAktiv("")).toBe(false);
    expect(sucheAktiv("   \t")).toBe(false);
    expect(sucheAktiv(" a ")).toBe(true);
  });
});

describe("suchen", () => {
  const fuss = p("Termin Zahnpflege abmachen");
  const ueber = p("Übersicht aktualisieren", { quelle: quelle("Marktstand") });
  const link = p("Mail an [[Personen/Alex Muster|Alex]] wegen Budget 📅 2026-11-30");
  const brain = p("Idee für Garten", { bereich: "Arbeit" });

  it("Gross/Klein und Akzente egal", () => {
    expect(suchen([fuss, ueber], [], "zahnpflege")).toEqual([fuss]);
    expect(suchen([fuss, ueber], [], "ZAHNPFLEGE")).toEqual([fuss]);
    expect(suchen([fuss, ueber], [], "ubersicht")).toEqual([ueber]);
  });

  it("alle Begriffe müssen passen (UND)", () => {
    expect(suchen([fuss, ueber], [], "termin pflege")).toEqual([fuss]);
    expect(suchen([fuss, ueber], [], "termin übersicht")).toEqual([]);
  });

  it("findet über den Namen der Quelle, auch kombiniert mit Text", () => {
    expect(suchen([fuss, ueber], [], "markt")).toEqual([ueber]);
    expect(suchen([fuss, ueber], [], "stand aktualisieren")).toEqual([ueber]);
  });

  it("Anzeigetext der Wikilinks zählt, Linkziel und 📅-Datum nicht", () => {
    expect(suchen([link], [], "alex")).toEqual([link]);
    expect(suchen([link], [], "personen")).toEqual([]);
    expect(suchen([link], [], "muster")).toEqual([]);
    expect(suchen([link], [], "2026")).toEqual([]);
    expect(suchen([link], [], "📅")).toEqual([]);
  });

  it("schliesst Inbox ein, ohne Rücksicht auf Bereiche", () => {
    expect(suchen([fuss], [brain], "garten")).toEqual([brain]);
  });

  it("sortiert wie die Gruppen (Frist, Prio, Pfad, Zeile)", () => {
    const spaet = p("Steuer A", { frist: "2026-12-10", eigeneFrist: true });
    const frueh = p("Steuer B", { frist: "2026-11-25", eigeneFrist: true });
    const ohne = p("Steuer C");
    expect(suchen([ohne, spaet], [frueh], "steuer")).toEqual([frueh, spaet, ohne]);
  });

  it("leerer Begriff ergibt keine Treffer", () => {
    expect(suchen([fuss], [brain], "")).toEqual([]);
    expect(suchen([fuss], [brain], "   ")).toEqual([]);
  });
});

describe("gruppeVon", () => {
  it("natürliche Gruppe eines Treffers für den grauen Zusatz", () => {
    const h = "2026-11-22"; // Sonntag
    expect(gruppeVon(p("a", { frist: "2026-11-20", eigeneFrist: true }), h, false)).toBe("ueberfaellig");
    expect(gruppeVon(p("a", { frist: h, eigeneFrist: true }), h, false)).toBe("heute");
    expect(gruppeVon(p("a", { frist: "2026-11-30", eigeneFrist: true }), h, false)).toBe("bald");
    expect(gruppeVon(p("a", { frist: "2026-12-07", eigeneFrist: true }), h, false)).toBe("spaeter");
    expect(gruppeVon(p("a", { frist: "2026-12-24", eigeneFrist: false }), h, false)).toBe("ohneDatum");
    expect(gruppeVon(p("a", { frist: "2026-11-20", eigeneFrist: true }), h, true)).toBe("brainDump");
  });
});
