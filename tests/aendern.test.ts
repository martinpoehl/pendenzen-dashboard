import { describe, expect, it } from "vitest";
import { type Ergebnis, einfuegen, entfallen, erledigen, loeschen } from "../src/kern/aendern";

const H = "2026-11-22";
describe("erledigen/entfallen", () => {
  it("erledigen setzt [x] und Datum", () => {
    const r = erledigen("- [ ] a\n", 0, "- [ ] a", H);
    expect(r.ok && r.text).toBe("- [x] a ✅ 2026-11-22\n");
    if (r.ok) expect(r.eintrag).toEqual({ aktion: "erledigt", zeile: 0, alt: ["- [ ] a"], neu: ["- [x] a ✅ 2026-11-22"], vorher: null, neueUeberschrift: null });
  });
  it("entfallen", () => {
    const r = entfallen("- [ ] a", 0, "- [ ] a", H);
    expect(r.ok && r.text).toBe("- [-] a ❌ 2026-11-22");
    if (r.ok) expect(r.eintrag.aktion).toBe("entfallen");
  });
  it("zeileGeaendert", () => {
    expect(erledigen("- [ ] b", 0, "- [ ] a", H)).toEqual({ ok: false, grund: "zeile-geaendert" });
    expect(erledigen("- [ ] a", 5, "- [ ] a", H)).toEqual({ ok: false, grund: "zeile-geaendert" });
    expect(erledigen("- [x] a", 0, "- [x] a", H)).toEqual({ ok: false, grund: "zeile-geaendert" });
  });
  it("doppelteZeilen", () => {
    const r = erledigen("- [ ] a\n- [ ] a", 1, "- [ ] a", H);
    expect(r.ok && r.text).toBe("- [ ] a\n- [x] a ✅ 2026-11-22");
    if (r.ok) expect(r.eintrag).toMatchObject({ zeile: 1, vorher: "- [ ] a" });
  });
  it("praefixeBleiben", () => {
    const a = erledigen("> [!todo]\n> - [ ] a", 1, "> - [ ] a", H);
    expect(a.ok && a.text).toBe("> [!todo]\n> - [x] a ✅ 2026-11-22");
    const b = erledigen("  3. [ ] a", 0, "  3. [ ] a", H);
    expect(b.ok && b.text).toBe("  3. [x] a ✅ 2026-11-22");
  });
  it("crlfBleibt", () => {
    const r = erledigen("- [ ] a\r\n- [ ] b\r\n", 1, "- [ ] b", H);
    expect(r.ok && r.text).toBe("- [ ] a\r\n- [x] b ✅ 2026-11-22\r\n");
    if (r.ok) expect(r.eintrag.vorher).toBe("- [ ] a");
  });
});
describe("loeschen", () => {
  it("mit Folgezeilen abgelehnt", () => {
    expect(loeschen("- [ ] a\n  - b\n", 0, "- [ ] a")).toEqual({ ok: false, grund: "hat-folgezeilen" });
  });
  it("Unterpunkt nach dem Anzeigen: aus aktuellem Text erkannt, abgelehnt", () => {
    expect(loeschen("# A\n- [ ] eltern\n  - [ ] kind\n", 1, "- [ ] eltern")).toEqual({ ok: false, grund: "hat-folgezeilen" });
  });
  it("Zeile inzwischen in Codeblock: abgelehnt", () => {
    expect(loeschen("# A\n```\n- [ ] a\n```\n", 2, "- [ ] a")).toEqual({ ok: false, grund: "zeile-geaendert" });
  });
  it("entfernt Zeile", () => {
    const r = loeschen("x\n- [ ] a\r\n# y\n", 1, "- [ ] a");
    expect(r.ok && r.text).toBe("x\n# y\n");
    if (r.ok) expect(r.eintrag).toEqual({ aktion: "geloescht", zeile: 1, alt: ["- [ ] a"], neu: [], vorher: "x", nachher: "# y", neueUeberschrift: null });
  });
  it("letzte Zeile ohne Schluss-Umbruch", () => {
    const r = loeschen("x\n- [ ] a", 1, "- [ ] a");
    expect(r.ok && r.text).toBe("x");
  });
  it("Zeile geändert", () => {
    expect(loeschen("- [ ] a", 0, "- [ ] z")).toEqual({ ok: false, grund: "zeile-geaendert" });
  });
});
/** Nimmt eintrag.neu.length Zeilen ab eintrag.zeile aus dem Ergebnis; muss den Originaltext liefern. */
function zurueck(r: Ergebnis): string {
  if (!r.ok) throw new Error("nicht ok");
  const z = r.text.split("\n");
  z.splice(r.eintrag.zeile, r.eintrag.neu.length);
  return z.join("\n");
}
function rund(orig: string, pt = "x", frist: string | null = null) {
  const r = einfuegen(orig, pt, frist);
  expect(zurueck(r)).toBe(orig);
  return r;
}
describe("einfuegen", () => {
  it("vor nächster Überschrift, nach letzter nicht leerer Zeile", () => {
    const o = "## Pendenzen\n- [ ] a\n\n## Verwandte Notizen\nx\n";
    const r = rund(o);
    expect(r.ok && r.text).toBe("## Pendenzen\n- [ ] a\n- [ ] x\n\n## Verwandte Notizen\nx\n");
    if (r.ok) expect(r.eintrag).toEqual({ aktion: "neu", zeile: 2, alt: [], neu: ["- [ ] x"], vorher: "- [ ] a", neueUeberschrift: null });
  });
  it("Nächste Schritte als Fallback, mit Frist", () => {
    const r = rund("# T\n\n## Nächste Schritte\n- [ ] a\n", "x", "2026-11-23");
    expect(r.ok && r.text).toBe("# T\n\n## Nächste Schritte\n- [ ] a\n- [ ] x 📅 2026-11-23\n");
  });
  it("Pendenzen hat Vorrang", () => {
    const r = einfuegen("## Nächste Schritte\n- [ ] a\n## Pendenzen\n- [ ] b", "x", null);
    expect(r.ok && r.text).toBe("## Nächste Schritte\n- [ ] a\n## Pendenzen\n- [ ] b\n- [ ] x");
  });
  it("Überschrift mit mehreren Leerzeichen wird gefunden", () => {
    const r = rund("##  Pendenzen  \n- [ ] a\n");
    expect(r.ok && r.text).toBe("##  Pendenzen  \n- [ ] a\n- [ ] x\n");
  });
  it("neue Überschrift am Ende", () => {
    const r = rund("# T\ntext\n");
    expect(r.ok && r.text).toBe("# T\ntext\n\n## Pendenzen\n\n- [ ] x\n");
    if (r.ok) expect(r.eintrag).toEqual({ aktion: "neu", zeile: 2, alt: [], neu: ["", "## Pendenzen", "", "- [ ] x"], vorher: "text", neueUeberschrift: "## Pendenzen" });
  });
  it("leerer Abschnitt", () => {
    const r = rund("## Pendenzen\n## Ende\n");
    expect(r.ok && r.text).toBe("## Pendenzen\n\n- [ ] x\n\n## Ende\n");
    if (r.ok) expect(r.eintrag).toMatchObject({ zeile: 1, neu: ["", "- [ ] x", ""], vorher: "## Pendenzen" });
  });
  it("leerer Abschnitt am Dateiende", () => {
    const r = rund("## Pendenzen\n");
    expect(r.ok && r.text).toBe("## Pendenzen\n\n- [ ] x\n");
  });
  it("Überschrift im Codeblock zählt nicht", () => {
    const r = rund("```\n## Pendenzen\n```\n");
    expect(r.ok && r.text).toBe("```\n## Pendenzen\n```\n\n## Pendenzen\n\n- [ ] x\n");
  });
  it("Unterüberschrift beendet Abschnitt nicht", () => {
    const r = rund("## Pendenzen\n- [ ] a\n### Sub\n- [ ] b\n# Neu\n");
    expect(r.ok && r.text).toBe("## Pendenzen\n- [ ] a\n### Sub\n- [ ] b\n- [ ] x\n# Neu\n");
  });
  it("CRLF und fehlender Schluss-Umbruch", () => {
    const r = einfuegen("## Pendenzen\r\n- [ ] a", "x", null);
    expect(r.ok && r.text).toBe("## Pendenzen\r\n- [ ] a\r\n- [ ] x");
    const s = einfuegen("# T\r\n", "x", null);
    expect(s.ok && s.text).toBe("# T\r\n\r\n## Pendenzen\r\n\r\n- [ ] x\r\n");
    const o = "# T\r\n";
    expect(zurueck(s).replace(/\r/g, "")).toBe(o.replace(/\r/g, ""));
  });
  it("leere Datei", () => {
    const r = rund("");
    expect(r.ok && r.text).toBe("## Pendenzen\n\n- [ ] x");
    if (r.ok) expect(r.eintrag).toMatchObject({ zeile: 0, vorher: null, neu: ["## Pendenzen", "", "- [ ] x"] });
  });
});
describe("Nachbesserung", () => {
  it("loeschen letzte Zeile CRLF ohne Schlussumbruch", () => {
    const r = loeschen("x\r\n- [ ] a", 1, "- [ ] a");
    expect(r.ok && r.text).toBe("x");
    const q = loeschen("x\r\ny\r\n- [ ] a", 2, "- [ ] a");
    expect(q.ok && q.text).toBe("x\r\ny");
  });
  it("[-]-Zeile und negative Zeile abgelehnt", () => {
    expect(erledigen("- [-] a", 0, "- [-] a", H)).toEqual({ ok: false, grund: "zeile-geaendert" });
    expect(entfallen("- [-] a", 0, "- [-] a", H)).toEqual({ ok: false, grund: "zeile-geaendert" });
    expect(erledigen("- [ ] a", -1, "- [ ] a", H)).toEqual({ ok: false, grund: "zeile-geaendert" });
    expect(loeschen("- [ ] a", -1, "- [ ] a")).toEqual({ ok: false, grund: "zeile-geaendert" });
  });
  it("entfallen: voller Eintrag", () => {
    const r = entfallen("h\n  - [ ] a\n", 1, "  - [ ] a", H);
    expect(r.ok && r.text).toBe("h\n  - [-] a ❌ 2026-11-22\n");
    if (r.ok) expect(r.eintrag).toEqual({ aktion: "entfallen", zeile: 1, alt: ["  - [ ] a"], neu: ["  - [-] a ❌ 2026-11-22"], vorher: "h", neueUeberschrift: null });
  });
});

describe("loeschen nachher", () => {
  it("Zeile nach der gelöschten, null am Dateiende", () => {
    const r = loeschen("x\n- [ ] a\n# y\n", 1, "- [ ] a");
    if (r.ok) expect(r.eintrag).toMatchObject({ vorher: "x", nachher: "# y" });
    else throw 0;
  });
});

describe("fristSetzen", async () => {
  const { fristSetzen } = await import("../src/kern/aendern");
  it("ersetzt bestehendes 📅, hängt sonst an, vor Block-ID", () => {
    const r = fristSetzen("- [ ] a 📅 2026-11-20\n", 0, "- [ ] a 📅 2026-11-20", "2026-12-01");
    expect(r.ok && r.text).toBe("- [ ] a 📅 2026-12-01\n");
    const s = fristSetzen("- [ ] b ^abc\n", 0, "- [ ] b ^abc", "2026-12-01");
    expect(s.ok && s.text).toBe("- [ ] b 📅 2026-12-01 ^abc\n");
    expect(s.ok && s.eintrag.aktion).toBe("frist");
  });
  it("entfernt 📅; Frist nur im Text kann nicht entfernt werden; Zeile geändert", () => {
    const r = fristSetzen("- [ ] a 📅 2026-11-20\n", 0, "- [ ] a 📅 2026-11-20", null);
    expect(r.ok && r.text).toBe("- [ ] a\n");
    expect(fristSetzen("- [ ] a bis 12.12.2026\n", 0, "- [ ] a bis 12.12.2026", null)).toEqual({ ok: false, grund: "frist-im-text" });
    expect(fristSetzen("- [ ] a\n", 0, "- [ ] a", null)).toEqual({ ok: false, grund: "unveraendert" });
    expect(fristSetzen("- [ ] x\n", 0, "- [ ] a", "2026-12-01")).toEqual({ ok: false, grund: "zeile-geaendert" });
  });
  it("neue Pendenz: englische Überschrift wird gefunden bzw. angelegt", async () => {
    const { einfuegen } = await import("../src/kern/aendern");
    const a = einfuegen("# P\n\n## Tasks\n\n- [ ] x\n", "y", null, "Tasks");
    expect(a.ok && a.text).toBe("# P\n\n## Tasks\n\n- [ ] x\n- [ ] y\n");
    const b = einfuegen("# P\n", "y", "2026-12-01", "Tasks");
    expect(b.ok && b.text).toBe("# P\n\n## Tasks\n\n- [ ] y 📅 2026-12-01\n");
  });
});

describe("Block-ID bleibt am Zeilenende", () => {
  it("erledigt und entfällt setzen die Marke davor", () => {
    const e = erledigen("- [ ] a ^abc-1\n", 0, "- [ ] a ^abc-1", "2026-12-31");
    expect(e.ok && e.text).toBe("- [x] a ✅ 2026-12-31 ^abc-1\n");
    const w = entfallen("- [ ] a ^abc-1\n", 0, "- [ ] a ^abc-1", "2026-12-31");
    expect(w.ok && w.text).toBe("- [-] a ❌ 2026-12-31 ^abc-1\n");
  });
  it("Potenz im Text ist keine Block-ID", () => {
    const e = erledigen("- [ ] 10^3 rechnen\n", 0, "- [ ] 10^3 rechnen", "2026-12-31");
    expect(e.ok && e.text).toBe("- [x] 10^3 rechnen ✅ 2026-12-31\n");
  });
});
