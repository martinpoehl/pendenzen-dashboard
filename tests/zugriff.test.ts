import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("obsidian", () => {
  class TAbstractFile { constructor(public path: string) {} }
  class TFile extends TAbstractFile {}
  class TFolder extends TAbstractFile { children: TAbstractFile[] = []; }
  return { TAbstractFile, TFile, TFolder, normalizePath: (p: string) => p.replace(/\/+/g, "/").replace(/^\/|\/$/g, "") };
});

import { TFile, TFolder } from "obsidian";
import { ObsidianZugriff } from "../src/obsidian/zugriff";
import { relevanterPfad } from "../src/obsidian/anzeige";
import { einst } from "./hilfe";

const DATEN_ORDNER = "Ablage/Pendenzen Daten";

// Im Test sind TFile/TFolder die Attrappen oben (Konstruktor mit Pfad).
const Datei = TFile as unknown as new (p: string) => TFile;
const Ordner = TFolder as unknown as new (p: string) => TFolder;
const letzter = (l: string[]) => l[l.length - 1];

/** Vault mit Index (dateien) und Platte (platte); Aufrufe werden mitgeschrieben. */
class FakeVault {
  configDir = ".obsidian";
  index = new Map<string, TFile | TFolder>();
  inhalt = new Map<string, string>();
  platte = new Map<string, string>(); // nur Platte, nicht im Index
  aufrufe: string[] = [];
  private eltern(p: string) {
    const i = p.lastIndexOf("/");
    const e = i < 0 ? null : this.index.get(p.slice(0, i));
    return e instanceof TFolder ? e : null;
  }
  ordnerIndex(p: string) {
    const f = new Ordner(p);
    this.index.set(p, f);
    this.eltern(p)?.children.push(f);
    return f;
  }
  dateiIndex(p: string, t: string) {
    const f = new Datei(p);
    this.index.set(p, f);
    this.inhalt.set(p, t);
    this.eltern(p)?.children.push(f);
    return f;
  }
  getAbstractFileByPath(p: string) { return this.index.get(p) ?? null; }
  async create(p: string, t: string) { this.aufrufe.push(`create ${p}`); return this.dateiIndex(p, t); }
  async createFolder(p: string) { this.aufrufe.push(`createFolder ${p}`); return this.ordnerIndex(p); }
  async modify(f: TFile, t: string) { this.aufrufe.push(`modify ${f.path}`); this.inhalt.set(f.path, t); }
  async read(f: TFile) { return this.inhalt.get(f.path)!; }
  async delete(f: TFile | TFolder, force?: boolean) {
    this.aufrufe.push(`delete ${f.path}${force ? " force" : ""}`);
    for (const k of [...this.index.keys()]) if (k === f.path || k.startsWith(f.path + "/")) this.index.delete(k);
  }
  adapter = {
    exists: async (p: string) => this.platte.has(p) || [...this.platte.keys()].some((k) => k.startsWith(p + "/")),
    read: async (p: string) => { this.aufrufe.push(`adapter.read ${p}`); return this.platte.get(p)!; },
    write: async (p: string, t: string) => { this.aufrufe.push(`adapter.write ${p}`); this.platte.set(p, t); },
    list: async (p: string) => ({ files: [...this.platte.keys()].filter((k) => k.startsWith(p + "/") && !k.slice(p.length + 1).includes("/")), folders: [] as string[] }),
    stat: async (p: string) => (this.platte.has(p) ? { type: "file" } : null),
    remove: async (p: string) => { this.aufrufe.push(`adapter.remove ${p}`); this.platte.delete(p); },
    rmdir: async () => { throw new Error("nicht erwartet"); },
  };
}

const P = `${DATEN_ORDNER}/protokoll`;
let v: FakeVault;
let z: ObsidianZugriff;
beforeEach(() => {
  v = new FakeVault();
  z = new ObsidianZugriff({ vault: v } as never, () => DATEN_ORDNER);
});

describe("Daten über die Vault-API", () => {
  it("neue Datei: Ordner per createFolder, Datei per create; danach modify", async () => {
    v.ordnerIndex("Ablage");
    await z.schreibenDaten(`${P}/2026-11-22-mac.json`, "[]");
    expect(v.aufrufe).toEqual([`createFolder ${DATEN_ORDNER}`, `createFolder ${P}`, `create ${P}/2026-11-22-mac.json`]);
    await z.schreibenDaten(`${P}/2026-11-22-mac.json`, "[1]");
    expect(letzter(v.aufrufe)).toBe(`modify ${P}/2026-11-22-mac.json`);
    expect(await z.lesenDaten(`${P}/2026-11-22-mac.json`)).toBe("[1]");
    expect(await z.lesenDaten(`${P}/fehlt.json`)).toBeNull();
  });
  it("auf der Platte, nicht im Index: Adapter als Rückfall", async () => {
    v.platte.set(`${P}/a.json`, "[2]");
    expect(await z.lesenDaten(`${P}/a.json`)).toBe("[2]");
    await z.schreibenDaten(`${P}/a.json`, "[3]");
    expect(v.aufrufe).toContain(`adapter.write ${P}/a.json`);
    expect(v.aufrufe.some((a) => a.startsWith("create"))).toBe(false);
    expect(await z.listeDaten(P)).toEqual([`${P}/a.json`]);
  });
  it("liste aus Index, ergänzt um Platte", async () => {
    v.ordnerIndex("Ablage");
    v.ordnerIndex(DATEN_ORDNER);
    v.ordnerIndex(P);
    v.dateiIndex(`${P}/x.json`, "[]");
    v.platte.set(`${P}/y.json`, "[]");
    expect((await z.listeDaten(P)).sort()).toEqual([`${P}/x.json`, `${P}/y.json`]);
    expect(await z.listeDaten(`${DATEN_ORDNER}/schnappschuss`)).toEqual([]);
  });
  it("löschen: Datei per delete, Schnappschuss-Tag mit force, anderer Ordner verweigert", async () => {
    v.ordnerIndex("Ablage");
    v.ordnerIndex(DATEN_ORDNER);
    v.ordnerIndex(P);
    v.dateiIndex(`${P}/x.json`, "[]");
    const S = `${DATEN_ORDNER}/schnappschuss`;
    v.ordnerIndex(S);
    v.ordnerIndex(`${S}/2026-10-01`);
    await z.loeschenDaten(`${P}/x.json`);
    await z.loeschenDaten(`${S}/2026-10-01`);
    expect(v.aufrufe).toEqual([`delete ${P}/x.json`, `delete ${S}/2026-10-01 force`]);
    await expect(z.loeschenDaten(P)).rejects.toThrow("nicht löschbar");
    v.platte.set(`${P}/alt.json`, "[]");
    await z.loeschenDaten(`${P}/alt.json`);
    expect(letzter(v.aufrufe)).toBe(`adapter.remove ${P}/alt.json`);
  });
  it("Pfadschutz bleibt", async () => {
    await expect(z.schreibenDaten("02 Projekte/x.json", "")).rejects.toThrow("Ausserhalb");
    await expect(z.lesenDaten(`${DATEN_ORDNER}/../x.json`)).rejects.toThrow("Ausserhalb");
    await expect(z.loeschenDaten(DATEN_ORDNER)).rejects.toThrow("Ausserhalb");
    await expect(z.listeDaten("02 Projekte")).rejects.toThrow("Ausserhalb");
    expect(v.aufrufe).toEqual([]);
  });
  it("Daten-Ereignisse lösen kein Neuladen aus", () => {
    expect(relevanterPfad(`${P}/2026-11-22-mac.json`, einst(), DATEN_ORDNER)).toBe(false);
    expect(relevanterPfad(`${DATEN_ORDNER}/schnappschuss/2026-11-22/02 Projekte∕P∕P.md.json`, einst(), DATEN_ORDNER)).toBe(false);
  });
});
