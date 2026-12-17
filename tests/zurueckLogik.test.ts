import { describe, expect, it } from "vitest";
import { aktionLabel, eintragText, letzteTage, notizName, planAb, planAuswahl, planIds, zeile, zeitpunkt } from "../src/obsidian/zurueckLogik";
import type { Eintrag } from "../src/kern/typen";

const e = (id: string, zeit: string, teil: Partial<Eintrag> = {}): Eintrag => ({
  id, zeit, geraet: "abcdef-123", pfad: "02 Projekte/Garage/Garage.md", aktion: "erledigt", zeile: 3,
  alt: ["- [ ] Offerte [[Personen/Alex|Alex]] 📅 2026-11-20"], neu: ["- [x] Offerte [[Personen/Alex|Alex]] 📅 2026-11-20 ✅ 2026-11-22"],
  vorher: null, neueUeberschrift: null, ...teil,
});

describe("Zeilen", () => {
  it("Labels je Aktion, Rücknahme als Zurückgestellt", () => {
    expect(aktionLabel(e("1", "x"))).toBe("Erledigt");
    expect(aktionLabel(e("1", "x", { aktion: "entfallen" }))).toBe("Entfällt");
    expect(aktionLabel(e("1", "x", { aktion: "geloescht" }))).toBe("Gelöscht");
    expect(aktionLabel(e("1", "x", { aktion: "neu" }))).toBe("Neu");
    expect(aktionLabel(e("1", "x", { aktion: "area" }))).toBe("Themenbereich gesetzt");
    expect(aktionLabel(e("1", "x", { aktion: "frist" }))).toBe("Verschoben");
    expect(aktionLabel(e("1", "x", { aktion: "zurueck" }))).toBe("Zurückgestellt");
    expect(aktionLabel(e("1", "x", { aktion: "area", ruecknahmeVon: ["0"] }))).toBe("Zurückgestellt");
  });
  it("Text: Task-Zeile bereinigt, gelöscht aus alt, neu ohne Überschrift, area als Name", () => {
    expect(eintragText(e("1", "x"))).toBe("Offerte Alex ✅ 2026-11-22");
    expect(eintragText(e("1", "x", { aktion: "geloescht", neu: [] }))).toBe("Offerte Alex");
    expect(eintragText(e("1", "x", { aktion: "neu", alt: [], neu: ["", "## Pendenzen", "", "> - [ ] Anrufen"] }))).toBe("Anrufen");
    expect(eintragText(e("1", "x", { aktion: "area", alt: [""], neu: ["[[Haus/Haus|Haus]]"] }))).toBe("Haus");
  });
  it("Zeitpunkt, Notizname, Gerät kurz", () => {
    expect(zeitpunkt("2026-11-22T09:05:33.120")).toBe("22.11. 09:05");
    expect(notizName("03 Bereiche/Haus/Haus.md")).toBe("Haus");
    expect(notizName("02 Projekte/Garage/Notizen/00 Übersicht.md")).toBe("00 Übersicht");
    expect(notizName("02 Projekte/Garage/Sitzung.md")).toBe("Sitzung");
    expect(notizName("00 Übersicht.md")).toBe("00 Übersicht");
    const z = zeile(e("1", "2026-11-22T09:05:33.120"), "anderes-geraet");
    expect(z).toMatchObject({ zeitpunkt: "22.11. 09:05", geraet: "abcd", aktion: "Erledigt", notiz: "Garage" });
  });
  it("eigenes Gerät heisst «Dieses Gerät»", () => {
    expect(zeile(e("1", "2026-11-22T09:05:33.120"), "abcdef-123").geraet).toBe("Dieses Gerät");
  });
});

describe("Auswahl", () => {
  const alle = [
    e("c", "2026-11-22T10:00:00.000"),
    e("a", "2026-10-01T10:00:00.000"),
    e("b", "2026-11-20T10:00:00.000", { geraet: "zweites" }),
    e("d", "2026-11-22T11:00:00.000"),
  ];
  it("letzte 30 Tage, neueste zuerst", () => {
    expect(letzteTage(alle, new Date(2026, 10, 22, 12)).map((x) => x.id)).toEqual(["d", "c", "b"]);
    expect(letzteTage([e("g", "2026-10-23T00:00:00.000")], new Date(2026, 10, 22, 12)).map((x) => x.id)).toEqual(["g"]);
  });
  it("ab hier: dieser und neuere, neueste zuerst", () => {
    expect(planAb(alle, alle[2]).map((x) => x.id)).toEqual(["d", "c", "b"]);
  });
  it("ab hier bei gleicher Zeit: Plan und Hervorhebung decken sich", () => {
    const gleich = [e("x", "2026-11-22T10:00:00.000"), e("y", "2026-11-22T10:00:00.000"), e("z", "2026-11-22T09:00:00.000")];
    const liste = letzteTage(gleich, new Date(2026, 10, 22, 12));
    expect(liste.map((x) => x.id)).toEqual(["y", "x", "z"]);
    const plan = planAb(gleich, liste[0]); // «y» angetippt, «x» steht darunter, hat aber dieselbe Zeit
    expect(plan.map((x) => x.id)).toEqual(["y", "x"]);
    expect([...planIds(plan)].sort()).toEqual(["x", "y"]);
    expect(liste.filter((x) => planIds(plan).has(x.id)).map((x) => x.id)).toEqual(["y", "x"]);
  });
  it("Auswahl: nur gewählte, neueste zuerst", () => {
    expect(planAuswahl(alle, new Set(["b", "d"])).map((x) => x.id)).toEqual(["d", "b"]);
  });
});
