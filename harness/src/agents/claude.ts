// Eine Sitzung mit dem lokalen Claude Code (CLI) als Dauerprozess, wie claude.rs in der alten App:
// stream-json rein und raus, Rückfragen zu Werkzeugen kommen als control_request und gehen über stdin zurück.
// Das Abo des Nutzers wird benutzt; Lenzo speichert keine Schlüssel.
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";

export type ClaudeEvent =
  | { type: "text"; text: string }
  | { type: "tool"; name: string; input: Record<string, unknown> }
  | { type: "permission"; requestId: string; tool: string; input: Record<string, unknown> }
  | { type: "cancel"; requestId: string }
  | { type: "result"; ok: boolean; text: string; cost: number }
  /** Wie voll das Kontextfenster ist: Token der letzten Anfrage (Eingabe und Zwischenspeicher), `window` wenn bekannt */
  | { type: "usage"; used: number; window?: number }
  | { type: "error"; text: string }
  | { type: "closed" };

export interface ClaudeOptions {
  cwd: string;
  /** «default»: Claude Code fragt vor jedem Werkzeug (Rechte in permissions.ts), «plan»: nur planen */
  mode: "default" | "plan" | "acceptEdits";
  model?: string;
  /** Werkzeuge, die hart gesperrt werden (zusätzlich zur Entscheidung pro Anfrage) */
  blocked?: string[];
  command?: string;
  /** Rolle eines Buddys (und für deinen Buddy das Team), angehängt an den Systemprompt von Claude Code */
  systemPrompt?: string;
  /** Frühere Sitzung fortsetzen (z. B. nach einem Modellwechsel), damit der Verlauf bleibt */
  resume?: string;
  /** Statt «claude» direkt: ein Container-Start (sandbox.ts), hinter dessen Argumenten «claude» mit seinen Optionen folgt */
  launch?: { command: string; args: string[] };
}

/** Was der Chat von einer Agenten-Sitzung braucht, egal ob Claude Code oder Codex dahinter läuft */
export interface AgentSession {
  readonly running: boolean;
  /** Kennung beim Anbieter (Claude: session_id, Codex: thread_id), zum Fortsetzen mit einem anderen Modell */
  readonly resumeId: string | undefined;
  send(text: string): void;
  respond(requestId: string, allow: boolean, input: Record<string, unknown>, message?: string): void;
  stop(): void;
}

const KNOWN_BLOCKABLE = new Set(["Edit", "Write", "MultiEdit", "NotebookEdit", "Bash", "WebFetch", "WebSearch"]);

export class ClaudeSession implements AgentSession {
  private child: ChildProcessWithoutNullStreams | null = null;
  private buffer = "";
  private sessionId: string | undefined;

  constructor(private readonly opts: ClaudeOptions, private readonly onEvent: (e: ClaudeEvent) => void) {}

  get running() { return this.child !== null; }
  get resumeId() { return this.sessionId ?? this.opts.resume; }

  /** Startet den Prozess beim ersten Auftrag (die KI läuft erst, wenn man ihr schreibt) */
  private ensure() {
    if (this.child) return this.child;
    const args = ["-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--include-partial-messages",
      "--permission-mode", this.opts.mode, "--permission-prompt-tool", "stdio"];
    if (this.opts.model) args.unshift("--model", this.opts.model);
    const blocked = (this.opts.blocked ?? []).filter((t) => KNOWN_BLOCKABLE.has(t));
    if (blocked.length) args.push("--disallowedTools", blocked.join(","));
    if (this.opts.systemPrompt) args.push("--append-system-prompt", this.opts.systemPrompt);
    if (this.opts.resume) args.push("--resume", this.opts.resume);
    const [program, programArgs] = this.opts.launch ? [this.opts.launch.command, [...this.opts.launch.args, "claude", ...args]] : [this.opts.command ?? "claude", args];
    const child = spawn(program, programArgs, { cwd: this.opts.cwd, stdio: ["pipe", "pipe", "pipe"], env: process.env });
    child.on("error", (e) => {
      this.onEvent({ type: "error", text: `Claude Code konnte nicht gestartet werden: ${e.message}. Ist Claude Code installiert und angemeldet?` });
      this.child = null;
    });
    child.on("exit", () => { this.child = null; this.onEvent({ type: "closed" }); });
    child.stderr.on("data", () => { /* Diagnose von Claude Code, nicht für den Chat */ });
    child.stdout.on("data", (d: Buffer) => this.read(d.toString()));
    this.child = child;
    return child;
  }

  private read(chunk: string) {
    this.buffer += chunk;
    let nl: number;
    while ((nl = this.buffer.indexOf("\n")) >= 0) {
      const line = this.buffer.slice(0, nl).trim();
      this.buffer = this.buffer.slice(nl + 1);
      if (line) this.handle(line);
    }
  }

  private handle(line: string) {
    let e: any;
    try { e = JSON.parse(line); } catch { return; }
    if (typeof e.session_id === "string" && e.session_id) this.sessionId = e.session_id;
    if (e.type === "control_request" && e.request?.subtype === "can_use_tool") {
      this.onEvent({ type: "permission", requestId: String(e.request_id), tool: String(e.request.tool_name ?? ""), input: e.request.input ?? {} });
    } else if (e.type === "control_cancel_request") {
      this.onEvent({ type: "cancel", requestId: String(e.request_id) });
    } else if (e.type === "stream_event" && e.event?.type === "content_block_delta" && e.event.delta?.type === "text_delta") {
      this.onEvent({ type: "text", text: String(e.event.delta.text ?? "") });
    } else if (e.type === "assistant") {
      for (const b of e.message?.content ?? []) if (b.type === "tool_use") this.onEvent({ type: "tool", name: String(b.name), input: b.input ?? {} });
      const u = e.message?.usage;
      if (u) this.onEvent({ type: "usage", used: Number(u.input_tokens ?? 0) + Number(u.cache_read_input_tokens ?? 0) + Number(u.cache_creation_input_tokens ?? 0) });
    } else if (e.type === "result") {
      const window = Math.max(0, ...Object.values<any>(e.modelUsage ?? {}).map((m) => Number(m?.contextWindow ?? 0)));
      if (window > 0) this.onEvent({ type: "usage", used: -1, window });
      this.onEvent({ type: "result", ok: !e.is_error, text: typeof e.result === "string" ? e.result : "", cost: Number(e.total_cost_usd ?? 0) });
    }
  }

  private write(msg: object) { this.ensure().stdin.write(`${JSON.stringify(msg)}\n`); }

  send(text: string) { this.write({ type: "user", message: { role: "user", content: text } }); }

  respond(requestId: string, allow: boolean, input: Record<string, unknown>, message = "") {
    if (!this.child) return;
    const response = allow ? { behavior: "allow", updatedInput: input } : { behavior: "deny", message: message || "Vom Nutzer abgelehnt." };
    this.write({ type: "control_response", response: { subtype: "success", request_id: requestId, response } });
  }

  stop() {
    const c = this.child;
    this.child = null;
    this.buffer = "";
    if (c) c.kill();
  }
}
