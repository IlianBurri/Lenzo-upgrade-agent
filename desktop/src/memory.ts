// Gedächtnis pro Projekt und pro Agent: Vorlieben, Entscheidungen, Kontakte. Liegt als .lenzo/gedaechtnis.json im Projekt.
// Agenten merken sich etwas mit einem Block ```lenzo-merken {"text": …, "fuer": "projekt" | "mich"}``` am Ende ihrer Antwort.
// Alles ist im Gedächtnis-Reiter sichtbar, änderbar und löschbar.

export const MEMORY_PATH = ".lenzo/gedaechtnis.json";
const MAX_TEXT = 500;
const MAX_ENTRIES = 300;

export interface Memory {
  id: string;
  /** "projekt" für alle Agenten im Projekt, sonst die ID eines Agenten */
  scope: string;
  text: string;
  /** Wer es gemerkt hat: "du" oder der Name des Agenten */
  by: string;
  at: string;
}

const newId = () => Math.random().toString(36).slice(2, 10);

export function addMemory(list: Memory[], scope: string, text: string, by: string, now = new Date()): Memory[] {
  const t = text.replace(/\s+/g, " ").trim().slice(0, MAX_TEXT);
  if (!t) return list;
  // Doppeltes nicht nochmal speichern
  if (list.some((m) => m.scope === scope && m.text.toLowerCase() === t.toLowerCase())) return list;
  return [...list, { id: newId(), scope, text: t, by, at: now.toISOString() }].slice(-MAX_ENTRIES);
}

export function parseMemory(text: string): Memory[] {
  if (!text.trim()) return [];
  try {
    const data = JSON.parse(text);
    const list = Array.isArray(data?.eintraege) ? data.eintraege : [];
    return list.filter((m: any) => typeof m?.id === "string" && typeof m?.scope === "string" && typeof m?.text === "string")
      .map((m: any) => ({ id: m.id, scope: m.scope, text: m.text.slice(0, MAX_TEXT), by: typeof m.by === "string" ? m.by : "", at: typeof m.at === "string" ? m.at : "" }));
  } catch { return []; }
}

export const serializeMemory = (list: Memory[]) => JSON.stringify({ version: 1, eintraege: list }, null, 2) + "\n";

const BLOCK = /```lenzo-merken\s*\n([\s\S]*?)```/g;

/** «Merken»-Blöcke aus einer Antwort lesen. Der Text kommt ohne die Blöcke zurück. */
export function parseRemember(text: string): { text: string; notes: { text: string; scope: "projekt" | "mich" }[] } {
  const notes: { text: string; scope: "projekt" | "mich" }[] = [];
  const clean = text.replace(BLOCK, (_, body: string) => {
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

/** Was ein Agent zu Beginn einer Sitzung aus dem Gedächtnis erfährt, und wie er sich etwas merkt */
export function memoryBrief(list: Memory[], agent: string): string {
  const project = list.filter((m) => m.scope === "projekt").slice(-40);
  const own = agent ? list.filter((m) => m.scope === agent).slice(-40) : [];
  const parts: string[] = [];
  if (project.length) parts.push(`Das weisst du schon über dieses Projekt:\n${project.map((m) => `- ${m.text}`).join("\n")}`);
  if (own.length) parts.push(`Das hast du dir selbst gemerkt:\n${own.map((m) => `- ${m.text}`).join("\n")}`);
  parts.push([
    "Wenn du etwas Wichtiges lernst, das später helfen wird (eine Entscheidung, eine Vorliebe von mir, ein Kontakt, eine Regel im Projekt), merk es dir mit diesem Block am Ende deiner Antwort:",
    "```lenzo-merken",
    '{"text": "<kurz, ein Satz>", "fuer": "projekt"}',
    "```",
    'Nimm "fuer": "mich", wenn es nur für dich selbst gilt. Merk dir nichts Geheimes wie Passwörter oder Schlüssel.',
  ].join("\n"));
  return parts.join("\n\n");
}
