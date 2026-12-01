// Eine Sitzung mit dem lokalen Codex (CLI) mit dem ChatGPT-Abo des Nutzers, wie codex.rs in der alten App:
// pro Nachricht ein `codex exec --json`, ab der zweiten mit `resume <thread>`. Die Anmeldung bleibt bei Codex.
// Codex fragt nicht vor einzelnen Schritten. Lenzo begrenzt es deshalb über die Sandbox: höchstens Schreiben im
// Projektordner, ohne Netzwerk, also auch kein git push. Volle Rechte («ohne Sandbox») gibt Lenzo Codex nie.
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { codexSandbox, type Perms } from "../../../desktop/src/permissions";
import type { AgentSession, ClaudeEvent } from "./claude";

export interface CodexOptions {
  cwd: string;
  perms: Perms;
  model?: string;
  command?: string;
  /** Rolle des Buddys: Codex hat keinen Zusatz zum Systemprompt, sie steht vor der ersten Nachricht */
  systemPrompt?: string;
  /** Faden aus einer früheren Sitzung fortsetzen (nach einem Modellwechsel) */
  resume?: string;
}

/** Sandbox für Codex aus den Rechten, aber nie ganz ohne: «full» wird zu «workspace-write» */
export const sandboxFor = (perms: Perms): "read-only" | "workspace-write" => (codexSandbox(perms) === "read-only" ? "read-only" : "workspace-write");

export function codexArgs(o: Pick<CodexOptions, "perms" | "model">, thread: string | undefined): string[] {
  const a = ["exec", "--json", "--skip-git-repo-check", "-c", "approval_policy=never", "-s", sandboxFor(o.perms)];
  if (o.model) a.push("-m", o.model);
  // Websuche nur mit dem Recht «Browser und Web»
  if (o.perms.web === "frei") a.push("-c", "tools.web_search=true");
  // Optionen vor «resume», sonst liest Codex sie nicht
  if (thread) a.push("resume", thread);
  return a;
}

const short = (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v ?? "")).slice(0, 200);

export class CodexSession implements AgentSession {
  private child: ChildProcessWithoutNullStreams | null = null;
  private thread: string | undefined;
  private buffer = "";
  private ended = false;

  constructor(private readonly opts: CodexOptions, private readonly onEvent: (e: ClaudeEvent) => void) {
    this.thread = opts.resume;
  }

  get running() { return this.child !== null; }
  get resumeId() { return this.thread; }

  send(text: string) {
    if (this.child) throw new Error("Codex arbeitet noch.");
    const first = !this.thread && this.opts.systemPrompt;
    const prompt = first ? `${this.opts.systemPrompt}\n\n---\n\n${text}` : text;
    this.ended = false;
    this.buffer = "";
    const child = spawn(this.opts.command ?? "codex", codexArgs(this.opts, this.thread), { cwd: this.opts.cwd, stdio: ["pipe", "pipe", "pipe"], env: process.env });
    this.child = child;
    child.on("error", (e) => {
      this.child = null;
      this.end({ type: "error", text: `Codex konnte nicht gestartet werden: ${e.message}. Ist Codex installiert (npm i -g @openai/codex) und mit «codex login» angemeldet?` });
    });
    child.on("exit", (code) => {
      this.child = null;
      if (this.buffer.trim()) this.line(this.buffer);
      this.end({ type: "result", ok: code === 0, text: code === 0 ? "" : `Codex wurde mit Code ${code} beendet.`, cost: 0 });
    });
    child.stderr.on("data", () => { /* Diagnose von Codex, nicht für den Chat */ });
    child.stdout.on("data", (d: Buffer) => {
      this.buffer += d.toString();
      let nl: number;
      while ((nl = this.buffer.indexOf("\n")) >= 0) {
        const l = this.buffer.slice(0, nl).trim();
        this.buffer = this.buffer.slice(nl + 1);
        if (l) this.line(l);
      }
    });
    child.stdin.end(prompt);
  }

  /** Genau ein Ende pro Nachricht, auch wenn Codex «turn.completed» meldet und danach noch beendet wird */
  private end(e: ClaudeEvent) {
    if (this.ended) return;
    this.ended = true;
    this.onEvent(e);
  }

  private line(l: string) {
    let e: any;
    try { e = JSON.parse(l); } catch { return; }
    const item = e.item;
    if (e.type === "thread.started" && typeof e.thread_id === "string") this.thread = e.thread_id;
    else if (e.type === "item.started" && item) {
      if (item.type === "command_execution") this.onEvent({ type: "tool", name: "Bash", input: { command: short(item.command) } });
      else if (item.type === "file_change") this.onEvent({ type: "tool", name: "Edit", input: { file_path: (item.changes ?? []).map((c: any) => c.path).join(", ") } });
      else if (item.type === "mcp_tool_call") this.onEvent({ type: "tool", name: `${item.server}.${item.tool}`, input: { description: short(item.arguments) } });
      else if (item.type === "web_search") this.onEvent({ type: "tool", name: "WebSearch", input: { query: short(item.query) } });
    } else if (e.type === "item.completed" && item?.type === "agent_message" && typeof item.text === "string" && item.text.trim()) {
      this.onEvent({ type: "text", text: item.text });
    } else if (e.type === "turn.completed") {
      this.end({ type: "result", ok: true, text: "", cost: 0 });
    } else if (e.type === "turn.failed" || e.type === "error" || (e.type === "item.completed" && item?.type === "error")) {
      const msg = e.error?.message ?? e.message ?? item?.message ?? "Codex meldet einen Fehler.";
      this.end({ type: "result", ok: false, text: String(msg), cost: 0 });
    }
  }

  /** Codex fragt nicht, es gibt nichts zu beantworten */
  respond() {}

  stop() {
    const c = this.child;
    this.child = null;
    this.ended = true;
    if (c) c.kill();
  }
}
