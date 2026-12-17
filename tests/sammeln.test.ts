import { describe, expect, it } from "vitest";
import { bereichVon, sammeln, themenbereichAusArea } from "../src/kern/sammeln";
import { gruppieren } from "../src/kern/gruppen";
import { deutsch, heuteLokal, schnellwahl, seitTagen, zeitLokal } from "../src/kern/datum";
import type { Einstellungen, NotizEingabe, Pendenz, Quelle } from "../src/kern/typen";
import { einst } from "./hilfe";

const E: Einstellungen = einst({ zuordnung: { Finanzen: "Privat", "IT Support": "Arbeit" } });
const n = (pfad: string, meta: Record<string, unknown>, text = "- [ ] t"): NotizEingabe => ({ pfad, meta, text });
const Q: Quelle = { name: "q", pfad: "p", ordner: "o", art: "projekt", status: "aktiv", themenbereich: null, prio: null, deadline: null };
const P = (pfad: string, frist: string | null, eigene = true, prio: Pendenz["prio"] = null, zeile = 0): Pendenz => ({
  pfad, zeile, roh: "", text: "", hatFolgezeilen: false, frist, eigeneFrist: eigene, prio, quelle: Q, bereich: "Privat",
});

describe("themenbereichAusArea", () => {
  it("Wikilinks", () => {
    expect(themenbereichAusArea("[[Finanzen/Finanzen|Finanzen]]")).toBe("Finanzen");
    expect(themenbereichAusArea("[[03 Bereiche/Wohnen/Wohnen|Wohnen]]", "03 Bereiche")).toBe("Wohnen");
    expect(themenbereichAusArea("[[IT Support]]")).toBe("IT Support");
    expect(themenbereichAusArea("")).toBeNull();
    expect(themenbereichAusArea(undefined)).toBeNull();
  });
  it("Linkziel statt Alias, erstes Ordnersegment", () => {
    expect(themenbereichAusArea("[[IT Support/IT Support|IT Betrieb & Support]]")).toBe("IT Support");
    expect(themenbereichAusArea("[[03 Bereiche/IT Support/IT Support|IT Betrieb & Support]]", "03 Bereiche")).toBe("IT Support");
    expect(themenbereichAusArea("[[03 Bereiche/Weiterbildung/Weiterbildung]]", "03 Bereiche")).toBe("Weiterbildung");
    expect(themenbereichAusArea("[[Areas/Health]]", "Areas/")).toBe("Health");
    expect(themenbereichAusArea("[[Finanzen/Finanzen.md|Geld]]")).toBe("Finanzen");
    expect(themenbereichAusArea("[[Weiterbildung.md]]")).toBe("Weiterbildung");
    expect(themenbereichAusArea("[[|Nur Alias]]")).toBe("Nur Alias");
  });
});

describe("bereichVon", () => {
  it("Zuordnung oder Standard", () => {
    expect(bereichVon({ ...Q, themenbereich: null }, E)).toBe("Privat");
    expect(bereichVon({ ...Q, themenbereich: "IT Support" }, E)).toBe("Arbeit");
  });
});

describe("sammeln", () => {
  it("Unterdokument gehört zum längsten Projektordner, sonst zum Elternprojekt", () => {
    const a = sammeln([
      n("02 Projekte/A/00 Übersicht.md", { type: "projekt", aliases: ["Alpha"] }, ""),
      n("02 Projekte/A/B/00 Übersicht.md", { type: "projekt" }, ""),
      n("02 Projekte/A/B/notiz.md", {}),
      n("02 Projekte/A/C/notiz.md", {}),
    ], E);
    const m = Object.fromEntries(a.pendenzen.map((p) => [p.pfad, p.quelle.name]));
    expect(m["02 Projekte/A/B/notiz.md"]).toBe("B");
    expect(m["02 Projekte/A/C/notiz.md"]).toBe("Alpha");
  });
  it("idee, abgeschlossene Notiz, Archiv", () => {
    const a = sammeln([
      n("02 Projekte/I/00 Übersicht.md", { type: "projekt", status: "idee" }, "- [ ] x"),
      n("02 Projekte/A/00 Übersicht.md", { type: "projekt" }, ""),
      n("02 Projekte/A/alt.md", { status: "abgeschlossen" }),
      n("06 Archiv/x.md", {}),
    ], E);
    expect(a.pendenzen).toEqual([]);
    expect(a.ziele.map((z) => z.name)).toEqual(["A"]);
  });
  it("Projekt-deadline setzt frist, aber nicht eigeneFrist; Datum-Objekt, Bereich, Inbox", () => {
    const a = sammeln([
      n("02 Projekte/A/00 Übersicht.md", { type: "projekt", deadline: new Date(Date.UTC(2026, 11, 1)), area: "[[IT Support]]" }),
      n("03 Bereiche/Finanzen/Finanzen.md", { type: "bereich" }),
      n("01 Inbox/Inbox.md", {}, "- [ ] i"),
    ], E);
    const p = a.pendenzen.find((x) => x.quelle.name === "A")!;
    expect(p.frist).toBe("2026-12-01");
    expect(p.eigeneFrist).toBe(false);
    expect(p.bereich).toBe("Arbeit");
    expect(a.pendenzen.find((x) => x.quelle.art === "bereich")!.quelle.themenbereich).toBe("Finanzen");
    expect(a.brainDump).toHaveLength(1);
    expect(a.brainDump[0].quelle.name).toBe("Inbox");
  });
  it("Projekt als einzelne Notiz, Ordnernotiz, abgeleitetes Projekt ohne Notiz", () => {
    const a = sammeln([
      n("02 Projekte/Reise.md", { status: "aktiv", deadline: "2027-01-10" }, "- [ ] Koffer"),
      n("02 Projekte/Garten/Garten.md", { priority: "high" }, "- [ ] Beet"),
      n("02 Projekte/Garten/Pflanzen.md", {}, "- [ ] Samen"),
      n("02 Projekte/Lose/idee.md", {}, "- [ ] Lose Aufgabe"),
      n("02 Projekte/Fertig.md", { status: "done" }, "- [ ] alt"),
    ], E);
    const m = Object.fromEntries(a.pendenzen.map((p) => [p.text, p.quelle.name]));
    expect(m).toEqual({ Koffer: "Reise", Beet: "Garten", Samen: "Garten", "Lose Aufgabe": "Lose" });
    expect(a.pendenzen.find((p) => p.text === "Koffer")!.frist).toBe("2027-01-10");
    expect(a.pendenzen.find((p) => p.text === "Samen")!.prio).toBe("hoch");
    // abgeleitete Quellen sind kein Ziel für neue Pendenzen
    expect(a.ziele.map((z) => z.name).sort()).toEqual(["Garten", "Reise"]);
  });
  it("Ordner aus den Einstellungen, leerer Ordner wird ignoriert", () => {
    const e = { ...E, inboxOrdner: "", projekteOrdner: "Projects", bereicheOrdner: "Areas" };
    const a = sammeln([
      n("Inbox/x.md", {}, "- [ ] nicht gelesen"),
      n("Projects/App/App.md", { area: "[[Areas/Health]]" }, "- [ ] Release"),
      n("Areas/Health.md", {}, "- [ ] Laufen"),
    ], e);
    expect(a.brainDump).toEqual([]);
    expect(a.pendenzen.map((p) => [p.text, p.quelle.name, p.quelle.art]).sort()).toEqual([["Laufen", "Health", "bereich"], ["Release", "App", "projekt"]]);
    expect(a.pendenzen.find((p) => p.text === "Release")!.quelle.themenbereich).toBe("Health");
  });
  it("ungültiges Datum (29.2. im Nichtschaltjahr) und Prototyp-Schlüssel", () => {
    const a = sammeln([n("02 Projekte/A/00 Übersicht.md", { type: "projekt", deadline: "2025-02-29" })], E);
    expect(a.pendenzen[0].frist).toBeNull();
    const b = sammeln([n("02 Projekte/A/00 Übersicht.md", { type: "projekt", deadline: "2028-02-29" })], E);
    expect(b.pendenzen[0].frist).toBe("2028-02-29");
    expect(bereichVon({ ...Q, themenbereich: "constructor" }, E)).toBe("Privat");
  });
  it("abgeschlossene Inbox-Notiz übersprungen", () => {
    expect(sammeln([n("01 Inbox/x.md", { status: "abgeschlossen" })], E).brainDump).toEqual([]);
  });
  it("Bereich: Unterordner gehört dazu, falsche Tiefe oder Typ ist keine Quelle", () => {
    const a = sammeln([
      n("03 Bereiche/X/X.md", { type: "bereich" }, ""),
      n("03 Bereiche/X/Sub/n.md", {}),
      n("03 Bereiche/Y/Sub/Y.md", { type: "bereich" }, ""),
      n("03 Bereiche/Z/Z.md", { type: "projekt" }, ""),
    ], E);
    expect(a.pendenzen.map((p) => p.quelle.name)).toEqual(["X"]);
    expect(a.ziele.map((z) => z.name)).toEqual(["X"]);
  });
  it("sortiert nach Frist, Prio, Pfad", () => {
    const a = sammeln([
      n("02 Projekte/A/00 Übersicht.md", { type: "projekt" }, "- [ ] a\n- [ ] b 📅 2026-11-20\n- [ ] c ⏫ 📅 2026-11-20"),
    ], E);
    expect(a.pendenzen.map((p) => p.text.charAt(0))).toEqual(["c", "b", "a"]);
  });
});

describe("gruppieren", () => {
  const p = [P("a", "2026-11-17"), P("b", "2026-11-18"), P("c", "2026-11-22"), P("d", "2026-11-23"), P("e", "2026-12-01", false)];
  it("Mittwoch", () => {
    const g = gruppieren(p, "2026-11-18", "alle");
    expect(g.ueberfaellig.map((x) => x.pfad)).toEqual(["a"]);
    expect(g.heute.map((x) => x.pfad)).toEqual(["b"]);
    expect(g.bald.map((x) => x.pfad)).toEqual(["c", "d"]);
    expect(g.spaeter.map((x) => x.pfad)).toEqual([]);
    expect(g.ohneDatum.map((x) => x.pfad)).toEqual(["e"]);
  });
  it("14-Tage-Grenze: heute + 14 noch dabei, + 15 später; Filter", () => {
    const q = [P("x", "2026-12-06"), P("y", "2026-12-07")];
    expect(gruppieren(q, "2026-11-22", "alle").bald.map((x) => x.pfad)).toEqual(["x"]);
    expect(gruppieren(q, "2026-11-22", "alle").spaeter.map((x) => x.pfad)).toEqual(["y"]);
    expect(gruppieren(p, "2026-11-22", ["Arbeit"]).heute).toEqual([]);
  });
});

describe("Datum", () => {
  it("lokalesDatum", () => {
    expect(heuteLokal(new Date(2026, 10, 22, 0, 30))).toBe("2026-11-22");
  });
  it("schnellwahl", () => {
    expect(schnellwahl("naechsteWoche", "2026-11-18")).toBe("2026-11-23");
    expect(schnellwahl("naechsteWoche", "2026-11-23")).toBe("2026-11-30");
    expect(schnellwahl("morgen", "2026-11-30")).toBe("2026-12-01");
    expect(schnellwahl("in14Tagen", "2026-11-30")).toBe("2026-12-14");
    expect(schnellwahl("in14Tagen", "2026-12-20")).toBe("2027-01-03");
  });
  it("seitTagen, deutsch", () => {
    expect(seitTagen("2026-11-17", "2026-11-18")).toBe(1);
    expect(deutsch("2026-11-22")).toBe("22.11.2026");
  });
});

describe("zeitLokal", () => {
  it("feste Breite, lokale Zeit, ohne Versatz", () => {
    expect(zeitLokal(new Date(2026, 0, 5, 0, 3, 9, 7))).toBe("2026-01-05T00:03:09.007");
    expect(zeitLokal(new Date(2026, 10, 22, 23, 59, 59, 999))).toBe("2026-11-22T23:59:59.999");
  });
});
