// Der Kern von Lenzo im Terminal: alle Agenten eines Projekts an einer Stelle. Jeder Buddy hat höchstens eine
// Sitzung (Claude Code oder Codex mit dem Abo des Nutzers). Der Hub entscheidet über jede Rückfrage nach den drei
// Stufen (desktop/src/permissions.ts), sammelt den Verlauf und lässt deinen Buddy Arbeit ans Team verteilen
// (desktop/src/delegation.ts). Oberflächen lesen nur snapshot() und rufen send/approve/stop auf.
import { EventEmitter } from "node:events";
import { ClaudeSession, type AgentSession, type ClaudeEvent } from "../../../ide/extension/src/claude";
import { CodexSession } from "../../../ide/extension/src/codex";
import { blockedTools, classify, decide, describe } from "../../../desktop/src/permissions";
import { parseDelegations, resultMessage, taskMessage, teamBrief } from "../../../desktop/src/delegation";
import { loadBuddies, PLAIN, type Buddy } from "./buddies";
import { memoryPrompt } from "./memory";

export type Status = "bereit" | "arbeitet" | "wartet" | "fertig" | "fehler";
export type EntryKind = "du" | "agent" | "werkzeug" | "info" | "fehler" | "auftrag" | "ergebnis";
export interface Entry { kind: EntryKind; text: string }
export interface Approval { id: string; tool: string; input: Record<string, unknown>; title: string; detail: string; critical: boolean }

interface Agent {
  buddy: Buddy;
  status: Status;
  entries: Entry[];
  approvals: Approval[];
  cost: number;
  session: AgentSession | null;
  /** Text der laufenden Antwort, für Aufträge und Ergebnisse */
  turn: string;
  open: boolean;
  /** Arbeitet gerade an einem Auftrag von diesem Agenten */
  job?: { from: string; task: string };
  queue: { text: string; job?: { from: string; task: string }; result?: boolean }[];
  allowed: Set<string>;
  rounds: number;
}

/** Was eine Oberfläche von einem Agenten sieht */
export interface AgentView {
  id: string; name: string; title: string; color: string; personal: boolean;
  provider: string; model: string; status: Status; cost: number;
  entries: readonly Entry[]; approvals: readonly Pick<Approval, "id" | "title" | "detail" | "critical">[];
  started: boolean; last: string;
}

export interface HubOptions {
  cwd: string;
  home: string;
  /** Andere Programme statt claude und codex (Tests mit Fake-Agenten) */
  commands?: { claude?: string; codex?: string };
}

const MAX_ENTRIES = 400;
const MAX_PER_TURN = 3;
const MAX_ROUNDS = 6;
const DENIED = "Das ist für diesen Agenten gesperrt (Rechte in Lenzo). Mach ohne das weiter oder frag den Nutzer.";

const oneLine = (s: string, n = 160) => s.replace(/\s+/g, " ").trim().slice(0, n);

export class Hub extends EventEmitter {
  readonly buddies: Buddy[];
  private agents = new Map<string, Agent>();

  constructor(private readonly opts: HubOptions) {
    super();
    this.buddies = [...loadBuddies(opts.cwd, opts.home), PLAIN];
  }

  /** Buddy nach ID oder Name, ohne Gross-/Kleinschreibung */
  find(nameOrId: string): Buddy | undefined {
    const k = nameOrId.trim().toLowerCase();
    return this.buddies.find((b) => b.id.toLowerCase() === k || b.name.toLowerCase() === k);
  }

  get personal() { return this.buddies.find((b) => b.personal); }

  private agent(id: string): Agent {
    let a = this.agents.get(id);
    if (a) return a;
    const buddy = this.buddies.find((b) => b.id === id);
    if (!buddy) throw new Error(`Unbekannter Agent: ${id}`);
    a = { buddy, status: "bereit", entries: [], approvals: [], cost: 0, session: null, turn: "", open: false, queue: [], allowed: new Set(), rounds: 0 };
    this.agents.set(id, a);
    return a;
  }

  snapshot(): AgentView[] {
    return this.buddies.map((b) => {
      const a = this.agents.get(b.id);
      const entries = a?.entries ?? [];
      const last = [...entries].reverse().find((e) => e.kind !== "du");
      return {
        id: b.id, name: b.name, title: b.title, color: b.color, personal: !!b.personal,
        provider: b.provider === "codex" ? "Codex" : "Claude Code", model: b.model ?? "",
        status: a?.status ?? "bereit", cost: a?.cost ?? 0, entries, started: !!a,
        approvals: (a?.approvals ?? []).map(({ id, title, detail, critical }) => ({ id, title, detail, critical })),
        last: last ? oneLine(last.text) : "",
      };
    });
  }

  private changed() { this.emit("change"); }

  private push(a: Agent, kind: EntryKind, text: string) {
    a.entries.push({ kind, text });
    if (a.entries.length > MAX_ENTRIES) a.entries.splice(0, a.entries.length - MAX_ENTRIES);
    a.open = false;
  }

  /** Nachricht an einen Agenten. Arbeitet er noch, wartet sie, bis er fertig ist. */
  send(id: string, text: string, job?: { from: string; task: string }, result = false) {
    const a = this.agent(id);
    if (a.status === "arbeitet" || a.status === "wartet") {
      a.queue.push({ text, job, result });
      this.push(a, "info", `Wartet, bis ${a.buddy.name} fertig ist: ${oneLine(text, 80)}`);
      this.changed();
      return;
    }
    this.deliver(a, text, job, result);
  }

  /** `result`: die Nachricht ist das Ergebnis eines Auftrags, kein Text vom Nutzer */
  private deliver(a: Agent, text: string, job?: { from: string; task: string }, result = false) {
    a.job = job;
    a.turn = "";
    this.push(a, job ? "auftrag" : result ? "ergebnis" : "du", job ? `Auftrag von ${job.from}: ${job.task}` : text);
    a.status = "arbeitet";
    try {
      (a.session ??= this.start(a)).send(text);
    } catch (e) {
      this.push(a, "fehler", String((e as Error).message ?? e));
      a.status = "fehler";
    }
    this.changed();
  }

  private systemPrompt(b: Buddy): string {
    const team = this.buddies.filter((x) => x !== b && !x.personal && x !== PLAIN);
    return [b.role, b.personal ? teamBrief(team) : "", memoryPrompt(this.opts.cwd, this.opts.home)].filter(Boolean).join("\n\n");
  }

  private start(a: Agent): AgentSession {
    const b = a.buddy;
    const on = (e: ClaudeEvent) => this.onEvent(a, session, e);
    const systemPrompt = this.systemPrompt(b) || undefined;
    const session: AgentSession = b.provider === "codex"
      ? new CodexSession({ cwd: this.opts.cwd, perms: b.perms, model: b.model, command: this.opts.commands?.codex, systemPrompt }, on)
      : new ClaudeSession({ cwd: this.opts.cwd, mode: "default", model: b.model, blocked: blockedTools(b.perms), command: this.opts.commands?.claude, systemPrompt }, on);
    return session;
  }

  private onEvent(a: Agent, session: AgentSession, e: ClaudeEvent) {
    // Ereignisse einer alten, schon ersetzten Sitzung zählen nicht
    if (a.session !== session) return;
    switch (e.type) {
      case "text": {
        a.turn += e.text;
        const last = a.entries.at(-1);
        if (a.open && last?.kind === "agent") last.text += e.text;
        else { this.push(a, "agent", e.text); a.open = true; }
        break;
      }
      case "tool": {
        const { title, detail } = describe(e.name, e.input);
        this.push(a, "werkzeug", detail ? `${title}: ${oneLine(detail, 120)}` : title);
        break;
      }
      case "permission":
        this.onPermission(a, e.requestId, e.tool, e.input);
        break;
      case "cancel":
        a.approvals = a.approvals.filter((p) => p.id !== e.requestId);
        if (a.status === "wartet" && !a.approvals.length) a.status = "arbeitet";
        break;
      case "result":
        this.onResult(a, e.ok, e.text, e.cost);
        return;
      case "error":
        this.push(a, "fehler", e.text);
        a.status = "fehler";
        break;
      case "closed":
        a.session = null;
        a.approvals = [];
        if (a.status === "arbeitet" || a.status === "wartet") {
          this.push(a, "fehler", "Die Sitzung wurde beendet.");
          a.status = "fehler";
        }
        break;
    }
    this.changed();
  }

  private onPermission(a: Agent, requestId: string, tool: string, input: Record<string, unknown>) {
    const critical = classify(tool, input) === "kritisch";
    const d = a.allowed.has(tool) && !critical ? "allow" : decide(a.buddy.perms, tool, input);
    const { title, detail } = describe(tool, input);
    if (d === "ask") {
      a.approvals.push({ id: requestId, tool, input, title, detail, critical });
      a.status = "wartet";
      return;
    }
    if (d === "deny") this.push(a, "info", `Gesperrt: ${title}${detail ? ` ${oneLine(detail, 100)}` : ""}`);
    a.session?.respond(requestId, d === "allow", input, d === "deny" ? DENIED : "");
  }

  /** Freigabe beantworten. «immer» gilt für dieses Werkzeug in dieser Sitzung, nie für wichtige Befehle. */
  approve(id: string, approvalId: string, allow: boolean, always = false) {
    const a = this.agents.get(id);
    const p = a?.approvals.find((x) => x.id === approvalId);
    if (!a || !p) return;
    a.approvals = a.approvals.filter((x) => x !== p);
    if (allow && always && !p.critical) a.allowed.add(p.tool);
    this.push(a, "info", `${allow ? "Erlaubt" : "Abgelehnt"}: ${p.title}${p.detail ? ` ${oneLine(p.detail, 100)}` : ""}`);
    a.session?.respond(p.id, allow, p.input, allow ? "" : "Vom Nutzer abgelehnt.");
    if (a.status === "wartet" && !a.approvals.length) a.status = "arbeitet";
    this.changed();
  }

  /** Alle offenen Freigaben, älteste zuerst über die Agenten in Team-Reihenfolge */
  pending(): { agent: string; approval: Pick<Approval, "id" | "title" | "detail" | "critical"> }[] {
    return this.buddies.flatMap((b) => (this.agents.get(b.id)?.approvals ?? []).map((p) => ({ agent: b.id, approval: p })));
  }

  private onResult(a: Agent, ok: boolean, text: string, cost: number) {
    a.cost += cost;
    a.approvals = [];
    if (!ok && text) this.push(a, "fehler", text);
    a.status = ok ? "fertig" : "fehler";
    a.open = false;
    const turn = a.turn;
    const job = a.job;
    a.job = undefined;
    // Dein Buddy verteilt Arbeit: Aufträge aus seiner Antwort gehen an die Teamkollegen
    if (ok && a.buddy.personal) this.delegate(a, turn);
    // Ein erledigter Auftrag geht als Ergebnis an den zurück, der ihn vergeben hat
    if (job) {
      const boss = this.buddies.find((b) => b.name === job.from);
      if (boss) this.send(boss.id, resultMessage(a.buddy.name, job.task, turn, ok), undefined, true);
    }
    const next = a.queue.shift();
    if (next) this.deliver(a, next.text, next.job, next.result);
    this.changed();
  }

  private delegate(boss: Agent, text: string) {
    const team = this.buddies.filter((b) => !b.personal && b !== PLAIN);
    const { text: clean, delegations } = parseDelegations(text, team.map((b) => b.name));
    if (!delegations.length) return;
    // Die Antwort ohne die Auftragsblöcke zeigen
    const last = [...boss.entries].reverse().find((e) => e.kind === "agent");
    if (last) last.text = clean;
    if (++boss.rounds > MAX_ROUNDS) {
      this.push(boss, "info", `Nach ${MAX_ROUNDS} Runden verteilt ${boss.buddy.name} keine weiteren Aufträge mehr. Schreib ihm, wie es weitergehen soll.`);
      return;
    }
    for (const d of delegations.slice(0, MAX_PER_TURN)) {
      const target = team.find((b) => b.name === d.to)!;
      this.push(boss, "auftrag", `An ${target.name}: ${d.task}`);
      this.send(target.id, taskMessage(boss.buddy.name, "", d.task), { from: boss.buddy.name, task: d.task });
    }
  }

  /** Neue Nachricht vom Nutzer an den Buddy setzt die Runden für Aufträge zurück */
  resetRounds(id: string) { const a = this.agents.get(id); if (a) a.rounds = 0; }

  stop(id: string) {
    const a = this.agents.get(id);
    if (!a) return;
    const s = a.session;
    a.session = null;
    a.approvals = [];
    a.queue = [];
    s?.stop();
    if (a.status === "arbeitet" || a.status === "wartet") { this.push(a, "info", "Angehalten."); a.status = "bereit"; }
    this.changed();
  }

  stopAll() { for (const id of this.agents.keys()) this.stop(id); }
}
