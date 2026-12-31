// Meldungen von GitHub Copilot und OpenCode (Agent Client Protocol, siehe acp.rs) in die Form bringen, die der Chat von Codex kennt.
// Entscheiden tun danach die Rechte (permissions.ts), wie bei allen anderen.
import { changedFiles, plainRead, type CodexAsk } from "./codexApprovals";

interface Call { id: string; kind: string; title: string; name: string; raw: any; content: any[]; files: any[]; status: string; asked: boolean; begun: boolean; over: boolean }
const obj = (v: unknown): any => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
const str = (v: unknown) => (typeof v === "string" ? v : "");
const CHANGES = ["edit", "delete", "move"];

/** Zeilen, die sich zwischen zwei Fassungen unterscheiden: gleicher Anfang und gleiches Ende fallen weg */
export function smallDiff(before: string, after: string): string {
  const a = before ? before.split("\n") : [], b = after ? after.split("\n") : [];
  let from = 0, end = 0;
  while (from < a.length && from < b.length && a[from] === b[from]) from++;
  while (end < a.length - from && end < b.length - from && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  return [`@@ -${from + 1} +${from + 1} @@`, ...a.slice(from, a.length - end).map((l) => `-${l}`), ...b.slice(from, b.length - end).map((l) => `+${l}`)].join("\n");
}
/** Befehle, die ein Agent auch ohne Frage laufen lassen darf: sie lesen nur */
export const harmless = (cmd: string, shell = "bash") => plainRead(cmd, shell) || (/^git (status|log|diff|show|rev-parse|ls-files)( [\w./:=~^ -]*)?$/.test(cmd.trim()) && !/--(output|ext-diff|textconv)/.test(cmd));

export function createAcpReader(agent: string, windows = false) {
  let calls = new Map<string, Call>();
  // Fragen zu Schritten, die der Agent noch nicht gemeldet hat (manche tragen eine eigene Kennung)
  let loose = new Map<string, string>();
  const shell = windows ? "powershell" : "bash";
  const commandOf = (c: Call) => { const v = c.raw.command ?? c.raw.cmd; return Array.isArray(v) ? v.join(" ") : str(v); };
  const take = (u: any, files: any): Call => {
    const id = str(u.toolCallId);
    let c = calls.get(id);
    if (!c) calls.set(id, c = { id, kind: "other", title: "", name: "", raw: {}, content: [], files: [], status: "pending", asked: false, begun: false, over: false });
    if (str(u.kind)) c.kind = u.kind;
    if (str(u.title)) c.title = u.title;
    if (str(u.name)) c.name = u.name;
    if (u.rawInput && Object.keys(obj(u.rawInput)).length) c.raw = obj(u.rawInput);
    if (Array.isArray(u.content)) c.content = u.content;
    if (str(u.status)) c.status = u.status;
    if (Array.isArray(files) && files.length) c.files = files;
    return c;
  };
  const texts = (c: Call) => c.content.filter((x) => x?.type === "content" && x.content?.type === "text").map((x) => str(x.content.text)).join("\n");
  const item = (c: Call): any => {
    if (c.kind === "execute") return { type: "command_execution", id: c.id, command: commandOf(c) || c.title };
    if (CHANGES.includes(c.kind)) {
      const diffs = c.content.filter((x) => x?.type === "diff");
      return { type: "file_change", id: c.id, changes: changedFiles(c.files).files.map((f, i) => ({ ...f, diff: diffs[i] ? smallDiff(str(diffs[i].oldText), str(diffs[i].newText)) : undefined })) };
    }
    if (c.kind === "fetch") return str(c.raw.url) ? { type: "acp_tool", id: c.id, tool: "WebFetch", input: { url: c.raw.url } } : { type: "acp_tool", id: c.id, tool: "WebSearch", input: { query: str(c.raw.query) || c.title } };
    if (c.kind === "read") return { type: "acp_tool", id: c.id, tool: "Read", input: { file_path: changedFiles(c.files).files[0]?.path || str(c.raw.filePath ?? c.raw.path) || c.title } };
    if (c.kind === "search") return { type: "acp_tool", id: c.id, tool: "Grep", input: { pattern: str(c.raw.pattern ?? c.raw.query) || c.title } };
    return { type: "acp_tool", id: c.id, tool: c.title || c.name || c.kind, input: c.raw };
  };
  const begin = (c: Call): any[] => { if (c.begun) return []; c.begun = true; return [{ type: "item.started", item: item(c) }]; };
  return {
    /** Neue Nachricht: die Schritte der alten sind vorbei */
    reset() { calls = new Map(); loose = new Map(); },
    /** `rogue`: der Agent hat etwas geändert oder ausgeführt, ohne zu fragen */
    update(m: any): { text?: string; events: any[]; rogue?: string } {
      const u = obj(m?.params?.update);
      if (u.sessionUpdate === "agent_message_chunk") return { text: u.content?.type === "text" ? str(u.content.text) : "", events: [] };
      if ((u.sessionUpdate !== "tool_call" && u.sessionUpdate !== "tool_call_update") || !str(u.toolCallId)) return { events: [] };
      const c = take(u, m.params.files);
      if (loose.delete(c.id)) c.asked = true;
      if (c.over || (c.status !== "in_progress" && c.status !== "completed" && c.status !== "failed")) return { events: [] };
      const events = begin(c);
      if (c.status === "in_progress") return { events };
      c.over = true;
      const out = texts(c) || (typeof u.rawOutput === "string" ? u.rawOutput : str(obj(u.rawOutput).output)), code = obj(u.rawOutput).exitCode ?? obj(obj(u.rawOutput).metadata).exit;
      events.push({ type: "item.completed", item: { ...item(c), status: c.status, aggregated_output: out, ...(typeof code === "number" ? { exit_code: code } : {}) } });
      const acts = CHANGES.includes(c.kind) || (c.kind === "execute" && !harmless(commandOf(c), shell));
      if (c.status !== "completed" || !acts || c.asked) return { events };
      const other = [...loose].find(([, kind]) => kind === c.kind);
      if (other) { loose.delete(other[0]); return { events }; }
      return { events, rogue: c.kind === "execute" ? commandOf(c) || c.title : changedFiles(c.files).files.map((f) => f.path).join(", ") || c.title };
    },
    /** Dein Nein zu einer Frage deckt keinen anderen Schritt */
    denied(step: string) { loose.delete(step); },
    ask(m: any): CodexAsk & { step: string; events: any[] } {
      const u = obj(m?.params?.toolCall), known = calls.has(str(u.toolCallId));
      const c = take({ ...u, status: undefined }, m?.params?.files);
      if (known) c.asked = true; else loose.set(c.id, c.kind);
      const reason = texts(c).trim().slice(0, 600) || undefined, at = { step: c.id, events: begin(c) };
      if (c.kind === "execute") {
        const command = commandOf(c), cwd = str(c.raw.cwd ?? c.raw.workdir);
        // Ohne den Befehl im Klartext entscheidest immer du
        return { ...at, tool: "Bash", input: { command: command || c.title, ...(cwd ? { cwd } : {}) }, reason, read: !cwd && !!command && plainRead(command, shell), force: !command || !!cwd };
      }
      if (CHANGES.includes(c.kind)) { const { files, force } = changedFiles(c.files); return { ...at, tool: "Edit", input: { files }, reason, force }; }
      if (c.kind === "fetch") return str(c.raw.url) ? { ...at, tool: "WebFetch", input: { url: c.raw.url }, reason } : { ...at, tool: "WebSearch", input: { query: str(c.raw.query) || c.title }, reason };
      // Alles andere kennt Lenzo nicht genau: das legt es immer dir vor, nie als «nur lesen»
      return { ...at, tool: `${agent}: ${c.title || c.name || c.kind}`, input: { ...c.raw, ...(c.files.length ? { files: changedFiles(c.files).files.map((f) => f.path) } : {}) }, reason, force: true };
    },
  };
}
