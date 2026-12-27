// Austausch zwischen den Chats, dem Posteingang und dem Handy (Telegram): Chats melden offene Freigaben, Fragen und
// fertige Antworten. Eine Entscheidung (Posteingang oder Handy) geht über die Nummer an genau den wartenden Chat zurück.

import type { CopyChanges } from "./workCopy";

/** `root` und `agentId` führen vom Posteingang zurück zum Chat ("" = allgemeiner Chat) */
interface RemoteApproval { id: string; agent: string; project: string; title: string; detail: string; critical: boolean; root?: string; agentId?: string }
/** Ein Agent braucht eine Antwort von dir, bevor er sinnvoll weitermachen kann */
interface RemoteQuestion { id: string; agent: string; agentId: string; project: string; root: string; text: string;
  /** Was der Agent vor der Frage geschrieben hat: ohne den Chat versteht man sie sonst vielleicht nicht */
  context?: string;
  /** Aus einem gespeicherten Chat: gehört in den Posteingang, aber ohne neue Benachrichtigung */
  restored?: boolean;
}
/** Kommt nach der Prüfung: `changes` liegt zum Übernehmen bereit, `check` sagt in Worten, was die Prüfung ergab */
export interface RemoteDone { agent: string; project: string; text: string; ok: boolean; visible: boolean; /** Ergebnis einer Routine, z. B. Morgenbericht */ routine?: boolean;
  root?: string; agentId?: string; changes?: CopyChanges | null; check?: { title: string; red: boolean; good?: boolean; asks: boolean }; open?: string[]; /** Der Schritt aus deinem Plan, zu dem das gehört */ step?: { plan: string; at: number } }
export type RemoteEvent =
  | { type: "approval"; approval: RemoteApproval }
  | { type: "question"; question: RemoteQuestion }
  | { type: "closed"; id: string }
  | { type: "done"; done: RemoteDone }
  /** Übernommen oder verworfen, egal wo: alte Knöpfe dazu gelten nicht mehr */
  | { type: "settled"; root: string; agentId: string }
  /** Kurze Nachricht ohne Antwort, zum Beispiel «Das Netz war weg, Mia macht weiter» */
  | { type: "note"; text: string };

export const announceSettled = (root: string, agentId: string) => emit({ type: "settled", root, agentId });
export const announceNote = (text: string) => emit({ type: "note", text });

const waiting = new Map<string, (allow: boolean) => void>();
const listeners = new Set<(e: RemoteEvent) => void>();
const emit = (e: RemoteEvent) => { for (const l of listeners) l(e); };

export function onRemote(fn: (e: RemoteEvent) => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/** Ein Chat wartet auf eine Freigabe. `resolve` entscheidet sie (vom Handy aus). */
export function announceApproval(a: RemoteApproval, resolve: (allow: boolean) => void) {
  waiting.set(a.id, resolve);
  emit({ type: "approval", approval: a });
}

/** Die Freigabe ist erledigt (im Chat entschieden, abgebrochen oder Sitzung beendet) */
export const withdrawApproval = (id: string) => { if (waiting.delete(id)) emit({ type: "closed", id }); };

/** Ein Agent stellt eine Frage. Die Antwort kommt als neue Nachricht in seinen Chat (Posteingang oder Chat selbst). */
export const announceQuestion = (q: RemoteQuestion) => emit({ type: "question", question: q });
/** Die Frage ist beantwortet oder hinfällig */
export const closeQuestion = (id: string) => emit({ type: "closed", id });

/** Entscheidung vom Handy. false, wenn die Freigabe nicht mehr offen ist. */
export function resolveRemote(id: string, allow: boolean): boolean {
  const fn = waiting.get(id);
  if (!fn) return false;
  waiting.delete(id);
  fn(allow);
  emit({ type: "closed", id });
  return true;
}

export function announceDone(d: RemoteDone) {
  emit({ type: "done", done: d });
}

/** Knopf-Daten für Telegram (höchstens 64 Zeichen): «ok:<id>» oder «no:<id>» */
export const buttonData = (allow: boolean, id: string) => `${allow ? "ok" : "no"}:${id}`.slice(0, 64);
export function parseButton(data: string): { allow: boolean; id: string } | null {
  const m = data.match(/^(ok|no):(.+)$/);
  return m ? { allow: m[1] === "ok", id: m[2] } : null;
}

/** Nachricht vom Handy: Befehl oder Auftrag */
export function parseCommand(text: string): { kind: "status" | "hilfe" | "projekt" | "auftrag"; text?: string } {
  const t = text.trim();
  // Auch als gewöhnliche Frage. Nur wenn sonst nichts dasteht: «Status der Bestellung anzeigen» ist ein Auftrag.
  if (/^\/status\b/i.test(t) || /^(status|(und,? )?wie weit (seid ihr|bist du|sind sie)( (schon|jetzt|gerade))?|how far are you|进度)\s*[?!.？]*$/i.test(t)) return { kind: "status" };
  if (/^\/(projekt|project)\b/i.test(t)) return { kind: "projekt", text: t.replace(/^\/\w+\s*/, "") };
  if (/^\/(hilfe|help|start)\b/i.test(t)) return { kind: "hilfe" };
  return { kind: "auftrag", text: t.replace(/^\/auftrag\s*/i, "") };
}
