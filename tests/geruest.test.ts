import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("Gerüst", () => {
  const manifest = JSON.parse(readFileSync("manifest.json", "utf8"));
  const pkg = JSON.parse(readFileSync("package.json", "utf8"));
  const versions = JSON.parse(readFileSync("versions.json", "utf8"));
  it("Plugin-ID für den Store", () => {
    expect(manifest.id).toBe("pendenzen-dashboard");
    expect(manifest.id).not.toMatch(/obsidian|plugin$/);
  });
  it("läuft auch mobil", () => expect(manifest.isDesktopOnly).toBe(false));
  it("Versionen stimmen überein", () => {
    expect(pkg.version).toBe(manifest.version);
    expect(versions[manifest.version]).toBe(manifest.minAppVersion);
  });
  it("Beschreibung nach den Store-Regeln", () => {
    expect(manifest.description.length).toBeLessThanOrEqual(250);
    expect(manifest.description).toMatch(/\.$/);
    expect(manifest.description).not.toMatch(/obsidian|this plugin/i);
  });
});
