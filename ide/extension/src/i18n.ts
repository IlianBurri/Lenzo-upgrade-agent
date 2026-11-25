// Texte des Agent-Chats auf Englisch und Deutsch. Die Sprache folgt der Anzeigesprache von Lenzo IDE
// (vscode.env.language), die Erweiterung gibt sie der Oberfläche als lang-Attribut der Seite mit.
export type Lang = "en" | "de";

export const langOf = (locale: string): Lang => (locale.toLowerCase().startsWith("de") ? "de" : "en");

const en = {
  newChat: "New chat",
  newChatHint: "New chat (ends the session)",
  emptyTitle: "What should I do?",
  emptyFolder: (name: string) => `I work in ${name} with Claude Code and ask before anything important.`,
  emptyNoFolder: "Open a folder first, then I'll work in it.",
  untrusted: "This folder is in restricted mode. I'll start once you trust it.",
  trust: "Trust folder …",
  allow: "Allow",
  allowSession: "For this session",
  deny: "Deny",
  working: "working …",
  placeholder: "Task or question (Enter sends, Shift+Enter new line)",
  placeholderNoFolder: "Open a folder first",
  status: "Claude Code · asks before important steps",
  stop: "Stop",
  send: "Send",
  done: (cost: string) => `Done · ${cost} USD`,
  stopped: "Stopped. The next message starts a new session.",
  noFolder: "Open a folder first (File → Open Folder), then the agent works in it.",
  notTrusted: "This folder isn't trusted yet. The agent starts once you trust it.",
  claudeError: "Claude Code reported an error.",
  claudeClosed: "Claude Code exited.",
  blocked: (what: string) => `Blocked by the permissions: ${what}`,
};

export type Strings = typeof en;

const de: Strings = {
  newChat: "Neuer Chat",
  newChatHint: "Neuer Chat (beendet die Sitzung)",
  emptyTitle: "Was soll ich tun?",
  emptyFolder: (name) => `Ich arbeite in ${name} mit Claude Code. Bevor ich etwas Wichtiges ausführe, frage ich.`,
  emptyNoFolder: "Öffne zuerst einen Ordner, dann arbeite ich darin.",
  untrusted: "Der Ordner ist im eingeschränkten Modus. Ich starte erst, wenn du ihm vertraust.",
  trust: "Ordner vertrauen …",
  allow: "Erlauben",
  allowSession: "Für diese Sitzung",
  deny: "Ablehnen",
  working: "arbeitet …",
  placeholder: "Auftrag oder Frage (Enter sendet, Umschalt+Enter neue Zeile)",
  placeholderNoFolder: "Erst einen Ordner öffnen",
  status: "Claude Code · fragt vor wichtigen Schritten",
  stop: "Stoppen",
  send: "Senden",
  done: (cost) => `Fertig · ${cost} USD`,
  stopped: "Gestoppt. Die nächste Nachricht startet eine neue Sitzung.",
  noFolder: "Öffne zuerst einen Ordner (Datei → Ordner öffnen), dann arbeitet der Agent darin.",
  notTrusted: "Dieser Ordner ist noch nicht vertrauenswürdig. Der Agent startet erst, wenn du ihm vertraust.",
  claudeError: "Claude Code meldet einen Fehler.",
  claudeClosed: "Claude Code wurde beendet.",
  blocked: (what) => `Gesperrt durch die Rechte: ${what}`,
};

export const STRINGS: Record<Lang, Strings> = { en, de };
