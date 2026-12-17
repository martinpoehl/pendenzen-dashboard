// Gemeinsame Zeilenzerlegung: erhält \r je Zeile und den Schlusszeilenumbruch.

export interface Doc { z: string[]; cr: boolean[]; endNl: boolean }

export function lesen(text: string): Doc {
  if (text === "") return { z: [], cr: [], endNl: false };
  const roh = text.split("\n");
  const endNl = roh[roh.length - 1] === "";
  if (endNl) roh.pop();
  const cr = roh.map((l) => l.endsWith("\r"));
  return { z: roh.map((l, i) => (cr[i] ? l.slice(0, -1) : l)), cr, endNl };
}

export function schreiben(d: Doc): string {
  return d.z.map((l, i) => l + (d.cr[i] ? "\r" : "") + (i < d.z.length - 1 || d.endNl ? "\n" : "")).join("");
}
