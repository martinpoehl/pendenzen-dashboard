// Pendenzen aus Inbox, Projekten und Bereichen sammeln. Ordner kommen aus den Einstellungen.
import type { Datum, Einstellungen, NotizEingabe, Pendenz, Prio, Quelle, Stand } from "./typen";
import { eigeneFrist, offeneTasks, taskPrio } from "./parser";
import { vergleiche } from "./gruppen";
import { heuteLokal } from "./datum";

const ERLEDIGT = [
  "abgeschlossen", "archiviert", "entfallen", "erledigt",
  "done", "completed", "complete", "archived", "cancelled", "canceled", "dropped",
];
const IDEE = ["idee", "idea", "someday"];
const PROJEKT_TYP = ["projekt", "project"];

/** Ordnername ohne führende/abschliessende Schrägstriche; "" = nicht gesetzt. */
export function ordnerNorm(o: string | undefined | null): string {
  return (o ?? "").trim().replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
}

/** Pfad liegt im Ordner (oder Unterordner); leerer Ordner enthält nichts. */
export function imOrdner(pfad: string, ordner: string): boolean {
  return ordner !== "" && pfad.startsWith(ordner + "/");
}

export function themenbereichAusArea(area: unknown, bereicheOrdner = ""): string | null {
  if (typeof area !== "string") return null;
  const m = /\[\[([^\]]*)\]\]/.exec(area);
  const inner = (m ? m[1] : area).trim();
  if (!inner) return null;
  const [roh, alias] = inner.split("|");
  // Linkziel zählt, nicht der Alias: Bereichsordner weg, ".md" weg, bei Ordnern das erste Segment
  let ziel = roh.trim().replace(/\.md$/i, "");
  const b = ordnerNorm(bereicheOrdner);
  if (b && ziel.startsWith(b + "/")) ziel = ziel.slice(b.length + 1);
  const teile = ziel.split("/").map((t) => t.trim()).filter(Boolean);
  ziel = teile[0] ?? "";
  const name = ziel || (alias ?? "").trim();
  return name || null;
}

export function bereichVon(q: Quelle, e: Einstellungen): string {
  const t = q.themenbereich;
  const hat = t !== null && Object.prototype.hasOwnProperty.call(e.zuordnung, t);
  return (hat && e.zuordnung[t as string]) || e.standardBereich;
}

function datumAus(w: unknown): Datum | null {
  if (w instanceof Date) {
    if (Number.isNaN(w.getTime())) return null;
    // UTC-Getter: YAML-Parser liefern UTC-Mitternacht
    return heuteLokal(new Date(w.getUTCFullYear(), w.getUTCMonth(), w.getUTCDate()));
  }
  if (typeof w === "string" && /^\d{4}-\d{2}-\d{2}/.test(w.trim())) {
    const iso = w.trim().slice(0, 10);
    const [j, m, t] = iso.split("-").map(Number);
    const d = new Date(Date.UTC(2000, m - 1, t));
    d.setUTCFullYear(j);
    return j >= 1 && d.getUTCFullYear() === j && d.getUTCMonth() === m - 1 && d.getUTCDate() === t ? iso : null;
  }
  return null;
}

function status(meta: Record<string, unknown>, standard: string): string {
  const s = meta.status;
  return String(s !== undefined && s !== null ? s : standard).toLowerCase();
}

function prioAus(meta: Record<string, unknown>): Prio | null {
  const s = String(meta.prioritaet ?? meta.priority ?? "").toLowerCase();
  if (s === "hoch" || s === "high") return "hoch";
  if (s === "mittel" || s === "medium") return "mittel";
  if (s === "tief" || s === "low") return "tief";
  return null;
}

function typVon(meta: Record<string, unknown>): string {
  return String(meta.type ?? "").toLowerCase();
}

function ordnerVon(pfad: string): string {
  const i = pfad.lastIndexOf("/");
  return i < 0 ? "" : pfad.slice(0, i);
}

function dateiname(pfad: string): string {
  return pfad.slice(pfad.lastIndexOf("/") + 1);
}

function ohneMd(name: string): string {
  return name.replace(/\.md$/i, "");
}

function erstesAlias(meta: Record<string, unknown>): string | null {
  const al = meta.aliases;
  const erst = Array.isArray(al) ? al[0] : al;
  return erst ? String(erst) : null;
}

const laeuft = (q: Quelle) => !ERLEDIGT.includes(q.status) && !IDEE.includes(q.status);

function pendenzenAus(n: NotizEingabe, q: Quelle, e: Einstellungen): Pendenz[] {
  const bereich = bereichVon(q, e);
  return offeneTasks(n.text).map((t) => {
    const eigene = eigeneFrist(t.text);
    return {
      pfad: n.pfad, zeile: t.zeile, roh: t.roh, text: t.text, hatFolgezeilen: t.hatFolgezeilen,
      frist: eigene ?? q.deadline, eigeneFrist: eigene !== null, prio: taskPrio(t.text, q.prio),
      quelle: q, bereich,
    };
  });
}

/** Projekte: Notiz direkt im Projektordner, Ordnernotiz (X/X.md) oder Notiz mit type: project/projekt.
 *  Notizen in einem Unterordner ohne solche Notiz gehören zu einem abgeleiteten Projekt (Ordnername). */
function projekte(notizen: NotizEingabe[], wurzel: string, e: Einstellungen): Quelle[] {
  const aus: Quelle[] = [];
  const belegt = new Set<string>();
  for (const n of notizen) {
    if (!imOrdner(n.pfad, wurzel)) continue;
    const ordner = ordnerVon(n.pfad);
    const direkt = ordner === wurzel;
    const ordnerNotiz = !direkt && dateiname(n.pfad) === `${dateiname(ordner)}.md`;
    const typ = typVon(n.meta);
    if (!direkt && !ordnerNotiz && !PROJEKT_TYP.includes(typ)) continue;
    if (!direkt && belegt.has(ordner)) continue; // schon ein Projekt für diesen Ordner
    if (!direkt) belegt.add(ordner);
    aus.push({
      name: erstesAlias(n.meta) ?? (direkt ? ohneMd(dateiname(n.pfad)) : dateiname(ordner)),
      pfad: n.pfad, ordner: direkt ? null : ordner, art: "projekt",
      status: status(n.meta, "ohne Status"), themenbereich: themenbereichAusArea(n.meta.area, e.bereicheOrdner),
      prio: prioAus(n.meta), deadline: datumAus(n.meta.deadline ?? n.meta.due),
    });
  }
  return aus;
}

/** Bereiche: Notiz direkt im Bereichsordner (X.md) oder Ordnernotiz X/X.md direkt darunter. */
function bereiche(notizen: NotizEingabe[], wurzel: string): Quelle[] {
  const aus: Quelle[] = [];
  for (const n of notizen) {
    if (!imOrdner(n.pfad, wurzel)) continue;
    if (PROJEKT_TYP.includes(typVon(n.meta))) continue;
    const teile = n.pfad.slice(wurzel.length + 1).split("/");
    const direkt = teile.length === 1;
    const ordnerNotiz = teile.length === 2 && teile[1] === `${teile[0]}.md`;
    if (!direkt && !ordnerNotiz) continue;
    const name = direkt ? ohneMd(teile[0]) : teile[0];
    aus.push({
      name, pfad: n.pfad, ordner: direkt ? null : `${wurzel}/${teile[0]}`, art: "bereich",
      status: status(n.meta, "aktiv"), themenbereich: name, prio: prioAus(n.meta), deadline: null,
    });
  }
  return aus;
}

/** Abgeleitete Quelle für einen Unterordner ohne eigene Notiz. */
function abgeleitet(ordner: string, art: Quelle["art"]): Quelle {
  const name = dateiname(ordner);
  return {
    name, pfad: ordner, ordner, art, status: "aktiv",
    themenbereich: art === "bereich" ? name : null, prio: null, deadline: null, ohneNotiz: true,
  };
}

export function sammeln(notizen: NotizEingabe[], e: Einstellungen): Stand {
  const inbox = ordnerNorm(e.inboxOrdner);
  const pw = ordnerNorm(e.projekteOrdner);
  const bw = ordnerNorm(e.bereicheOrdner);
  const relevant = notizen.filter((n) => imOrdner(n.pfad, inbox) || imOrdner(n.pfad, pw) || imOrdner(n.pfad, bw));
  const quellen: Quelle[] = [...projekte(relevant, pw, e), ...bereiche(relevant, bw)];
  const einzeln = new Map(quellen.filter((q) => q.ordner === null).map((q) => [q.pfad, q]));
  const abgeleitete = new Map<string, Quelle>();
  const inboxQuelle: Quelle = {
    name: "Inbox", pfad: inbox, ordner: inbox, art: "bereich", status: "inbox",
    themenbereich: null, prio: null, deadline: null, ohneNotiz: true,
  };
  const pendenzen: Pendenz[] = [];
  const brainDump: Pendenz[] = [];
  for (const n of relevant) {
    if (ERLEDIGT.includes(status(n.meta, ""))) continue;
    if (imOrdner(n.pfad, inbox)) {
      brainDump.push(...pendenzenAus(n, inboxQuelle, e));
      continue;
    }
    let best: Quelle | null = einzeln.get(n.pfad) ?? null;
    if (!best) {
      const ordner = ordnerVon(n.pfad);
      for (const q of quellen) {
        if (q.ordner === null) continue;
        if ((ordner === q.ordner || ordner.startsWith(q.ordner + "/")) && (!best || q.ordner.length > (best.ordner as string).length)) best = q;
      }
    }
    if (!best) {
      // Unterordner ohne Hauptnotiz: erste Ebene unter der Wurzel als Quelle
      const wurzel = imOrdner(n.pfad, pw) ? pw : bw;
      const teile = n.pfad.slice(wurzel.length + 1).split("/");
      if (teile.length < 2) continue;
      const ordner = `${wurzel}/${teile[0]}`;
      best = abgeleitete.get(ordner) ?? abgeleitet(ordner, wurzel === pw ? "projekt" : "bereich");
      abgeleitete.set(ordner, best);
    }
    if (laeuft(best)) pendenzen.push(...pendenzenAus(n, best, e));
  }
  pendenzen.sort(vergleiche);
  brainDump.sort(vergleiche);
  return { pendenzen, brainDump, ziele: quellen.filter(laeuft), warnungen: [] };
}
