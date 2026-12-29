// Schritte zum Mitverfolgen: aus den Werkzeugen eines Agenten werden Zeilen in einfachen Worten.
// Gespeichert werden nur Tatsachen (Dateien, Befehl, Ergebnis), die Überschrift entsteht beim Anzeigen. Was der Agent
// dazu schreibt, steht als seine Aussage daneben: ob etwas geprüft ist, sagt nur Lenzo selbst (proof.ts).
import { plainRead } from "./codexApprovals";
import { classify } from "./permissions";
import { redact } from "./redact";
import type { LiveRow, Sight } from "./phoneLine";
import { locale, t } from "./i18n";

export interface StepFile { path: string; neu?: boolean; weg?: boolean }
export type StepState = "laeuft" | "ok" | "fehler" | "unterbrochen";
/** Wie es zu einem Schritt kam. Die Kennung verbindet den Eintrag im Verlauf mit dem Schritt. */
export type Verdict = "du" | "sitzung" | "pruefer" | "abgelehnt" | "gesperrt";
export interface StepLink { id: string; how: Verdict }
export interface StepData {
  id: string;
  /** Name wie bei Claude Code */
  tool: string;
  state: StepState;
  files?: StepFile[];
  command?: string;
  /** Adresse, Suchbegriff oder Angaben für eine App */
  target?: string;
  /** Beschreibung des Agenten zu diesem Schritt */
  about?: string;
  /** Geänderte Zeilen (Auszug, jede beginnt mit «+» oder «-») */
  lines?: string;
  /** Ausgabe des Befehls oder Fehlermeldung (Schluss davon) */
  out?: string;
  code?: number;
  /** Etwas davon ist gekürzt */
  cut?: boolean;
}

const MAX_COMMAND = 4000, MAX_TARGET = 600, MAX_OUT = 1500, MAX_LINES = 40, MAX_DIFF = 2400, MAX_FILES = 50;
const EDITS = new Set(["Edit", "Write", "MultiEdit", "NotebookEdit"]);
const READS = new Set(["Read", "Grep", "Glob", "LS", "NotebookRead"]);

/** Pfad im Projekt statt des ganzen Pfads, auch unter Windows */
export function relPath(path: string, dirs: string[]): string {
  const p = path.replace(/\\/g, "/").replace(/^\.\//, "");
  const same = (a: string, b: string) => (/^[a-z]:/i.test(b) ? a.toLowerCase() === b.toLowerCase() : a === b);
  for (const d of dirs) {
    const base = `${d.replace(/\\/g, "/").replace(/\/+$/, "")}/`;
    if (base.length > 1 && same(p.slice(0, base.length), base)) return p.slice(base.length);
  }
  return p;
}

const str = (v: unknown) => (typeof v === "string" ? v : "");
/** Zuerst schwärzen, dann kürzen: sonst bliebe ein halber Schlüssel stehen, den niemand mehr erkennt */
const head = (s: string, max: number) => { const r = redact(s); return r.length > max ? { text: `${r.slice(0, max)}…`, cut: true } : { text: r, cut: false }; };
const tail = (s: string, max: number) => { const r = redact(s.replace(/\u001b\[[0-9;?]*[A-Za-z]/g, "")).trim(); return r.length > max ? { text: `…${r.slice(-max)}`, cut: true } : { text: r, cut: false }; };

/** Zwei Fassungen derselben Stelle: gleicher Anfang und gleiches Ende fallen weg */
function changed(before: string, after: string): string[] {
  // Der Zeilenumbruch am Ende ist keine eigene Zeile
  const of = (s: string) => (s ? s.replace(/\n$/, "").split("\n") : []), a = of(before), b = of(after);
  while (a.length && b.length && a[0] === b[0]) { a.shift(); b.shift(); }
  while (a.length && b.length && a[a.length - 1] === b[b.length - 1]) { a.pop(); b.pop(); }
  return [...a.map((l) => `-${l}`), ...b.map((l) => `+${l}`)];
}

function linesOf(tool: string, i: any): string[] {
  if (Array.isArray(i?.files)) return i.files.flatMap((f: any) => {
    const d = str(f?.diff);
    if (!d) return [];
    const rows = d.replace(/\n$/, "").split("\n");
    if (/^@@/m.test(d)) return rows.filter((l) => /^[+-]/.test(l) && !/^(?:\+\+\+|---) /.test(l));
    return f.neu ? rows.map((l) => `+${l}`) : f.weg ? rows.map((l) => `-${l}`) : [];
  });
  if (Array.isArray(i?.edits)) return i.edits.flatMap((e: any) => changed(str(e?.old_string), str(e?.new_string)));
  if (tool === "Write") return changed("", str(i?.content));
  return changed(str(i?.old_string) || str(i?.old), str(i?.new_string) || str(i?.new) || str(i?.new_source));
}

/** Ein Werkzeug-Aufruf als Schritt. `dirs`: Arbeitskopie und Projekt, damit nur der Pfad darin steht. */
export function stepOf(id: string, tool: string, input: any, dirs: string[], state: StepState = "laeuft"): StepData {
  const s: StepData = { id, tool, state };
  const note = (r: { text: string; cut: boolean }) => { if (r.cut) s.cut = true; return r.text; };
  if (EDITS.has(tool) || tool === "Read" || tool === "NotebookRead") {
    const list: StepFile[] = Array.isArray(input?.files) ? input.files : [{ path: str(input?.file_path) || str(input?.notebook_path) || str(input?.path) }];
    const files = list.filter((f) => f?.path).map((f) => ({ path: redact(relPath(f.path, dirs)) || ".", ...(f.neu ? { neu: true } : {}), ...(f.weg ? { weg: true } : {}) }));
    if (files.length > MAX_FILES) s.cut = true;
    if (files.length) s.files = files.slice(0, MAX_FILES);
    if (EDITS.has(tool)) {
      const all = linesOf(tool, input);
      if (all.length > MAX_LINES) s.cut = true;
      if (all.length) s.lines = note(head(all.slice(0, MAX_LINES).join("\n"), MAX_DIFF));
    }
  } else if (tool === "Bash") {
    s.command = note(head(str(input?.command), MAX_COMMAND));
  } else {
    const raw = str(input?.url) || str(input?.query) || str(input?.pattern) || str(input?.description) || str(input?.name);
    const rest = raw || (input && typeof input === "object" && Object.keys(input).length ? JSON.stringify(input) : "");
    if (rest) s.target = note(head(relPath(rest, dirs), MAX_TARGET));
  }
  if (tool === "Bash" && str(input?.description)) s.about = head(str(input.description), 200).text;
  return s;
}

/** Liest der Befehl nur? Dann zählt er zum Anschauen, und seine Ausgabe (Inhalt von Dateien) wird nicht gespeichert. */
const readsOnly = (s: Pick<StepData, "tool" | "command">) => s.tool === "Bash" && !!s.command && plainRead(s.command, "bash");

/** Ergebnis eines Schritts. Ausgaben nur von Befehlen, sonst nur die Meldung bei einem Fehler. */
export function withResult(s: StepData, ok: boolean, out = "", code?: number): StepData {
  if (s.state !== "laeuft") return s;
  // Claude Code schreibt den Code an den Anfang der Meldung
  const exit = code ?? (ok ? undefined : Number(/^(?:Error: )?Exit code (\d+)/i.exec(out)?.[1] ?? NaN));
  const keep = out && (!ok || (s.tool === "Bash" && !readsOnly(s))) ? tail(out, MAX_OUT) : null;
  return { ...s, state: ok ? "ok" : "fehler", ...(keep?.text ? { out: keep.text } : {}), ...(keep?.cut ? { cut: true } : {}), ...(typeof exit === "number" && !Number.isNaN(exit) ? { code: exit } : {}) };
}

type WithStep = { step?: StepData };
/** Ergebnis in den Verlauf eintragen, nach Kennung: Werkzeuge laufen auch gleichzeitig */
export const finishStep = <T extends WithStep>(items: T[], id: string, ok: boolean, out = "", code?: number): T[] =>
  items.some((x) => x.step?.id === id && x.step.state === "laeuft") ? items.map((x) => (x.step?.id === id ? { ...x, step: withResult(x.step, ok, out, code) } : x)) : items;
/** Gestoppt, abgestürzt oder zu Ende ohne Ergebnis: nichts läuft mehr */
export const closeSteps = <T extends WithStep>(items: T[]): T[] =>
  items.some((x) => x.step?.state === "laeuft") ? items.map((x) => (x.step?.state === "laeuft" ? { ...x, step: { ...x.step, state: "unterbrochen" as const } } : x)) : items;

/** Für die Datei: noch einmal geschwärzt, und nichts ist mehr in Bewegung */
export function packStep(s: StepData): StepData {
  const clean = <K extends "command" | "target" | "about" | "lines" | "out">(k: K) => (s[k] ? { [k]: redact(s[k]!) } : {});
  return { ...s, ...clean("command"), ...clean("target"), ...clean("about"), ...clean("lines"), ...clean("out"), ...(s.state === "laeuft" ? { state: "unterbrochen" as const } : {}) };
}

// ---------- Zeilen ----------
export type StepKind = "lesen" | "aendern" | "befehl" | "web" | "browser" | "liste" | "hilfe" | "app";
export function stepKind(s: StepData): StepKind {
  if (EDITS.has(s.tool)) return "aendern";
  if (READS.has(s.tool) || readsOnly(s)) return "lesen";
  if (s.tool === "Bash" || s.tool === "BashOutput" || s.tool === "KillShell" || s.tool === "Monitor") return "befehl";
  if (s.tool === "WebSearch" || s.tool === "WebFetch") return "web";
  if (/^mcp__lenzo-browser__/.test(s.tool)) return "browser";
  if (/^(?:TodoWrite|Task(?:Create|Update|List|Get))$/.test(s.tool)) return "liste";
  if (s.tool === "Task" || s.tool === "Agent") return "hilfe";
  return "app";
}

export interface RowItem { kind: string; text: string; step?: StepData; link?: StepLink; at?: number }
export interface StepRow { type: "step"; key: number; kind: StepKind; steps: StepData[]; why: string; how?: Verdict | "wartet"; howAt?: number }
/** text: was der Agent dazwischen schrieb, ohne dass ein Schritt folgte. eintrag: alles andere, wie bisher angezeigt. */
export type Row = StepRow | { type: "text" | "eintrag"; key: number };

/** wartet: die Karte dazu ist noch offen */
export type Links = Map<string, { how: Verdict | "wartet"; at?: number }>;
export function linksOf(items: RowItem[], waiting: (string | undefined)[] = []): Links {
  const known = new Set(items.map((x) => x.step?.id).filter(Boolean));
  const out: Links = new Map();
  for (const x of items) if (x.link && known.has(x.link.id)) out.set(x.link.id, { how: x.link.how, at: x.at });
  for (const id of waiting) if (id && known.has(id)) out.set(id, { how: "wartet" });
  return out;
}

/** Ein Block des Verlaufs (chatGroups.ts) als Zeilen. Gleiches hintereinander wird eine Zeile, Befehle und was dich betraf, bleiben einzeln. */
export function rowsOf(items: RowItem[], indices: number[], links: Links): Row[] {
  const rows: Row[] = [];
  let cur: (StepRow & { alone: boolean }) | null = null, said = -1;
  const say = () => { if (said >= 0) rows.push({ type: "text", key: said }); said = -1; };
  for (const i of indices) {
    const it = items[i];
    if (it.link && links.has(it.link.id)) continue;
    if (it.kind === "assistant") { say(); cur = null; if (it.text.trim()) said = i; continue; }
    if (!it.step) { say(); cur = null; rows.push({ type: "eintrag", key: i }); continue; }
    const s = it.step, kind = stepKind(s), link = links.get(s.id);
    const alone = !!link || (s.tool === "Bash" && classify("Bash", { command: s.command }) === "kritisch");
    if (cur && said < 0 && cur.kind === kind && kind !== "befehl" && !cur.alone && !alone) { cur.steps.push(s); continue; }
    cur = { type: "step", key: i, kind, steps: [s], why: said >= 0 ? items[said].text.trim() : "", alone, ...(link ? { how: link.how, howAt: link.at } : {}) };
    said = -1;
    rows.push(cur);
  }
  say();
  return rows;
}

const name = (path: string) => path.split("/").filter(Boolean).pop() ?? path;
const files = (steps: StepData[]) => [...new Map(steps.flatMap((s) => s.files ?? []).map((f) => [f.path, f])).values()];
const count = (n: number, one: string, many: string) => (n === 1 ? one : many);
/** «mcp__github__create_issue» → «github» */
const appOf = (tool: string) => /^mcp__(.+?)__/.exec(tool)?.[1] ?? tool;

/** Was wirklich geändert ist: ein Fehlversuch zählt nicht mit, solange etwas anderes geklappt hat */
const touched = (r: StepRow) => files(rowState(r) === "ok" ? r.steps.filter((s) => s.state === "ok") : r.steps);

/** Zustand der Zeile: ein einzelner Fehlversuch macht nicht die ganze Zeile rot */
export function rowState(r: StepRow): StepState | "abgelehnt" | "gesperrt" | "wartet" {
  if (r.how === "abgelehnt" || r.how === "gesperrt" || r.how === "wartet") return r.how;
  if (r.steps.some((s) => s.state === "laeuft")) return "laeuft";
  if (r.steps.some((s) => s.state === "ok")) return "ok";
  return r.steps.some((s) => s.state === "fehler") ? "fehler" : "unterbrochen";
}

/** Überschrift aus dem, was wirklich passiert ist */
export function rowTitle(r: StepRow): string {
  const state = rowState(r), run = state === "laeuft";
  const done = state === "ok" || run;
  switch (r.kind) {
    case "lesen": return run ? t("Schaut das Projekt an") : done ? t("Projekt angeschaut") : t("Projekt anschauen");
    case "aendern": {
      const list = touched(r), f = list[0];
      const one = list.length === 1 && f;
      if (run) return one ? t("Ändert {file}", { file: name(f.path) }) : t("Ändert Dateien");
      if (!done) return one ? t("{file} ändern", { file: name(f.path) }) : t("Dateien ändern");
      if (one) return f.weg ? t("{file} gelöscht", { file: name(f.path) }) : f.neu ? t("{file} erstellt", { file: name(f.path) }) : t("{file} geändert", { file: name(f.path) });
      return list.length ? t("{n} Dateien geändert", { n: list.length }) : t("Dateien geändert");
    }
    case "befehl": return run ? t("Führt einen Befehl aus") : !done && !(state === "fehler" && r.steps.some((s) => s.code)) ? t("Befehl ausführen") : t("Befehl ausgeführt");
    case "web": return r.steps.some((s) => s.tool === "WebSearch") ? (run ? t("Sucht im Web") : done ? t("Im Web gesucht") : t("Im Web suchen")) : run ? t("Liest eine Webseite") : done ? t("Webseite gelesen") : t("Webseite lesen");
    case "browser": return run ? t("Bedient den Browser") : done ? t("Browser bedient") : t("Browser bedienen");
    case "liste": return t("Aufgabenliste");
    case "hilfe": return run ? t("Ein Hilfs-Agent arbeitet") : t("Hilfs-Agent");
    default: { const app = appOf(r.steps[0].tool); return done && !run ? t("{app} benutzt", { app }) : app; }
  }
}

/** Die letzten Zeilen fürs Handy, mit allem, was dort beim Antippen aufgeht */
export function liveRows(items: RowItem[], indices: number[], links: Links, max = 40): LiveRow[] {
  return rowsOf(items, indices, links).filter((r) => r.type !== "eintrag").slice(-max).map((r) => {
    if (r.type !== "step") return { key: String(r.key), type: "text", title: items[r.key].text.trim().slice(0, 3000), meta: "", state: "ok", why: "", peek: "", lines: "", out: "", command: "", added: 0, removed: 0 };
    const pick = (k: "lines" | "out" | "command", max: number) => r.steps.map((s) => s[k] ?? "").filter(Boolean).join("\n").slice(0, max);
    const lines = pick("lines", 5000), n = (c: string) => lines.split("\n").filter((l) => l.startsWith(c)).length;
    return { key: String(r.key), type: "step", title: rowTitle(r), meta: rowMeta(r), state: rowState(r), why: r.why.slice(0, 600), peek: rowPeek(r).slice(0, 200), lines, out: pick("out", 1500), command: pick("command", 1500), added: n("+"), removed: n("-") };
  });
}

/** Was vor deinem letzten Auftrag war, fürs Handy: deine Nachrichten und die Schritte dazwischen, so viele Zeilen wie verlangt */
export function pastRows(items: RowItem[], back: number): Pick<Extract<Sight, { k: "chat" }>, "rows" | "more"> {
  const end = items.map((x) => x.kind).lastIndexOf("user") + 1, links = linksOf(items), rows: Extract<Sight, { k: "chat" }>["rows"] = [];
  let part: number[] = [];
  const flush = () => { if (part.length) rows.push(...liveRows(items, part, links, 200).map((r) => ({ ...r, lines: r.lines.slice(0, 1200), out: r.out.slice(-600), command: r.command.slice(0, 600) }))); part = []; };
  // Von hinten: ein langer Chat soll nicht ganz gerechnet werden, um die letzten Zeilen zu zeigen
  let from = end;
  for (let seen = 0; from > 0 && seen <= back * 4; from--) if (items[from - 1].kind !== "error") seen++;
  for (let i = from; i < end; i++) {
    if (items[i].kind !== "user") { part.push(i); continue; }
    flush();
    rows.push({ key: String(i), type: "me", title: items[i].text.slice(0, 3000), meta: "", state: "ok", why: "", peek: "", lines: "", out: "", command: "", added: 0, removed: 0 });
  }
  return { rows: rows.slice(-back), more: from > 0 || rows.length > back };
}

const clock = (at: number) => new Date(at).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });
/** Kurzer Zusatz rechts: was dich betraf zuerst, sonst wie viel oder womit */
export function rowMeta(r: StepRow): string {
  const state = rowState(r), time = r.howAt ? clock(r.howAt) : "";
  if (r.how === "abgelehnt") return time ? t("von dir abgelehnt, {time}", { time }) : t("von dir abgelehnt");
  if (r.how === "wartet") return t("wartet auf dich");
  if (r.how === "gesperrt") return t("durch die Rechte gesperrt");
  if (state === "unterbrochen") return t("unterbrochen");
  // Code 1 heisst nicht immer Fehler (eine Suche ohne Treffer): darum die Zahl statt eines Urteils
  const codes = r.kind === "befehl" ? r.steps.filter((s) => s.code).map((s) => s.code!) : [];
  const parts: string[] = [];
  if (r.how === "du") parts.push(time ? t("von dir erlaubt, {time}", { time }) : t("von dir erlaubt"));
  if (r.how === "sitzung") parts.push(time ? t("für diese Sitzung erlaubt, {time}", { time }) : t("für diese Sitzung erlaubt"));
  if (r.how === "pruefer") parts.push(t("vom Prüfer erlaubt"));
  if (codes.length) parts.push(t("Code {n}", { n: codes[codes.length - 1] }));
  else if (state === "fehler") parts.push(t("hat nicht geklappt"));
  else {
    const failed = r.steps.filter((s) => s.state === "fehler" || s.state === "unterbrochen").length;
    if (failed) parts.push(t("{n} davon ohne Erfolg", { n: failed }));
  }
  if (parts.length) return parts.join(" · ");
  if (r.kind === "lesen") {
    const f = files(r.steps).length, cmd = r.steps.filter((s) => s.tool === "Bash").length, other = r.steps.filter((s) => !s.files && s.tool !== "Bash").length;
    return [f ? count(f, t("1 Datei"), t("{n} Dateien", { n: f })) : "", other ? count(other, t("1 Suche"), t("{n} Suchen", { n: other })) : "", cmd ? count(cmd, t("1 Befehl"), t("{n} Befehle", { n: cmd })) : ""].filter(Boolean).join(" · ");
  }
  return "";
}

/** Kurzer Einblick in der Zeile, ohne sie zu öffnen: der Befehl oder das Ziel */
export function rowPeek(r: StepRow): string {
  const s = r.steps[r.steps.length - 1];
  if (r.kind === "befehl") return (s.command ?? "").split("\n")[0];
  if (r.kind === "web" || r.kind === "browser" || r.kind === "hilfe") return s.target ?? "";
  if (r.kind === "aendern") { const f = touched(r); return f.length > 1 ? f.map((x) => name(x.path)).join(", ") : ""; }
  return "";
}
