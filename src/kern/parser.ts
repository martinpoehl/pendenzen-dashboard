// Parser: Frontmatter-Grenze, offene Tasks, Fristen, Prio.
import type { Datum, Prio, TaskZeile } from "./typen";

const FRIST_TEXT =
  /(?<!\d\.\d{4})(?<!\d\.\d{4}\s)(?:bis|vor dem|vor|spätestens|frist|fällig|deadline)\s*(?:zum\s*|am\s*)?(\d{1,2})\.(\d{1,2})\.(\d{4})/iu;
// Emoji-Felder wie in Dataview; jede Regex nur erster Treffer.
const EMOJI_FELDER: [string, RegExp][] = [
  ["created", /➕\s*(\d{4}-\d{2}-\d{2})/u],
  ["start", /\u{1F6EB}\s*(\d{4}-\d{2}-\d{2})/u],
  ["scheduled", /[⏳⌛]\s*(\d{4}-\d{2}-\d{2})/u],
  ["due", /(?:\u{1F4C5}|\u{1F4C6}|\u{1F5D3}️?)\s*(\d{4}-\d{2}-\d{2})/u],
  ["completion", /✅\s*(\d{4}-\d{2}-\d{2})/u],
];
const KLAMMERN: [string, string][] = [["[", "]"], ["(", ")"]];
const TASK = /^[ \t]*(?:>[ \t]*)*(?:[-*+]|\d+[.)])[ \t]+\[(.)\][ \t]*(.*)$/u;
const LISTENPUNKT = /^[ \t]*(?:>[ \t]*)*(?:[-*+]|\d+[.)])(?:[ \t]|$)/u;
const UEBERSCHRIFT = /^[ \t]*(?:>[ \t]*)*#{1,6}[ \t]/u;
const FENCE = /^[ \t]*(?:>[ \t]*)*(`{3,}|~{3,})(.*)$/u;
const ISO = /^\d{4}-\d{2}-\d{2}/;

function zeilen(text: string): string[] {
  return text.split("\n").map((z) => (z.endsWith("\r") ? z.slice(0, -1) : z));
}

/** Index der ersten Zeile nach dem Frontmatter; 0 ohne (vollständiges) Frontmatter. */
export function bodyStart(text: string): number {
  const z = zeilen(text);
  if (z.length === 0 || z[0] !== "---") return 0;
  for (let i = 1; i < z.length; i++) {
    if (/^---[ \t]*$/.test(z[i])) return i + 1;
  }
  return 0;
}

/** Wie _zeilen_ausser_code: null für Zeilen in/an Codeblöcken. */
function ausserCode(z: string[], ab: number): (string | null)[] {
  const aus: (string | null)[] = [];
  let offen: { c: string; n: number } | null = null;
  for (let i = ab; i < z.length; i++) {
    const m = FENCE.exec(z[i]);
    if (offen === null) {
      if (m && !(m[1][0] === "`" && m[2].includes("`"))) {
        offen = { c: m[1][0], n: m[1].length };
        aus.push(null);
        continue;
      }
      aus.push(z[i]);
    } else {
      if (m && m[1][0] === offen.c && m[1].length >= offen.n && m[2].trim() === "") offen = null;
      aus.push(null);
    }
  }
  return aus;
}

function zitattiefe(z: string): number {
  const m = /^[ \t]*((?:>[ \t]*)*)/.exec(z);
  return (m![1].match(/>/g) ?? []).length;
}

function einzug(z: string): number {
  const rest = z.replace(/^[ \t]*(?:>[ \t]*)*/, "");
  const pre = z.slice(0, z.length - rest.length).replace(/>/g, "");
  let n = 0;
  for (const c of pre) n += c === "\t" ? 4 : 1;
  return n;
}

export function offeneTasks(text: string): TaskZeile[] {
  const z = zeilen(text);
  const ab = bodyStart(text);
  const code = ausserCode(z, ab);
  const aus: TaskZeile[] = [];
  let offen: TaskZeile | null = null;
  let tiefe = 0;
  for (let k = 0; k < code.length; k++) {
    const l = code[k];
    if (l === null) {
      offen = null;
      continue;
    }
    const zeile = ab + k;
    const m = TASK.exec(l);
    if (m) {
      offen = null;
      if (!["x", "X", "-"].includes(m[1])) {
        const t: TaskZeile = { zeile, roh: l, text: m[2].trim(), hatFolgezeilen: false };
        aus.push(t);
        offen = t;
        tiefe = zitattiefe(l);
        // nächste nicht leere Zeile stärker eingerückt?
        for (let j = zeile + 1; j < z.length; j++) {
          if (z[j].trim() === "") continue;
          if (einzug(z[j]) > einzug(l)) t.hatFolgezeilen = true;
          break;
        }
      }
      continue;
    }
    if (offen && l.trim() && zitattiefe(l) === tiefe && !LISTENPUNKT.test(l) && !UEBERSCHRIFT.test(l)) {
      const fort = l.replace(/^[ \t]*(?:>[ \t]*)*/, "").trim();
      if (fort) {
        offen.text = `${offen.text} ${fort}`;
        offen.hatFolgezeilen = true;
        continue;
      }
    }
    offen = null;
  }
  return aus;
}

function datum(wert: string): Datum | null {
  const w = wert.trim();
  if (!ISO.test(w)) return null;
  return gueltig(w.slice(0, 10));
}

function gueltig(iso: string): Datum | null {
  const [j, m, t] = iso.split("-").map(Number);
  if (j < 1) return null;
  const d = new Date(Date.UTC(j, m - 1, t));
  d.setUTCFullYear(j);
  if (d.getUTCFullYear() !== j || d.getUTCMonth() !== m - 1 || d.getUTCDate() !== t) return null;
  return iso;
}

function textFrist(text: string): Datum | null {
  const m = FRIST_TEXT.exec(text);
  if (!m) return null;
  const p = (s: string) => s.padStart(2, "0");
  return gueltig(`${m[3]}-${p(m[2])}-${p(m[1])}`);
}

type Feld = [number, string, string, number];

function schliessend(z: string, start: number, auf: string, zu: string): [string, number] | null {
  let tiefe = 0;
  let escaped = false;
  for (let i = start; i < z.length; i++) {
    const c = z[i];
    if (c === "\\") {
      escaped = !escaped;
      continue;
    }
    if (escaped) {
      escaped = false;
      continue;
    }
    if (c === auf) tiefe++;
    else if (c === zu) tiefe--;
    if (tiefe < 0) return [z.slice(start, i).trim(), i + 1];
  }
  return null;
}

function inlineFeld(z: string, start: number, auf: string, zu: string): Feld | null {
  const sep = z.indexOf("::", start + 1);
  if (sep < 0) return null;
  const key = z.slice(start + 1, sep).trim();
  if (/[[\]()]/.test(key)) return null;
  const wert = schliessend(z, sep + 2, auf, zu);
  if (!wert) return null;
  return [start, key.toLowerCase(), wert[0], wert[1]];
}

function felder(z: string): Feld[] {
  const gefunden: Feld[] = [];
  for (const [auf, zu] of KLAMMERN) {
    let i = z.indexOf(auf);
    while (i >= 0) {
      const f = inlineFeld(z, i, auf, zu);
      if (!f) {
        i = z.indexOf(auf, i + 1);
        continue;
      }
      gefunden.push(f);
      i = z.indexOf(auf, f[3]);
    }
  }
  for (const [key, rx] of EMOJI_FELDER) {
    const m = rx.exec(z);
    if (m) gefunden.push([m.index, key, m[1], m.index + m[0].length]);
  }
  gefunden.sort((a, b) => a[0] - b[0]);
  const aus: Feld[] = [];
  for (const f of gefunden) {
    if (aus.length === 0 || aus[aus.length - 1][3] < f[0]) aus.push(f);
  }
  return aus;
}

function due(text: string): Datum | null {
  const fs = felder(text);
  for (const key of ["due", "duetime", "dueday"]) {
    for (const f of fs) if (f[1] === key) return datum(f[2]);
  }
  return null;
}

export function eigeneFrist(text: string): Datum | null {
  return due(text) ?? textFrist(text);
}

export function taskPrio(text: string, projektPrio: Prio | null): Prio | null {
  if (text.includes("⏫") || text.includes("🔺")) return "hoch";
  if (text.includes("🔼")) return "mittel";
  if (text.includes("🔽")) return "tief";
  return projektPrio;
}
