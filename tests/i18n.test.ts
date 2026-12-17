import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { spracheSetzen, t, tn } from "../src/i18n";
import { EN } from "../src/i18n-en";
import { kopfDatum, datumLang, seitText } from "../src/obsidian/anzeige";

function dateien(o: string): string[] {
  return readdirSync(o).flatMap((n) => {
    const p = join(o, n);
    return statSync(p).isDirectory() ? dateien(p) : p.endsWith(".ts") ? [p] : [];
  });
}

/** Indirekt übersetzte Texte (Konstanten, die erst an der Aufrufstelle durch t() gehen). */
const INDIREKT = [
  "Nächste 14 Tage", "Später", "Ohne Datum", "Inbox", "Erledigt", "Entfällt", "Gelöscht", "Neu", "Themenbereich gesetzt", "Zurückgestellt",
  "Verschoben", "Bitte wählen, wozu die Pendenz gehört", "Hat Unterpunkte, in Obsidian öffnen", "Geändert, aber Protokoll fehlgeschlagen",
  "Grün", "Blau", "Violett", "Rot", "Orange", "Gelb", "Türkis", "Pink",
  "Heute", "Morgen", "Nächste Woche", "In 14 Tagen", "Datum…",
];

afterEach(() => spracheSetzen("de"));

describe("Übersetzung", () => {
  it("jeder Text im Code hat eine englische Fassung", () => {
    const schluessel = new Set(INDIREKT);
    for (const f of dateien("src")) {
      const s = readFileSync(f, "utf8");
      for (const m of s.matchAll(/\bt\(\s*"((?:[^"\\]|\\.)*)"/g)) schluessel.add(m[1]);
      for (const m of s.matchAll(/\btn\([^,]+,\s*"((?:[^"\\]|\\.)*)",\s*"((?:[^"\\]|\\.)*)"/g)) {
        schluessel.add(m[1]);
        schluessel.add(m[2]);
      }
    }
    const fehlt = [...schluessel].filter((k) => !(k in EN));
    expect(fehlt).toEqual([]);
  });
  it("Platzhalter stimmen in beiden Sprachen überein", () => {
    const ph = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    for (const [de, en] of Object.entries(EN)) expect(ph(en), de).toEqual(ph(de));
  });
  it("Sprache: de* bleibt Deutsch, sonst Englisch; Platzhalter ersetzt", () => {
    spracheSetzen("de-CH");
    expect(t("Gespeichert in {name}", { name: "X" })).toBe("Gespeichert in X");
    spracheSetzen("fr");
    expect(t("Gespeichert in {name}", { name: "X" })).toBe("Saved to X");
    expect(tn(1, "seit {n} Tag", "seit {n} Tagen")).toBe("1 day overdue");
    expect(seitText(3)).toBe("3 days overdue");
  });
  it("Datum je Sprache", () => {
    expect(kopfDatum("2026-11-22")).toBe("So 22.11.");
    expect(datumLang("2026-11-22")).toBe("22.11.2026");
    spracheSetzen("en");
    expect(kopfDatum("2026-11-22")).toBe("Sun Nov 22");
    expect(datumLang("2026-11-22")).toBe("Nov 22, 2026");
  });
});
