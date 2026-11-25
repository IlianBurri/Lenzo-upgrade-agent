// Verbindet eine Chat-Oberfläche (Webview) mit einer Claude-Code-Sitzung und entscheidet über Werkzeug-Anfragen
// mit denselben Regeln wie die alte App (desktop/src/permissions.ts): erlaubt, gesperrt oder Freigabe-Karte im Chat.
import * as vscode from "vscode";
import { ClaudeSession, type ClaudeEvent } from "./claude";
import { OWN_PERMS, blockedTools, classify, decide, describe, type Perms } from "../../../desktop/src/permissions";
import { STRINGS, langOf, type Lang } from "./i18n";

export type ToView =
  | { type: "reset"; folder: string | null; trusted: boolean }
  | { type: "user"; text: string }
  | { type: "text"; text: string }
  | { type: "tool"; name: string; detail: string }
  | { type: "approval"; id: string; title: string; detail: string; critical: boolean }
  | { type: "approvalGone"; id: string }
  | { type: "denied"; text: string }
  | { type: "busy"; busy: boolean }
  | { type: "done"; ok: boolean; cost: number }
  | { type: "error"; text: string };

export type FromView =
  | { type: "ready" }
  | { type: "send"; text: string }
  | { type: "stop" }
  | { type: "new" }
  | { type: "approve"; id: string; allow: boolean; always?: boolean }
  | { type: "open"; url: string }
  | { type: "trust" };

const short = (input: Record<string, unknown>) => {
  const v = input.command ?? input.file_path ?? input.path ?? input.pattern ?? input.url ?? input.query ?? input.description;
  const s = typeof v === "string" ? v : JSON.stringify(input);
  return s.length > 140 ? `${s.slice(0, 140)} …` : s;
};

const FILES = new Set(["Edit", "Write", "MultiEdit", "NotebookEdit"]);

/** Titel der Freigabe-Karte. Deutsch kommt aus permissions.ts (wie in der alten App), Englisch für die häufigen Werkzeuge hier */
function approvalText(lang: Lang, tool: string, input: any): { title: string; detail: string } {
  const de = describe(tool, input);
  if (lang === "de") return de;
  const critical = classify(tool, input) === "kritisch";
  if (tool === "Bash") return { title: critical ? "Important command" : "Run command", detail: de.detail };
  if (FILES.has(tool)) return { title: tool === "Write" ? "Write file" : "Edit file", detail: de.detail };
  if (tool === "WebFetch") return { title: "Fetch web page", detail: de.detail };
  if (tool === "WebSearch") return { title: "Search the web", detail: de.detail };
  return { title: tool.startsWith("mcp__") ? tool.slice(5).replace("__", ": ") : tool, detail: de.detail };
}

export class ChatController {
  private session: ClaudeSession | null = null;
  /** Offene Freigaben: welches Werkzeug, mit welcher Eingabe, ob kritisch */
  private pending = new Map<string, { tool: string; input: Record<string, unknown>; critical: boolean }>();
  private sessionAllowed = new Set<string>();
  /** Alles, was die Oberfläche gezeigt hat: kommt sie neu (Ansicht wieder geöffnet), wird es nachgespielt */
  private transcript: ToView[] = [];
  private busy = false;
  private t = STRINGS[langOf(vscode.env.language)];

  constructor(private webview: vscode.Webview, private perms: Perms = OWN_PERMS) {}

  attach(webview: vscode.Webview) { this.webview = webview; }

  private post(m: ToView, keep = true) {
    if (keep) this.transcript.push(m);
    void this.webview.postMessage(m);
  }

  private folder(): string | null { return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? null; }

  private setBusy(b: boolean) { this.busy = b; this.post({ type: "busy", busy: b }, false); }

  handle(m: FromView) {
    switch (m.type) {
      case "ready":
        void this.webview.postMessage({ type: "reset", folder: this.folder(), trusted: vscode.workspace.isTrusted } satisfies ToView);
        for (const t of this.transcript) void this.webview.postMessage(t);
        void this.webview.postMessage({ type: "busy", busy: this.busy } satisfies ToView);
        break;
      case "send": this.send(m.text); break;
      case "stop": this.stop(this.t.stopped); break;
      case "new": this.reset(); break;
      case "approve": this.approve(m.id, m.allow, m.always); break;
      // Links aus Antworten im Browser öffnen, nur http und https
      // Eingeschränkter Modus: Vertrauen gibt nur der Nutzer selbst, über den Dialog von VS Code
      case "trust": void vscode.commands.executeCommand("workbench.trust.manage"); break;
      case "open": if (/^https?:\/\//.test(m.url)) void vscode.env.openExternal(vscode.Uri.parse(m.url)); break;
    }
  }

  private send(text: string) {
    const cwd = this.folder();
    if (!cwd) { this.post({ type: "error", text: this.t.noFolder }); return; }
    if (!text.trim() || this.busy) return;
    if (!vscode.workspace.isTrusted) { this.post({ type: "error", text: this.t.notTrusted }); return; }
    if (!this.session) {
      const command = vscode.workspace.getConfiguration("lenzo").get<string>("claudePath")?.trim() || "claude";
      this.session = new ClaudeSession({ cwd, mode: "default", blocked: blockedTools(this.perms), command }, (e) => this.onClaude(e));
    }
    this.post({ type: "user", text });
    this.setBusy(true);
    try { this.session.send(text); } catch (e) { this.setBusy(false); this.post({ type: "error", text: String(e) }); }
  }

  private onClaude(e: ClaudeEvent) {
    switch (e.type) {
      case "text": this.post({ type: "text", text: e.text }); break;
      case "tool": this.post({ type: "tool", name: e.name, detail: short(e.input) }); break;
      case "permission": this.onPermission(e.requestId, e.tool, e.input); break;
      case "cancel": this.pending.delete(e.requestId); this.post({ type: "approvalGone", id: e.requestId }); break;
      case "result":
        this.setBusy(false);
        this.post({ type: "done", ok: e.ok, cost: e.cost });
        if (!e.ok) this.post({ type: "error", text: e.text || this.t.claudeError });
        break;
      case "error": this.setBusy(false); this.post({ type: "error", text: e.text }); break;
      case "closed":
        if (this.busy) { this.setBusy(false); this.post({ type: "error", text: this.t.claudeClosed }); }
        this.session = null;
        break;
    }
  }

  private onPermission(id: string, tool: string, input: Record<string, unknown>) {
    const { title, detail } = approvalText(langOf(vscode.env.language), tool, input);
    const critical = classify(tool, input) === "kritisch";
    const d = this.sessionAllowed.has(tool) && !critical ? "allow" : decide(this.perms, tool, input);
    if (d === "ask") {
      this.pending.set(id, { tool, input, critical });
      this.post({ type: "approval", id, title, detail, critical });
      return;
    }
    if (d === "deny") this.post({ type: "denied", text: this.t.blocked(`${title} ${detail}`) });
    this.session?.respond(id, d === "allow", input, d === "deny" ? "Das ist für diesen Agenten gesperrt (Rechte in Lenzo). Mach ohne das weiter oder frag den Nutzer." : "");
  }

  private approve(id: string, allow: boolean, always?: boolean) {
    const p = this.pending.get(id);
    if (!p) return;
    this.pending.delete(id);
    this.post({ type: "approvalGone", id });
    // «Für diese Sitzung erlauben» gilt nie für kritische Befehle
    if (allow && always && !p.critical) this.sessionAllowed.add(p.tool);
    this.session?.respond(id, allow, p.input, allow ? "" : "Der Nutzer hat das abgelehnt. Frag nach, wie du weitermachen sollst.");
  }

  private stop(note?: string) {
    this.session?.stop();
    this.session = null;
    for (const id of this.pending.keys()) this.post({ type: "approvalGone", id });
    this.pending.clear();
    this.setBusy(false);
    if (note) this.post({ type: "denied", text: note });
  }

  private reset() {
    this.stop();
    this.sessionAllowed.clear();
    this.transcript = [];
    void this.webview.postMessage({ type: "reset", folder: this.folder(), trusted: vscode.workspace.isTrusted } satisfies ToView);
  }

  /** Vertrauen geändert: Oberfläche aktualisieren, Verlauf bleibt */
  refreshTrust() { this.handle({ type: "ready" }); }

  dispose() { this.stop(); }
}
