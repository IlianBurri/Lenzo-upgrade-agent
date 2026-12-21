// Gedächtnis pro Projekt und pro Agent: Vorlieben, Entscheidungen, Kontakte. Liegt als .lenzo/gedaechtnis.json im Projekt.
// Agenten merken sich etwas mit einem Block ```lenzo-merken {"text": …, "fuer": "projekt" | "mich"}``` am Ende ihrer Antwort.
// Aus einer Korrektur von dir macht er einen Vorschlag (```lenzo-korrektur), den du zuerst bestätigst.
// Alles ist im Gedächtnis-Reiter sichtbar, änderbar und löschbar.
import { newId } from "./id";

export const MEMORY_PATH = ".lenzo/gedaechtnis.json";
export const MAX_TEXT = 500;
const MAX_ENTRIES = 300;

export interface Memory {
  id: string;
  /** "projekt" für alle Agenten im Projekt, sonst die ID eines Agenten */
  scope: string;
  text: string;
  /** Wer es gemerkt hat: "du" oder der Name des Agenten */
  by: string;
  at: string;
  /** Regel aus einer Korrektur von dir */
  fix?: boolean;
}


export function addMemory(list: Memory[], scope: string, text: string, by: string, now = new Date(), fix = false): Memory[] {
  const t = text.replace(/\s+/g, " ").trim().slice(0, MAX_TEXT);
  if (!t) return list;
  // Doppeltes nicht nochmal speichern
  if (list.some((m) => m.scope === scope && m.text.toLowerCase() === t.toLowerCase())) return list;
  return [...list, { id: newId(), scope, text: t, by, at: now.toISOString(), ...(fix ? { fix } : {}) }].slice(-MAX_ENTRIES);
}

export function parseMemory(text: string): Memory[] {
  if (!text.trim()) return [];
  try {
    const data = JSON.parse(text);
    const list: Partial<Record<keyof Memory, unknown>>[] = Array.isArray(data?.eintraege) ? data.eintraege : [];
    return list.filter((m): m is Partial<Record<keyof Memory, unknown>> & Pick<Memory, "id" | "scope" | "text"> => typeof m?.id === "string" && typeof m?.scope === "string" && typeof m?.text === "string")
      .map((m) => ({ id: m.id, scope: m.scope, text: m.text.slice(0, MAX_TEXT), by: typeof m.by === "string" ? m.by : "", at: typeof m.at === "string" ? m.at : "", ...(m.fix === true ? { fix: true } : {}) }));
  } catch { return []; }
}

export const serializeMemory = (list: Memory[]) => JSON.stringify({ version: 1, eintraege: list }, null, 2) + "\n";

const BLOCK = /```lenzo-merken\s*\n([\s\S]*?)```/g;
const FIX_BLOCK = /```lenzo-korrektur\s*\n([\s\S]*?)```/g;

type Note = { text: string; scope: "projekt" | "mich" };
function readBlocks(text: string, block: RegExp): { text: string; notes: Note[] } {
  const notes: Note[] = [];
  const clean = text.replace(block, (_, body: string) => {
    try {
      const data = JSON.parse(body.trim());
      for (const d of Array.isArray(data) ? data : [data]) {
        const t = typeof d?.text === "string" ? d.text.trim() : "";
        if (t) notes.push({ text: t.slice(0, MAX_TEXT), scope: d?.fuer === "mich" ? "mich" : "projekt" });
      }
    } catch { /* kaputter Block: weglassen */ }
    return "";
  });
  return { text: clean.replace(/\n{3,}/g, "\n\n").trim(), notes };
}
/** «Merken»-Blöcke aus einer Antwort lesen. Der Text kommt ohne die Blöcke zurück. */
export const parseRemember = (text: string) => readBlocks(text, BLOCK);

// ---- Korrekturen: der Agent schlägt eine Regel vor, gespeichert wird sie erst mit deinem Ja (LessonCard.tsx) ----
export interface Lesson { text: string; scope: "projekt" | "mich"; /** Du hast «Merken» gewählt */ kept?: boolean }
const MAX_LESSONS = 3;
const same = (a: string, b: string) => a.replace(/\s+/g, " ").trim().toLowerCase() === b.replace(/\s+/g, " ").trim().toLowerCase();

/** Vorschläge aus einer Antwort lesen, ohne Doppeltes und ohne was schon im Gedächtnis steht. Der Text kommt ohne die Blöcke zurück. */
export function parseLessons(text: string, list: Memory[], agent: string): { text: string; lessons: Lesson[] } {
  const r = readBlocks(text, FIX_BLOCK), lessons: Lesson[] = [];
  const known = list.filter((m) => m.scope === "projekt" || (!!agent && m.scope === agent));
  for (const n of r.notes) if (lessons.length < MAX_LESSONS && ![...known, ...lessons].some((m) => same(m.text, n.text))) lessons.push(n);
  return { text: r.text, lessons };
}

/** Zusatz zu Kommentaren an einzelnen Zeilen: das sind fast immer Korrekturen */
export const lessonReminder = "Steckt in einem Kommentar eine Regel, die auch bei späteren Aufträgen gilt, schlag sie mir am Ende mit einem Block «lenzo-korrektur» vor. Gilt er nur für diese eine Stelle, lass es.";

// ---- Was ein Agent aus dem Gedächtnis erfährt ----
/** Was in dieser Sitzung schon gesagt ist: ID und Text. Liegt beim Chat (chatStore.ts). */
export type Known = Record<string, string>;
const PER_GROUP = 40;
const forAgent = (list: Memory[], agent: string) => list.filter((m) => m.scope === "projekt" || (!!agent && m.scope === agent));
const groups = (list: Memory[], agent: string) => {
  const mine = forAgent(list, agent);
  return {
    fixes: mine.filter((m) => m.fix).slice(-PER_GROUP),
    project: mine.filter((m) => !m.fix && m.scope === "projekt").slice(-PER_GROUP),
    own: mine.filter((m) => !m.fix && m.scope !== "projekt").slice(-PER_GROUP),
  };
};
const told = (list: Memory[], agent: string) => { const g = groups(list, agent); return [...g.fixes, ...g.project, ...g.own]; };
const lines = (l: Pick<Memory, "text">[]) => l.map((m) => `- ${m.text}`).join("\n");

/** Zu Beginn einer Sitzung: was im Gedächtnis steht, und wie sich der Agent etwas merkt */
export function memoryBrief(list: Memory[], agent: string): string {
  const { fixes, project, own } = groups(list, agent);
  const parts: string[] = [];
  if (project.length) parts.push(`Das weisst du schon über dieses Projekt:\n${lines(project)}`);
  if (own.length) parts.push(`Das hast du dir selbst gemerkt:\n${lines(own)}`);
  if (fixes.length) parts.push(`Das habe ich früher korrigiert. Halte dich daran, damit ich es nicht nochmals sagen muss:\n${lines(fixes)}`);
  parts.push([
    "Wenn du etwas Wichtiges lernst, das später helfen wird (eine Entscheidung, ein Kontakt, eine Tatsache über das Projekt), merk es dir mit diesem Block am Ende deiner Antwort:",
    "```lenzo-merken",
    '{"text": "<kurz, ein Satz>", "fuer": "projekt"}',
    "```",
    'Nimm "fuer": "mich", wenn es nur für dich selbst gilt. Merk dir nichts Geheimes wie Passwörter oder Schlüssel.',
  ].join("\n"), [
    "Wenn ich dich korrigiere (du hast etwas anders gemacht, als ich es will) und daraus eine Regel folgt, die auch bei späteren Aufträgen gilt, nimm statt «lenzo-merken» diesen Block. Bessere zuerst nach und setz ihn ans Ende deiner Antwort:",
    "```lenzo-korrektur",
    '{"text": "<die Regel, ein Satz, ohne diese Unterhaltung verständlich>", "fuer": "projekt"}',
    "```",
    "Ich entscheide dann, ob du sie dir merkst. Frag im Text nicht danach. Kein Block bei neuen Wünschen, bei einer Korrektur, die nur für diese eine Stelle gilt, oder wenn die Regel schon bekannt ist.",
  ].join("\n"));
  return parts.join("\n\n");
}
export const knownOf = (list: Memory[], agent: string): Known => Object.fromEntries(told(list, agent).map((m) => [m.id, m.text]));

/** In einer laufenden Sitzung: nur was seither dazukam, geändert oder gelöscht wurde. Ohne `known` (Chat von früher) alles. */
export function memoryNews(list: Memory[], agent: string, known: Known | null): { text: string; known: Known } {
  if (!known) return { text: memoryBrief(list, agent), known: knownOf(list, agent) };
  const has = (id: string) => Object.hasOwn(known, id);
  const alive = new Map(forAgent(list, agent).map((m) => [m.id, m]));
  const added = told(list, agent).filter((m) => !has(m.id));
  const changed = [...alive.values()].filter((m) => has(m.id) && known[m.id] !== m.text);
  const gone = Object.entries(known).filter(([id]) => !alive.has(id));
  const parts: string[] = [];
  if (added.length) parts.push(`Neu im Gedächtnis, gilt ab jetzt:\n${lines(added)}`);
  if (changed.length) parts.push(`Im Gedächtnis geändert:\n${changed.map((m) => `- Statt «${known[m.id]}» gilt: ${m.text}`).join("\n")}`);
  if (gone.length) parts.push(`Aus dem Gedächtnis gelöscht, gilt nicht mehr:\n${gone.map(([, t]) => `- ${t}`).join("\n")}`);
  const still = Object.keys(known).filter((id) => alive.has(id)).map((id) => [id, alive.get(id)!.text]);
  return { text: parts.join("\n\n"), known: { ...Object.fromEntries(still), ...knownOf(added, agent) } };
}
