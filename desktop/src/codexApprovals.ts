// Rückfragen von Codex (`codex app-server`, siehe codex.rs) in die Form bringen, die Lenzo von Claude Code kennt.
// Codex fragt vor jedem Schritt, auch vor dem Lesen. Entscheiden tun danach die Rechte (permissions.ts), genau wie bei Claude.
import { classify } from "./permissions";

export type CodexFile = { path: string; neu?: boolean; weg?: boolean };
export type CodexAsk = {
  tool: string;
  input: Record<string, unknown>;
  /** Warum der Agent das will, in seinen Worten */
  reason?: string;
  /** Liest nur Dateien: geht wie bei Claude ohne Frage */
  read?: boolean;
  /** Fragt immer dich, auch bei «Ja» (ausserhalb des Projekts oder von Lenzo nicht ganz verstanden) */
  force?: boolean;
  /** Ein erlaubter Befehl ist an der Absperrung gescheitert und soll ohne sie nochmals laufen */
  retry?: boolean;
};

/** `/usr/bin/bash -lc 'npm test'` → `npm test`. Kennt Lenzo die Form nicht, bleibt der Befehl, wie er ist. */
export function unwrapShell(command: string): { cmd: string; shell: string } {
  const words = shellWords(command);
  if (!words) return { cmd: command, shell: "" };
  const shell = (words[0] ?? "").split(/[\\/]/).pop()!.toLowerCase().replace(/\.exe$/, "");
  const unix = /^(ba|z)?sh$/.test(shell) && words.length === 3 && /^-l?c$/.test(words[1]);
  const flag = words.length - 2;
  const windows = /^(powershell|pwsh)$/.test(shell) && flag >= 1 && /^-(command|c)$/i.test(words[flag]) && words.slice(1, flag).every((w) => /^-(noprofile|nologo|noninteractive)$/i.test(w));
  return unix || windows ? { cmd: words[words.length - 1], shell } : { cmd: command, shell: "" };
}

/** Wörter so, wie Codex sie zusammensetzt (shlex): '…', "…" mit \" und \\, sonst \x */
function shellWords(s: string): string[] | null {
  const out: string[] = [];
  let word = "", open = false, quote = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quote) {
      if (c === quote) quote = "";
      else if (c === "\\" && quote === '"' && /["\\$`]/.test(s[i + 1] ?? "")) word += s[++i];
      else word += c;
    } else if (c === "'" || c === '"') { quote = c; open = true; }
    else if (c === "\\" && i + 1 < s.length) { word += s[++i]; open = true; }
    else if (/\s/.test(c)) { if (open) out.push(word); word = ""; open = false; }
    else { word += c; open = true; }
  }
  if (quote) return null;
  if (open) out.push(word);
  return out;
}

const READERS = new Set(["cat", "head", "tail", "ls", "pwd", "wc", "nl", "grep", "rg", "find", "sed"]);
const POWERSHELL_READERS = new Set([...READERS, "get-content", "gc", "type", "get-childitem", "gci", "dir", "select-string"]);

/**
 * Liest dieser Befehl sicher nur Dateien? Codex' eigene Einschätzung reicht nicht: `cat a | tee b` gilt dort als Lesen.
 * Darum eine kurze eigene Liste, Verkettungen nur untereinander, und alles, was bash oder PowerShell sonst noch ausführen könnte, fragt nach.
 */
export function plainRead(cmd: string, shell: string): boolean {
  if (!shell || /[\r\n`‘’‚‛“”„]/.test(cmd)) return false;
  const windows = shell === "powershell" || shell === "pwsh";
  const readers = windows ? POWERSHELL_READERS : READERS;
  const parts: string[][] = [[]];
  let word = "", open = false, quote = "";
  const endWord = () => { if (open) parts[parts.length - 1].push(word); word = ""; open = false; };
  for (let i = 0; i < cmd.length; i++) {
    const c = cmd[i], next = cmd[i + 1] ?? "";
    // «\"» beendet den Text in PowerShell, in bash nicht: lieber fragen
    if (quote === '"' && ((c === "\\" && next === '"') || (c === "$" && /[({]/.test(next)))) return false;
    if (quote) { if (c === quote) quote = ""; else word += c; continue; }
    if (c === "'" || c === '"') { quote = c; open = true; continue; }
    if (/\s/.test(c)) { endWord(); continue; }
    if (c === ";" || c === "|" || (c === "&" && next === "&")) {
      endWord();
      if (c === next && c !== ";") i++;
      parts.push([]);
      continue;
    }
    // Platzhalter: eine Datei namens «-delete» würde sonst zur Option. «\» verschwindet in bash (`-\delete`), in PowerShell trennt es Ordner.
    if (/[<>(){}$&^*?[\]]/.test(c) || (c === "\\" && !(windows && /[\w.]/.test(next)))) return false;
    word += c; open = true;
  }
  if (quote) return false;
  endWord();
  return parts.every((w) => {
    const name = (w[0] ?? "").toLowerCase();
    const args = w.slice(1);
    if (!readers.has(name)) return false;
    if (name === "rg") return !args.some((a) => /^--(pre|hostname-bin)/.test(a));
    if (name === "find") return !args.some((a) => /^-(exec|ok|delete|fprint|fls)/.test(a));
    // sed kann schreiben und Befehle starten: nur «Zeilen von bis zeigen»
    if (name === "sed") return args[0] === "-n" && /^\d+(,(\d+|\$))?p$/.test(args[1] ?? "") && args.slice(2).every((a) => !a.startsWith("-"));
    return true;
  });
}

/** Dateien einer Änderung. `rel` und `outside` ergänzt codex.rs (dort lassen sich Verknüpfungen auflösen). */
export function changedFiles(changes: any): { files: CodexFile[]; force: boolean } {
  const list: any[] = Array.isArray(changes) ? changes : [];
  return {
    files: list.map((c) => ({ path: String(c?.rel ?? c?.path ?? ""), ...(c?.kind?.type === "add" ? { neu: true } : c?.kind?.type === "delete" ? { weg: true } : {}) })),
    force: !list.length || list.some((c) => c?.outside !== false),
  };
}

/** Eine Frage von Codex lesen. `changes`: die Dateien zu `itemId` aus dem vorherigen `item/started`. */
export function readAsk(m: any, changes: (itemId: string) => unknown, dir = ""): CodexAsk {
  const p = m?.params ?? {};
  const reason = typeof p.reason === "string" && p.reason.trim() ? p.reason.trim() : undefined;
  if (m?.method === "item/fileChange/requestApproval") {
    const { files, force } = changedFiles(changes(String(p.itemId)));
    // `grantRoot` gälte für mehr als diese Änderung
    return { tool: "Edit", input: { files }, reason, force: force || !!p.grantRoot };
  }
  if (m?.method === "mcpServer/elicitation/request") {
    // Ein fremder Server darf sich nicht als eingebauter von Lenzo ausgeben (die lesen ohne Frage)
    const server = String(p.serverName ?? "").replace(/^(?=lenzo)/i, "codex-");
    return { tool: `mcp__${server}__${p._meta?.tool_name ?? ""}`, input: p._meta?.tool_params ?? {} };
  }
  const raw = typeof p.command === "string" ? p.command : "";
  if (String(p.approvalId ?? "").startsWith("sandbox-retry")) return { tool: "Bash", input: { command: unwrapShell(raw).cmd }, retry: true };
  const { cmd, shell } = unwrapShell(raw);
  // Was nur in der ganzen Zeile auffällt, soll auch auffallen
  const command = classify("Bash", { command: cmd }) === "befehle" && classify("Bash", { command: raw }) === "kritisch" ? raw : cmd;
  const odd = p.kind !== "command" || !raw.trim() || !!p.networkApprovalContext;
  // Läuft der Befehl in einem anderen Ordner, gehört das auf die Karte
  const norm = (x: string) => x.replace(/\\/g, "/").replace(/\/+$/, "");
  const cwd = typeof p.cwd === "string" ? p.cwd : "";
  const away = !!dir && !!cwd && norm(cwd) !== norm(dir) && (!norm(cwd).startsWith(`${norm(dir)}/`) || norm(cwd).split("/").includes(".."));
  return { tool: "Bash", input: { command: command || String(p.networkApprovalContext?.host ?? ""), ...(away ? { cwd } : {}) }, reason, read: !odd && plainRead(cmd, shell), force: odd || away };
}

/** Meldung des app-server in der Form von `codex exec`, die der Chat schon versteht. null: für den Chat nicht wichtig. */
export function toExecEvent(m: any, thread: string | undefined): any | null {
  const i = m?.params?.item;
  const done = m?.method === "item/completed";
  if (!i || (!done && m?.method !== "item/started")) return null;
  if (i.type === "agentMessage") return done && (!thread || m.params.threadId === thread) ? { type: "item.completed", item: { type: "agent_message", text: i.text } } : null;
  // Der Suchbegriff steht erst am Schluss fest
  if (i.type === "webSearch") return done ? { type: "item.started", item: { type: "web_search", id: i.id, query: i.query } } : null;
  // Kennung und Ergebnis gehen mit, damit der Chat jeden Schritt abschliessen kann (steps.ts)
  const type = done ? "item.completed" : "item.started";
  const end = done ? { status: i.status } : {};
  if (i.type === "commandExecution") return { type, item: { type: "command_execution", id: i.id, command: unwrapShell(String(i.command ?? "")).cmd, ...end, ...(done ? { aggregated_output: i.aggregatedOutput, exit_code: i.exitCode } : {}) } };
  if (i.type === "fileChange") {
    const { files } = changedFiles(i.changes);
    return { type, item: { type: "file_change", id: i.id, changes: files.map((f, k) => ({ ...f, diff: i.changes[k]?.diff })), ...end } };
  }
  if (i.type === "mcpToolCall") return { type, item: { type: "mcp_tool_call", id: i.id, server: i.server, tool: i.tool, arguments: i.arguments, ...end, ...(done ? { error: i.error } : {}) } };
  return null;
}

export type CodexRule = { command: string; file: string };
/** Hinweis auf eigene Regeln von Codex: jeder Befehl und jede Datei einmal */
export const ruleSummary = (rules: CodexRule[]) => ({ commands: [...new Set(rules.map((r) => r.command))], files: [...new Set(rules.map((r) => r.file))] });
