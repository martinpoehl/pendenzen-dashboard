import { describe, expect, it } from "vitest";
import { einfuegen, entfallen, erledigen, loeschen } from "../src/kern/aendern";
import { abgelaufen, planen, ruecknehmen, ruecknehmenAn, umkehren, zusammenfuehren } from "../src/kern/protokoll";
import type { Eintrag } from "../src/kern/typen";

const H = "2026-11-22";
const voll = (t: Partial<Eintrag>): Eintrag => ({ id: "i", zeit: "2026-11-22T10:00:00", geraet: "mac", pfad: "a.md", aktion: "erledigt", zeile: 0, alt: [], neu: [], vorher: null, neueUeberschrift: null, ...t });
const rt = (r: { ok: boolean; text?: string; eintrag?: any }, text: string) => {
  if (!r.ok) throw new Error("nicht ok");
  const back = ruecknehmen(r.text!, voll(r.eintrag));
  expect(back).toEqual({ ok: true, text });
};

describe("Hin und zurück", () => {
  const texte = ["# T\n\n- [ ] a\n- [ ] b\n", "- [ ] a\r\n- [ ] b\r\n", "- [ ] a\n- [ ] b", "- [ ] a\r\n- [ ] b\r\n- [ ] c", "> - [ ] a\n> - [ ] b\n"];
  for (const t of texte) {
    const lines = t.split(/\r?\n/);
    const idx = lines.findIndex((l) => l.includes("[ ] a"));
    const roh = lines[idx];
    it(`erledigt ${JSON.stringify(t)}`, () => rt(erledigen(t, idx, roh, H), t));
    it(`entfallen ${JSON.stringify(t)}`, () => rt(entfallen(t, idx, roh, H), t));
    it(`geloescht erste ${JSON.stringify(t)}`, () => rt(loeschen(t, idx, roh), t));
    const idxB = lines.findIndex((l) => l.includes("[ ] b"));
    it(`geloescht letzte ${JSON.stringify(t)}`, () => rt(loeschen(t, idxB, lines[idxB]), t));
  }
  const neuTexte = ["# T\n\n## Pendenzen\n\n- [ ] a\n\n## Andere\nx\n", "# T\n\ntext\n", "# T\n\ntext", "# T\r\n\r\ntext\r\n", "# T\r\n\r\ntext", "## Pendenzen\n", "## Pendenzen\n## X\n", "", "## Pendenzen\n\n- [ ] a"];
  for (const t of neuTexte) it(`neu ${JSON.stringify(t)}`, () => rt(einfuegen(t, "neu", "2026-12-01"), t));
});

describe("Rücknahme verweigert", () => {
  it("Zeile von Hand geändert", () => {
    const t = "- [ ] a\n";
    const r = erledigen(t, 0, "- [ ] a", H);
    if (!r.ok) throw 0;
    const geaendert = "- [x] a ✅ 2026-11-22 !\n";
    expect(ruecknehmen(geaendert, voll(r.eintrag))).toEqual({ ok: false });
  });
  it("geloescht: vorher nicht mehr da", () => {
    const r = loeschen("x\n- [ ] a\n", 1, "- [ ] a");
    if (!r.ok) throw 0;
    expect(ruecknehmen("y\n", voll(r.eintrag))).toEqual({ ok: false });
  });
  it("geloescht ohne vorher und Zeile verschoben", () => {
    const r = loeschen("- [ ] a\n# b\n", 0, "- [ ] a");
    if (!r.ok) throw 0;
    expect(ruecknehmen("neu\n# b\n", voll({ ...r.eintrag, zeile: 2 }))).toEqual({ ok: false });
    expect(ruecknehmen("# b\n", voll(r.eintrag))).toEqual({ ok: true, text: "- [ ] a\n# b\n" });
  });
  it("neu: Block verändert", () => {
    const r = einfuegen("# T\n", "x", null);
    if (!r.ok) throw 0;
    expect(ruecknehmen("# T\n\n## Pendenzen\n\n- [ ] x!\n", voll(r.eintrag))).toEqual({ ok: false });
  });
  it("area und zurueck", () => {
    expect(ruecknehmen("a", voll({ aktion: "area" }))).toEqual({ ok: false });
    expect(ruecknehmen("a", voll({ aktion: "zurueck" }))).toEqual({ ok: false });
  });
  it("mehrdeutig ohne passende Zeilennummer", () => {
    const e = voll({ zeile: 9, alt: ["- [ ] a"], neu: ["- [x] a"] });
    expect(ruecknehmen("- [x] a\n- [x] a\n", e)).toEqual({ ok: false });
  });
});

describe("Doppelte und Verschiebung", () => {
  it("ruecknahmeBeiDoppelten", () => {
    const t = "- [ ] a\n- [ ] a\n";
    const r = erledigen(t, 1, "- [ ] a", H);
    if (!r.ok) throw 0;
    const mitZweiten = r.text.replace("- [ ] a\n", "- [x] a ✅ 2026-11-22\n");
    expect(ruecknehmen(mitZweiten, voll(r.eintrag))).toEqual({ ok: true, text: "- [x] a ✅ 2026-11-22\n- [ ] a\n" });
  });
  it("Zeilen verschoben, eindeutig", () => {
    const r = erledigen("- [ ] a\n", 0, "- [ ] a", H);
    if (!r.ok) throw 0;
    expect(ruecknehmen("oben\n" + r.text, voll(r.eintrag))).toEqual({ ok: true, text: "oben\n- [ ] a\n" });
  });
  it("geloescht verschoben, vorher eindeutig", () => {
    const r = loeschen("x\n- [ ] a\n# z\n", 1, "- [ ] a");
    if (!r.ok) throw 0;
    expect(ruecknehmen("oben\nx\n# z\n", voll(r.eintrag))).toEqual({ ok: true, text: "oben\nx\n- [ ] a\n# z\n" });
  });
  it("neu verschoben, Block eindeutig", () => {
    const r = einfuegen("# T\n", "x", null);
    if (!r.ok) throw 0;
    expect(ruecknehmen("oben\n" + r.text, voll(r.eintrag))).toEqual({ ok: true, text: "oben\n# T\n" });
  });
});

describe("Protokoll", () => {
  it("mehrereGeraete", () => {
    const e = (z: string, g: string) => voll({ id: z + g, zeit: `2026-11-22T${z}:00:00`, geraet: g });
    const r = zusammenfuehren([[e("10", "mac")], [e("09", "iphone"), e("11", "iphone")]]);
    expect(r.map((x) => x.zeit.slice(11, 13))).toEqual(["09", "10", "11"]);
  });
  it("planen liefert alles ab ab, neueste zuerst, ohne Auslassen", () => {
    const a = voll({ id: "a", zeit: "2026-11-22T09:00:00" });
    const b = voll({ id: "b", zeit: "2026-11-22T10:00:00", aktion: "zurueck", ruecknahmeVon: ["a"] });
    const c = voll({ id: "c", zeit: "2026-11-22T11:00:00", aktion: "zurueck", ruecknahmeVon: ["b"] });
    expect(planen([c, a, b], "2026-11-22T00:00:00").map((x) => x.id)).toEqual(["c", "b", "a"]);
    expect(planen([a, b, c], "2026-11-22T09:30:00").map((x) => x.id)).toEqual(["c", "b"]);
  });
  describe("planen in Reihenfolge anwenden ergibt den Stand bei ab", () => {
    const S0 = "x\n- [ ] a\n# y\n"; // Überschrift danach: keine Folgezeile
    const zeit = (n: number) => `2026-11-22T${String(n).padStart(2, "0")}:00:00`;
    const anwenden = (text: string, plan: Eintrag[]) => {
      for (const e of plan) {
        const r = ruecknehmen(text, e);
        if (!r.ok) throw new Error("Rücknahme verweigert " + e.id);
        text = r.text;
      }
      return text;
    };
    // Kette: A löscht, jede weitere Aktion nimmt die vorige zurück.
    const kette = (n: number) => {
      const r = loeschen(S0, 1, "- [ ] a");
      if (!r.ok) throw 0;
      let text = r.text;
      const liste = [voll({ id: "E0", zeit: zeit(9), ...r.eintrag })];
      for (let k = 1; k < n; k++) {
        const vor = liste[k - 1];
        // zurueck von E(k-1): Stelle der Änderung jetzt ist Zeile 1, Nachbarn x und y
        const e = umkehren(vor, 1, "x", `E${k}`, zeit(9 + k), "mac", "# y");
        const rr = ruecknehmen(text, vor);
        if (!rr.ok) throw new Error("Aufbau " + k);
        text = rr.text;
        liste.push(e);
      }
      return { liste, text };
    };
    for (const n of [2, 4]) {
      it(`Kette der Länge ${n}`, () => {
        const { liste, text } = kette(n);
        expect(anwenden(text, planen(liste, zeit(8)))).toBe(S0);
      });
    }
    it("Ziel älter als ab, zurueck im Fenster", () => {
      const r = erledigen(S0, 1, "- [ ] a", H);
      if (!r.ok) throw 0;
      const A = voll({ id: "A", zeit: zeit(7), ...r.eintrag });
      const zuruck = ruecknehmen(r.text, A);
      if (!zuruck.ok) throw 0;
      const B = umkehren(A, 1, "x", "B", zeit(9), "mac");
      const plan = planen([A, B], zeit(8));
      expect(plan.map((x) => x.id)).toEqual(["B"]);
      expect(anwenden(zuruck.text, plan)).toBe(r.text);
    });
  });
  it("abgelaufen", () => {
    expect(abgelaufen("2026-10-22", "2026-11-22")).toBe(true);
    expect(abgelaufen("2026-10-23", "2026-11-22")).toBe(false);
  });
});

describe("Zurückstellen zurücknehmen", () => {
  const kette = (r: ReturnType<typeof erledigen>, nachher: string, vorher: string | null) => {
    if (!r.ok) throw 0;
    const orig = voll({ id: "o", ...r.eintrag });
    const u = umkehren(orig, orig.zeile, vorher, "u", "2026-11-22T11:00:00", "mac");
    return { orig, u, nachher };
  };
  it("umkehren baut den Eintrag", () => {
    const o = voll({ id: "o", pfad: "p.md", aktion: "erledigt", zeile: 3, alt: ["a"], neu: ["b"] });
    expect(umkehren(o, 4, "v", "u", "z", "g")).toEqual({ id: "u", zeit: "z", geraet: "g", pfad: "p.md", aktion: "zurueck", zeile: 4, alt: ["b"], neu: ["a"], vorher: "v", neueUeberschrift: null, ruecknahmeVon: ["o"] });
  });
  for (const t of ["- [ ] a\n- [ ] b\n", "- [ ] a\r\n- [ ] b\r\n- [ ] c", "x\n- [ ] a"]) {
    const lines = t.split(/\r?\n/);
    const i = lines.findIndex((l) => l.includes("[ ] a"));
    it(`erledigt, zurück, wieder zurück ${JSON.stringify(t)}`, () => {
      const r = erledigen(t, i, lines[i], H);
      if (!r.ok) throw 0;
      const orig = voll({ id: "o", ...r.eintrag });
      const z1 = ruecknehmen(r.text, orig);
      expect(z1).toEqual({ ok: true, text: t });
      const u = umkehren(orig, i, i > 0 ? lines[i - 1] : null, "u", "z", "mac");
      expect(ruecknehmen((z1 as any).text, u)).toEqual({ ok: true, text: r.text });
    });
    it(`geloescht, zurück, wieder zurück ${JSON.stringify(t)}`, () => {
      const r = loeschen(t, i, lines[i]);
      if (!r.ok) throw 0;
      const orig = voll({ id: "o", ...r.eintrag });
      const z1 = ruecknehmen(r.text, orig) as any;
      expect(z1.text).toBe(t);
      const u = umkehren(orig, i, orig.vorher, "u", "z", "mac");
      expect(ruecknehmen(z1.text, u)).toEqual({ ok: true, text: r.text });
    });
  }
  it("neu, zurück, wieder zurück", () => {
    const t = "# T\n";
    const r = einfuegen(t, "x", null);
    if (!r.ok) throw 0;
    const orig = voll({ id: "o", ...r.eintrag });
    const z1 = ruecknehmen(r.text, orig) as any;
    expect(z1.text).toBe(t);
    const u = umkehren(orig, orig.zeile, orig.vorher, "u", "z", "mac");
    expect(ruecknehmen(z1.text, u)).toEqual({ ok: true, text: r.text });
  });
  it("verweigert bei Handänderung", () => {
    const u = voll({ aktion: "zurueck", zeile: 0, alt: ["a"], neu: ["b"] });
    expect(ruecknehmen("c\n", u)).toEqual({ ok: false });
  });
});

describe("geloescht: Anker vorher und nachher", () => {
  const loe = (t: string, i: number) => {
    const r = loeschen(t, i, t.split("\n")[i]);
    if (!r.ok) throw 0;
    return voll({ id: "o", ...r.eintrag });
  };
  it("einfach und am Dateiende", () => {
    expect(ruecknehmen("x\n# y\n", loe("x\n- [ ] a\n# y\n", 1))).toEqual({ ok: true, text: "x\n- [ ] a\n# y\n" });
    expect(ruecknehmen("x\n", loe("x\n- [ ] a\n", 1))).toEqual({ ok: true, text: "x\n- [ ] a\n" });
  });
  it("vorher leer, Zeilen verschoben: richtige Stelle oder Verweigerung, nie falsch", () => {
    const e = loe("\n- [ ] a\n# z\n", 1); // vorher "", nachher "# z"
    // oben verschoben, Paar ("", "# z") eindeutig
    expect(ruecknehmen("o\n\n# z\n", e)).toEqual({ ok: true, text: "o\n\n- [ ] a\n# z\n" });
    // mehrere leere Zeilen, Paar nur einmal benachbart
    expect(ruecknehmen("\n\nq\n\n# z\n", e)).toEqual({ ok: true, text: "\n\nq\n\n- [ ] a\n# z\n" });
    // Paar zweimal vorhanden und Zeilennummer passt nicht: verweigern
    expect(ruecknehmen("\n# z\n\n# z\n", { ...e, zeile: 9 })).toEqual({ ok: false });
    // Paar nirgends benachbart: verweigern
    expect(ruecknehmen("\nq\n# z\n", e)).toEqual({ ok: false });
  });
  it("Zeilennummer passt, aber nachher stimmt nicht: verweigern bzw. eindeutig finden", () => {
    const e = loe("x\n- [ ] a\n# y\n", 1);
    expect(ruecknehmen("x\nq\n", e)).toEqual({ ok: false });
  });
  it("alter Eintrag ohne nachher: vorher-Regel", () => {
    const e = loe("x\n- [ ] a\n# y\n", 1);
    delete (e as { nachher?: unknown }).nachher;
    expect(ruecknehmen("x\nq\n", e)).toEqual({ ok: true, text: "x\n- [ ] a\nq\n" });
  });
  it("umkehren eines neu trägt Anker; zweimal zurück ist stabil", () => {
    const t = "# T\n\n## Pendenzen\n\n- [ ] a\n\n## X\n";
    const r = einfuegen(t, "n", null);
    if (!r.ok) throw 0;
    const orig = voll({ id: "o", ...r.eintrag });
    const z1 = ruecknehmen(r.text, orig) as { ok: true; text: string };
    const lines = r.text.split("\n");
    const nachher = lines[orig.zeile + orig.neu.length] ?? null;
    const u = umkehren(orig, orig.zeile, orig.vorher, "u", "z", "mac", nachher);
    expect(u.nachher).toBe(nachher);
    expect(ruecknehmen(z1.text, u)).toEqual({ ok: true, text: r.text });
  });
});

describe("ruecknehmenAn liefert die Stelle", () => {
  it("Ersetzen: erste Zeile des alt-Blocks", () => {
    const t = "x\n- [ ] a\ny\n";
    const r = erledigen(t, 1, "- [ ] a", H);
    if (!r.ok) throw 0;
    expect(ruecknehmenAn(r.text, voll({ id: "o", ...r.eintrag }))).toEqual({ ok: true, text: t, zeile: 1 });
  });
  it("Wiedereinfügen: Einfügeposition", () => {
    const r = loeschen("x\n- [ ] a\n# y\n", 1, "- [ ] a");
    if (!r.ok) throw 0;
    expect(ruecknehmenAn("o\nx\n# y\n", voll({ id: "o", ...r.eintrag }))).toEqual({ ok: true, text: "o\nx\n- [ ] a\n# y\n", zeile: 2 });
  });
  it("neu entfernen: Stelle des entfernten Blocks; verweigert ohne zeile", () => {
    const r = einfuegen("# T\n", "n", null);
    if (!r.ok) throw 0;
    const e = voll({ id: "o", ...r.eintrag });
    expect(ruecknehmenAn(r.text, e)).toEqual({ ok: true, text: "# T\n", zeile: e.zeile });
    expect(ruecknehmenAn("anders\n", e)).toEqual({ ok: false });
  });
});
