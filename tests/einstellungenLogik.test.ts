import { describe, expect, it } from "vitest";
import {
  bereichHinzufuegen, filterUmbenennen, standardEinstellungen as standard, bereichLoeschen, bereichUmbenennen, farbeSetzen, projekteOhneArea, speichernMoeglich,
  themenbereicheAus, zieleFiltern, zielInfo, zuletztAktualisieren, zuletztZiele, zuordnungSetzen, zuordnungWert,
} from "../src/obsidian/einstellungenLogik";
import type { Quelle } from "../src/kern/typen";
import { einstellungenAusDaten } from "../src/obsidian/einstellungenLogik";
import { spracheSetzen } from "../src/i18n";

const q = (name: string, art: Quelle["art"] = "projekt", themenbereich: string | null = null): Quelle => ({
  name, pfad: `02 Projekte/${name}/00 Übersicht.md`, ordner: `02 Projekte/${name}`, art, status: "aktiv", themenbereich, prio: null, deadline: null,
});

describe("Standardwerte", () => {
  it("zwei Bereiche, Standard Privat, leere Zuordnung, Standardordner", () => {
    const e = standard();
    expect(e.bereiche).toEqual([
      { name: "Privat", farbe: "green" },
      { name: "Arbeit", farbe: "blue" },
    ]);
    expect(e.standardBereich).toBe("Privat");
    expect(e.zuordnung).toEqual({});
    expect(e.zuletztZiele).toEqual([]);
    expect([e.inboxOrdner, e.projekteOrdner, e.bereicheOrdner, e.datenOrdner]).toEqual(["Inbox", "Projects", "Areas", ""]);
  });
  it("Englisch: Bereichsnamen übersetzt", () => {
    spracheSetzen("en");
    try {
      expect(standard().bereiche.map((b) => b.name)).toEqual(["Personal", "Work"]);
      expect(standard().standardBereich).toBe("Personal");
    } finally {
      spracheSetzen("de");
    }
  });
  it("gespeicherte Daten: Ordner bleiben, ungültige Werte fallen auf Standard", () => {
    const e = einstellungenAusDaten({ projekteOrdner: "02 Projekte", inboxOrdner: 5 as never, standardBereich: "Weg" });
    expect(e.projekteOrdner).toBe("02 Projekte");
    expect(e.inboxOrdner).toBe("Inbox");
    expect(e.standardBereich).toBe("Privat");
    expect(einstellungenAusDaten({ zuordnung: {} }).zuordnung).toEqual({});
  });
  it("jeder Aufruf liefert eine eigene Kopie", () => {
    standard().zuordnung.X = "Arbeit";
    expect(standard().zuordnung.X).toBeUndefined();
  });
});

describe("Bereiche", () => {
  it("Umbenennen übernimmt Zuordnung und Standard", () => {
    const e = { ...standard(), zuordnung: { Arbeit: "Arbeit", Haus: "Privat" } };
    const r = bereichUmbenennen(e, "Privat", " Zuhause ");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.e.bereiche.map((b) => b.name)).toEqual(["Zuhause", "Arbeit"]);
    expect(r.e.zuordnung).toEqual({ Arbeit: "Arbeit", Haus: "Zuhause" });
    expect(r.e.standardBereich).toBe("Zuhause");
    expect(e.bereiche[0].name).toBe("Privat"); // Eingabe unverändert
  });
  it("Umbenennen lehnt leer und doppelt ab", () => {
    expect(bereichUmbenennen(standard(), "Privat", "  ").ok).toBe(false);
    expect(bereichUmbenennen(standard(), "Privat", "Arbeit").ok).toBe(false);
    expect(bereichUmbenennen(standard(), "Privat", "Privat").ok).toBe(true);
  });
  it("Löschen entfernt Zuordnungen und wählt neuen Standard", () => {
    const e = { ...standard(), zuordnung: { Haus: "Privat", Arbeit: "Arbeit" } };
    const r = bereichLoeschen(e, "Privat");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.e.bereiche.map((b) => b.name)).toEqual(["Arbeit"]);
    expect(r.e.zuordnung).toEqual({ Arbeit: "Arbeit" });
    expect(r.e.standardBereich).toBe("Arbeit");
  });
  it("Der letzte Bereich bleibt", () => {
    const e = { ...standard(), bereiche: [{ name: "Privat", farbe: "green" }] };
    expect(bereichLoeschen(e, "Privat").ok).toBe(false);
  });
  it("Hinzufügen mit freiem Namen und neuer Farbe", () => {
    const a = bereichHinzufuegen(standard());
    const b = bereichHinzufuegen(a);
    expect(b.bereiche.slice(2)).toEqual([{ name: "Neuer Bereich", farbe: "purple" }, { name: "Neuer Bereich 2", farbe: "red" }]);
  });
  it("Farbe und Zuordnung setzen", () => {
    expect(farbeSetzen(standard(), "Arbeit", "cyan").bereiche[1].farbe).toBe("cyan");
    const z = zuordnungSetzen({ ...standard(), zuordnung: {} }, "Arbeit", "Arbeit");
    expect(zuordnungWert(z, "Arbeit")).toBe("Arbeit");
    expect(zuordnungSetzen(z, "Arbeit", null).zuordnung).toEqual({});
    expect(zuordnungSetzen(z, "Arbeit", "Gibtsnicht").zuordnung).toEqual({});
    expect(zuordnungWert({ ...standard(), zuordnung: { X: "Alt" } }, "X")).toBe("");
  });
});

describe("Themenbereiche und Projekte", () => {
  it("Notizen direkt im Bereichsordner und Ordner der ersten Ebene", () => {
    expect(themenbereicheAus([
      "03 Bereiche/Haus/Haus.md", "03 Bereiche/Haus/Garten.md", "03 Bereiche/Arbeit/Arbeit.md",
      "03 Bereiche/Leer/Notiz.md", "03 Bereiche/A/B/B.md", "03 Bereiche/Lose.md", "03 Bereiche/bild.png", "02 Projekte/X/X.md",
    ], "03 Bereiche")).toEqual(["A", "Arbeit", "Haus", "Leer", "Lose"]);
    expect(themenbereicheAus(["Areas/Health.md"], "")).toEqual([]);
  });
  it("Projekte ohne area, sortiert", () => {
    expect(projekteOhneArea([q("Zeta"), q("alpha"), q("Mit", "projekt", "Haus"), q("Haus", "bereich")]).map((x) => x.name)).toEqual(["alpha", "Zeta"]);
  });
});

describe("Ziele", () => {
  const ziele = [q("Webshop"), q("Garage"), q("Haus", "bereich", "Haus")];
  it("Zuletzt nur vorhandene, in Reihenfolge, höchstens fünf", () => {
    const z = zuletztZiele(ziele, ["weg.md", ziele[2].pfad, ziele[0].pfad]);
    expect(z.map((x) => x.name)).toEqual(["Haus", "Webshop"]);
    const viele = Array.from({ length: 7 }, (_, i) => q(`P${i}`));
    expect(zuletztZiele(viele, viele.map((x) => x.pfad))).toHaveLength(5);
  });
  it("Suche ohne Gross/Klein, sortiert", () => {
    expect(zieleFiltern(ziele, "").map((x) => x.name)).toEqual(["Garage", "Haus", "Webshop"]);
    expect(zieleFiltern(ziele, "SHO").map((x) => x.name)).toEqual(["Webshop"]);
    expect(zieleFiltern(ziele, "xyz")).toEqual([]);
  });
  it("Zuletzt aktualisieren: nach vorne, ohne Doppel, höchstens fünf", () => {
    expect(zuletztAktualisieren(["a", "b", "c"], "b")).toEqual(["b", "a", "c"]);
    expect(zuletztAktualisieren(["a", "b", "c", "d", "e"], "f")).toEqual(["f", "a", "b", "c", "d"]);
  });
  it("Info und Speichern", () => {
    const e = { ...standard(), zuordnung: { Haus: "Arbeit" } };
    expect(zielInfo(ziele[2], e)).toBe("Themenbereich · Arbeit");
    expect(zielInfo(ziele[0], e)).toBe("Projekt · Privat");
    expect(speichernMoeglich(" ", ziele[0])).toBe(false);
    expect(speichernMoeglich("x", null)).toBe(false);
    expect(speichernMoeglich("x", ziele[0])).toBe(true);
  });
});

describe("Filter nach Umbenennen", () => {
  it("alt wird neu, ohne Doppel, anderes bleibt", () => {
    expect(filterUmbenennen(["Privat", "Arbeit"], "Privat", "Zuhause")).toEqual(["Zuhause", "Arbeit"]);
    expect(filterUmbenennen(["Privat", "Zuhause"], "Privat", "Zuhause")).toEqual(["Zuhause"]);
    expect(filterUmbenennen(null, "Privat", "Zuhause")).toBe(null);
    expect(filterUmbenennen(["Arbeit"], "Privat", "Zuhause")).toEqual(["Arbeit"]);
  });
});

describe("Einstellungen laden", () => {
  it("ohne gespeicherte Daten: Standard", async () => {
    const { einstellungenAusDaten } = await import("../src/obsidian/einstellungenLogik");
    expect(einstellungenAusDaten(null)).toEqual(standard());
  });
  it("leere Zuordnung gilt als nicht eingerichtet und wird zur Startzuordnung", async () => {
    const { einstellungenAusDaten } = await import("../src/obsidian/einstellungenLogik");
    const e = einstellungenAusDaten({ standardBereich: "Arbeit", zuordnung: {} });
    expect(e.zuordnung).toEqual(standard().zuordnung);
    expect(e.standardBereich).toBe("Arbeit");
  });
  it("eingerichtete Zuordnung bleibt unverändert", async () => {
    const { einstellungenAusDaten } = await import("../src/obsidian/einstellungenLogik");
    expect(einstellungenAusDaten({ zuordnung: { Finanzen: "Privat" } }).zuordnung).toEqual({ Finanzen: "Privat" });
  });
});
