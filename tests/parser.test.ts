import { describe, expect, it } from "vitest";
import { bodyStart, eigeneFrist, offeneTasks, taskPrio } from "../src/kern/parser";

describe("offeneTasks", () => {
  it("findet offene Tasks mit Zeilen, auch nummeriert und im Zitat", () => {
    const t = offeneTasks("- [ ] a\n- [x] b\n- [-] c\n  1. [ ] d\n> - [ ] e");
    expect(t.map((x) => x.text)).toEqual(["a", "d", "e"]);
    expect(t.map((x) => x.zeile)).toEqual([0, 3, 4]);
    expect(t[1].roh).toBe("  1. [ ] d");
  });
  it("ignoriert Codeblöcke, ~~~ schliesst keinen ``` Block", () => {
    expect(offeneTasks("```\n- [ ] a\n```\n- [ ] b").map((x) => x.text)).toEqual(["b"]);
    expect(offeneTasks("```\n~~~\n- [ ] a\n```\n- [ ] b").map((x) => x.text)).toEqual(["b"]);
  });
  it("überspringt Frontmatter, Zeilen zählen ab Dateianfang", () => {
    const t = offeneTasks("---\ntitel: x\n- [ ] x\n---\n- [ ] a");
    expect(t).toHaveLength(1);
    expect(t[0].zeile).toBe(4);
  });
  it("Fortsetzungszeilen und Folgezeilen", () => {
    const a = offeneTasks("- [ ] a\n  weiter");
    expect(a[0].text).toBe("a weiter");
    expect(a[0].hatFolgezeilen).toBe(true);
    const b = offeneTasks("- [ ] a\n  - [ ] b");
    expect(b[0].hatFolgezeilen).toBe(true);
    expect(b[1].hatFolgezeilen).toBe(false);
    expect(offeneTasks("- [ ] a\n\n- [ ] b")[0].hatFolgezeilen).toBe(false);
  });
  it("CRLF: roh ohne \\r", () => {
    const t = offeneTasks("- [ ] a\r\n  weiter\r\n- [ ] b\r\n");
    expect(t.map((x) => x.text)).toEqual(["a weiter", "b"]);
    expect(t[0].roh).toBe("- [ ] a");
  });
});

describe("bodyStart", () => {
  it("liefert erste Zeile nach Frontmatter", () => {
    expect(bodyStart("---\na: 1\n---\nx")).toBe(3);
    expect(bodyStart("x\n---\n")).toBe(0);
    expect(bodyStart("---\na: 1")).toBe(0);
    expect(bodyStart("---\r\na: 1\r\n---\r\nx")).toBe(3);
  });
});

describe("eigeneFrist", () => {
  it("Emoji, Fristtext, Inline-Felder", () => {
    expect(eigeneFrist("x 📅 2026-12-01")).toBe("2026-12-01");
    expect(eigeneFrist("x [due:: 2026-12-02]")).toBe("2026-12-02");
    expect(eigeneFrist("x (due:: 2026-12-03)")).toBe("2026-12-03");
    expect(eigeneFrist("Offerte bis 31.10.2026")).toBe("2026-10-31");
  });
  it("lehnt Historisches und ungültiges ab", () => {
    expect(eigeneFrist("im Meeting vom 14.10.2026")).toBeNull();
    expect(eigeneFrist("01.01.2024 bis 01.12.2024")).toBeNull();
    expect(eigeneFrist("bis 31.02.2026")).toBeNull();
    expect(eigeneFrist("x [due:: 2026-02-31]")).toBeNull();
  });
});

describe("taskPrio", () => {
  it("Emoji vor Projektprio", () => {
    expect(taskPrio("a ⏫", "tief")).toBe("hoch");
    expect(taskPrio("a 🔼", null)).toBe("mittel");
    expect(taskPrio("a 🔽", null)).toBe("tief");
    expect(taskPrio("a", "mittel")).toBe("mittel");
  });
});
