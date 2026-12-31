// Gespeicherte Chats: Verlauf, Sitzung des CLI und offene Fragen überstehen das Schliessen von Fenster und App.
// Die Dateien liegen im Datenordner von Lenzo (chats.rs). Hier steht, was hineinkommt und wie ein Agent weitermacht.
import { invoke } from "./invoke";
import type { Msg } from "./apiAgent";
import type { Item } from "./Chat";
import type { Known } from "./memory";
import { redact } from "./redact";
import { packStep } from "./steps";

/** Sitzung des CLI zum Fortsetzen. Gilt nur für denselben Anbieter und dieselbe Rolle. */
export interface ChatSession { provider: string; profile: string; id: string }
export interface StoredChat {
  version: 1;
  id: string;
  /** Agent, dem der Chat gehört ("" = allgemeiner Chat) */
  agent: string;
  title: string;
  at: number;
  items: Item[];
  cost: number;
  session: ChatSession | null;
  /** Verlauf der API-Agenten (sie haben keine Sitzung im CLI) */
  api: Msg[];
  /** Fragen an dich, die noch offen sind */
  asks: string[];
  /** Was die Sitzung aus dem Gedächtnis schon weiss, null bei Chats von früher */
  knows: Known | null;
  /** Im Gespräch gewechselter Agent (AgentPicker.tsx). Fehlt: der aus dem Profil. */
  via?: string;
  /** Umgezogen auf diesen Computer (MoveDialog.tsx): hier nur noch zum Nachlesen */
  moved?: string;
  /** Lenzo wurde geschlossen, während der Agent arbeitete */
  busy: boolean;
}
export interface ChatInfo { id: string; agent: string; title: string; at: number }

const MAX_ITEMS = 500;
const MAX_TEXT = 40_000;
const MAX_TITLE = 70;

/** Titel: der erste Auftrag, eine Zeile */
export function titleOf(items: Pick<Item, "kind" | "text">[]): string {
  const t = (items.find((x) => x.kind === "user")?.text ?? "").replace(/\s+/g, " ").trim();
  return t.length > MAX_TITLE ? `${t.slice(0, MAX_TITLE).trimEnd()}…` : t || "Neuer Chat";
}

/** Für die Datei: nichts ist mehr in Bewegung, sehr lange Texte und sehr alte Einträge fallen weg */
export const packItems = (items: Item[]): Item[] => items.slice(-MAX_ITEMS).map(({ open: _, raw: __, ...it }) => ({
  ...it,
  // Der Rohtext (Chat.tsx) wird nie gespeichert, und was Agenten schrieben, nur geschwärzt
  text: (t => (t.length > MAX_TEXT ? `${t.slice(0, MAX_TEXT)}…` : t))(it.kind === "user" ? it.text : redact(it.text)),
  ...(it.step ? { step: packStep(it.step) } : {}),
  ...(it.check?.output ? { check: { ...it.check, output: redact(it.check.output) } } : {}),
  ...(it.search ? { search: { ...it.search, searching: false } } : {}),
}));

export function parseChat(text: string): StoredChat | null {
  try {
    const c = JSON.parse(text);
    if (c?.version !== 1 || typeof c.id !== "string" || !Array.isArray(c.items)) return null;
    const s = c.session;
    return {
      version: 1, id: c.id, agent: String(c.agent ?? ""), title: String(c.title ?? ""), at: Number(c.at) || 0, cost: Number(c.cost) || 0, busy: !!c.busy, ...(typeof c.via === "string" && c.via ? { via: c.via } : {}), ...(typeof c.moved === "string" && c.moved ? { moved: c.moved } : {}),
      items: c.items.filter((x: unknown) => !!x && typeof (x as Item).kind === "string" && typeof (x as Item).text === "string"),
      session: s && typeof s.id === "string" && typeof s.provider === "string" ? { provider: s.provider, profile: String(s.profile ?? ""), id: s.id } : null,
      knows: c.knows && typeof c.knows === "object" && !Array.isArray(c.knows) ? Object.fromEntries(Object.entries(c.knows).filter((e): e is [string, string] => typeof e[1] === "string")) : null,
      api: Array.isArray(c.api) ? c.api : [], asks: Array.isArray(c.asks) ? c.asks.filter((x: unknown) => typeof x === "string") : [],
    };
  } catch { return null; }
}

/** Kosten einer Antwort: Claude Code meldet die Summe seit dem Start des Prozesses (nach dem Fortsetzen zählt es wieder ab null) */
export const turnCost = (total: number, before: number) => (total >= before ? total - before : total);

/** Sitzung, die fortgesetzt werden darf, sonst "" (anderer Anbieter oder andere Rolle: neu anfangen, mit Auszug) */
export const resumeId = (s: ChatSession | null, provider: string, profile: string) => (s && s.provider === provider && s.profile === profile ? s.id : "");

const RECAP_MAX = 8000;
/** Auszug des bisherigen Gesprächs, wenn die alte Sitzung nicht mehr fortgesetzt werden kann: die neuesten Nachrichten zuerst berücksichtigt */
export function recap(items: Pick<Item, "kind" | "text" | "from">[]): string {
  const lines: string[] = [];
  let size = 0;
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i];
    if ((it.kind !== "user" && it.kind !== "assistant") || !it.text.trim()) continue;
    const who = it.kind === "assistant" ? "Du" : it.from && it.from !== "Du" ? it.from : "Ich";
    const t = it.text.trim(), line = `${who}: ${t.length > 1500 ? `${t.slice(0, 1500)}…` : t}`;
    if (size + line.length > RECAP_MAX) break;
    size += line.length;
    lines.unshift(line);
  }
  return lines.length ? `Unser bisheriges Gespräch (Auszug, damit du weitermachen kannst; nichts davon jetzt erneut ausführen):\n\n${lines.join("\n\n")}` : "";
}

export const listChats = (dir: string, agent: string) => invoke<ChatInfo[]>("chats_list", { dir, agent });
export const readChat = async (dir: string, id: string) => parseChat(await invoke<string>("chats_read", { dir, id }));
export const deleteChat = (dir: string, id: string) => invoke<void>("chats_delete", { dir, id });
// Nacheinander schreiben, damit ein älterer Stand nie einen neueren überholt
let queue: Promise<unknown> = Promise.resolve();
export const saveChat = (dir: string, c: StoredChat): Promise<void> => {
  const p = queue.then(() => invoke<void>("chats_save", { dir, id: c.id, content: JSON.stringify(c) }));
  queue = p.catch(() => {});
  return p;
};

// Offene Agenten-Chats je Projekt: nach einem Neustart sind sie wieder da (die Fenster bleiben zu)
const openKey = (root: string) => `lenzo.openChats:${root}`;
export function loadOpenChats(root: string, known: string[], s: Pick<Storage, "getItem"> = localStorage): string[] {
  try { const l = JSON.parse(s.getItem(openKey(root)) ?? "[]"); return Array.isArray(l) ? l.filter((x) => typeof x === "string" && known.includes(x)) : []; } catch { return []; }
}
export const saveOpenChats = (root: string, ids: string[], s: Pick<Storage, "setItem"> = localStorage) => s.setItem(openKey(root), JSON.stringify(ids.filter(Boolean)));
