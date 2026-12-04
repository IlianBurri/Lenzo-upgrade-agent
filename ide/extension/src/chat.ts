// Verbindet eine Chat-Oberfläche (Webview) mit Claude-Code-Sitzungen, eine pro Buddy («Platz»), und entscheidet über
// Werkzeug-Anfragen mit denselben Regeln wie die alte App (desktop/src/permissions.ts): erlaubt, gesperrt oder
// Freigabe-Karte im Chat. Dein Buddy vergibt Arbeit selbst an das Team (desktop/src/delegation.ts); das Ergebnis
// geht an ihn zurück. Wichtige Befehle fragen trotzdem immer, auch bei Aufträgen, die er vergeben hat.
import * as vscode from "vscode";
import { execFile } from "node:child_process";
import { ClaudeSession, type AgentSession, type ClaudeEvent } from "./claude";
import { CodexSession } from "./codex";
import { modelLabel, PROVIDERS, isProvider, type Provider } from "./models";
import { changedFiles, restore, snapshot, type Checkpoint } from "./checkpoint";
import { detectChecks, runCheck } from "./proof";
import { OWN_PERMS, blockedTools, classify, decide, describe, type Perms } from "../../../desktop/src/permissions";
import { parseDelegations, resultMessage, taskMessage, teamBrief } from "../../../desktop/src/delegation";
import { PLAIN_ID, type Buddy, type BuddyStore } from "./buddies";
import { STRINGS, langOf, type Lang } from "./i18n";

export interface SeatInfo { id: string; name: string; title: string; color: string; personal: boolean; busy: boolean; asking: boolean; provider: Provider; model: string }

type SeatMsg =
  | { type: "user"; text: string }
  | { type: "task"; from: string; text: string }
  | { type: "text"; text: string }
  | { type: "tool"; name: string; detail: string }
  | { type: "approval"; id: string; title: string; detail: string; critical: boolean }
  | { type: "approvalGone"; id: string }
  | { type: "denied"; text: string }
  | { type: "done"; ok: boolean; cost: number }
  | { type: "error"; text: string }
  | { type: "login" }
  | { type: "proof"; id: string; files: number; running: boolean; results: { label: string; ok: boolean; ms: number; tail: string }[]; pending: string[] }
  | { type: "undone"; id: string; files: number }
  | { type: "delegated"; to: string; task: string }
  | { type: "result"; from: string; ok: boolean };

export type ToView =
  | { type: "reset"; folder: string | null; trusted: boolean }
  | { type: "seats"; seats: SeatInfo[]; active: string }
  | { type: "clear"; seat: string }
  | (SeatMsg & { seat: string });

export type FromView =
  | { type: "ready" }
  | { type: "send"; text: string }
  | { type: "stop" }
  | { type: "new" }
  | { type: "approve"; id: string; allow: boolean; always?: boolean }
  | { type: "open"; url: string }
  | { type: "trust" }
  | { type: "select"; seat: string }
  | { type: "model"; provider: Provider; model: string }
  | { type: "newBuddy" }
  | { type: "connect" }
  | { type: "undo"; id: string }
  | { type: "fix"; id: string };

// Antworten von Claude Code, die heissen: nicht oder falsch angemeldet, oder das API-Konto hat kein Guthaben
const NEEDS_LOGIN = /credit balance|invalid api key|not logged in|please run \/login|authentication_error|oauth token/i;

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

/** Höchstens so viele Aufträge vergibt dein Buddy auf einmal, und so viele Runden pro Nachricht von dir */
const MAX_PER_TURN = 3;
const MAX_ROUNDS = 6;

/** Ein Auftrag, den ein Buddy von deinem Buddy bekommen hat */
interface Job { from: string; task: string }

class Seat {
  session: AgentSession | null = null;
  /** Im Chat gewähltes Modell, sonst gilt das des Buddys */
  choice: { provider: Provider; model: string } | null = null;
  /** Verlauf beim Anbieter, um nach einem Modellwechsel weiterzumachen */
  resume: string | undefined;
  started = false;
  pending = new Map<string, { tool: string; input: Record<string, unknown>; critical: boolean }>();
  sessionAllowed = new Set<string>();
  busy = false;
  /** Text der laufenden Antwort, für die Aufträge darin */
  turn = "";
  /** Nachrichten, die warten, bis die laufende Antwort fertig ist */
  queue: { text: string; job?: Job }[] = [];
  job: Job | null = null;
  /** Runden seit deiner letzten Nachricht (nur für deinen Buddy) */
  rounds = 0;
  /** Stand des Ordners vor dem laufenden Auftrag (checkpoint.ts) */
  checkpoint: Checkpoint | null = null;
  noGitSaid = false;

  constructor(public id: string, public buddy: Buddy | null) {}

  get perms(): Perms { return this.buddy?.perms ?? OWN_PERMS; }
  get provider(): Provider { return this.choice?.provider ?? this.buddy?.provider ?? "claude"; }
  get model(): string { return this.choice ? this.choice.model : this.buddy?.model ?? ""; }
}

export class ChatController {
  private seats = new Map<string, Seat>();
  private active = PLAIN_ID;
  /** Alles, was die Oberfläche gezeigt hat: kommt sie neu (Ansicht wieder geöffnet), wird es nachgespielt */
  private transcript: ToView[] = [];
  /** Fertige Aufträge: Stand davor und danach, für «Zurücknehmen», dazu die fehlgeschlagenen Prüfungen für «Reparieren» */
  private done = new Map<string, { seat: string; before: Checkpoint; after: Checkpoint; failed: string }>();
  private lang: Lang = langOf(vscode.env.language);
  private t = STRINGS[this.lang];
  private sub: vscode.Disposable;

  constructor(private webview: vscode.Webview, private store: BuddyStore) {
    this.seats.set(PLAIN_ID, new Seat(PLAIN_ID, null));
    this.sync();
    this.sub = store.onChange(() => { this.sync(); this.postSeats(); });
  }

  attach(webview: vscode.Webview) { this.webview = webview; }

  /** Plätze an die gespeicherten Buddies anpassen. Ein geänderter Buddy bekommt beim nächsten Auftrag eine neue Sitzung. */
  private sync() {
    const buddies = this.store.all();
    for (const b of buddies) {
      const seat = this.seats.get(b.id);
      if (!seat) this.seats.set(b.id, new Seat(b.id, b));
      else if (JSON.stringify(seat.buddy) !== JSON.stringify(b)) {
        // Anderer Anbieter oder anderes Modell beim Buddy: das gilt wieder statt der Wahl im Chat
        if (seat.buddy?.provider !== b.provider || seat.buddy?.model !== b.model) seat.choice = null;
        seat.buddy = b;
        if (!seat.busy) { seat.session?.stop(); seat.session = null; }
      }
    }
    for (const [id, seat] of this.seats) {
      if (id !== PLAIN_ID && !buddies.some((b) => b.id === id)) { seat.session?.stop(); this.seats.delete(id); }
    }
    if (!this.seats.has(this.active)) this.active = PLAIN_ID;
  }

  private info(s: Seat): SeatInfo {
    const b = s.buddy;
    return { id: s.id, name: b?.name ?? "Agent", title: b?.title ?? "", color: b?.color ?? "", personal: !!b?.personal, busy: s.busy, asking: s.pending.size > 0, provider: s.provider, model: s.model };
  }

  private postSeats() {
    const order = [...this.seats.values()].sort((a, b) => (a.id === PLAIN_ID ? -1 : b.id === PLAIN_ID ? 1 : Number(!!b.buddy?.personal) - Number(!!a.buddy?.personal)));
    void this.webview.postMessage({ type: "seats", seats: order.map((s) => this.info(s)), active: this.active } satisfies ToView);
  }

  private post(seat: Seat, m: SeatMsg) {
    const msg = { ...m, seat: seat.id } as ToView;
    this.transcript.push(msg);
    void this.webview.postMessage(msg);
  }

  private folder(): string | null { return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? null; }

  private setBusy(seat: Seat, b: boolean) { seat.busy = b; this.postSeats(); }

  handle(m: FromView) {
    const seat = this.seats.get(this.active)!;
    switch (m.type) {
      case "ready":
        void this.webview.postMessage({ type: "reset", folder: this.folder(), trusted: vscode.workspace.isTrusted } satisfies ToView);
        this.postSeats();
        for (const t of this.transcript) void this.webview.postMessage(t);
        void this.checkLogin(seat);
        break;
      case "connect": this.connect(seat); break;
      case "undo": void this.undo(m.id); break;
      case "fix": { const d = this.done.get(m.id); const s = d && this.seats.get(d.seat); if (d?.failed && s) this.userSend(s, this.t.fixMessage(d.failed)); break; }
      case "send": this.userSend(seat, m.text); break;
      case "stop": this.stop(seat, this.t.stopped); break;
      case "new": this.reset(seat); break;
      case "approve": this.approve(m.id, m.allow, m.always); break;
      case "select": if (this.seats.has(m.seat)) { this.active = m.seat; this.postSeats(); } break;
      case "model": if (isProvider(m.provider) && typeof m.model === "string") this.setModel(seat, m.provider, m.model.slice(0, 80)); break;
      case "newBuddy": void vscode.commands.executeCommand("lenzo.newBuddy"); break;
      // Eingeschränkter Modus: Vertrauen gibt nur der Nutzer selbst, über den Dialog von VS Code
      case "trust": void vscode.commands.executeCommand("workbench.trust.manage"); break;
      // Links aus Antworten im Browser öffnen, nur http und https
      case "open": if (/^https?:\/\//.test(m.url)) void vscode.env.openExternal(vscode.Uri.parse(m.url)); break;
    }
  }

  /** Von aussen (Team-Ansicht): mit diesem Buddy chatten */
  select(id: string) {
    this.sync();
    if (this.seats.has(id)) { this.active = id; this.postSeats(); }
  }

  private codexCommand() { return vscode.workspace.getConfiguration("lenzo").get<string>("codexPath")?.trim() || "codex"; }

  /** Modell oder Anbieter wechseln. Beim selben Anbieter geht der Verlauf mit, beim anderen beginnt eine neue Sitzung. */
  private setModel(seat: Seat, provider: Provider, model: string) {
    if (seat.busy || (provider === seat.provider && model === seat.model)) return;
    const same = provider === seat.provider;
    const resume = same ? seat.session?.resumeId ?? seat.resume : undefined;
    seat.session?.stop();
    seat.session = null;
    seat.resume = resume;
    seat.choice = { provider, model };
    const name = `${PROVIDERS.find((p) => p.id === provider)!.label} · ${modelLabel(provider, model, this.t.modelDefault)}`;
    if (seat.started) this.post(seat, { type: "denied", text: same ? this.t.modelSwitched(name) : this.t.providerSwitched(name) });
    if (provider === "codex") this.post(seat, { type: "denied", text: this.t.codexSandbox });
    this.postSeats();
  }

  private claudeCommand() { return vscode.workspace.getConfiguration("lenzo").get<string>("claudePath")?.trim() || "claude"; }

  /** Beim Öffnen: Ist Claude Code gar nicht angemeldet, zeigt der Chat gleich den Knopf «Claude verbinden» */
  private async checkLogin(seat: Seat) {
    const out = await new Promise<string>((ok) => execFile(this.claudeCommand(), ["auth", "status"], { windowsHide: true, timeout: 15000 }, (_e, so) => ok(String(so ?? ""))));
    try { if (JSON.parse(out).loggedIn === false) this.post(seat, { type: "login" }); } catch { /* alte Version ohne «auth status»: der Fehler beim Senden zeigt den Knopf */ }
  }

  /** Anmeldung mit dem Claude-Abo im Terminal von Lenzo IDE (Browser öffnet sich); danach starten die Sitzungen neu */
  private connect(seat: Seat) {
    const cmd = this.claudeCommand();
    const exe = cmd === "claude" ? cmd : process.platform === "win32" ? `& "${cmd}"` : `"${cmd}"`;
    const term = vscode.window.createTerminal({ name: "Claude" });
    term.show();
    term.sendText(`${exe} auth login --claudeai`);
    for (const s of this.seats.values()) if (!s.busy) { s.session?.stop(); s.session = null; }
    this.post(seat, { type: "denied", text: this.t.connectStarted });
  }

  private userSend(seat: Seat, text: string) {
    if (!this.folder()) { this.post(seat, { type: "error", text: this.t.noFolder }); return; }
    if (!text.trim() || seat.busy) return;
    if (!vscode.workspace.isTrusted) { this.post(seat, { type: "error", text: this.t.notTrusted }); return; }
    seat.rounds = 0;
    this.post(seat, { type: "user", text });
    void this.startTask(seat, text);
  }

  /** Vor dem Auftrag den Stand festhalten (einmal pro Auftrag, auch wenn dein Buddy weiterverteilt) */
  private async startTask(seat: Seat, text: string) {
    if (!seat.checkpoint) {
      seat.checkpoint = await snapshot(this.folder()!, `Lenzo: vor «${text.slice(0, 60)}»`).catch(() => null);
      if (!seat.checkpoint && !seat.noGitSaid) { seat.noGitSaid = true; this.post(seat, { type: "denied", text: this.t.noGit }); }
    }
    this.deliver(seat, text);
  }

  /** Nachricht an die Sitzung eines Platzes. Läuft dort gerade eine Antwort, wartet sie in der Schlange. */
  private deliver(seat: Seat, text: string, job?: Job) {
    if (seat.busy) { seat.queue.push({ text, job }); return; }
    const cwd = this.folder();
    if (!cwd) return;
    if (!seat.session) {
      // Meldungen einer alten Sitzung (z. B. ihr Ende nach einem Modellwechsel) gehören nicht mehr zu diesem Platz
      let session: AgentSession | null = null;
      const onEvent = (e: ClaudeEvent) => { if (seat.session === session) this.onClaude(seat, e); };
      session = seat.session = seat.provider === "codex"
        ? new CodexSession({ cwd, perms: seat.perms, model: seat.model || undefined, command: this.codexCommand(), systemPrompt: this.prompt(seat), resume: seat.resume }, onEvent)
        : new ClaudeSession({ cwd, mode: "default", blocked: blockedTools(seat.perms), command: this.claudeCommand(), model: seat.model || undefined, systemPrompt: this.prompt(seat), resume: seat.resume }, onEvent);
      seat.resume = undefined;
    }
    seat.started = true;
    seat.job = job ?? null;
    seat.turn = "";
    this.setBusy(seat, true);
    try { seat.session.send(text); } catch (e) { this.setBusy(seat, false); this.post(seat, { type: "error", text: String(e) }); }
  }

  /** Rolle des Buddys; dein Buddy kennt dazu sein Team und das Format für Aufträge */
  private prompt(seat: Seat): string | undefined {
    const b = seat.buddy;
    if (!b) return undefined;
    const parts = [`Du bist ${b.name}${b.title ? ` (${b.title})` : ""}.`, b.role.trim()];
    if (b.personal) parts.push(teamBrief(this.team()));
    else if (this.personal()) parts.push(`Aufträge können auch von ${this.personal()!.buddy!.name} kommen, meinem Buddy. Antworte dann mit einer kurzen Zusammenfassung.`);
    return parts.filter(Boolean).join("\n\n");
  }

  private personal() { return [...this.seats.values()].find((s) => s.buddy?.personal); }
  private team() { return [...this.seats.values()].filter((s) => s.buddy && !s.buddy.personal).map((s) => s.buddy!); }

  private onClaude(seat: Seat, e: ClaudeEvent) {
    switch (e.type) {
      case "text": seat.turn += e.text; this.post(seat, { type: "text", text: e.text }); break;
      case "tool": this.post(seat, { type: "tool", name: e.name, detail: short(e.input) }); break;
      case "permission": this.onPermission(seat, e.requestId, e.tool, e.input); break;
      case "cancel": seat.pending.delete(e.requestId); this.post(seat, { type: "approvalGone", id: `${seat.id}:${e.requestId}` }); this.postSeats(); break;
      case "result":
        this.post(seat, { type: "done", ok: e.ok, cost: e.cost });
        if (!e.ok) this.post(seat, { type: "error", text: e.text || this.t.claudeError });
        if (!e.ok && NEEDS_LOGIN.test(e.text)) this.post(seat, { type: "login" });
        this.finish(seat, e.ok, e.text || seat.turn);
        break;
      case "error":
        this.post(seat, { type: "error", text: e.text });
        if (NEEDS_LOGIN.test(e.text)) this.post(seat, { type: "login" });
        this.finish(seat, false, e.text);
        break;
      case "closed":
        if (seat.busy) { this.post(seat, { type: "error", text: this.t.claudeClosed }); this.finish(seat, false, ""); }
        // Beim nächsten Auftrag mit demselben Verlauf weitermachen
        seat.resume = seat.session?.resumeId;
        seat.session = null;
        break;
    }
  }

  /** Antwort fertig: Aufträge deines Buddys verteilen, Ergebnisse zurückmelden, die Schlange abarbeiten */
  private finish(seat: Seat, ok: boolean, text: string) {
    const job = seat.job;
    seat.job = null;
    this.setBusy(seat, false);

    const delegated = seat.buddy?.personal && ok ? this.delegate(seat, seat.turn) : 0;

    if (job) {
      const boss = this.seats.get(job.from);
      if (boss) {
        this.post(boss, { type: "result", from: seat.buddy?.name ?? "Agent", ok });
        this.deliver(boss, resultMessage(seat.buddy?.name ?? "Agent", job.task, text, ok));
      }
    }

    const next = seat.queue.shift();
    if (next) this.deliver(seat, next.text, next.job);
    else if (!job && !delegated && seat.checkpoint) void this.prove(seat);
  }

  /** Nach dem Auftrag: was hat sich geändert, und laufen die Prüfungen des Projekts durch? */
  private async prove(seat: Seat) {
    const before = seat.checkpoint!;
    seat.checkpoint = null;
    const after = await snapshot(before.repo, "Lenzo: nach dem Auftrag").catch(() => null);
    if (!after) return;
    const files = (await changedFiles(before, after)).length;
    if (!files) return;
    const id = `${seat.id}:${Date.now()}`;
    const root = this.folder() ?? before.repo;
    const custom = vscode.workspace.getConfiguration("lenzo").get<string[]>("proofCommands") ?? [];
    const checks = custom.length ? custom.map((c) => ({ label: c, command: c })) : await detectChecks(root).catch(() => []);
    this.done.set(id, { seat: seat.id, before, after, failed: "" });
    const results: { label: string; ok: boolean; ms: number; tail: string }[] = [];
    this.post(seat, { type: "proof", id, files, running: checks.length > 0, results, pending: checks.map((c) => c.label) });
    for (const c of checks) {
      results.push(await runCheck(root, c));
      this.post(seat, { type: "proof", id, files, running: results.length < checks.length, results: [...results], pending: checks.slice(results.length).map((x) => x.label) });
    }
    const failed = results.filter((r) => !r.ok).map((r) => `${r.label}:\n${r.tail}`).join("\n\n");
    this.done.set(id, { seat: seat.id, before, after, failed });
  }

  /** Auftrag zurücknehmen: Ordner auf den Stand davor. Den Stand jetzt hält Lenzo vorher fest (refs/lenzo/). */
  private async undo(id: string) {
    const d = this.done.get(id);
    const seat = d && this.seats.get(d.seat);
    if (!d || !seat) return;
    if ([...this.seats.values()].some((s) => s.busy)) { void vscode.window.showWarningMessage(this.t.undoBusy); return; }
    const yes = await vscode.window.showWarningMessage(this.t.undoConfirm, { modal: true }, this.t.undo);
    if (yes !== this.t.undo) return;
    try {
      const now = await snapshot(d.before.repo, "Lenzo: vor dem Zurücknehmen");
      if (!now) return;
      const files = await restore(d.before, now);
      this.done.delete(id);
      this.post(seat, { type: "undone", id, files: files.length });
    } catch (e) {
      void vscode.window.showErrorMessage(this.t.undoFailed(String((e as Error).message ?? e)));
    }
  }

  private delegate(boss: Seat, text: string) {
    const team = [...this.seats.values()].filter((s) => s.buddy && !s.buddy.personal);
    const { delegations } = parseDelegations(text, team.map((s) => s.buddy!.name));
    if (!delegations.length) return 0;
    if (++boss.rounds > MAX_ROUNDS) { this.post(boss, { type: "denied", text: this.t.roundLimit(MAX_ROUNDS) }); return 0; }
    for (const d of delegations.slice(0, MAX_PER_TURN)) {
      const target = team.find((s) => s.buddy!.name === d.to)!;
      this.post(boss, { type: "delegated", to: d.to, task: d.task });
      this.post(target, { type: "task", from: boss.buddy!.name, text: d.task });
      this.deliver(target, taskMessage(boss.buddy!.name, "", d.task), { from: boss.id, task: d.task });
    }
    return Math.min(delegations.length, MAX_PER_TURN);
  }

  private onPermission(seat: Seat, id: string, tool: string, input: Record<string, unknown>) {
    const { title, detail } = approvalText(this.lang, tool, input);
    const critical = classify(tool, input) === "kritisch";
    const d = seat.sessionAllowed.has(tool) && !critical ? "allow" : decide(seat.perms, tool, input);
    if (d === "ask") {
      seat.pending.set(id, { tool, input, critical });
      this.post(seat, { type: "approval", id: `${seat.id}:${id}`, title, detail, critical });
      this.postSeats();
      return;
    }
    if (d === "deny") this.post(seat, { type: "denied", text: this.t.blocked(`${title} ${detail}`) });
    seat.session?.respond(id, d === "allow", input, d === "deny" ? "Das ist für diesen Agenten gesperrt (Rechte in Lenzo). Mach ohne das weiter oder frag den Nutzer." : "");
  }

  /** Freigaben tragen den Platz in der ID («mila:req_1»), damit sie aus jeder Ansicht beantwortet werden können */
  private approve(key: string, allow: boolean, always?: boolean) {
    const cut = key.indexOf(":");
    const seat = this.seats.get(key.slice(0, cut));
    const id = key.slice(cut + 1);
    const p = seat?.pending.get(id);
    if (!seat || !p) return;
    seat.pending.delete(id);
    this.post(seat, { type: "approvalGone", id: key });
    this.postSeats();
    // «Für diese Sitzung erlauben» gilt nie für kritische Befehle
    if (allow && always && !p.critical) seat.sessionAllowed.add(p.tool);
    seat.session?.respond(id, allow, p.input, allow ? "" : "Der Nutzer hat das abgelehnt. Frag nach, wie du weitermachen sollst.");
  }

  private stop(seat: Seat, note?: string) {
    seat.session?.stop();
    seat.session = null;
    seat.queue = [];
    seat.job = null;
    for (const id of seat.pending.keys()) this.post(seat, { type: "approvalGone", id: `${seat.id}:${id}` });
    seat.pending.clear();
    this.setBusy(seat, false);
    if (note) this.post(seat, { type: "denied", text: note });
    // Auch ein gestoppter Auftrag kann schon Dateien geändert haben: dann gibt es Beweis und «Zurücknehmen»
    if (seat.checkpoint) void this.prove(seat);
  }

  private reset(seat: Seat) {
    this.stop(seat);
    seat.sessionAllowed.clear();
    seat.rounds = 0;
    this.transcript = this.transcript.filter((m) => !("seat" in m) || m.seat !== seat.id);
    void this.webview.postMessage({ type: "clear", seat: seat.id } satisfies ToView);
  }

  /** Vertrauen geändert: Oberfläche aktualisieren, Verlauf bleibt */
  refreshTrust() { this.handle({ type: "ready" }); }

  dispose() {
    this.sub.dispose();
    for (const s of this.seats.values()) s.session?.stop();
  }
}
