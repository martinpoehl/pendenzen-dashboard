// Zeilen ändern und einfügen: erhält \r\n/\n je Zeile und den Schlusszeilenumbruch.
import { bodyStart, eigeneFrist, offeneTasks } from "./parser";
import { type Doc, lesen, schreiben } from "./zeilen";
import type { Datum, Eintrag } from "./typen";

type Teil = Omit<Eintrag, "id" | "zeit" | "geraet" | "pfad">;
export type Ergebnis =
  | { ok: true; text: string; eintrag: Teil }
  | { ok: false; grund: "zeile-geaendert" | "hat-folgezeilen" | "frist-im-text" | "unveraendert" };

const GEAENDERT: Ergebnis = { ok: false, grund: "zeile-geaendert" };
const OFFENE_TASK = /^([ \t]*(?:>[ \t]*)*(?:[-*+]|\d+[.)])[ \t]+\[)(.)(\][ \t]*.*)$/u;
const FENCE = /^[ \t]*(?:>[ \t]*)*(`{3,}|~{3,})(.*)$/u;

const BLOCK_ID = /([ \t]+\^[A-Za-z0-9-]+)[ \t]*$/u;

function vorher(d: Doc, i: number): string | null {
  return i > 0 ? d.z[i - 1] : null;
}

function markieren(text: string, zeile: number, roh: string, zeichen: string, marke: string): Ergebnis {
  const d = lesen(text);
  if (zeile < 0 || zeile >= d.z.length || d.z[zeile] !== roh) return GEAENDERT;
  const m = OFFENE_TASK.exec(roh);
  if (!m || ["x", "X", "-"].includes(m[2])) return GEAENDERT;
  const b = BLOCK_ID.exec(m[3]); // Block-ID muss am Zeilenende bleiben, sonst brechen Links darauf
  const neu = b ? `${m[1]}${zeichen}${m[3].slice(0, b.index)} ${marke}${b[1]}` : `${m[1]}${zeichen}${m[3]} ${marke}`;
  const v = vorher(d, zeile);
  d.z[zeile] = neu;
  return { ok: true, text: schreiben(d), eintrag: { aktion: zeichen === "x" ? "erledigt" : "entfallen", zeile, alt: [roh], neu: [neu], vorher: v, neueUeberschrift: null } };
}

export function erledigen(text: string, zeile: number, roh: string, heute: Datum): Ergebnis {
  return markieren(text, zeile, roh, "x", `✅ ${heute}`);
}

/** Markiert als entfallen: [-] plus ❌ Datum (wie das Tasks-Plugin). */
export function entfallen(text: string, zeile: number, roh: string, heute: Datum): Ergebnis {
  return markieren(text, zeile, roh, "-", `❌ ${heute}`);
}

/** Löscht nur eine offene Task ausserhalb von Code; Unterpunkte werden am aktuellen Text geprüft. */
export function loeschen(text: string, zeile: number, roh: string): Ergebnis {
  const d = lesen(text);
  if (zeile < 0 || zeile >= d.z.length || d.z[zeile] !== roh) return GEAENDERT;
  const t = offeneTasks(text).find((x) => x.zeile === zeile);
  if (!t || t.roh !== roh) return GEAENDERT;
  if (t.hatFolgezeilen) return { ok: false, grund: "hat-folgezeilen" };
  const v = vorher(d, zeile);
  const nachher = zeile + 1 < d.z.length ? d.z[zeile + 1] : null;
  d.z.splice(zeile, 1);
  d.cr.splice(zeile, 1);
  if (!d.endNl && d.z.length) d.cr[d.z.length - 1] = false; // kein hängendes \r am neuen Dateiende
  return { ok: true, text: schreiben(d), eintrag: { aktion: "geloescht", zeile, alt: [roh], neu: [], vorher: v, nachher, neueUeberschrift: null } };
}

/** Überschriften, unter denen neue Pendenzen landen (erste vorhandene gewinnt, Gross/Klein egal). */
export const ABSCHNITTE = ["Pendenzen", "Nächste Schritte", "Tasks", "Next steps", "To do", "Todo", "To-do"];

/** Findet Abschnitt [heading, ende) der ersten Überschrift (Ebene 2) mit diesem Namen ausserhalb von Codeblöcken. */
function abschnitt(d: Doc, name: string, ab: number): { kopf: number; ende: number } | null {
  let offen: { c: string; n: number } | null = null;
  let kopf = -1;
  for (let i = ab; i < d.z.length; i++) {
    const l = d.z[i];
    const f = FENCE.exec(l);
    if (offen) {
      if (f && f[1][0] === offen.c && f[1].length >= offen.n && f[2].trim() === "") offen = null;
      continue;
    }
    if (f && !(f[1][0] === "`" && f[2].includes("`"))) {
      offen = { c: f[1][0], n: f[1].length };
      continue;
    }
    const h = /^(#{1,6})[ \t]+(.*?)[ \t]*$/.exec(l);
    if (!h) continue;
    if (kopf < 0) {
      if (h[1].length === 2 && h[2].toLowerCase() === name.toLowerCase()) kopf = i;
    } else if (h[1].length <= 2) {
      return { kopf, ende: i };
    }
  }
  return kopf >= 0 ? { kopf, ende: d.z.length } : null;
}

/** Fügt unter dem ersten vorhandenen Abschnitt aus ABSCHNITTE ein, sonst unter neuer Überschrift «## neuerAbschnitt» am Ende. */
export function einfuegen(text: string, pendenzText: string, frist: Datum | null, neuerAbschnitt = "Pendenzen"): Ergebnis {
  const d = lesen(text);
  const crlf = text.includes("\r\n");
  const task = `- [ ] ${pendenzText}${frist ? ` 📅 ${frist}` : ""}`;
  const ab = bodyStart(text);
  let a: { kopf: number; ende: number } | null = null;
  for (const name of ABSCHNITTE) {
    a = abschnitt(d, name, ab);
    if (a) break;
  }
  let neueUeberschrift: string | null = null;
  let start: number;
  let block: string[];
  if (a) {
    let letzte = a.kopf;
    for (let i = a.kopf + 1; i < a.ende; i++) if (d.z[i].trim() !== "") letzte = i;
    start = letzte + 1;
    if (letzte === a.kopf) {
      // leerer Abschnitt: Überschrift, Leerzeile, Task
      block = ["", task];
      if (start < d.z.length && d.z[start].trim() !== "") block.push("");
    } else {
      block = [task];
    }
  } else {
    start = d.z.length;
    neueUeberschrift = `## ${neuerAbschnitt}`;
    block = [neueUeberschrift, "", task];
    if (start && d.z[start - 1].trim() !== "") block.unshift("");
  }
  if (start === d.z.length && !d.endNl && start > 0) d.cr[start - 1] = crlf;
  d.z.splice(start, 0, ...block);
  d.cr.splice(start, 0, ...block.map(() => crlf));
  if (!d.endNl && start + block.length === d.z.length) d.cr[d.z.length - 1] = false; // ohne Schlussumbruch kein hängendes \r
  return { ok: true, text: schreiben(d), eintrag: { aktion: "neu", zeile: start, alt: [], neu: block, vorher: vorher(d, start), neueUeberschrift } };
}

const DUE = /[ \t]*(?:\u{1F4C5}|\u{1F4C6}|\u{1F5D3}\uFE0F?)[ \t]*\d{4}-\d{2}-\d{2}/u;

/** Fälligkeit setzen, ändern (erstes 📅/📆/🗓 ersetzen) oder entfernen (frist null). Hängt sonst ` 📅 Datum` an, vor einer Block-ID. */
export function fristSetzen(text: string, zeile: number, roh: string, frist: Datum | null): Ergebnis {
  const d = lesen(text);
  if (zeile < 0 || zeile >= d.z.length || d.z[zeile] !== roh) return GEAENDERT;
  const m = OFFENE_TASK.exec(roh);
  if (!m || ["x", "X", "-"].includes(m[2])) return GEAENDERT;
  const kopf = `${m[1]}${m[2]}]`;
  const rest = m[3].slice(1);
  let neuRest: string;
  if (DUE.test(rest)) {
    neuRest = frist ? rest.replace(DUE, (t) => t.replace(/\d{4}-\d{2}-\d{2}/, frist)) : rest.replace(DUE, "");
  } else if (frist) {
    const b = BLOCK_ID.exec(rest);
    const vorne = (b ? rest.slice(0, b.index) : rest).replace(/[ \t]+$/, "");
    neuRest = `${vorne} \u{1F4C5} ${frist}${b ? b[1] : ""}`;
  } else {
    return { ok: false, grund: eigeneFrist(rest) ? "frist-im-text" : "unveraendert" };
  }
  const neu = kopf + neuRest;
  if (neu === roh) return { ok: false, grund: "unveraendert" };
  const v = vorher(d, zeile);
  d.z[zeile] = neu;
  return { ok: true, text: schreiben(d), eintrag: { aktion: "frist", zeile, alt: [roh], neu: [neu], vorher: v, neueUeberschrift: null } };
}
