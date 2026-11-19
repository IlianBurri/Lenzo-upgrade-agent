// Austausch zwischen den Chats und dem Handy (Telegram): Chats melden offene Freigaben und fertige Antworten,
// eine Entscheidung vom Handy geht über die Freigabe-Nummer an genau den wartenden Chat zurück.

export interface RemoteApproval { id: string; agent: string; project: string; title: string; detail: string; critical: boolean }
export interface RemoteDone { agent: string; project: string; text: string; ok: boolean; visible: boolean; /** Ergebnis einer Routine, z. B. Morgenbericht */ routine?: boolean }
export type RemoteEvent = { type: "approval"; approval: RemoteApproval } | { type: "done"; done: RemoteDone };

const waiting = new Map<string, (allow: boolean) => void>();
const listeners = new Set<(e: RemoteEvent) => void>();

export function onRemote(fn: (e: RemoteEvent) => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/** Ein Chat wartet auf eine Freigabe. `resolve` entscheidet sie (vom Handy aus). */
export function announceApproval(a: RemoteApproval, resolve: (allow: boolean) => void) {
  waiting.set(a.id, resolve);
  for (const l of listeners) l({ type: "approval", approval: a });
}

/** Die Freigabe ist erledigt (im Chat entschieden, abgebrochen oder Sitzung beendet) */
export const withdrawApproval = (id: string) => { waiting.delete(id); };

/** Entscheidung vom Handy. false, wenn die Freigabe nicht mehr offen ist. */
export function resolveRemote(id: string, allow: boolean): boolean {
  const fn = waiting.get(id);
  if (!fn) return false;
  waiting.delete(id);
  fn(allow);
  return true;
}

export function announceDone(d: RemoteDone) {
  for (const l of listeners) l({ type: "done", done: d });
}

/** Knopf-Daten für Telegram (höchstens 64 Zeichen): «ok:<id>» oder «no:<id>» */
export const buttonData = (allow: boolean, id: string) => `${allow ? "ok" : "no"}:${id}`.slice(0, 64);
export function parseButton(data: string): { allow: boolean; id: string } | null {
  const m = data.match(/^(ok|no):(.+)$/);
  return m ? { allow: m[1] === "ok", id: m[2] } : null;
}

/** Nachricht vom Handy: Befehl oder Auftrag */
export function parseCommand(text: string): { kind: "status" | "hilfe" } | { kind: "auftrag"; text: string } {
  const t = text.trim();
  if (/^\/status\b/i.test(t)) return { kind: "status" };
  if (/^\/(hilfe|help|start)\b/i.test(t)) return { kind: "hilfe" };
  return { kind: "auftrag", text: t.replace(/^\/auftrag\s*/i, "") };
}
