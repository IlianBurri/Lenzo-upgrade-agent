// Posteingang: alle offenen Fragen und Freigaben aus allen Projekten an einem Ort, neueste oben.
// Gefüllt aus den Ereignissen in remote.ts; ein Eintrag verschwindet, sobald er beantwortet oder hinfällig ist.
import type { RemoteEvent } from "./remote";

export interface InboxItem {
  id: string;
  kind: "frage" | "freigabe";
  root: string;
  project: string;
  /** Agent, der fragt ("" = allgemeiner Chat) */
  agentId: string;
  agent: string;
  /** Frage, oder Titel der Freigabe */
  text: string;
  detail?: string;
  critical?: boolean;
  at: number;
}

const MAX_ITEMS = 200;

/** Ein Ereignis auf den Posteingang anwenden. Gibt dieselbe Liste zurück, wenn sich nichts ändert. */
export function applyEvent(list: InboxItem[], e: RemoteEvent, now = Date.now()): InboxItem[] {
  if (e.type === "closed") return list.some((x) => x.id === e.id) ? list.filter((x) => x.id !== e.id) : list;
  if (e.type === "question") {
    const q = e.question;
    if (list.some((x) => x.id === q.id)) return list;
    return [{ id: q.id, kind: "frage" as const, root: q.root, project: q.project, agentId: q.agentId, agent: q.agent, text: q.text, at: now }, ...list].slice(0, MAX_ITEMS);
  }
  if (e.type === "approval") {
    const a = e.approval;
    if (!a.root || list.some((x) => x.id === a.id)) return list;
    return [{ id: a.id, kind: "freigabe" as const, root: a.root, project: a.project, agentId: a.agentId ?? "", agent: a.agent, text: a.title, detail: a.detail, critical: a.critical, at: now }, ...list].slice(0, MAX_ITEMS);
  }
  return list;
}

/** Offene Einträge pro Projekt (für Badges und das Dashboard) */
export function countByRoot(list: InboxItem[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const x of list) out[x.root] = (out[x.root] ?? 0) + 1;
  return out;
}

/** Einträge eines geschlossenen Projekts entfernen */
export const dropProject = (list: InboxItem[], root: string) => list.filter((x) => x.root !== root);
