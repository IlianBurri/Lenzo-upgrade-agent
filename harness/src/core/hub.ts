// Der Kern von Lenzo im Terminal: alle Agenten eines Projekts an einer Stelle. Jeder Buddy hat höchstens eine
// Sitzung (Claude Code oder Codex mit dem Abo des Nutzers). Der Hub entscheidet über jede Rückfrage nach den drei
// Stufen (desktop/src/permissions.ts), sammelt den Verlauf und lässt deinen Buddy Arbeit ans Team verteilen
// (desktop/src/delegation.ts). Oberflächen lesen nur snapshot() und rufen send/approve/stop auf.
import { EventEmitter } from "node:events";
import path from "node:path";
import { ClaudeSession, type AgentSession, type ClaudeEvent } from "../agents/claude";
import { CodexSession } from "../agents/codex";
import { blockedTools, classify, decide, describe } from "../../../desktop/src/permissions";
import { redact, type SecretKind } from "../../../desktop/src/redact";
import { parseDelegations, resultMessage, taskMessage, teamBrief } from "../../../desktop/src/delegation";
import { loadBuddies, PLAIN, type Buddy } from "./buddies";
import { detectCheck, runCheck, treeKey, type Check } from "./check";
import { guardGitFile, hardenGitEnv, launchFor, runArgs, SANDBOX_NOTE, type Sandbox } from "./sandbox";
import { memoryPrompt } from "./memory";
import { leadingSkills, loadSkills, parseSkillProposals, saveSkill, skillBody, skillsPrompt, type Skill, type SkillProposal } from "./skills";
import { changes, cleanup, ensureWorktree, existingWorktree, gitRoot, takeOver, type Worktree } from "./worktree";

export type Status = "bereit" | "arbeitet" | "wartet" | "fertig" | "fehler";
export type EntryKind = "du" | "agent" | "werkzeug" | "info" | "fehler" | "auftrag" | "ergebnis";
export interface Entry { kind: EntryKind; text: string }
export interface Approval {
  id: string; tool: string; input: Record<string, unknown>; title: string; detail: string; critical: boolean;
  /** Vorschlag für einen Skill: wird von Lenzo selbst gespeichert, nicht vom Agenten */
  skill?: SkillProposal;
  /** Testlauf (/prüfen): startet Code des Agenten, darum nur mit deinem Ja */
  check?: { dir: string; /** Ordner, der im Container-Modus in den Container kommt */ mount: string; command: Check; /** Zustand vor der Frage, dahin geht es danach zurück */ prev: Status };
}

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
  queue: { text: string; job?: { from: string; task: string }; result?: boolean; shown?: string }[];
  allowed: Set<string>;
  rounds: number;
  /** Eigener Worktree des Buddys; ohne Git oder beim Agenten ohne Rolle: dein Checkout */
  worktree?: Worktree;
  /** Rohtext der offenen Antwort; angezeigt wird nur die geschwärzte Fassung, damit auch ein Schlüssel auffällt, der in Stücken ankommt */
  raw: string;
  /** Was in dieser Antwort geschwärzt wurde */
  hid: Set<SecretKind>;
  /** Füllstand des Kontextfensters (Token), `window` 0 = unbekannt */
  context: { used: number; window: number } | null;
  warned: boolean;
  budgetWarned?: boolean;
  /** Läuft gerade das Zusammenfassen für /aufräumen */
  compacting: boolean;
  /** Zusammenfassung aus der alten Sitzung, geht mit dem nächsten Auftrag in die frische */
  seed?: string;
  /** Sitzung beim Anbieter nach einem Absturz: die nächste Nachricht setzt dort fort, statt ohne Gedächtnis neu anzufangen */
  resume?: string;
  /** Zeitpunkt des letzten Lebenszeichens (Ereignis des Agenten) */
  lastEvent: number;
  stalled: boolean;
  /** Letzter Testlauf: für welchen Arbeitsstand und mit welchem Ergebnis */
  checked?: { key: string; ok: boolean; label: string };
}

/** Was eine Oberfläche von einem Agenten sieht */
export interface AgentView {
  id: string; name: string; title: string; color: string; personal: boolean;
  provider: string; model: string; status: Status; cost: number;
  /** `once`: nur ja oder nein, kein «für diese Sitzung immer» (Skill-Vorschläge) */
  entries: readonly Entry[]; approvals: readonly (Pick<Approval, "id" | "title" | "detail" | "critical"> & { once: boolean })[];
  started: boolean; last: string;
  /** Branch des eigenen Worktrees, leer wenn er in deinem Checkout arbeitet */
  branch: string;
  /** Wie voll das Kontextfenster ist, in Prozent; null, solange der Anbieter es nicht meldet */
  context: number | null;
  /** Kostenlimit dieser Sitzung in Dollar, null ohne Limit */
  budget: number | null;
}

export interface HubOptions {
  cwd: string;
  home: string;
  /** Andere Programme statt claude und codex (Tests mit Fake-Agenten) */
  commands?: { claude?: string; codex?: string };
  /** Buddies in eigenen Git-Worktrees (Standard), oder alle in deinem Checkout */
  worktrees?: boolean;
  /** So lange darf ein arbeitender Agent schweigen, bevor Lenzo es meldet (Standard 10 Minuten) */
  stallMs?: number;
  /** Container-Modus: Claude Code und Testläufe in einem Container statt auf deinem Rechner (sandbox.ts) */
  sandbox?: Sandbox;
}

const MAX_ENTRIES = 400;
const MAX_PER_TURN = 3;
const MAX_ROUNDS = 6;
const DEFAULT_WINDOW = 200_000;
/** Ab hier warnt Lenzo und bietet das Aufräumen an */
export const CONTEXT_WARN = 0.8;
const COMPACT_PROMPT = "Fasse den bisherigen Stand dieser Sitzung für eine frische Sitzung zusammen, höchstens 15 Zeilen: Ziel, was erledigt ist, was offen ist, wichtige Entscheidungen und die Dateien, um die es geht. Nur die Zusammenfassung, keine Werkzeuge.";
const DENIED = "Das ist für diesen Agenten gesperrt (Rechte in Lenzo). Mach ohne das weiter oder frag den Nutzer.";

const oneLine = (s: string, n = 160) => s.replace(/\s+/g, " ").trim().slice(0, n);

export class Hub extends EventEmitter {
  readonly buddies: Buddy[];
  private agents = new Map<string, Agent>();
  /** Wurzel des Git-Repos, null ohne Git: dann gibt es keine Worktrees */
  readonly root: string | null;

  constructor(private readonly opts: HubOptions) {
    super();
    this.buddies = [...loadBuddies(opts.cwd, opts.home), PLAIN];
    this.root = opts.worktrees === false ? null : gitRoot(opts.cwd);
    if (opts.sandbox) hardenGitEnv(process.env);
    // Wache: ein Agent, der arbeitet und lange nichts von sich hören lässt, hängt vielleicht. Lenzo meldet es einmal.
    const stallMs = opts.stallMs ?? 10 * 60_000;
    this.watch = setInterval(() => this.checkStalled(stallMs), Math.max(100, Math.min(30_000, stallMs / 2)));
    this.watch.unref();
  }

  private readonly watch: NodeJS.Timeout;

  private checkStalled(stallMs: number) {
    const now = Date.now();
    for (const a of this.agents.values()) {
      if (a.status !== "arbeitet" || a.stalled || now - a.lastEvent < stallMs) continue;
      a.stalled = true;
      const min = Math.max(1, Math.round((now - a.lastEvent) / 60_000));
      this.push(a, "info", `${a.buddy.name} hat seit ${stallMs < 60_000 ? "einer Weile" : `${min} Minuten`} nichts von sich hören lassen. Vielleicht hängt er. Warte oder halte ihn mit /stop ${a.buddy.name} an.`);
      this.changed();
    }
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
    a = { buddy, status: "bereit", entries: [], approvals: [], cost: 0, session: null, turn: "", open: false, queue: [], allowed: new Set(), rounds: 0, raw: "", hid: new Set(), context: null, warned: false, compacting: false, lastEvent: Date.now(), stalled: false };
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
        approvals: (a?.approvals ?? []).map(({ id, title, detail, critical, skill, check }) => ({ id, title, detail, critical, once: !!skill || !!check })),
        last: last ? oneLine(last.text) : "",
        branch: a?.worktree?.branch ?? "",
        context: a?.context ? Math.min(100, Math.round((a.context.used / (a.context.window || DEFAULT_WINDOW)) * 100)) : null,
        budget: b.budget ?? null,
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
    const limit = a.buddy.budget;
    if (limit && a.cost + 1e-9 >= limit) {
      this.push(a, "info", `Das Limit von $${limit.toFixed(2)} für diese Sitzung ist erreicht ($${a.cost.toFixed(2)} ausgegeben). ${a.buddy.name} nimmt nichts mehr an. Starte eine neue Sitzung oder erhöhe «budget» in der Datei des Buddys.`);
      this.changed();
      return;
    }
    // «/skill Auftrag»: der Agent bekommt die Anleitung mit, im Verlauf steht nur, was du geschrieben hast
    let shown: string | undefined;
    if (!job && !result) {
      const { used, rest } = leadingSkills(text, this.skills());
      if (used.length) {
        shown = text;
        text = [...used.map((s) => `Nutze dafür den Skill «${s.name}» (${s.file}):\n\n${skillBody(s)}`), rest || "Frag mich, wobei ich diesen Skill brauche."].join("\n\n---\n\n");
      }
    }
    if (a.status === "arbeitet" || a.status === "wartet") {
      a.queue.push({ text, job, result, shown });
      this.push(a, "info", `Wartet, bis ${a.buddy.name} fertig ist: ${oneLine(text, 80)}`);
      this.changed();
      return;
    }
    this.deliver(a, text, job, result, shown);
  }

  /** `result`: die Nachricht ist das Ergebnis eines Auftrags, kein Text vom Nutzer */
  private deliver(a: Agent, text: string, job?: { from: string; task: string }, result = false, shown?: string) {
    a.job = job;
    a.turn = "";
    this.push(a, job ? "auftrag" : result ? "ergebnis" : "du", job ? `Auftrag von ${job.from}: ${job.task}` : shown ?? text);
    if (a.seed) {
      text = `Stand aus der bisherigen Sitzung, zusammengefasst, damit der Kontext frisch bleibt:\n\n${a.seed}\n\n---\n\n${text}`;
      a.seed = undefined;
    }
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
    return [b.role, b.personal ? teamBrief(team) : "", memoryPrompt(this.opts.cwd, this.opts.home), skillsPrompt(this.skills())].filter(Boolean).join("\n\n");
  }

  /** Skills frisch von der Platte, damit neue sofort gelten */
  skills(): Skill[] { return loadSkills(this.opts.cwd, this.opts.home); }

  /** Ordner, in dem der Agent arbeitet: eigener Worktree für Buddies, sonst dein Checkout */
  private dirFor(a: Agent): string {
    if (!this.root || a.buddy === PLAIN) return this.opts.cwd;
    if (!a.worktree) {
      try {
        const wt = ensureWorktree(this.root, this.opts.home, a.buddy.id);
        a.worktree = { dir: wt.dir, branch: wt.branch };
        this.push(a, "info", wt.created
          ? `Arbeitet in eigenem Worktree auf ${wt.branch}, ab deinem letzten Commit. Mit /übernehmen ${a.buddy.name} holst du die Arbeit zu dir.`
          : `Arbeitet weiter in seinem Worktree auf ${wt.branch}.`);
      } catch (e) {
        this.push(a, "fehler", `Kein eigener Worktree möglich (${oneLine(String((e as Error).message ?? e), 120)}). ${a.buddy.name} arbeitet in deinem Checkout.`);
        return this.opts.cwd;
      }
    }
    this.guardTree(a, a.worktree.dir);
    // Unterordner des Projekts im Worktree wiederfinden (lenzo in einem Unterordner gestartet)
    const rel = path.relative(this.root, this.opts.cwd);
    return path.join(a.worktree.dir, rel);
  }

  private start(a: Agent): AgentSession {
    const b = a.buddy;
    const cwd = this.dirFor(a);
    const on = (e: ClaudeEvent) => this.onEvent(a, session, e);
    const sandbox = this.opts.sandbox && b.provider !== "codex" ? this.opts.sandbox : undefined;
    const systemPrompt = [this.systemPrompt(b), sandbox ? SANDBOX_NOTE : ""].filter(Boolean).join("\n\n") || undefined;
    const resume = a.resume;
    a.resume = undefined;
    const session: AgentSession = b.provider === "codex"
      ? new CodexSession({ cwd, perms: b.perms, model: b.model, command: this.opts.commands?.codex, systemPrompt, resume }, on)
      : new ClaudeSession({
        cwd, mode: "default", model: b.model, blocked: blockedTools(b.perms), command: this.opts.commands?.claude, systemPrompt, resume,
        launch: sandbox ? launchFor(sandbox, { mount: a.worktree?.dir ?? this.opts.cwd, workdir: cwd }) : undefined,
      }, on);
    return session;
  }

  private onEvent(a: Agent, session: AgentSession, e: ClaudeEvent) {
    // Ereignisse einer alten, schon ersetzten Sitzung zählen nicht
    if (a.session !== session) return;
    a.lastEvent = Date.now();
    a.stalled = false;
    switch (e.type) {
      case "text": {
        a.turn += e.text;
        const last = a.entries.at(-1);
        const hide = (k: SecretKind) => a.hid.add(k);
        if (a.open && last?.kind === "agent") { a.raw += e.text; last.text = redact(a.raw, hide); }
        else { a.raw = e.text; this.push(a, "agent", redact(a.raw, hide)); a.open = true; }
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
      case "usage": {
        const prev = a.context;
        a.context = { used: e.used >= 0 ? e.used : prev?.used ?? 0, window: e.window ?? prev?.window ?? 0 };
        break;
      }
      case "error":
        this.push(a, "fehler", redact(e.text));
        a.status = "fehler";
        break;
      case "closed":
        a.session = null;
        a.approvals = [];
        if (a.status === "arbeitet" || a.status === "wartet") {
          // Abgestürzt mitten im Auftrag: die Sitzung beim Anbieter merken, damit die nächste Nachricht dort weitermacht
          a.resume = session.resumeId;
          this.push(a, "fehler", a.resume
            ? `Die Sitzung wurde unerwartet beendet. Deine nächste Nachricht setzt dort fort, wo ${a.buddy.name} stand.`
            : "Die Sitzung wurde unerwartet beendet.");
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
    if (p.check) {
      const { dir, mount, command, prev } = p.check;
      if (!allow) {
        this.push(a, "info", "Testlauf abgelehnt.");
        a.status = prev;
        this.drain(a);
        this.changed();
        return;
      }
      this.push(a, "info", `Tests laufen: ${command.label} …`);
      a.status = "arbeitet";
      a.lastEvent = Date.now();
      this.changed();
      const sb = this.opts.sandbox;
      const launch = sb ? { command: sb.runtime, args: runArgs(sb, { mount, workdir: dir, network: "none" }) } : undefined;
      void runCheck(dir, command, undefined, launch).then((r) => {
        const how = r.timedOut ? "Zeit abgelaufen (5 Minuten)" : r.code === null ? "nicht gestartet" : `Exit ${r.code}`;
        a.checked = { key: treeKey(dir), ok: r.ok, label: command.label };
        if (r.ok) this.push(a, "info", `Geprüft: ${command.label} bestanden (${r.seconds} s).`);
        else this.push(a, "fehler", `${command.label} fehlgeschlagen (${how}, ${r.seconds} s):\n${r.tail}`);
        a.status = r.ok ? "fertig" : "fehler";
        this.drain(a);
        this.changed();
      });
      return;
    }
    if (p.skill) {
      if (allow) {
        try { this.push(a, "info", `Skill gespeichert: ${saveSkill(this.opts.cwd, this.opts.home, p.skill)}`); }
        catch (e) { this.push(a, "fehler", `Skill nicht gespeichert: ${String((e as Error).message ?? e)}`); }
      } else this.push(a, "info", `Skill «${p.skill.name}» verworfen.`);
      // Der Agent war schon fertig: danach geht es mit wartenden Nachrichten weiter
      if (a.status === "wartet" && !a.approvals.length) {
        a.status = "fertig";
        const next = a.queue.shift();
        if (next) this.deliver(a, next.text, next.job, next.result, next.shown);
      }
      this.changed();
      return;
    }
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
    if (!ok && text) this.push(a, "fehler", redact(text));
    a.status = ok ? "fertig" : "fehler";
    a.open = false;
    const job = a.job;
    a.job = undefined;
    // Ab hier arbeiten Aufträge, Skills und Ergebnisse an andere Agenten nur noch mit der geschwärzten Antwort
    a.turn = redact(a.turn, (k) => a.hid.add(k));
    if (a.hid.size) {
      this.push(a, "info", `Lenzo hat in dieser Antwort verborgen: ${[...a.hid].join(", ")}. Weder Verlauf noch andere Agenten sehen den Wert.`);
      a.hid.clear();
    }
    if (a.compacting) return this.finishCompact(a, ok);
    this.warnContext(a);
    this.warnBudget(a);
    const turn = ok ? this.proposeSkills(a, a.turn) : a.turn;
    // Dein Buddy verteilt Arbeit: Aufträge aus seiner Antwort gehen an die Teamkollegen
    if (ok && a.buddy.personal) this.delegate(a, turn);
    // Ein erledigter Auftrag geht als Ergebnis an den zurück, der ihn vergeben hat
    if (job) {
      const boss = this.buddies.find((b) => b.name === job.from);
      if (boss) this.send(boss.id, resultMessage(a.buddy.name, job.task, turn, ok), undefined, true);
    }
    const next = a.queue.shift();
    if (next && !a.approvals.length) this.deliver(a, next.text, next.job, next.result, next.shown);
    else if (next) a.queue.unshift(next);
    this.changed();
  }

  /** Skill-Vorschläge aus der Antwort als Freigaben anbieten; gespeichert wird erst bei «erlauben» */
  private proposeSkills(a: Agent, turn: string): string {
    const { text, proposals } = parseSkillProposals(turn);
    if (!proposals.length) return turn;
    const last = [...a.entries].reverse().find((e) => e.kind === "agent");
    if (last) last.text = text;
    const known = new Set(this.skills().map((s) => s.name));
    for (const [i, p] of proposals.slice(0, 3).entries()) {
      a.approvals.push({
        id: `skill-${Date.now().toString(36)}-${i}`, tool: "lenzo-skill", input: {}, critical: false, skill: p,
        title: known.has(p.name) ? `Skill «${p.name}» verbessern` : `Neuen Skill «${p.name}» speichern`,
        detail: `${p.description} (${p.scope === "projekt" ? "im Projekt, fürs Team" : "für dich"})`,
      });
    }
    a.status = "wartet";
    return text;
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

  /** Meldet, wenn das Kostenlimit der Sitzung fast oder ganz erreicht ist */
  private warnBudget(a: Agent) {
    const limit = a.buddy.budget;
    if (!limit) return;
    if (a.cost + 1e-9 >= limit) this.push(a, "info", `Das Limit von $${limit.toFixed(2)} für diese Sitzung ist erreicht ($${a.cost.toFixed(2)}). ${a.buddy.name} nimmt keine weiteren Aufträge an.`);
    else if (a.cost + 1e-9 >= limit * 0.8 && !a.budgetWarned) { a.budgetWarned = true; this.push(a, "info", `Von $${limit.toFixed(2)} Limit sind $${a.cost.toFixed(2)} verbraucht.`); }
  }

  /** Warnt einmal, wenn das Kontextfenster fast voll ist */
  private warnContext(a: Agent) {
    const pct = this.snapshot().find((v) => v.id === a.buddy.id)?.context;
    if (pct === null || pct === undefined || a.warned || pct < CONTEXT_WARN * 100) return;
    a.warned = true;
    this.push(a, "info", `Der Kontext von ${a.buddy.name} ist zu ${pct} % voll. Je voller, desto schlechter denkt er. Mit /kontext fasse ich den Stand zusammen und starte frisch.`);
  }

  /**
   * Kontext aufräumen (/kontext): der Agent fasst den Stand zusammen, die Sitzung wird beendet und die nächste startet frisch mit
   * dieser Zusammenfassung. Der Verlauf bleibt sichtbar, Worktree und Dateien bleiben, wie sie sind.
   */
  compact(id: string): { ok: boolean; text: string } {
    const a = this.agents.get(id);
    const name = this.buddies.find((b) => b.id === id)?.name ?? id;
    if (a && (a.status === "arbeitet" || a.status === "wartet")) return { ok: false, text: `${name} arbeitet noch. Warte, bis er fertig ist, oder /stop ${name}.` };
    if (!a?.session || !a.entries.some((e) => e.kind === "agent")) return { ok: false, text: `Bei ${name} gibt es nichts aufzuräumen.` };
    a.compacting = true;
    this.deliver(a, COMPACT_PROMPT, undefined, false, "Kontext aufräumen: Stand zusammenfassen");
    return { ok: true, text: `${name} fasst den Stand zusammen …` };
  }

  private finishCompact(a: Agent, ok: boolean) {
    a.compacting = false;
    if (!ok || !a.turn.trim()) {
      this.push(a, "fehler", "Die Zusammenfassung hat nicht geklappt. Die Sitzung läuft unverändert weiter.");
      this.changed();
      return;
    }
    const old = a.session;
    a.session = null;
    old?.stop();
    a.seed = a.turn.trim();
    a.context = null;
    a.warned = false;
    this.push(a, "info", "Kontext aufgeräumt. Der nächste Auftrag startet frisch und nimmt diese Zusammenfassung mit.");
    const next = a.queue.shift();
    if (next) this.deliver(a, next.text, next.job, next.result, next.shown);
    this.changed();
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

  stopAll() { for (const id of this.agents.keys()) this.stop(id); clearInterval(this.watch); }

  /** Neue Sitzung: anhalten und den Verlauf leeren. Der Worktree mit seiner Arbeit bleibt. */
  reset(id: string) {
    const a = this.agents.get(id);
    if (!a) return;
    const s = a.session;
    a.session = null;
    this.agents.delete(id);
    s?.stop();
    this.changed();
  }

  /**
   * Container-Modus: der Agent kann die Datei «.git» seiner Kopie umbiegen. Vor jedem Git-Aufruf auf deinem Rechner
   * stellt Lenzo sie wieder her, sonst würde Git dort Hooks oder Konfiguration des Agenten ausführen.
   */
  private guardTree(a: Agent | undefined, dir: string) {
    if (!this.opts.sandbox || !this.root) return;
    if (guardGitFile(this.root, dir) && a) this.push(a, "info", `${a.buddy.name} hat die Git-Verknüpfung seiner Kopie verändert. Lenzo hat sie zurückgesetzt.`);
  }

  /** Wartende Nachrichten abarbeiten, sobald der Agent frei ist */
  private drain(a: Agent) {
    if (a.status === "arbeitet" || a.status === "wartet") return;
    const next = a.queue.shift();
    if (next) this.deliver(a, next.text, next.job, next.result, next.shown);
  }

  /** Ordner, in dem Tests laufen: der Worktree des Buddys (im selben Unterordner wie du), sonst dein Ordner */
  private checkDir(id: string): string {
    const wt = this.worktreeOf(id);
    return wt && this.root ? path.join(wt.dir, path.relative(this.root, this.opts.cwd)) : this.opts.cwd;
  }

  /**
   * Prüfen statt glauben: die Tests des Projekts im Worktree des Buddys laufen lassen. Startet Code des Agenten,
   * darum kommt zuerst eine Freigabe mit dem Befehl und dem, was er wirklich startet.
   */
  verify(id: string): { ok: boolean; text: string } {
    const b = this.buddies.find((x) => x.id === id);
    if (!b) return { ok: false, text: `Unbekannter Agent: ${id}` };
    const a = this.agent(id);
    if (a.status === "arbeitet" || a.status === "wartet") return { ok: false, text: `${b.name} arbeitet noch. Warte, bis er fertig ist, oder /stop ${b.name}.` };
    const dir = this.checkDir(id);
    const mount = this.worktreeOf(id)?.dir ?? this.opts.cwd;
    const command = detectCheck(dir);
    if (!command) return { ok: false, text: "Kein Testbefehl gefunden (package.json mit «test», Cargo.toml, go.mod oder pytest)." };
    a.approvals.push({
      id: `check-${Date.now().toString(36)}`, tool: "lenzo-check", input: {}, critical: false,
      title: `Tests von ${b.name} ausführen: ${command.label}`,
      detail: redact(`In ${dir}. Startet: ${command.runs}. Die Tests führen Code aus, den ${b.name} geschrieben hat.`),
      check: { dir, mount, command, prev: a.status },
    });
    a.status = "wartet";
    this.changed();
    return { ok: true, text: `Freigabe nötig: ${command.label} in der Kopie von ${b.name}. Erlauben mit j, ablehnen mit n.` };
  }

  /** Worktree eines Buddys, auch wenn er in dieser Sitzung noch nicht gestartet wurde */
  private worktreeOf(id: string): Worktree | null {
    if (!this.root) return null;
    const b = this.buddies.find((x) => x.id === id);
    if (!b || b === PLAIN) return null;
    const a = this.agents.get(id);
    const wt = a?.worktree ?? existingWorktree(this.root, this.opts.home, id);
    if (wt) this.guardTree(a, wt.dir);
    return wt;
  }

  /** Was ein Buddy in seinem Worktree geändert hat, als kurzer Text */
  diff(id: string): string {
    const b = this.buddies.find((x) => x.id === id);
    const wt = this.worktreeOf(id);
    if (!b || !wt) return this.root ? `${b?.name ?? id} arbeitet in deinem Checkout.` : "Kein Git-Repo: alle arbeiten in deinem Ordner.";
    const c = changes(this.root!, wt);
    if (!c.files.length && !c.commits) return `${b.name} hat auf ${wt.branch} nichts geändert.`;
    return [`${b.name} auf ${wt.branch}: ${c.files.length} offene Datei${c.files.length === 1 ? "" : "en"}, ${c.commits} neue Commit${c.commits === 1 ? "" : "s"}.`, c.stat].filter(Boolean).join("\n");
  }

  /** Arbeit eines Buddys in deinen Branch übernehmen. Nicht während er arbeitet. */
  takeOver(id: string): { ok: boolean; text: string } {
    const b = this.buddies.find((x) => x.id === id);
    const a = this.agents.get(id);
    const wt = this.worktreeOf(id);
    if (!b || !wt) return { ok: false, text: `${b?.name ?? id} hat keinen eigenen Worktree.` };
    if (a && (a.status === "arbeitet" || a.status === "wartet")) return { ok: false, text: `${b.name} arbeitet noch. Warte, bis er fertig ist, oder /stop ${b.name}.` };
    // Vor dem Übernehmen sagen, ob dieser Stand geprüft ist: Behauptungen des Agenten ersetzen keinen Testlauf
    const same = a?.checked && a.checked.key === treeKey(this.checkDir(id));
    const note = same ? `${a!.checked!.ok ? "Geprüft" : "ACHTUNG, Prüfung fehlgeschlagen"}: ${a!.checked!.label}.` : `Nicht geprüft: /prüfen ${b.name} lässt die Tests laufen.`;
    const r = takeOver(this.root!, wt, b.name);
    const out = { ok: r.ok, text: `${note}\n${r.text}` };
    if (a) { this.push(a, r.ok ? "info" : "fehler", out.text); this.changed(); }
    return out;
  }

  /** Worktree entfernen, wenn nichts verloren geht */
  cleanup(id: string): { ok: boolean; text: string } {
    const b = this.buddies.find((x) => x.id === id);
    const a = this.agents.get(id);
    const wt = this.worktreeOf(id);
    if (!b || !wt) return { ok: false, text: `${b?.name ?? id} hat keinen eigenen Worktree.` };
    if (a?.session) this.stop(id);
    const r = cleanup(this.root!, wt, b.name);
    if (r.ok && a) { a.worktree = undefined; this.push(a, "info", r.text); this.changed(); }
    return r;
  }
}
