import { describe, expect, it, vi } from "vitest";

vi.mock("obsidian", () => {
  class Leer {}
  return {
    getLanguage: () => "de", AbstractInputSuggest: Leer, Plugin: Leer, ItemView: Leer, Modal: Leer, PluginSettingTab: Leer, Setting: Leer, Notice: Leer, MarkdownView: Leer,
    TFile: Leer, TFolder: Leer, Platform: {}, setIcon: () => {}, debounce: (f: unknown) => f, normalizePath: (p: string) => p,
  };
});

import PendenzenPlugin from "../src/main";

function plugin(daten: () => unknown) {
  const p = Object.create(PendenzenPlugin.prototype) as PendenzenPlugin & Record<string, unknown>;
  const neuLaden = vi.fn();
  Object.assign(p, { loadData: async () => daten(), ansichtenNeuLaden: neuLaden });
  return { p, neuLaden };
}

describe("Plugin", () => {
  it("übernimmt Einstellungen, die ein anderes Gerät per Sync geändert hat", async () => {
    let d: unknown = { standardBereich: "Privat", zuordnung: { A: "Privat" } };
    const { p, neuLaden } = plugin(() => d);
    await p.einstellungenLaden();
    d = { standardBereich: "Privat", zuordnung: { A: "Arbeit" } };
    await p.onExternalSettingsChange();
    expect(p.einstellungen.zuordnung).toEqual({ A: "Arbeit" });
    expect(neuLaden).toHaveBeenCalledTimes(1);
  });
  it("lädt nach einem Tageswechsel genau einmal neu", () => {
    const { p, neuLaden } = plugin(() => null);
    p.tagPruefen(new Date(2026, 11, 31, 23, 59));
    expect(neuLaden).not.toHaveBeenCalled();
    p.tagPruefen(new Date(2027, 0, 1, 0, 0));
    p.tagPruefen(new Date(2027, 0, 1, 0, 1));
    expect(neuLaden).toHaveBeenCalledTimes(1);
  });
});
