import { describe, expect, it } from "vitest";
import { ProtokollFehler, Schreiber, type Zugriff } from "../src/obsidian/schreiber";

const DATEN_ORDNER = "Ablage/Pendenzen Daten";
import type { Eintrag, Pendenz, Quelle } from "../src/kern/typen";

class Speicher implements Zugriff {
  notizen = new Map<string, string>();
  fm = new Map<string, Record<string, unknown>>();
  daten = new Map<string, string>();
  schreibvorgaenge = 0;
  fmSchreibvorgaenge = 0;
  langsam = false;
  private async warten() { if (this.langsam) await new Promise((r) => setTimeout(r, 1)); }
  async lesen(p: string) {
    await this.warten();
    const t = this.notizen.get(p);
    if (t === undefined) throw new Error(`fehlt ${p}`);
    return t;
  }
  async aendern(p: string, fn: (t: string) => string) {
    const neu = fn(await this.lesen(p));
    this.schreibvorgaenge++;
    this.notizen.set(p, neu);
  }
  async schreibenDaten(p: string, inhalt: string) { await this.warten(); this.daten.set(p, inhalt); }
  async lesenDaten(p: string) { await this.warten(); return this.daten.get(p) ?? null; }
  async listeDaten(ordner: string) {
    const kinder = new Set<string>();
    for (const k of this.daten.keys()) {
      if (!k.startsWith(ordner + "/")) continue;
      const rest = k.slice(ordner.length + 1);
      kinder.add(ordner + "/" + rest.split("/")[0]);
    }
    return [...kinder];
  }
  async loeschenDaten(p: string) {
    for (const k of [...this.daten.keys()]) if (k === p || k.startsWith(p + "/")) this.daten.delete(k);
  }
  async frontmatter(p: string, fn: (fm: Record<string, unknown>) => void) {
    const fm = { ...(this.fm.get(p) ?? {}) };
    fn(fm);
    this.fmSchreibvorgaenge++;
    this.fm.set(p, fm);
  }
  async frontmatterLesen(p: string) {
    if (!this.notizen.has(p)) return null;
    return { ...(this.fm.get(p) ?? {}) };
  }
  protokoll(): Eintrag[] {
    return [...this.daten.entries()].filter(([k]) => k.includes("/protokoll/")).flatMap(([, v]) => JSON.parse(v));
  }
  schnappschuesse(): string[] {
    return [...this.daten.keys()].filter((k) => k.includes("/schnappschuss/"));
  }
}

const quelle = (pfad: string): Quelle => ({ name: "P", pfad, ordner: "02 Projekte/P", art: "projekt", status: "aktiv", themenbereich: null, prio: null, deadline: null });
const pendenz = (pfad: string, zeile: number, roh: string, hatFolgezeilen = false): Pendenz => ({ pfad, zeile, roh, text: roh.slice(6), hatFolgezeilen, frist: null, eigeneFrist: false, prio: null, quelle: quelle(pfad), bereich: "Arbeit" });

const A = "02 Projekte/P/P.md";
const B = "02 Projekte/Q/Q.md";
let uhr = new Date(2026, 10, 22, 10, 0, 0, 0);
const jetzt = () => new Date(uhr.getTime());
const neu = () => {
  uhr = new Date(2026, 10, 22, 10, 0, 0, 0);
  const z = new Speicher();
  return { z, s: new Schreiber(z, "mac", jetzt, () => DATEN_ORDNER) };
};
const tick = () => { uhr = new Date(uhr.getTime() + 1000); };

describe("aktion", () => {
  it("Erledigen erzeugt Schnappschuss, geänderten Text und einen Protokolleintrag", async () => {
    const { z, s } = neu();
    z.notizen.set(A, "# P\n- [ ] a\n");
    expect(await s.aktion(pendenz(A, 1, "- [ ] a"), "erledigt")).toBe("ok");
    expect(z.notizen.get(A)).toBe("# P\n- [x] a ✅ 2026-11-22\n");
    const snap = `${DATEN_ORDNER}/schnappschuss/2026-11-22/02 Projekte∕P∕P.md.json`;
    expect(z.schnappschuesse()).toEqual([snap]);
    expect(JSON.parse(z.daten.get(snap)!)).toEqual({ pfad: A, text: "# P\n- [ ] a\n" });
    const p = JSON.parse(z.daten.get(`${DATEN_ORDNER}/protokoll/2026-11-22-mac.json`)!);
    expect(p).toHaveLength(1);
    expect(p[0]).toMatchObject({ zeit: "2026-11-22T10:00:00.000", geraet: "mac", pfad: A, aktion: "erledigt", zeile: 1, alt: ["- [ ] a"], neu: ["- [x] a ✅ 2026-11-22"], vorher: "# P" });
    expect(typeof p[0].id).toBe("string");
    expect(p[0].id.length).toBeGreaterThan(8);
  });

  it("zweite Aktion am selben Tag erzeugt keinen zweiten Schnappschuss", async () => {
    const { z, s } = neu();
    z.notizen.set(A, "- [ ] a\n- [ ] b\n");
    await s.aktion(pendenz(A, 0, "- [ ] a"), "erledigt");
    tick();
    expect(await s.aktion(pendenz(A, 1, "- [ ] b"), "entfallen")).toBe("ok");
    expect(z.schnappschuesse()).toHaveLength(1);
    const snap = z.daten.get(z.schnappschuesse()[0])!;
    expect(JSON.parse(snap).text).toBe("- [ ] a\n- [ ] b\n");
    expect(z.notizen.get(A)).toBe("- [x] a ✅ 2026-11-22\n- [-] b ❌ 2026-11-22\n");
    expect(z.protokoll().map((e) => e.aktion)).toEqual(["erledigt", "entfallen"]);
    const ids = z.protokoll().map((e) => e.id);
    expect(new Set(ids).size).toBe(2);
  });

  it("neuer Tag erzeugt neuen Schnappschuss und neue Protokolldatei", async () => {
    const { z, s } = neu();
    z.notizen.set(A, "- [ ] a\n- [ ] b\n");
    await s.aktion(pendenz(A, 0, "- [ ] a"), "erledigt");
    uhr = new Date(2026, 10, 23, 0, 30);
    await s.aktion(pendenz(A, 1, "- [ ] b"), "erledigt");
    expect(z.schnappschuesse().sort()).toHaveLength(2);
    expect(z.daten.has(`${DATEN_ORDNER}/protokoll/2026-11-23-mac.json`)).toBe(true);
  });

  it("zeile-geaendert schreibt weder Datei noch Schnappschuss noch Protokoll", async () => {
    const { z, s } = neu();
    z.notizen.set(A, "- [ ] a geändert\n");
    expect(await s.aktion(pendenz(A, 0, "- [ ] a"), "erledigt")).toBe("zeile-geaendert");
    expect(z.notizen.get(A)).toBe("- [ ] a geändert\n");
    expect(z.schreibvorgaenge).toBe(0);
    expect(z.daten.size).toBe(0);
  });

  it("hat-folgezeilen beim Löschen schreibt nichts, auch wenn die Ansicht veraltet ist", async () => {
    const { z, s } = neu();
    z.notizen.set(A, "- [ ] a\n  - b\n");
    expect(await s.aktion(pendenz(A, 0, "- [ ] a", false), "geloescht")).toBe("hat-folgezeilen");
    expect(z.daten.size).toBe(0);
    expect(z.schreibvorgaenge).toBe(0);
  });

  it("Änderung zwischen Vorprüfung und process: Original bleibt, kein Protokoll", async () => {
    const { z, s } = neu();
    z.notizen.set(A, "- [ ] a\n");
    const orig = z.aendern.bind(z);
    z.aendern = async (p, fn) => {
      z.notizen.set(p, "- [ ] sync\n");
      await orig(p, fn);
    };
    expect(await s.aktion(pendenz(A, 0, "- [ ] a"), "erledigt")).toBe("zeile-geaendert");
    expect(z.notizen.get(A)).toBe("- [ ] sync\n");
    expect(z.protokoll()).toEqual([]);
  });

  it("Löschen protokolliert vorher und nachher", async () => {
    const { z, s } = neu();
    z.notizen.set(A, "x\n- [ ] a\n# y\n");
    await s.aktion(pendenz(A, 1, "- [ ] a"), "geloescht");
    expect(z.notizen.get(A)).toBe("x\n# y\n");
    expect(z.protokoll()[0]).toMatchObject({ aktion: "geloescht", vorher: "x", nachher: "# y", alt: ["- [ ] a"], neu: [] });
  });
});

describe("neu und area", () => {
  it("neu fügt ein und protokolliert", async () => {
    const { z, s } = neu();
    z.notizen.set(A, "# P\n");
    expect(await s.neu(quelle(A), "x", "2026-11-30")).toBe("ok");
    expect(z.notizen.get(A)).toBe("# P\n\n## Pendenzen\n\n- [ ] x 📅 2026-11-30\n");
    expect(z.protokoll()[0]).toMatchObject({ aktion: "neu", pfad: A, neueUeberschrift: "## Pendenzen" });
    expect(z.schnappschuesse()).toHaveLength(1);
  });

  it("areaSetzen schreibt Wikilink und protokolliert alt und neu", async () => {
    const { z, s } = neu();
    z.notizen.set(A, "---\n---\n");
    expect(await s.areaSetzen(A, "Arbeit")).toBe("ok");
    expect(z.fm.get(A)).toEqual({ area: "[[Arbeit]]" });
    expect(z.protokoll()[0]).toMatchObject({ aktion: "area", pfad: A, alt: [""], neu: ["[[Arbeit]]"] });
  });

  it("Zurückstellen eines älteren area-Eintrags mit altem Wert stellt diesen her", async () => {
    const { z, s } = neu();
    z.notizen.set(B, "---\n---\n");
    z.fm.set(B, { area: "[[Neu/Neu|Neu]]", status: "aktiv" });
    const e: Eintrag = { id: "alt", zeit: "2026-11-22T09:00:00.000", geraet: "mac", pfad: B, aktion: "area", zeile: 0, alt: ["[[Alt/Alt|Alt]]"], neu: ["[[Neu/Neu|Neu]]"], vorher: null, neueUeberschrift: null };
    const r = await s.zurueckstellen([e]);
    expect(r.ausgelassen).toEqual([]);
    expect(z.fm.get(B)).toEqual({ area: "[[Alt/Alt|Alt]]", status: "aktiv" });
  });

  it("areaSetzen überschreibt kein inzwischen gesetztes area: schon-gesetzt, kein Protokoll", async () => {
    const { z, s } = neu();
    z.notizen.set(A, "---\n---\n");
    z.fm.set(A, { area: "[[Hand/Hand|Hand]]" });
    expect(await s.areaSetzen(A, "Arbeit")).toBe("schon-gesetzt");
    expect(z.fm.get(A)).toEqual({ area: "[[Hand/Hand|Hand]]" });
    expect(z.protokoll()).toEqual([]);
  });

  it("areaSetzen: area erscheint zwischen Vorprüfung und processFrontMatter", async () => {
    const { z, s } = neu();
    z.notizen.set(A, "---\n---\n");
    const echt = z.frontmatter.bind(z);
    z.frontmatter = async (p, fn) => {
      z.fm.set(p, { area: "[[Sync/Sync|Sync]]" });
      await echt(p, fn);
    };
    expect(await s.areaSetzen(A, "Arbeit")).toBe("schon-gesetzt");
    expect(z.fm.get(A)).toEqual({ area: "[[Sync/Sync|Sync]]" });
    expect(z.protokoll()).toEqual([]);
  });

  it("Zurückstellen von area: alter Wert zurück bzw. Schlüssel weg, ausgelassen bei Handänderung", async () => {
    const { z, s } = neu();
    z.notizen.set(A, "---\n---\n");
    z.notizen.set(B, "---\n---\n");
    z.fm.set(B, { status: "aktiv" });
    await s.areaSetzen(A, "Arbeit");
    tick();
    await s.areaSetzen(B, "Neu");
    tick();
    const [ea, eb] = z.protokoll();
    const r1 = await s.zurueckstellen([ea, eb]);
    expect(r1.ausgelassen).toEqual([]);
    expect(z.fm.get(A)).toEqual({});
    expect(z.fm.get(B)).toEqual({ status: "aktiv" });
    expect(r1.zurueck.map((e) => [e.pfad, e.aktion, e.alt, e.neu, e.ruecknahmeVon])).toEqual([
      [B, "area", ["[[Neu]]"], [""], [eb.id]],
      [A, "area", ["[[Arbeit]]"], [""], [ea.id]],
    ]);
    // Rücknahme der Rücknahme bleibt im Frontmatter, berührt keine Leerzeile im Text
    const vorText = z.notizen.get(A);
    tick();
    const r1b = await s.zurueckstellen(r1.zurueck);
    expect(r1b.ausgelassen).toEqual([]);
    expect(z.fm.get(A)).toEqual({ area: "[[Arbeit]]" });
    expect(z.fm.get(B)).toEqual({ area: "[[Neu]]", status: "aktiv" });
    expect(z.notizen.get(A)).toBe(vorText);
    // Handänderung: aktueller Wert entspricht nicht mehr dem neuen
    tick();
    z.fm.set(A, {});
    await s.areaSetzen(A, "X");
    const ex = z.protokoll().slice(-1)[0];
    z.fm.set(A, { area: "[[Hand/Hand|Hand]]" });
    const r2 = await s.zurueckstellen([ex]);
    expect(r2).toEqual({ zurueck: [], ausgelassen: [ex] });
    expect(z.fm.get(A)).toEqual({ area: "[[Hand/Hand|Hand]]" });
  });
});

describe("zurueckstellen", () => {
  it("über zwei Dateien: zurück und ausgelassen korrekt, neueste zuerst", async () => {
    const { z, s } = neu();
    z.notizen.set(A, "# P\n- [ ] a\n- [ ] b\n");
    z.notizen.set(B, "# Q\n- [ ] c\n");
    await s.aktion(pendenz(A, 1, "- [ ] a"), "erledigt");
    tick();
    await s.aktion(pendenz(B, 1, "- [ ] c"), "erledigt");
    tick();
    await s.aktion(pendenz(A, 2, "- [ ] b"), "geloescht");
    tick();
    const [e1, e2, e3] = z.protokoll();
    // Hand: c in B wurde inzwischen umgeschrieben
    z.notizen.set(B, "# Q\n- [x] c anders\n");
    const r = await s.zurueckstellen([e1, e2, e3]);
    expect(r.ausgelassen.map((e) => e.id)).toEqual([e2.id]);
    expect(r.zurueck.map((e) => e.ruecknahmeVon)).toEqual([[e3.id], [e1.id]]);
    expect(z.notizen.get(A)).toBe("# P\n- [ ] a\n- [ ] b\n");
    expect(z.notizen.get(B)).toBe("# Q\n- [x] c anders\n");
    // Protokoll enthält die zurueck-Einträge mit Ankern
    const zur = z.protokoll().filter((e) => e.aktion === "zurueck");
    expect(zur).toHaveLength(2);
    expect(zur[0]).toMatchObject({ pfad: A, zeile: 2, alt: [], neu: ["- [ ] b"], vorher: "- [x] a ✅ 2026-11-22", nachher: null });
    expect(zur[1]).toMatchObject({ pfad: A, zeile: 1, alt: ["- [x] a ✅ 2026-11-22"], neu: ["- [ ] a"], vorher: "# P", nachher: "- [ ] b" });
  });

  it("zurueck-Einträge lassen sich ihrerseits zurückstellen", async () => {
    const { z, s } = neu();
    const t = "x\n- [ ] a\ny\n";
    z.notizen.set(A, t);
    await s.aktion(pendenz(A, 1, "- [ ] a"), "geloescht");
    tick();
    const nachLoeschen = z.notizen.get(A)!;
    const r1 = await s.zurueckstellen(z.protokoll());
    expect(z.notizen.get(A)).toBe(t);
    tick();
    const r2 = await s.zurueckstellen(r1.zurueck);
    expect(r2.ausgelassen).toEqual([]);
    expect(z.notizen.get(A)).toBe(nachLoeschen);
  });

  it("fehlende Datei wird ausgelassen", async () => {
    const { s } = neu();
    const e: Eintrag = { id: "x", zeit: "2026-11-22T09:00:00.000", geraet: "mac", pfad: "weg.md", aktion: "erledigt", zeile: 0, alt: ["a"], neu: ["b"], vorher: null, neueUeberschrift: null };
    expect(await s.zurueckstellen([e])).toEqual({ zurueck: [], ausgelassen: [e] });
  });
});

describe("Protokolldatei", () => {
  it("ungültiges JSON wird nicht überschrieben, Ausweichdatei -2", async () => {
    const { z, s } = neu();
    const p = `${DATEN_ORDNER}/protokoll/2026-11-22-mac.json`;
    z.daten.set(p, "{kaputt");
    z.notizen.set(A, "- [ ] a\n- [ ] b\n");
    await s.aktion(pendenz(A, 0, "- [ ] a"), "erledigt");
    tick();
    await s.aktion(pendenz(A, 1, "- [ ] b"), "erledigt");
    expect(z.daten.get(p)).toBe("{kaputt");
    expect(JSON.parse(z.daten.get(`${DATEN_ORDNER}/protokoll/2026-11-22-mac-2.json`)!)).toHaveLength(2);
  });

  it("protokollLesen führt alle Gerätedateien zeitlich zusammen", async () => {
    const { z, s } = neu();
    const e = (id: string, zeit: string, geraet: string): Eintrag => ({ id, zeit, geraet, pfad: A, aktion: "erledigt", zeile: 0, alt: [], neu: [], vorher: null, neueUeberschrift: null });
    z.daten.set(`${DATEN_ORDNER}/protokoll/2026-11-22-mac.json`, JSON.stringify([e("1", "2026-11-22T10:00:00.000", "mac"), e("3", "2026-11-22T12:00:00.000", "mac")]));
    z.daten.set(`${DATEN_ORDNER}/protokoll/2026-11-22-iphone.json`, JSON.stringify([e("2", "2026-11-22T11:00:00.000", "iphone")]));
    z.daten.set(`${DATEN_ORDNER}/protokoll/2026-11-21-iphone.json`, "{kaputt");
    expect((await s.protokollLesen()).map((x) => x.id)).toEqual(["1", "2", "3"]);
  });
});

describe("aufraeumen", () => {
  it("löscht 31 Tage alte Daten, behält 30 Tage alte", async () => {
    const { z, s } = neu();
    const D = DATEN_ORDNER;
    z.daten.set(`${D}/protokoll/2026-10-22-mac.json`, "[]");
    z.daten.set(`${D}/protokoll/2026-10-22-iphone-2.json`, "[]");
    z.daten.set(`${D}/protokoll/2026-10-23-mac.json`, "[]");
    z.daten.set(`${D}/schnappschuss/2026-10-22/a.md.json`, "{}");
    z.daten.set(`${D}/schnappschuss/2026-10-22/b.md.json`, "{}");
    z.daten.set(`${D}/schnappschuss/2026-10-23/a.md.json`, "{}");
    z.daten.set(`${D}/schnappschuss/notizen.txt`, "x");
    await s.aufraeumen();
    expect([...z.daten.keys()].sort()).toEqual([
      `${D}/protokoll/2026-10-23-mac.json`,
      `${D}/schnappschuss/2026-10-23/a.md.json`,
      `${D}/schnappschuss/notizen.txt`,
    ]);
  });
});

describe("Nachbesserung Review", () => {
  it("zwei Aktionen ohne Warten dazwischen: zwei Protokolleinträge, Schnappschuss mit Originaltext", async () => {
    const { z, s } = neu();
    z.langsam = true;
    const orig = "- [ ] a\n- [ ] b\n";
    z.notizen.set(A, orig);
    const [r1, r2] = await Promise.all([
      s.aktion(pendenz(A, 0, "- [ ] a"), "erledigt"),
      s.aktion(pendenz(A, 1, "- [ ] b"), "erledigt"),
    ]);
    expect([r1, r2]).toEqual(["ok", "ok"]);
    expect(z.protokoll()).toHaveLength(2);
    expect(z.schnappschuesse()).toHaveLength(1);
    expect(JSON.parse(z.daten.get(z.schnappschuesse()[0])!).text).toBe(orig);
  });

  it("Fehler in einem Aufruf bricht die Kette nicht", async () => {
    const { z, s } = neu();
    z.notizen.set(A, "- [ ] a\n");
    const fehl = s.aktion(pendenz("fehlt.md", 0, "- [ ] a"), "erledigt");
    const gut = s.aktion(pendenz(A, 0, "- [ ] a"), "erledigt");
    await expect(fehl).rejects.toThrow();
    expect(await gut).toBe("ok");
  });

  it("zurueckstellen: Fehler nach erfolgreichem Schreiben der Notiz wird geworfen, nicht ausgelassen", async () => {
    const { z, s } = neu();
    z.notizen.set(A, "- [ ] a\n");
    await s.aktion(pendenz(A, 0, "- [ ] a"), "erledigt");
    tick();
    const [e] = z.protokoll();
    const echt = z.schreibenDaten.bind(z);
    z.schreibenDaten = async (p, inhalt) => {
      if (p.includes("/protokoll/")) throw new Error("Platte voll");
      await echt(p, inhalt);
    };
    await expect(s.zurueckstellen([e])).rejects.toThrow("Platte voll");
    expect(z.notizen.get(A)).toBe("- [ ] a\n"); // Notiz wurde geschrieben, Fehler kommt hoch
  });

  it("verweigerte area-Rücknahme fasst Notiz nicht an und macht keinen Schnappschuss", async () => {
    const { z, s } = neu();
    z.notizen.set(A, "---\n---\n");
    await s.areaSetzen(A, "X");
    const [e] = z.protokoll();
    z.fm.set(A, { area: "[[Hand/Hand|Hand]]" });
    z.daten.clear();
    const vorher = z.fmSchreibvorgaenge;
    expect(await s.zurueckstellen([e])).toEqual({ zurueck: [], ausgelassen: [e] });
    expect(z.fmSchreibvorgaenge).toBe(vorher);
    expect(z.daten.size).toBe(0);
  });

  it("area-Rücknahme bei fehlender Datei: ausgelassen", async () => {
    const { s } = neu();
    const e: Eintrag = { id: "x", zeit: "2026-11-22T09:00:00.000", geraet: "mac", pfad: "weg.md", aktion: "area", zeile: 0, alt: [""], neu: ["[[X/X|X]]"], vorher: null, neueUeberschrift: null };
    expect(await s.zurueckstellen([e])).toEqual({ zurueck: [], ausgelassen: [e] });
  });
});

describe("Rückgängig direkt nach Aktion", () => {
  it("aktionMitEintrag liefert genau den protokollierten Eintrag, zurueckstellen damit stellt die Zeile her", async () => {
    const { z, s } = neu();
    z.notizen.set(A, "# P\n- [ ] a\n- [ ] a\n");
    const r = await s.aktionMitEintrag(pendenz(A, 2, "- [ ] a"), "entfallen");
    expect(r.status).toBe("ok");
    expect(r.eintrag).toEqual(z.protokoll()[0]);
    expect(z.notizen.get(A)).toBe("# P\n- [ ] a\n- [-] a ❌ 2026-11-22\n");
    tick();
    const u = await s.zurueckstellen([r.eintrag!]);
    expect(u.zurueck).toHaveLength(1);
    expect(u.ausgelassen).toEqual([]);
    expect(z.notizen.get(A)).toBe("# P\n- [ ] a\n- [ ] a\n");
  });

  it("bei zeile-geaendert kein Eintrag", async () => {
    const { z, s } = neu();
    z.notizen.set(A, "- [ ] b\n");
    expect(await s.aktionMitEintrag(pendenz(A, 0, "- [ ] a"), "erledigt")).toEqual({ status: "zeile-geaendert", eintrag: null });
  });
});

describe("Protokoll schlägt nach dem Schreiben fehl", () => {
  const protokollKaputt = (z: Speicher) => {
    const echt = z.schreibenDaten.bind(z);
    z.schreibenDaten = async (p, inhalt) => {
      if (p.includes("/protokoll/")) throw new Error("Platte voll");
      await echt(p, inhalt);
    };
  };
  it("aktion: Notiz geändert, ProtokollFehler", async () => {
    const { z, s } = neu();
    z.notizen.set(A, "- [ ] a\n");
    protokollKaputt(z);
    const r = s.aktion(pendenz(A, 0, "- [ ] a"), "erledigt");
    await expect(r).rejects.toBeInstanceOf(ProtokollFehler);
    expect(z.notizen.get(A)).toBe("- [x] a ✅ 2026-11-22\n");
  });
  it("neu: Notiz geändert, ProtokollFehler (kein zweites Einfügen nötig)", async () => {
    const { z, s } = neu();
    z.notizen.set(A, "# P\n");
    protokollKaputt(z);
    await expect(s.neu(quelle(A), "x", null)).rejects.toBeInstanceOf(ProtokollFehler);
    expect(z.notizen.get(A)).toBe("# P\n\n## Pendenzen\n\n- [ ] x\n");
  });
  it("Fehler vor dem Schreiben ist kein ProtokollFehler", async () => {
    const { z, s } = neu();
    z.notizen.set(A, "- [ ] a\n");
    z.aendern = async () => { throw new Error("gesperrt"); };
    const r = s.aktion(pendenz(A, 0, "- [ ] a"), "erledigt");
    await expect(r).rejects.toThrow("gesperrt");
    await expect(r).rejects.not.toBeInstanceOf(ProtokollFehler);
  });
});
