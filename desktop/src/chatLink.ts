// Was sich an einem Chat von aussen auslösen lässt, zum Beispiel vom Handy (phone.ts). Der Chat meldet sich hier an, solange
// er geladen ist, und führt es genauso aus wie ein Klick auf seine Karte: gleiche Nacharbeit, gleiche Einträge im Verlauf.
import type { CopyChanges } from "./workCopy";
import type { Check } from "./proof";
import type { ChatSettings, LiveRow, Sight } from "./phoneLine";

export type Taken = { state: "ok"; files: number } | { state: "alt" | "weg" | "arbeitet" } | { state: "konflikt"; files: string[] };
/** Ergebnis einer Prüfung in Worten. `why`: was der Befehl bei einem Rot gemeldet hat. */
export interface Checked { title: string; red: boolean; good?: boolean; why: string }
export interface ChatLink {
  changes(): Promise<CopyChanges | null>;
  /** Nur genau diesen Stand übernehmen oder verwerfen */
  take(tree: string): Promise<Taken>;
  discard(tree: string): Promise<Taken>;
  /** Nach einem Konflikt: neuen Stand holen und den Agenten angleichen lassen */
  catchUp(): Promise<boolean>;
  /** Der Prüf-Befehl, der auf deine Erlaubnis wartet */
  checkAsks(tree: string): Check | null;
  allowCheck(tree: string, key: string, always: boolean): Promise<Checked | null>;
  /** Die letzten Schritte in Worten */
  recent(): string[];
  /** Alle Schritte seit deinem letzten Auftrag, fürs Handy */
  live(): LiveRow[];
  /** Was davor war, das Neuste zuletzt */
  history(back: number): Pick<Extract<Sight, { k: "chat" }>, "rows" | "more">;
  last(): { text: string; at: number } | null;
  settings(): ChatSettings;
  /** Leerer Text: gemacht. Sonst der Grund, warum nicht. */
  set(v: { who?: string; model?: string; effort?: string; plan?: boolean }): string;
}
const links = new Map<string, ChatLink>();
const key = (root: string, agent: string) => `${agent}\n${root}`;
export function linkChat(root: string, agent: string, link: ChatLink): () => void {
  links.set(key(root, agent), link);
  return () => { if (links.get(key(root, agent)) === link) links.delete(key(root, agent)); };
}
/** Wartet kurz: ein eben geöffneter Chat meldet sich erst nach dem Laden an */
export async function chatLink(root: string, agent: string, wait = 0): Promise<ChatLink | null> {
  for (let left = wait; ; left -= 100) {
    const l = links.get(key(root, agent));
    if (l || left <= 0) return l ?? null;
    await new Promise((r) => setTimeout(r, 100));
  }
}
