import { describe, expect, it } from "vitest";
import { deadlineZeilen, fristText, jetztWichtig, zusammenfassung, zusammenfassungTeile } from "../src/obsidian/dringend";
import { gruppieren } from "../src/kern/gruppen";
import { sammeln } from "../src/kern/sammeln";
import type { Einstellungen, Pendenz, Quelle } from "../src/kern/typen";

const HEUTE = "2026-11-22"; // Sonntag

const E: Einstellungen = {
  bereiche: [{ name: "Privat", farbe: "green" }, { name: "Arbeit", farbe: "blue" }],
  standardBereich: "Privat",
  zuordnung: { "IT Support": "Arbeit" },
  zuletztZiele: [],
  inboxOrdner: "01 Inbox", projekteOrdner: "02 Projekte", bereicheOrdner: "03 Bereiche", datenOrdner: "",
};

const quelle = (name: string, deadline: string | null, art: Quelle["art"] = "projekt", themenbereich: string | null = null): Quelle => ({
  name, pfad: `02 Projekte/${name}/00 Übersicht.md`, ordner: `02 Projekte/${name}`, art, status: "aktiv", themenbereich, prio: null, deadline,
});

const q0 = quelle("P", null);
const p = (text: string, frist: string | null, eigeneFrist = true, prio: Pendenz["prio"] = null): Pendenz => ({
  pfad: "p.md", zeile: text.length, roh: `- [ ] ${text}`, text, hatFolgezeilen: false, frist, eigeneFrist, prio, quelle: q0, bereich: "Privat",
});

describe("zusammenfassung", () => {
  it("zählt Überfällig, Heute und Nächste 14 Tage aus den Gruppen", () => {
    const g = gruppieren([p("a", "2026-11-19"), p("b", "2026-11-21"), p("c", HEUTE), p("d", null)], "2026-11-20", "alle");
    // heute 20.11. (Fr): 19.11. überfällig, 20.11. fehlt, 21. und 22. in den nächsten 14 Tagen
    expect(zusammenfassung(g)).toEqual({ ueberfaellig: 1, heute: 0, bald: 2 });
  });
  it("Projekt-Deadline ohne eigene Frist zählt nicht", () => {
    const g = gruppieren([p("a", "2026-11-01", false)], HEUTE, "alle");
    expect(zusammenfassung(g)).toEqual({ ueberfaellig: 0, heute: 0, bald: 0 });
  });
  it("Text ohne Nullteile, mit « · » getrennt", () => {
    expect(zusammenfassungTeile({ ueberfaellig: 3, heute: 1, bald: 5 })).toEqual([
      { art: "ueberfaellig", text: "3 überfällig" },
      { art: "heute", text: "1 heute" },
      { art: "bald", text: "5 in 14 Tagen" },
    ]);
    expect(zusammenfassungTeile({ ueberfaellig: 0, heute: 2, bald: 0 })).toEqual([{ art: "heute", text: "2 heute" }]);
  });
  it("alles null: «Nichts fällig»", () => {
    expect(zusammenfassungTeile({ ueberfaellig: 0, heute: 0, bald: 0 })).toEqual([{ art: "nichts", text: "Nichts fällig" }]);
  });
});

describe("fristText", () => {
  it("vergangen, heute, morgen, in X Tagen", () => {
    expect(fristText(-1)).toBe("seit 1 Tag");
    expect(fristText(-3)).toBe("seit 3 Tagen");
    expect(fristText(0)).toBe("heute");
    expect(fristText(1)).toBe("morgen");
    expect(fristText(4)).toBe("in 4 Tagen");
  });
});

describe("deadlineZeilen", () => {
  it("7-Tage-Grenze: heute+7 dabei, heute+8 nicht; Vergangenes dabei; sortiert", () => {
    const ziele = [
      quelle("Acht", "2026-11-30"),
      quelle("Sieben", "2026-11-29"),
      quelle("Alt", "2026-11-10"),
      quelle("Heute", HEUTE),
      quelle("Ohne", null),
    ];
    const z = deadlineZeilen(ziele, E, "alle", HEUTE);
    expect(z.map((x) => [x.quelle.name, x.tage])).toEqual([["Alt", -12], ["Heute", 0], ["Sieben", 7]]);
  });
  it("Bereichsfilter über bereichVon der Quelle", () => {
    const ziele = [quelle("S", "2026-11-23", "projekt", "IT Support"), quelle("P", "2026-11-24")];
    expect(deadlineZeilen(ziele, E, ["Arbeit"], HEUTE).map((x) => x.quelle.name)).toEqual(["S"]);
    expect(deadlineZeilen(ziele, E, ["Privat"], HEUTE).map((x) => x.quelle.name)).toEqual(["P"]);
    expect(deadlineZeilen(ziele, E, "alle", HEUTE).map((x) => x.quelle.name)).toEqual(["S", "P"]);
  });
  it("Bereich-Quellen fallen weg, auch mit Deadline", () => {
    expect(deadlineZeilen([quelle("B", HEUTE, "bereich")], E, "alle", HEUTE)).toEqual([]);
  });
  it("nicht laufende Projekte sind gar nicht in ziele", () => {
    const n = (name: string, status: string) => ({
      pfad: `02 Projekte/${name}/00 Übersicht.md`, meta: { type: "projekt", status, deadline: HEUTE }, text: "",
    });
    const stand = sammeln([n("Aktiv", "aktiv"), n("Fertig", "abgeschlossen"), n("Idee", "idee"), n("Weg", "entfallen")], E);
    expect(deadlineZeilen(stand.ziele, E, "alle", HEUTE).map((x) => x.quelle.name)).toEqual(["Aktiv"]);
  });
});

describe("jetztWichtig", () => {
  it("Überfällige (älteste zuerst), dann Heute; hoch ohne Datum nicht", () => {
    const g = gruppieren([p("heute", HEUTE), p("neu", "2026-11-21"), p("alt", "2026-11-01"), p("hoch", null, true, "hoch"), p("woche", "2026-11-22")], HEUTE, "alle");
    expect(jetztWichtig(g).map((x) => [x.p.text, x.art])).toEqual([
      ["alt", "ueberfaellig"], ["neu", "ueberfaellig"], ["heute", "heute"], ["woche", "heute"],
    ]);
  });
});
