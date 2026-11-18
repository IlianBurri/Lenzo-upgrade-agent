// Live-Team, Teil 2: Agenten, Status und Chats der anderen. Läuft über die verschlüsselten Team-Nachrichten (liveTeam.ts).
// Jeder schickt die eigenen Agenten mit Status (klein, bei Änderung und regelmässig) und neue oder geänderte Chat-Einträge.
// Wer ein Mitlese-Fenster öffnet, fragt einmal den ganzen Verlauf an.
import type { ChatStatus } from "./Chat";

export interface RemoteAgent { id: string; name: string; title?: string; avatar?: { icon?: string; color?: string }; status: ChatStatus; workingFor?: string }
export interface SharedItem { kind: string; text: string; from?: string; open?: boolean }

export type ShareMsg =
  | { k: "agents"; from: string; agents: RemoteAgent[] }
  | { k: "chat"; from: string; agent: string; index: number; item: SharedItem }
  | { k: "chat-req"; from: string; to: string; agent: string }
  | { k: "chat-log"; from: string; to: string; agent: string; items: SharedItem[] };

/** Allgemeiner Chat eines Mitglieds (ohne Agenten-Profil) */
export const GENERAL = "";
const MAX_TEXT = 20_000;
const MAX_ITEMS = 300;
export const clipItem = (it: SharedItem): SharedItem => ({ kind: it.kind, text: it.text.length > MAX_TEXT ? `${it.text.slice(0, MAX_TEXT)}\n… (gekürzt)` : it.text, ...(it.from ? { from: it.from } : {}), ...(it.open ? { open: true } : {}) });

/** Was von den anderen bekannt ist: ihre Agenten und die Chats, die gerade mitgelesen werden */
export class Mirror {
  members = new Map<string, { agents: RemoteAgent[]; chats: Map<string, SharedItem[]> }>();

  private member(id: string) {
    let m = this.members.get(id);
    if (!m) { m = { agents: [], chats: new Map() }; this.members.set(id, m); }
    return m;
  }

  /** Nachricht übernehmen. Gibt true zurück, wenn sich etwas geändert hat. Nachrichten an andere werden ignoriert. */
  apply(msg: ShareMsg, me: string): boolean {
    if (msg.from === me) return false;
    if (msg.k === "agents" && Array.isArray(msg.agents)) {
      this.member(msg.from).agents = msg.agents.slice(0, 50);
      return true;
    }
    if (msg.k === "chat" && Number.isInteger(msg.index) && msg.index >= 0 && msg.index < 10_000) {
      const chats = this.member(msg.from).chats;
      const list = [...(chats.get(msg.agent) ?? [])];
      list[msg.index] = clipItem(msg.item);
      // Lücken (Einträge vor dem Mitlesen) bleiben leer, bis der Verlauf da ist
      chats.set(msg.agent, list.slice(-MAX_ITEMS * 2));
      return true;
    }
    if (msg.k === "chat-log" && msg.to === me && Array.isArray(msg.items)) {
      this.member(msg.from).chats.set(msg.agent, msg.items.slice(-MAX_ITEMS).map(clipItem));
      return true;
    }
    return false;
  }

  /** Mitglied ist weg oder entfernt: alles von ihm vergessen */
  forget(id: string) { return this.members.delete(id); }

  chat(member: string, agent: string): SharedItem[] { return (this.members.get(member)?.chats.get(agent) ?? []).filter(Boolean); }
}

/** Merkt sich pro Chat, was schon geschickt ist. Offene (noch schreibende) Einträge höchstens alle `throttle` ms. */
export class Outbox {
  private sent = new Map<string, { sig: string[]; at: number }>();
  constructor(private throttle = 800) {}

  /** Neue oder geänderte Einträge dieses Chats */
  changes(agent: string, items: SharedItem[], now = Date.now()): { index: number; item: SharedItem }[] {
    const s = this.sent.get(agent) ?? { sig: [], at: 0 };
    // Chat geleert (neue Sitzung im gleichen Fenster): von vorne
    if (items.length < s.sig.length) s.sig = [];
    const out: { index: number; item: SharedItem }[] = [];
    items.forEach((it, i) => {
      const sig = `${it.kind}:${it.open ? 1 : 0}:${it.text.length}:${it.text.slice(-24)}`;
      if (s.sig[i] === sig) return;
      // Text, der gerade entsteht: gebremst; fertige Einträge sofort
      if (it.open) {
        if (now - s.at < this.throttle) return;
        s.at = now;
      }
      out.push({ index: i, item: clipItem(it) });
      s.sig[i] = sig;
    });
    this.sent.set(agent, s);
    return out;
  }

  /** Alles noch einmal schicken (z. B. nach dem Neuverbinden) */
  reset() { this.sent.clear(); }
}

/** Antwort auf eine Anfrage nach dem Verlauf */
export const chatLog = (me: string, to: string, agent: string, items: SharedItem[]): ShareMsg =>
  ({ k: "chat-log", from: me, to, agent, items: items.slice(-MAX_ITEMS).map(clipItem) });
