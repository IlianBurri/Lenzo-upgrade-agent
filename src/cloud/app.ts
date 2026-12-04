// Die API für den Betrieb auf Vercel. Gleiche Routen wie src/server/index.ts, damit
// die Weboberfläche dieselbe bleibt. Unterschiede: alles liegt in Postgres, Repos sind
// GitHub-Adressen statt Ordner, und Läufe gehören nicht dem Server, sondern einer
// Sandbox. Nichts hier darf länger laufen als eine Function, darum die Rückmeldungen.
import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import semver from "semver";
import { fetchChangelog, registryInfo } from "../changelog.js";
import { MAX_TASK_CHARS, taskTitle } from "../task.js";
import { DEFAULT_SETTINGS, DEFAULT_TOOLS } from "../defaults.js";
import { describeSchedule, nextRun, validSchedule } from "../server/schedule.js";
import type { AgentProfile, Job, LogLine, Repo, Run, RunDetail, Settings } from "../server/types.js";
import type { Db, Kind } from "./db.js";
import { fullNameFromUrl, type DesktopRelease, type GithubApi, type RepoFacts } from "./github.js";
import { RUN_LIMIT_MS, sandboxName, type SandboxApi, type WorkerConfig } from "./sandbox.js";
import type { Identity } from "./auth.js";
import { verifyActionsToken, workflowYaml, type ActionsClaims } from "./actions.js";
import { AGENT_SECRETS, checkSecretValue, isAgentSecret, sealSecret } from "./secrets.js";
import { MEMBER_LIMITS } from "./limits.js";
import { TEMPLATES } from "./templates.js";
import { EMPTY_BLUEPRINT, parseBlueprint, type Blueprint } from "./blueprint.js";
import { backupPath, sealBackup } from "./backup.js";
import { mcpHandle } from "./mcp.js";

export class HttpError extends Error {
  /** extra: zusätzliche Felder im Fehler-Body, z. B. der aktuelle Stand bei 409 */
  constructor(public status: number, message: string, public extra?: Record<string, unknown>) { super(message); }
}

/**
 * Technische Fehler (GitHub, Netz) als Satz, den Nutzer verstehen. Undefined, wenn nichts passt.
 * Die Rohmeldung bleibt im Server-Log, im Browser steht sie nie (sie enthält Adressen und Antworten).
 */
export function friendlyError(err: unknown): string | undefined {
  const msg = (err as Error)?.message ?? "";
  const gh = msg.match(/GitHub antwortet (\d+)/);
  if (gh) {
    const status = Number(gh[1]);
    if (status === 401) return "GitHub hat deine Anmeldung nicht akzeptiert. Melde dich bei Lenzo ab und wieder an.";
    if ((status === 403 || status === 429) && /rate limit/i.test(msg)) return "GitHub bremst gerade, weil zu viele Anfragen kamen. Versuch es in ein paar Minuten nochmal.";
    if (status === 403) return "GitHub erlaubt das deinem Konto nicht. Prüfe, ob du in diesem Repo Schreibrechte hast.";
    if (status === 404) return "GitHub findet das Repo oder den Branch nicht, oder dein Konto hat keinen Zugriff darauf.";
    if (status === 409 || status === 422) return "GitHub hat die Änderung abgelehnt, zum Beispiel weil es den Branch oder Pull Request schon gibt.";
    if (status >= 500) return "GitHub hat gerade Probleme. Versuch es später nochmal.";
    return "GitHub hat die Anfrage abgelehnt.";
  }
  const vc = msg.match(/Vercel antwortet (\d+)/);
  if (vc) {
    const status = Number(vc[1]);
    if (status === 401 || status === 403) return "Vercel erlaubt Lenzo das nicht. Dem Vercel-Token (VERCEL_TOKEN) fehlt die Berechtigung, oder es gehört zu einem anderen Team.";
    if (status === 409) return "Bei Vercel gibt es schon ein Projekt mit diesem Namen. Wähl einen anderen Namen.";
    if (/repository|github|install/i.test(msg)) return "Vercel hat keinen Zugriff auf das neue GitHub-Repo. Gib der Vercel-App auf GitHub Zugriff auf alle Repos.";
    return "Vercel hat die Anfrage abgelehnt. Versuch es nochmal.";
  }
  // Auch wer sich mit Google angemeldet hat, landet hier: Bauplan geht ohne GitHub, Managen braucht es
  if (/Clerk hat kein GitHub-Token/.test(msg)) return "Dein Lenzo-Konto ist nicht mit GitHub verbunden. Verbinde es unter Managen → Repos mit «GitHub verbinden». Der Bauplan geht auch ohne.";
  if (/fetch failed|ECONNRESET|ETIMEDOUT|ENOTFOUND|CONNECT_TIMEOUT|socket hang up/i.test(msg)) return "Ein Dienst war gerade nicht erreichbar. Versuch es gleich nochmal.";
  return undefined;
}
const GENERIC_ERROR = "Etwas ist schiefgelaufen. Versuch es nochmal. Wenn es bleibt, schreib an lenzoupgrade.ai@gmail.com.";

export interface ApiRequest { method: string; path: string; query: URLSearchParams; authorization?: string; body: any; ip?: string }
export interface ApiResponse { status: number; body: unknown }
export interface Device { id: string; name: string; version: string; lastSeen: string }

export interface Deps {
  db: Db;
  github: GithubApi;
  sandbox: SandboxApi;
  verify(authorization: string | undefined): Promise<Identity | null>;
  /** Irgendein angemeldetes Konto (für die Warteliste), ohne Besitzer-Prüfung */
  identify?(authorization: string | undefined): Promise<{ userId: string; email: string } | null>;
  githubToken(userId: string): Promise<string>;
  /** Öffentliche Adresse dieser Installation, dorthin melden sich die Sandboxes */
  publicUrl: string;
  /** Frühere Adressen. Workflows, die damals eingerichtet wurden, melden sich noch dort. */
  oldUrls?: string[];
  cronSecret?: string;
  /** Tägliches, verschlüsseltes Backup in ein privates Repo des Admins (backup.ts). Ohne beide Werte kein Backup. */
  backup?: { repo: string; publicKey: string };
  /** Unerwartete Fehler (500) melden, z. B. an Sentry (report.ts) */
  reportError?(err: unknown, tags: Record<string, string>): Promise<void>;
  env: { apiKey: boolean; openaiKey: boolean };
  /** Release Notes holen; Standard: npm-Registry und GitHub-Releases mit dem Token des Kontos */
  changelog?: (pkg: string, from: string, to: string, githubToken: string) => Promise<string>;
  /** OIDC-Token eines Workflows prüfen; Standard: Signatur von GitHub, Zielgruppe publicUrl */
  verifyActions?: (token: string) => Promise<ActionsClaims | null>;
  /** GitHub-Anmeldung der Desktop-App: Client-ID ist öffentlich, den Code tauscht der Server mit dem geheimen Schlüssel */
  desktopGithub?: { clientId: string; exchange(form: Record<string, string>): Promise<{ access_token?: string; error?: string; error_description?: string }> };
  /** Installer der Desktop-App als GitHub-Release im privaten Repo (desktopReleases in github.ts) */
  desktopReleases?: { latest(token: string): Promise<DesktopRelease | null>; downloadUrl(token: string, assetId: number): Promise<string>; assetText(token: string, assetId: number): Promise<string> };
}

interface Ctx { params: Record<string, string>; body: any; query: URLSearchParams; identity: Identity }
interface Member { userId: string; email: string; addedAt: string }
type Handler = (c: Ctx) => unknown | Promise<unknown>;

const newId = () => randomUUID().slice(0, 8);
const now = () => new Date().toISOString();
const sha256 = (s: string) => createHash("sha256").update(s).digest();
const OWNER = "owner";
/** Wie lange ein Anmelde-Code für Lenzo IDE gilt */
const IDE_CODE_TTL = 5 * 60_000;
interface IdeKey { id: string; hash: string; device: string; createdAt: string }
/** Antworten der Einrichtung nach der ersten Anmeldung: nur diese Werte werden gespeichert */
const PROFILE_CHOICES = {
  experience: ["none", "some", "pro"],
  goals: ["website", "webapp", "mobile", "repo"],
  source: ["instagram", "tiktok", "youtube", "google", "friends", "other"],
  language: ["de", "en"],
} as const;
export interface Profile {
  experience?: string; goals?: string[]; source?: string; sourceOther?: string; language?: string;
  /** Einrichtung abgeschlossen oder übersprungen */
  onboardedAt?: string; skipped?: boolean;
}
/** Günstiges Modell über OpenCode und OpenRouter, als Auswahl für eigene Agents */
const LENZO_MODEL = "openrouter/deepseek/deepseek-v4.1-flash-1017";
/** Einträge pro Stunde und IP im öffentlichen Wartelisten-Formular */
const WAITLIST_PER_HOUR = 5;
const SETTINGS = "ui";
const RESULT_STATUS = ["green", "red", "noop"];
const FACTS_TTL_MS = 60_000;
/** So lange darf ein gestarteter Workflow brauchen, bis er sich meldet (Warteschlange bei GitHub) */
const CLAIM_LIMIT_MS = 15 * 60_000;

// Modelle stehen fest: eine Abfrage beim Anbieter bräuchte das Agent-SDK in der Function
const CLAUDE_MODELS = [
  { value: "claude-opus-5-5", label: "Opus 5.5" },
  { value: "claude-sonnet-5-5", label: "Sonnet 5.5" },
  { value: "claude-haiku-5-5", label: "Haiku 5.5" },
];

const str = (v: unknown, field: string, { required = true, max = 200 } = {}) => {
  if (v === undefined || v === null || v === "") {
    if (required) throw new HttpError(400, `«${field}» fehlt.`);
    return "";
  }
  if (typeof v !== "string" || v.length > max) throw new HttpError(400, `«${field}» ist ungültig.`);
  return v.trim();
};
const num = (v: unknown, field: string, min: number, max: number) => {
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) throw new HttpError(400, `«${field}» muss zwischen ${min} und ${max} liegen.`);
  return n;
};
const strList = (v: unknown, field: string) => {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.some((x) => typeof x !== "string" || x.length > 500)) throw new HttpError(400, `«${field}» ist ungültig.`);
  return (v as string[]).map((x) => x.trim()).filter(Boolean);
};
const need = <T>(value: T | undefined | null, what: string): T => {
  if (value === undefined || value === null) throw new HttpError(404, `${what} nicht gefunden.`);
  return value;
};
const splitPackage = (spec: string): [string, string | undefined] => {
  const at = spec.lastIndexOf("@");
  return at > 0 ? [spec.slice(0, at), spec.slice(at + 1)] : [spec, undefined];
};
const isActive = (r: Run) => r.status === "queued" || r.status === "running";
const newestFirst = (a: Run, b: Run) => b.createdAt.localeCompare(a.createdAt);

export function createApp(deps: Deps) {
  const { db, github, sandbox } = deps;
  const factsCache = new Map<string, { at: number; facts: RepoFacts }>();


  /** Einstellungen gehören jedem Konto selbst */
  const settings = async (userId: string): Promise<Settings> =>
    ({ ...DEFAULT_SETTINGS, ...await db.get<Partial<Settings>>("settings", `${SETTINGS}:${userId}`) });
  const fullName = (repo: Repo) => need(fullNameFromUrl(repo.url ?? ""), "GitHub-Adresse");

  /** Der Admin (RELVO_OWNER_GITHUB) bei seiner letzten Anmeldung. Einträge ohne owner gehören ihm. */
  const adminId = async () => (await db.get<{ userId: string }>("settings", OWNER))?.userId ?? "";
  const ownerOf = async (doc: { owner?: string }) => doc.owner ?? await adminId();

  /** Für Abläufe ohne Anfrage (Cron, Rückmeldung eines Laufs): das GitHub-Token dessen, dem der Eintrag gehört */
  const tokenFor = async (doc: { owner?: string }) => {
    const userId = await ownerOf(doc);
    if (!userId) throw new HttpError(409, "Bitte einmal im Dashboard anmelden, damit Lenzo dein GitHub-Konto kennt.");
    return deps.githubToken(userId);
  };

  /** Ein Eintrag dieses Kontos. Fremde gelten als nicht vorhanden, damit niemand fremde IDs ausprobieren kann. */
  const own = async <T extends { owner?: string }>(kind: Kind, id: string, identity: Identity, what: string): Promise<T> => {
    const doc = await db.get<T>(kind, id);
    if (!doc || doc.owner !== identity.userId) throw new HttpError(404, `${what} nicht gefunden.`);
    return doc;
  };
  const mine = async <T extends { owner?: string }>(kind: Kind, identity: Identity) =>
    (await db.all<T>(kind)).filter((d) => d.owner === identity.userId);

  const isAdmin = async (userId: string) => userId === await adminId();
  /** Skills, die ein Konto «für alle Projekte» eingeschaltet hat */

  /** Läufe, die dieses Konto heute (UTC) angelegt hat */
  const runsToday = async (owner: string) => {
    const day = now().slice(0, 10);
    let n = 0;
    for (const r of await db.all<Run>("run")) if (r.createdAt.slice(0, 10) === day && await ownerOf(r) === owner) n++;
    return n;
  };
  /** Wie viele Läufe darf dieses Konto heute noch anlegen? Der Admin unbegrenzt. */
  const runsLeftToday = async (owner: string) =>
    await isAdmin(owner) ? Infinity : Math.max(0, MEMBER_LIMITS.runsPerDay - await runsToday(owner));
  const needRunQuota = async (owner: string) => {
    if (await runsLeftToday(owner) < 1) {
      throw new HttpError(429, `Tageslimit erreicht: höchstens ${MEMBER_LIMITS.runsPerDay} Läufe pro Tag. Morgen geht es weiter.`);
    }
  };

  /** Einmalig: alte Einträge ohne Besitzer dem Admin zuordnen, seine Einstellungen übernehmen */
  const migrateOwners = async (admin: string) => {
    if (await db.get("settings", "owners-v1")) return;
    for (const kind of ["repo", "agent", "job", "run"] as const) {
      for (const doc of await db.all<{ id: string; owner?: string }>(kind)) {
        if (!doc.owner) await db.put(kind, doc.id, { ...doc, owner: admin });
      }
    }
    const old = await db.get<Settings>("settings", SETTINGS);
    if (old && !await db.get("settings", `${SETTINGS}:${admin}`)) await db.put("settings", `${SETTINGS}:${admin}`, old);
    await db.put("settings", "owners-v1", { at: now() });
  };

  const repoFacts = async (repo: Repo, token: string) => {
    const name = fullName(repo);
    const cached = factsCache.get(name);
    if (cached && Date.now() - cached.at < FACTS_TTL_MS) return cached.facts;
    const facts = await github.facts(token, name);
    factsCache.set(name, { at: Date.now(), facts });
    return facts;
  };

  const repoInfo = async (repo: Repo, token: string) => {
    try {
      return { ...repo, exists: true, dirty: false, ...await repoFacts(repo, token) };
    } catch {
      return {
        ...repo, exists: false, dirty: false, packageManager: "npm", branch: "", detectedChecks: [],
        packageJsonCount: 0, upgradeBranches: [], workflow: false,
      };
    }
  };

  const agents = async (identity: Identity) => {
    const list = await mine<AgentProfile>("agent", identity);
    if (list.length) return list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const standard: AgentProfile = {
      id: newId(), owner: identity.userId, name: "Standard", description: "Voreinstellungen wie in der CLI",
      model: "", budgetUsd: 2, rounds: 3, maxTurns: 60, allowedTools: DEFAULT_TOOLS, instructions: "", createdAt: now(),
    };
    await db.put("agent", standard.id, standard);
    return [standard];
  };

  const agentFromBody = (b: any): Omit<AgentProfile, "id" | "createdAt"> => ({
    name: str(b.name, "Name", { max: 80 }),
    description: str(b.description, "Beschreibung", { required: false, max: 500 }),
    provider: b.provider === "codex" || b.provider === "opencode" ? b.provider : "claude",
    model: str(b.model, "Modell", { required: false, max: 100 }),
    budgetUsd: num(b.budgetUsd, "Budget", 0.05, 50),
    rounds: num(b.rounds, "Runden", 1, 10),
    maxTurns: num(b.maxTurns, "Max. Schritte", 5, 300),
    allowedTools: b.allowedTools === undefined ? DEFAULT_TOOLS : strList(b.allowedTools, "Tools"),
    instructions: str(b.instructions, "Anweisungen", { required: false, max: 10_000 }),
  });

  const jobFromBody = async (b: any, identity: Identity): Promise<Omit<Job, "id" | "createdAt">> => {
    const repoId = str(b.repoId, "Repo");
    const agentId = str(b.agentId, "Agent");
    await own("repo", repoId, identity, "Repo");
    await own("agent", agentId, identity, "Agent");
    if (!validSchedule(b.schedule)) throw new HttpError(400, "Zeitplan ist ungültig.");
    // Der Cron weckt Lenzo nur einmal am Tag (vercel.json, 05:00 UTC): keine Intervalle, Uhrzeit fest 06:00
    if (b.schedule.kind === "interval") throw new HttpError(400, "Zeitpläne laufen hier täglich oder wöchentlich, Intervalle gibt es nicht.");
    if ("time" in b.schedule) b.schedule = { ...b.schedule, time: "06:00" };
    if (b.step !== "next" && b.step !== "latest") throw new HttpError(400, "«Schritt» muss next oder latest sein.");
    const packages = strList(b.packages, "Pakete");
    if (packages.some((p) => !/^(@[\w.-]+\/)?[\w.-]+(@[\w.-]+)?$/.test(p))) throw new HttpError(400, "Ungültiger Paketname.");
    const enabled = b.enabled !== false;
    return {
      name: str(b.name, "Name", { max: 80 }), repoId, agentId, packages, step: b.step,
      maxPackages: num(b.maxPackages ?? 3, "Max. Pakete", 1, 50),
      schedule: b.schedule, enabled,
      nextRunAt: enabled ? nextRun(b.schedule)?.toISOString() : undefined,
    };
  };

  const withScheduleText = (job: Job) => ({ ...job, scheduleText: describeSchedule(job.schedule) });

  // ------------------------------------------------------------ Läufe

  const saveRun = (run: Run) => db.put("run", run.id, run);

  const finishRun = async (run: Run, patch: Partial<Run>) => {
    const finishedAt = now();
    Object.assign(run, patch, {
      liveUrl: undefined,
      finishedAt, durationMs: run.startedAt ? Date.parse(finishedAt) - Date.parse(run.startedAt) : 0,
    });
    await saveRun(run);
    await db.del("runtoken", run.id);
    await dispatch();
  };

  /** Ein Lauf, der sich nie gemeldet hat, ist nach seinem Zeitlimit tot */
  const sweep = async (runs: Run[]) => {
    for (const run of runs) {
      if (run.status !== "running" || !run.startedAt) continue;
      const age = Date.now() - Date.parse(run.startedAt);
      if (run.runner === "actions" && !run.workflowRunId && age > CLAIM_LIMIT_MS) {
        await finishRun(run, {
          status: "error",
          error: "Der Workflow hat sich nicht gemeldet. Prüfe den Lauf unter «Actions» im Repo, oft fehlt der KI-Schlüssel als Secret.",
        });
      } else if (age > RUN_LIMIT_MS + 5 * 60_000) {
        await finishRun(run, { status: "error", error: "Der Lauf hat sich nicht mehr gemeldet (Zeitlimit)." });
      }
    }
  };

  const workerConfig = (run: Run, repo: Repo, agent: AgentProfile): WorkerConfig => ({
    runId: run.id, kind: run.kind ?? "upgrade", task: run.task, branch: run.parentRunId ? run.branch : undefined,
    pkg: run.pkg, version: run.version, checks: repo.checks, rounds: agent.rounds,
    budgetUsd: agent.budgetUsd, maxTurns: agent.maxTurns, model: agent.model || undefined,
    provider: agent.provider ?? "claude", allowedTools: agent.allowedTools,
    instructions: agent.instructions,
  });

  const newRunToken = async (runId: string) => {
    const runToken = randomBytes(32).toString("hex");
    await db.put("runtoken", runId, { hash: sha256(runToken).toString("hex") });
    return runToken;
  };

  // Mit Workflow im Repo laufen Läufe in dessen GitHub Actions, sonst in der Vercel Sandbox
  const startRun = async (run: Run) => {
    try {
      const repo = need(await db.get<Repo>("repo", run.repoId), "Repo");
      const agent = need(await db.get<AgentProfile>("agent", run.agentId), "Agent");
      const token = await tokenFor(run);
      const { workflow } = await repoFacts(repo, token);
      // Die Sandbox läuft mit dem Agent-Zugang des Servers, den darf nur der Admin nutzen
      if (!workflow && await ownerOf(run) !== await adminId()) {
        throw new Error("Läufe für dieses Repo brauchen GitHub Actions. Richte sie unter «Repos → Einrichten» ein.");
      }
      if (workflow) {
        // Das Lauf-Token holt sich der Workflow selbst, mit seinem OIDC-Nachweis (siehe claim)
        Object.assign(run, { status: "running", startedAt: now(), model: agent.model || undefined, runner: "actions" });
        await saveRun(run);
        await github.dispatch(token, fullName(repo), { run_id: run.id });
        return;
      }
      const runToken = await newRunToken(run.id);
      // Name schon vorher speichern: der Lauf kann sich melden, bevor start() zurückkehrt
      Object.assign(run, { status: "running", startedAt: now(), model: agent.model || undefined, sandbox: sandboxName(run.id), runner: "sandbox" });
      await saveRun(run);
      await sandbox.start({
        cloneUrl: need(repo.url, "GitHub-Adresse"), githubToken: token, config: workerConfig(run, repo, agent),
        callbackUrl: deps.publicUrl, runToken,
      });
    } catch (err) {
      await finishRun(run, { status: "error", error: friendlyError(err) ?? (err as Error).message });
    }
  };

  /**
   * Ein Workflow meldet sich mit seinem OIDC-Token und bekommt Lauf-Token und Auftrag.
   * Nur einmal pro Lauf, und nur aus dem Repo, zu dem der Lauf gehört.
   */
  const claim = async (authorization: string | undefined, body: any) => {
    const oidc = authorization?.match(/^Bearer (.+)$/)?.[1];
    const claims = oidc ? await (deps.verifyActions ?? ((t) => verifyActionsToken(t, [deps.publicUrl, ...deps.oldUrls ?? []])))(oidc) : null;
    if (!claims) throw new HttpError(401, "Kein gültiger Nachweis von GitHub Actions.");
    const run = await db.get<Run>("run", String(body?.runId ?? ""));
    if (!run || run.runner !== "actions" || run.status !== "running" || run.workflowRunId) {
      throw new HttpError(409, "Dieser Lauf wartet nicht auf einen Workflow.");
    }
    const repo = need(await db.get<Repo>("repo", run.repoId), "Repo");
    if (fullName(repo).toLowerCase() !== claims.repository.toLowerCase()) throw new HttpError(403, "Der Lauf gehört zu einem anderen Repo.");
    const agent = need(await db.get<AgentProfile>("agent", run.agentId), "Agent");
    await saveRun({ ...run, workflowRunId: claims.runId });
    return { runToken: await newRunToken(run.id), config: workerConfig(run, repo, agent) };
  };

  /** Startet wartende Läufe: pro Konto höchstens dessen maxParallel, pro Repo immer nur einen */
  async function dispatch() {
    const runs = await db.all<Run>("run");
    const running = runs.filter((r) => r.status === "running");
    const busyRepos = new Set(running.map((r) => r.repoId));
    const perOwner = new Map<string, number>();
    for (const r of running) { const o = await ownerOf(r); perOwner.set(o, (perOwner.get(o) ?? 0) + 1); }
    const limits = new Map<string, number>();
    const waiting = runs.filter((r) => r.status === "queued").sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    for (const run of waiting) {
      const owner = await ownerOf(run);
      if (!limits.has(owner)) {
        const wanted = (await settings(owner)).maxParallel;
        limits.set(owner, Math.max(1, await isAdmin(owner) ? wanted : Math.min(wanted, MEMBER_LIMITS.maxParallel)));
      }
      if ((perOwner.get(owner) ?? 0) >= limits.get(owner)!) continue;
      if (busyRepos.has(run.repoId)) continue;
      busyRepos.add(run.repoId);
      perOwner.set(owner, (perOwner.get(owner) ?? 0) + 1);
      await startRun(run);
    }
  }

  const enqueue = async (o: Pick<Run, "owner" | "repoId" | "agentId" | "trigger" | "pkg" | "version" | "jobId" | "kind" | "task" | "parentRunId" | "branch" | "prUrl">) => {
    const run: Run = { ...o, id: newId(), status: "queued", checks: [], checkResults: [], rounds: 0, costUsd: 0, createdAt: now() };
    await saveRun(run);
    return run;
  };

  const triggerJob = async (job: Job, trigger: Run["trigger"], token: string) => {
    const repo = need(await db.get<Repo>("repo", job.repoId), "Repo dieses Jobs");
    const specs = job.packages.length ? job.packages
      : (await github.outdated(token, fullName(repo))).map((p) => p.name).slice(0, job.maxPackages);
    const busy = new Set((await db.all<Run>("run")).filter((r) => r.repoId === repo.id && isActive(r)).map((r) => r.pkg));
    const runs: Run[] = [];
    let room = await runsLeftToday(await ownerOf(job));
    let limited = false;
    for (const [name, version] of specs.map(splitPackage)) {
      if (busy.has(name)) continue;
      if (room < 1) { limited = true; break; }
      room--;
      runs.push(await enqueue({ owner: job.owner, repoId: repo.id, agentId: job.agentId, jobId: job.id, trigger, pkg: name, version: version ?? job.step }));
    }
    await db.put("job", job.id, {
      ...job, lastRunAt: now(),
      lastNote: limited ? `Tageslimit erreicht (${runs.length} gestartet)`
        : runs.length ? `${runs.length} Lauf/Läufe gestartet` : specs.length ? "Läuft schon" : "Alles aktuell",
    });
    await dispatch();
    return runs;
  };

  // ------------------------------------------------------------ Rückmeldungen der Sandbox

  const runnerAllowed = async (id: string, authorization: string | undefined) => {
    const saved = await db.get<{ hash: string }>("runtoken", id);
    const token = authorization?.match(/^Bearer (.+)$/)?.[1];
    if (!saved || !token) return false;
    return timingSafeEqual(sha256(token), Buffer.from(saved.hash, "hex"));
  };

  /** Release Notes für den Lauf, mit dem GitHub-Token des Kontos geholt. Nur für das Paket dieses Laufs. */
  const internalChangelog = async (id: string, body: any) => {
    const run = need(await db.get<Run>("run", id), "Lauf");
    const from = str(body?.from, "from", { max: 50 }), to = str(body?.to, "to", { max: 50 });
    if (!semver.valid(from) || !semver.valid(to)) throw new HttpError(400, "Ungültige Version.");
    const load = deps.changelog ?? (async (pkg, f, t, token) => fetchChangelog(pkg, f, t, await registryInfo(pkg), token));
    return { changelog: await load(run.pkg, from, to, await tokenFor(run)) };
  };

  const internalLog = async (id: string, body: any) => {
    const lines: LogLine[] = (Array.isArray(body?.lines) ? body.lines : []).filter((l: any) => typeof l?.text === "string").slice(0, 500);
    await db.appendLog(id, lines);
    return { ok: true };
  };

  /** Die Angaben kommen aus der Sandbox, in der ein Agent lief: nichts davon ungeprüft in Befehle */
  const internalFinish = async (id: string, body: any) => {
    const run = need(await db.get<Run>("run", id), "Lauf");
    if (run.status !== "running") return { ok: true };
    if (!body?.result) {
      await stopSandbox(run);
      await finishRun(run, { status: "error", error: String(body?.error ?? "Unbekannter Fehler").slice(0, 2000) });
      return { ok: true };
    }
    const r = body.result;
    const status = RESULT_STATUS.includes(r.status) ? r.status : "error";
    // Upgrades auf upgrade/…, Aufträge auf relvo/…, sonst wird nichts gepusht
    const branch = typeof r.branch === "string" && /^(upgrade|relvo)\/[\w.@-]+$/.test(r.branch) ? r.branch : undefined;
    const report = typeof r.report === "string" ? r.report : undefined;
    const detail: RunDetail = { report, diff: r.diff, changelog: r.changelog };
    await db.put("detail", id, detail);
    const checks: string[] = Array.isArray(r.checks) ? r.checks : [];
    // Selbst bestimmt statt aus der Sandbox übernommen: grün ohne einen Check ist nicht geprüft
    const unchecked = status === "green" && checks.length === 0;
    const patch: Partial<Run> = {
      status, unchecked, from: r.from, to: r.to, packageManager: r.packageManager, branch, commit: r.commit,
      checks, checkResults: r.checkResults ?? [], rounds: Number(r.rounds) || 0,
      costUsd: Number(r.costUsd) || 0, tokens: r.tokens, diffStat: r.diffStat,
    };
    if (branch && r.commit) {
      try {
        const repo = need(await db.get<Repo>("repo", run.repoId), "Repo");
        const name = fullName(repo);
        const token = await tokenFor(run);
        // Den Branch pusht bei Actions der Workflow selbst, mit seinem eigenen GITHUB_TOKEN
        if (run.runner !== "actions") await sandbox.push({ sandbox: need(run.sandbox, "Sandbox"), fullName: name, branch, githubToken: token });
        // Folge-Auftrag auf demselben Branch: der Pull Request existiert schon und zeigt die neuen Commits von selbst
        if (run.parentRunId && run.prUrl && branch === run.branch) patch.prUrl = run.prUrl;
        else patch.prUrl = await github.pullRequest(token, {
          fullName: name, head: branch, draft: status !== "green" || unchecked,
          title: `${unchecked ? "[ungeprüft] " : ""}${run.kind === "task" ? `Lenzo: ${run.pkg}` : `chore(deps): upgrade ${run.pkg} ${r.from} → ${r.to}`}`,
          body: (report ?? "").slice(0, 60_000),
        });
      } catch (err) {
        patch.status = "error";
        console.error(err);
        patch.error = `Das Ergebnis konnte nicht zu GitHub. ${friendlyError(err) ?? "Versuch den Lauf nochmal."}`;
      }
    }
    await stopSandbox(run);
    await finishRun(run, patch);
    return { ok: true };
  };

  /** Lauf abbrechen: Sandbox stoppen, Workflow auf GitHub abbrechen, als abgebrochen beenden (startet den nächsten) */
  const cancelRun = async (run: Run) => {
    await stopSandbox(run);
    if (run.workflowRunId) {
      const repo = need(await db.get<Repo>("repo", run.repoId), "Repo");
      await github.cancelWorkflowRun(await tokenFor(run), fullName(repo), run.workflowRunId).catch(() => undefined);
    }
    await finishRun(run, { status: "cancelled" });
  };

  const stopSandbox = (run: Run) => run.sandbox ? sandbox.stop(run.sandbox).catch(() => undefined) : Promise.resolve();

  // ------------------------------------------------------------ Routen

  const routes: [string, string, Handler][] = [
    ["GET", "/api/status", () => ({
      home: "Vercel + Postgres", version: "0.2.0", node: process.version, authRequired: false, githubToken: true,
      auth: deps.env.apiKey ? "api-key" : "claude-login",
    })],
    ["GET", "/api/models", () => ({
      claude: { available: deps.env.apiKey, auth: deps.env.apiKey ? "api-key" : "none", models: CLAUDE_MODELS },
      codex: { available: deps.env.openaiKey, auth: deps.env.openaiKey ? "api-key" : "none", models: [] },
      // OpenCode nutzt den Schlüssel im Repo (ANTHROPIC_API_KEY oder OPENAI_API_KEY)
      opencode: { available: true, auth: "repo-secret", models: [
        { value: LENZO_MODEL, label: "DeepSeek Flash (OpenRouter, sehr günstig)" },
        { value: "openrouter/deepseek/deepseek-v4-pro", label: "DeepSeek Pro (OpenRouter)" },
        ...CLAUDE_MODELS.map((m) => ({ value: `anthropic/${m.value}`, label: `${m.label} (Anthropic)` })),
      ] },
    })],

    // Wer sich z. B. mit Google angemeldet hat, muss GitHub erst verbinden
    ["GET", "/api/github", async (c) => ({
      configured: true, connected: await deps.githubToken(c.identity.userId).then(() => true, () => false),
      login: c.identity.login, scopes: null, envToken: false,
    })],
    // Desktop-App: nur für angemeldete, freigeschaltete Konten (authenticate lässt die Warteliste nicht durch)
    ["GET", "/api/desktop/release", async () => {
      const { info } = await desktopRelease();
      const { assetId: _, ...rest } = info;
      return rest;
    }],
    ["GET", "/api/desktop/download", async () => {
      const { info, token, releases } = await desktopRelease();
      return { url: await releases.downloadUrl(token, info.assetId), fileName: info.fileName };
    }],
    ["GET", "/api/me", (c) => ({
      userId: c.identity.userId, login: c.identity.login, admin: !!c.identity.admin,
      limits: c.identity.admin ? null : MEMBER_LIMITS,
    })],
    ["GET", "/api/github/repos", async (c) => github.repos(await deps.githubToken(c.identity.userId))],

    ["GET", "/api/settings", ({ identity }) => settings(identity.userId)],
    ["PUT", "/api/settings", async ({ body: b, identity }) => {
      const patch: Partial<Settings> = {};
      if (["system", "light", "dark"].includes(b.theme)) patch.theme = b.theme;
      if (["comfortable", "compact"].includes(b.density)) patch.density = b.density;
      if (typeof b.defaultAgentId === "string") patch.defaultAgentId = b.defaultAgentId;
      if (["next", "latest"].includes(b.defaultVersion)) patch.defaultVersion = b.defaultVersion;
      if (typeof b.schedulerPaused === "boolean") patch.schedulerPaused = b.schedulerPaused;
      if (b.maxParallel !== undefined) patch.maxParallel = num(b.maxParallel, "Gleichzeitige Läufe", 1, identity.admin ? 10 : MEMBER_LIMITS.maxParallel);
      if (["de", "en", "fr", "it"].includes(b.language)) patch.language = b.language;
      const next = { ...await settings(identity.userId), ...patch };
      await db.put("settings", `${SETTINGS}:${identity.userId}`, next);
      if (patch.maxParallel) await dispatch();
      return next;
    }],

    ["GET", "/api/usage", async ({ identity }) => {
      const runs = await mine<Run>("run", identity);
      const days: Record<string, { input: number; output: number; cacheRead: number; cacheWrite: number }> = {};
      for (const r of runs) {
        if (!r.tokens) continue;
        const t = (days[r.createdAt.slice(0, 10)] ??= { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });
        t.input += r.tokens.input; t.output += r.tokens.output; t.cacheRead += r.tokens.cacheRead; t.cacheWrite += r.tokens.cacheWrite;
      }
      const none = { available: false, days: {}, models: {}, total: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }, sessions: 0 };
      return {
        claudeLimits: null, auth: deps.env.apiKey ? "api-key" : "claude-login",
        own: { days, costUsd: runs.reduce((s, r) => s + r.costUsd, 0), runs: runs.filter((r) => r.tokens).length },
        claudeCode: none, codex: none,
      };
    }],
    ["POST", "/api/usage/claude/check", () => { throw new HttpError(409, "In der Cloud gibt es keine Abo-Limits zu prüfen."); }],

    ["GET", "/api/repos", async (c) => {
      const token = await deps.githubToken(c.identity.userId);
      return Promise.all((await mine<Repo>("repo", c.identity)).map((r) => repoInfo(r, token)));
    }],
    ["POST", "/api/repos", async ({ body: b, identity }) => {
      const url = str(b.url, "URL", { max: 300 }).replace(/\/$/, "");
      const name = fullNameFromUrl(url);
      if (!name) throw new HttpError(400, "Bitte eine HTTPS-Adresse wie https://github.com/name/repo angeben.");
      const repos = await mine<Repo>("repo", identity);
      if (!identity.admin && repos.length >= MEMBER_LIMITS.repos) throw new HttpError(409, `Höchstens ${MEMBER_LIMITS.repos} Repos pro Konto.`);
      if (repos.some((r) => r.url && fullNameFromUrl(r.url) === name)) throw new HttpError(409, "Dieses Repo ist schon eingetragen.");
      const repo: Repo = {
        id: newId(), owner: identity.userId, name: str(b.name, "Name", { required: false, max: 80 }) || name.split("/")[1],
        path: name, url: `https://github.com/${name}.git`, checks: strList(b.checks, "Checks"), createdAt: now(),
      };
      await db.put("repo", repo.id, repo);
      return repoInfo(repo, await deps.githubToken(identity.userId));
    }],
    // Neues Repo auf GitHub aus einer Vorlage, gleich eingetragen. Den Workflow schlägt Lenzo per PR vor wie bei «Einrichten».
    ["GET", "/api/templates", () => Object.entries(TEMPLATES).map(([id, make]) => ({ id, label: make("projekt").label }))],
    ["POST", "/api/repos/new", async ({ body: b, identity }) => {
      const name = str(b.name, "Name", { max: 100 });
      if (!/^[A-Za-z0-9._-]+$/.test(name) || /^\.+$/.test(name)) throw new HttpError(400, "Name: nur Buchstaben, Ziffern, Punkt, Bindestrich und Unterstrich.");
      const make = Object.hasOwn(TEMPLATES, b.template) ? TEMPLATES[b.template] : undefined;
      if (!make) throw new HttpError(400, "Unbekannte Vorlage.");
      if (!identity.admin && (await mine<Repo>("repo", identity)).length >= MEMBER_LIMITS.repos) throw new HttpError(409, `Höchstens ${MEMBER_LIMITS.repos} Repos pro Konto.`);
      const token = await deps.githubToken(identity.userId);
      const template = make(name);
      let fullName: string;
      try {
        fullName = await github.createRepo(token, { name, private: b.private !== false, files: template.files });
      } catch (err) {
        if (/antwortet 422/.test((err as Error).message)) throw new HttpError(409, `Auf GitHub gibt es schon ein Repo «${name}».`);
        throw err;
      }
      const repo: Repo = {
        id: newId(), owner: identity.userId, name, path: fullName, url: `https://github.com/${fullName}.git`, checks: template.checks, createdAt: now(),
      };
      await db.put("repo", repo.id, repo);
      // Ohne Zugriff «workflow» klappt der Vorschlag nicht, dann bleibt «Einrichten» wie bei jedem Repo
      const setupPr = await github.proposeWorkflow(token, fullName, workflowYaml(deps.publicUrl)).catch(() => null);
      return { ...await repoInfo(repo, token), setupPr };
    }],
    ["PUT", "/api/repos/:id", async ({ params, body: b, identity }) => {
      const repo = await own<Repo>("repo", params.id, identity, "Repo");
      const next = { ...repo, name: str(b.name, "Name", { max: 80 }), checks: strList(b.checks, "Checks") };
      await db.put("repo", repo.id, next);
      return repoInfo(next, await deps.githubToken(identity.userId));
    }],
    ["DELETE", "/api/repos/:id", async ({ params, identity }) => {
      await own("repo", params.id, identity, "Repo");
      if ((await mine<Job>("job", identity)).some((j) => j.repoId === params.id)) throw new HttpError(409, "Es gibt noch Jobs für dieses Repo.");
      return { ok: await db.del("repo", params.id) };
    }],
    ["GET", "/api/repos/:id/outdated", async ({ params, identity }) => {
      const repo = await own<Repo>("repo", params.id, identity, "Repo");
      return github.outdated(await deps.githubToken(identity.userId), fullName(repo));
    }],

    ["GET", "/api/agents", ({ identity }) => agents(identity)],
    ["POST", "/api/agents", async ({ body, identity }) => {
      const agent: AgentProfile = { id: newId(), owner: identity.userId, createdAt: now(), ...agentFromBody(body) };
      await db.put("agent", agent.id, agent);
      return agent;
    }],
    ["PUT", "/api/agents/:id", async ({ params, body, identity }) => {
      const agent = { ...await own<AgentProfile>("agent", params.id, identity, "Agent"), ...agentFromBody(body) };
      await db.put("agent", agent.id, agent);
      return agent;
    }],
    ["DELETE", "/api/agents/:id", async ({ params, identity }) => {
      await own("agent", params.id, identity, "Agent");
      if ((await mine<Job>("job", identity)).some((j) => j.agentId === params.id)) throw new HttpError(409, "Dieser Agent wird noch in einem Job benutzt.");
      if ((await agents(identity)).length <= 1) throw new HttpError(409, "Mindestens ein Agent muss bleiben.");
      return { ok: await db.del("agent", params.id) };
    }],

    ["GET", "/api/jobs", async ({ identity }) => (await mine<Job>("job", identity)).map(withScheduleText)],
    ["POST", "/api/jobs", async ({ body, identity }) => {
      if (!identity.admin && (await mine<Job>("job", identity)).length >= MEMBER_LIMITS.jobs) {
        throw new HttpError(409, `Höchstens ${MEMBER_LIMITS.jobs} Jobs pro Konto.`);
      }
      const job: Job = { id: newId(), owner: identity.userId, createdAt: now(), ...await jobFromBody(body, identity) };
      await db.put("job", job.id, job);
      return withScheduleText(job);
    }],
    ["PUT", "/api/jobs/:id", async ({ params, body, identity }) => {
      const job = { ...await own<Job>("job", params.id, identity, "Job"), ...await jobFromBody(body, identity) };
      await db.put("job", job.id, job);
      return withScheduleText(job);
    }],
    ["DELETE", "/api/jobs/:id", async ({ params, identity }) => {
      await own("job", params.id, identity, "Job");
      return { ok: await db.del("job", params.id) };
    }],
    ["POST", "/api/jobs/:id/run", async ({ params, identity }) => {
      const job = await own<Job>("job", params.id, identity, "Job");
      return triggerJob(job, "manual", await deps.githubToken(identity.userId));
    }],

    ["GET", "/api/runs", async ({ identity }) => {
      const runs = await mine<Run>("run", identity);
      await sweep(runs);
      return runs.sort(newestFirst);
    }],

    // Nur der Admin: Warteliste ansehen und Konten freischalten
    ["GET", "/api/waitlist", async ({ identity }) => {
      adminOnly(identity);
      const list = (await db.all<{ at: string; userId: string }>("waitlist")).sort((a, b) => b.at.localeCompare(a.at));
      return Promise.all(list.map(async (w) => ({ ...w, profile: w.userId ? await db.get<Profile>("settings", `profile:${w.userId}`) ?? null : null })));
    }],
    ["GET", "/api/admin/members", async ({ identity }) => {
      adminOnly(identity);
      return (await db.all<Member>("member")).sort((a, b) => b.addedAt.localeCompare(a.addedAt));
    }],
    ["POST", "/api/admin/members", async ({ identity, body }) => {
      adminOnly(identity);
      const entry = need(await db.get<{ userId: string; email: string }>("waitlist", str(body.userId, "Konto")), "Eintrag auf der Warteliste");
      const member: Member = { userId: entry.userId, email: entry.email, addedAt: now() };
      await db.put("member", member.userId, member);
      await db.del("waitlist", member.userId);
      return member;
    }],
    // Alle mit Konto auf einmal freischalten. Einträge aus dem Formular (ohne Konto) bleiben auf der Liste.
    ["POST", "/api/admin/members/all", async ({ identity }) => {
      adminOnly(identity);
      const waiting = (await db.all<{ userId: string; email: string }>("waitlist")).filter((w) => w.userId);
      for (const w of waiting) {
        await db.put("member", w.userId, { userId: w.userId, email: w.email, addedAt: now() } satisfies Member);
        await db.del("waitlist", w.userId);
      }
      return { approved: waiting.length };
    }],
    ["DELETE", "/api/admin/members/:id", async ({ identity, params }) => {
      adminOnly(identity);
      // Repos, Läufe und Jobs des Kontos bleiben gespeichert, es kommt nur nicht mehr rein
      return { ok: await db.del("member", params.id) };
    }],

    // Geräte mit der Desktop-App (zuletzt gestartet). Entfernen nimmt es nur aus der Liste, der Lenzo-Schlüssel bleibt gültig.
    ["GET", "/api/devices", async ({ identity }) => (await db.all<Device & { owner: string }>("device"))
      .filter((d) => d.owner === identity.userId).map(({ owner: _, ...d }) => d).sort((a, b) => b.lastSeen.localeCompare(a.lastSeen))],
    ["DELETE", "/api/devices/:id", async ({ identity, params }) => ({ ok: await db.del("device", `${identity.userId}:${params.id}`) })],

    // Freier Auftrag in eigenen Worten, z. B. von der Startseite
    ["POST", "/api/tasks", async ({ body: b, identity }) => {
      const repo = await own<Repo>("repo", str(b.repoId, "Repo"), identity, "Repo");
      const agent = await own<AgentProfile>("agent", str(b.agentId, "Agent"), identity, "Agent");
      const task = str(b.task, "Auftrag", { max: MAX_TASK_CHARS });
      // Folge-Auftrag wie in einem Chat: weiter auf dem Branch eines fertigen Auftrags im selben Repo
      const parent = b.continueRunId ? await own<Run>("run", str(b.continueRunId, "Lauf"), identity, "Lauf") : undefined;
      if (parent && (parent.kind !== "task" || !parent.branch || parent.repoId !== repo.id || isActive(parent))) {
        throw new HttpError(409, "Weitermachen geht nur bei einem fertigen Auftrag mit Branch im selben Repo.");
      }
      await needRunQuota(identity.userId);
      const run = await enqueue({
        owner: identity.userId, repoId: repo.id, agentId: agent.id, trigger: "manual", kind: "task", task, pkg: taskTitle(task), version: "auftrag",
        ...parent && { parentRunId: parent.id, branch: parent.branch, prUrl: parent.prUrl },
      });
      await dispatch();
      return need(await db.get<Run>("run", run.id), "Lauf");
    }],
    ["POST", "/api/runs", async ({ body: b, identity }) => {
      const repo = await own<Repo>("repo", str(b.repoId, "Repo"), identity, "Repo");
      const agent = await own<AgentProfile>("agent", str(b.agentId, "Agent"), identity, "Agent");
      const pkg = str(b.pkg, "Paket", { max: 214 });
      if (!/^(@[\w.-]+\/)?[\w.-]+$/.test(pkg)) throw new HttpError(400, "Ungültiger Paketname.");
      const version = str(b.version, "Version", { required: false, max: 50 }) || "next";
      if (!/^(next|latest|\d+\.\d+\.\d+[\w.+-]*)$/.test(version)) throw new HttpError(400, "Version: next, latest oder z. B. 1.2.3");
      await needRunQuota(identity.userId);
      const run = await enqueue({ owner: identity.userId, repoId: repo.id, agentId: agent.id, trigger: "manual", pkg, version });
      await dispatch();
      return need(await db.get<Run>("run", run.id), "Lauf");
    }],
    ["GET", "/api/runs/:id", async ({ params, identity }) => ({
      run: await own<Run>("run", params.id, identity, "Lauf"),
      ...await db.get<RunDetail>("detail", params.id),
      log: await db.readLog(params.id),
    })],
    ["POST", "/api/runs/:id/cancel", async ({ params, identity }) => {
      const run = await own<Run>("run", params.id, identity, "Lauf");
      if (!isActive(run)) return { ok: false };
      await cancelRun(run);
      return { ok: true };
    }],

    // Bauplan: einer pro Konto. shortcut: nur ein Bauplan pro Nutzer, auf eine Liste umstellen, sobald jemand mehrere Projekte plant.
    ["GET", "/api/blueprint", async ({ identity }) => (await db.get<Blueprint>("blueprint", identity.userId)) ?? EMPTY_BLUEPRINT],
    ["PUT", "/api/blueprint", async ({ identity, body }) => {
      let bp: Blueprint;
      try { bp = parseBlueprint(body); } catch (err) { throw new HttpError(400, (err as Error).message); }
      // Stand, auf dem der Browser aufbaut: Hat der Agent seither gespeichert, nicht überschreiben. Ohne updatedAt wie bisher.
      const base = (body as { updatedAt?: unknown }).updatedAt;
      if (base !== undefined) {
        if (typeof base !== "string" || Number.isNaN(Date.parse(base))) throw new HttpError(400, "«updatedAt» ist ungültig.");
        const current = await db.get<Blueprint>("blueprint", identity.userId);
        if (current?.updatedAt && Date.parse(current.updatedAt) > Date.parse(base)) {
          throw new HttpError(409, "Der Bauplan wurde inzwischen geändert, zum Beispiel von deinem Agent.", { current });
        }
      }
      const saved = { ...bp, updatedAt: now() };
      await db.put("blueprint", identity.userId, saved);
      return saved;
    }],
    // Persönlicher Schlüssel für den MCP-Zugang. Gespeichert wird nur der Hash, der Schlüssel selbst ist einmal sichtbar.
    ["GET", "/api/mcp/key", async ({ identity }) => {
      const key = await db.get<{ createdAt: string }>("settings", `mcpkey:${identity.userId}`);
      return { exists: !!key, createdAt: key?.createdAt };
    }],
    ["POST", "/api/mcp/key", async ({ identity }) => {
      await revokeMcpKey(identity.userId);
      const key = `relvo_mcp_${randomBytes(24).toString("base64url")}`;
      const hash = sha256(key).toString("hex");
      await db.put("settings", `mcp:${hash}`, { userId: identity.userId });
      await db.put("settings", `mcpkey:${identity.userId}`, { hash, createdAt: now() });
      return { key };
    }],
    ["DELETE", "/api/mcp/key", async ({ identity }) => { await revokeMcpKey(identity.userId); return { ok: true }; }],
    // Anmeldung aus Lenzo IDE ohne Schlüssel zum Kopieren: Die IDE öffnet /app/ide-login im Browser, hier gibt es nach
    // dem Bestätigen einen Code für fünf Minuten, den nur die IDE mit ihrem Prüfwert (PKCE) gegen einen eigenen
    // Geräte-Schlüssel tauscht (POST /api/ide/token). Zurück geht es nur an 127.0.0.1 auf dem Rechner der IDE.
    ["POST", "/api/ide/authorize", async ({ identity, body: b }) => {
      const challenge = str(b.challenge, "Prüfwert");
      if (!/^[\w-]{43}$/.test(challenge)) throw new HttpError(400, "Ungültiger Prüfwert.");
      const port = Number(b.port);
      if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new HttpError(400, "Ungültiger Port.");
      const state = str(b.state, "Status");
      if (!/^[\w-]{16,128}$/.test(state)) throw new HttpError(400, "Ungültiger Status.");
      const device = typeof b.device === "string" ? b.device.replace(/[^\w .-]/g, "").trim().slice(0, 60) : "";
      const code = randomBytes(24).toString("base64url");
      await db.put("settings", `idecode:${sha256(code).toString("hex")}`, { userId: identity.userId, login: identity.login, challenge, device, exp: Date.now() + IDE_CODE_TTL });
      return { redirect: `http://127.0.0.1:${port}/callback?code=${code}&state=${state}` };
    }],
    ["GET", "/api/ide/keys", async ({ identity }) => (await db.get<IdeKey[]>("settings", `idekeys:${identity.userId}`)) ?? []],
    ["DELETE", "/api/ide/keys/:id", async ({ identity, params }) => ({ ok: await revokeIdeKey(identity.userId, params.id) })],

    // Einrichtung ohne Terminal: Stand abfragen, Workflow-PR mergen, Schlüssel als Secret anlegen
    ["GET", "/api/repos/:id/setup", async ({ params, identity }) => {
      const repo = await own<Repo>("repo", params.id, identity, "Repo");
      const name = fullName(repo);
      const token = await deps.githubToken(identity.userId);
      const [facts, pr, names] = await Promise.all([
        github.facts(token, name),
        github.setupPullRequest(token, name),
        // Ohne Admin-Rechte am Repo darf man Secrets nicht einmal auflisten
        github.secretNames(token, name).then((n) => n, () => null),
      ]);
      const secrets = names?.filter(isAgentSecret) ?? [];
      return {
        workflow: facts.workflow, setupPr: pr, secrets, canManageSecrets: names !== null,
        options: Object.entries(AGENT_SECRETS).map(([value, s]) => ({ value, label: s.label })),
        ready: facts.workflow && secrets.length > 0,
      };
    }],
    ["POST", "/api/repos/:id/setup/merge", async ({ params, identity }) => {
      const repo = await own<Repo>("repo", params.id, identity, "Repo");
      const name = fullName(repo);
      const token = await deps.githubToken(identity.userId);
      // Nur den eigenen Einrichtungs-PR, nie eine Nummer vom Browser
      const pr = need(await github.setupPullRequest(token, name), "Einrichtungs-PR");
      try {
        await github.mergePullRequest(token, name, pr.number);
      } catch (err) {
        if (/\b(403|405|409)\b/.test((err as Error).message)) {
          throw new HttpError(409, `GitHub lässt den Merge nicht zu (z. B. Branch-Schutz oder fehlender Zugriff «workflow»). Merge ihn direkt auf GitHub: ${pr.url}`);
        }
        throw err;
      }
      factsCache.delete(name);
      return { ok: true };
    }],
    ["PUT", "/api/repos/:id/secret", async ({ params, identity, body }) => {
      const repo = await own<Repo>("repo", params.id, identity, "Repo");
      if (!isAgentSecret(body.name)) throw new HttpError(400, "Unbekannter Schlüssel.");
      const problem = checkSecretValue(body.name, body.value);
      if (problem) throw new HttpError(400, problem);
      const value = String(body.value).trim();
      // Der Wert lebt nur in dieser Anfrage: verschlüsseln, an GitHub schicken, vergessen
      try {
        await github.putSecret(await deps.githubToken(identity.userId), fullName(repo), body.name, (key) => sealSecret(value, key));
      } catch (err) {
        if (/\b(403|404)\b/.test((err as Error).message)) {
          throw new HttpError(403, "GitHub erlaubt Lenzo nicht, Secrets in diesem Repo anzulegen. Dafür brauchst du Admin-Rechte am Repo.");
        }
        throw new HttpError(502, "Der Schlüssel konnte nicht bei GitHub gespeichert werden. Versuch es nochmal.");
      }
      return { ok: true };
    }],

    // Schlägt die Workflow-Datei per PR vor. Braucht beim GitHub-Login den Scope «workflow».
    ["POST", "/api/repos/:id/setup", async ({ params, identity }) => {
      const repo = await own<Repo>("repo", params.id, identity, "Repo");
      const name = fullName(repo);
      try {
        const prUrl = await github.proposeWorkflow(await deps.githubToken(identity.userId), name, workflowYaml(deps.publicUrl));
        factsCache.delete(name);
        return { prUrl };
      } catch (err) {
        const message = (err as Error).message;
        if (message === "workflow-scope" || (/workflow/i.test(message) && /scope|permission|refusing/i.test(message))) {
          throw new HttpError(403, "GitHub erlaubt Lenzo noch nicht, Workflow-Dateien anzulegen (Berechtigung «workflow» fehlt). Melde dich bei Lenzo ab und wieder an und bestätige bei GitHub die neue Berechtigung. Fragt GitHub nicht danach, ist sie bei Lenzo noch nicht freigeschaltet.");
        }
        throw err;
      }
    }],
  ];

  const match = (method: string, url: string) => {
    for (const [m, pattern, handler] of routes) {
      if (m !== method) continue;
      const a = pattern.split("/"), b = url.split("/");
      if (a.length !== b.length) continue;
      const params: Record<string, string> = {};
      if (a.every((part, i) => part.startsWith(":") ? (params[part.slice(1)] = decodeURIComponent(b[i])) !== "" : part === b[i])) {
        return { handler, params };
      }
    }
    return undefined;
  };

  /** Täglich von Vercel Cron: fällige Jobs auslösen, hängende Läufe aufräumen */
  const cron = async (authorization: string | undefined) => {
    // Zeitkonstant vergleichen, damit sich das Geheimnis nicht Zeichen für Zeichen erraten lässt
    if (!deps.cronSecret || !timingSafeEqual(sha256(authorization ?? ""), sha256(`Bearer ${deps.cronSecret}`))) throw new HttpError(401, "Nicht erlaubt.");
    await sweep(await db.all<Run>("run"));
    const due: Job[] = [];
    for (const j of await db.all<Job>("job")) {
      if (!j.enabled || !j.nextRunAt || new Date(j.nextRunAt) > new Date()) continue;
      const owner = await ownerOf(j);
      // Wem der Zugang entzogen wurde, dessen Jobs laufen nicht mehr
      if (!await isAdmin(owner) && !await db.get("member", owner)) continue;
      if ((await settings(owner)).schedulerPaused) continue;
      due.push(j);
    }
    for (const job of due) {
      const next = { ...job, nextRunAt: nextRun(job.schedule)?.toISOString() };
      await db.put("job", job.id, next);
      await tokenFor(job).then((token) => triggerJob(next, "schedule", token)).catch((err) =>
        db.put("job", job.id, { ...next, lastNote: `Fehler: ${friendlyError(err) ?? (err as Error).message}` }));
    }
    await dispatch();
    // Backup zuletzt: ein Fehler dabei hält die Jobs nicht auf, steht aber in der Antwort und im Log
    let backup = "aus";
    if (deps.backup) {
      try {
        const at = now();
        await github.writeFile(await deps.githubToken(await adminId()), deps.backup.repo, "main", backupPath(at), await sealBackup(db, deps.backup.publicKey, at), `Backup ${at.slice(0, 10)}`);
        backup = "ok";
      } catch (err) {
        console.error("Backup fehlgeschlagen", err);
        await deps.reportError?.(err, { path: "/api/cron", job: "backup" });
        backup = `Fehler: ${friendlyError(err) ?? (err as Error).message}`;
      }
    }
    return { due: due.length, backup };
  };

  /**
   * Warteliste ohne Konto: E-Mail, optional Name und Idee. Spamschutz ohne Bezahldienst: ein verstecktes Feld,
   * das nur Bots ausfüllen, und höchstens WAITLIST_PER_HOUR Einträge pro Stunde und IP. Die IP wird nur gehasht gespeichert.
   */
  const publicWaitlist = async (body: any, ip: string | undefined) => {
    if (typeof body?.website === "string" && body.website) return { ok: true };
    const email = str(body?.email, "E-Mail", { max: 200 }).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "Bitte eine gültige E-Mail-Adresse eingeben.");
    const name = str(body?.name, "Name", { required: false, max: 80 });
    const task = str(body?.idea, "Idee", { required: false, max: 1000 });
    const lang = body?.lang === "en" ? "en" : "de";
    if (ip) {
      const key = sha256(`waitlist:${ip}`).toString("hex");
      const hourAgo = Date.now() - 3600_000;
      const times = ((await db.get<{ times: number[] }>("ratelimit", key))?.times ?? []).filter((t) => t > hourAgo);
      if (times.length >= WAITLIST_PER_HOUR) throw new HttpError(429, "Zu viele Einträge von hier. Versuch es in einer Stunde nochmal.");
      await db.put("ratelimit", key, { times: [...times, Date.now()] });
    }
    const id = `form:${email}`;
    const existing = await db.get<{ at: string }>("waitlist", id);
    await db.put("waitlist", id, { userId: "", email, name, task, lang, source: "form", at: existing?.at ?? now() });
    return { ok: true };
  };

  /**
   * Einrichtung nach der Anmeldung: für jedes angemeldete Konto, auch auf der Warteliste. Name und Bild liegen bei
   * Clerk (setzt der Browser), hier nur Vorlieben und «Wie hast du von Lenzo erfahren?». Nur erlaubte Werte.
   */
  const profileRoute = async (method: string, authorization: string | undefined, body: any) => {
    const user = await deps.identify?.(authorization) ?? await deps.verify(authorization);
    if (!user) throw new HttpError(401, "Bitte anmelden.");
    const key = `profile:${user.userId}`;
    if (method === "GET") return (await db.get<Profile>("settings", key)) ?? {};
    const pick = <T extends string>(v: unknown, allowed: readonly T[]) => (allowed as readonly string[]).includes(v as string) ? v as T : undefined;
    const profile: Profile = {
      experience: pick(body?.experience, PROFILE_CHOICES.experience),
      goals: Array.isArray(body?.goals) ? body.goals.filter((g: unknown) => pick(g, PROFILE_CHOICES.goals)).slice(0, 4) : undefined,
      source: pick(body?.source, PROFILE_CHOICES.source),
      sourceOther: body?.source === "other" ? str(body?.sourceOther, "Herkunft", { required: false, max: 100 }) : undefined,
      language: pick(body?.language, PROFILE_CHOICES.language),
      skipped: body?.skipped === true, onboardedAt: now(),
    };
    await db.put("settings", key, profile);
    return profile;
  };

  /** Admin (RELVO_OWNER_GITHUB) oder ein vom Admin freigeschaltetes Konto. Alle anderen: 401 oder 403. */
  const authenticate = async (authorization: string | undefined): Promise<Identity> => {
    const admin = await deps.verify(authorization);
    if (admin) {
      if (await adminId() !== admin.userId) await db.put("settings", OWNER, { userId: admin.userId });
      await migrateOwners(admin.userId);
      return { ...admin, admin: true };
    }
    const user = await deps.identify?.(authorization);
    if (!user) throw new HttpError(401, "Bitte anmelden.");
    if (!await db.get("member", user.userId)) throw new HttpError(403, "Dein Konto ist noch nicht freigeschaltet.");
    return { userId: user.userId, login: user.email, admin: false };
  };
  const adminOnly = (identity: Identity) => { if (!identity.admin) throw new HttpError(403, "Nur für den Admin."); };

  const revokeMcpKey = async (userId: string) => {
    const old = await db.get<{ hash: string }>("settings", `mcpkey:${userId}`);
    if (old) await db.del("settings", `mcp:${old.hash}`);
    await db.del("settings", `mcpkey:${userId}`);
  };
  /** Geräte-Schlüssel von Lenzo IDE entfernen. id = die ersten 12 Zeichen des Hashs. */
  const revokeIdeKey = async (userId: string, id: string) => {
    const list = (await db.get<IdeKey[]>("settings", `idekeys:${userId}`)) ?? [];
    const hit = list.find((k) => k.id === id);
    if (!hit) return false;
    await db.del("settings", `mcp:${hit.hash}`);
    await db.put("settings", `idekeys:${userId}`, list.filter((k) => k.id !== id));
    return true;
  };
  /** Code aus /api/ide/authorize gegen einen Geräte-Schlüssel tauschen. Jeder Code gilt einmal und fünf Minuten. */
  const ideToken = async (body: Record<string, unknown> | undefined): Promise<ApiResponse> => {
    const code = body?.code, verifier = body?.verifier;
    if (typeof code !== "string" || !/^[\w-]{20,100}$/.test(code)) throw new HttpError(400, "Ungültiger Code.");
    if (typeof verifier !== "string" || !/^[\w.~-]{43,128}$/.test(verifier)) throw new HttpError(400, "Ungültiger Prüfwert.");
    const id = `idecode:${sha256(code).toString("hex")}`;
    const saved = await db.get<{ userId: string; login: string; challenge: string; device: string; exp: number }>("settings", id);
    if (saved) await db.del("settings", id);
    const challenge = createHash("sha256").update(verifier).digest("base64url");
    const matches = !!saved && saved.challenge.length === challenge.length && timingSafeEqual(Buffer.from(challenge), Buffer.from(saved.challenge));
    if (!saved || saved.exp < Date.now() || !matches) {
      throw new HttpError(400, "Die Anmeldung ist abgelaufen. Bitte in Lenzo IDE nochmal anmelden.");
    }
    if (!(saved.userId === await adminId() || await db.get("member", saved.userId))) throw new HttpError(403, "Dein Konto ist noch nicht freigeschaltet.");
    const key = `relvo_mcp_${randomBytes(24).toString("base64url")}`;
    const hash = sha256(key).toString("hex");
    await db.put("settings", `mcp:${hash}`, { userId: saved.userId, ide: true });
    const list = (await db.get<IdeKey[]>("settings", `idekeys:${saved.userId}`)) ?? [];
    await db.put("settings", `idekeys:${saved.userId}`, [...list, { id: hash.slice(0, 12), hash, device: saved.device || "Lenzo IDE", createdAt: now() }].slice(-20));
    return { status: 200, body: { key, account: { id: saved.userId, label: saved.login || "Lenzo" } } };
  };
  /** Lenzo IDE meldet sich ab: der eigene Geräte-Schlüssel wird ungültig */
  const ideRevoke = async (authorization: string | undefined): Promise<ApiResponse> => {
    const key = authorization?.match(/^Bearer (relvo_mcp_[\w-]{20,})$/)?.[1];
    if (!key) return { status: 401, body: { error: "Kein Schlüssel." } };
    const hash = sha256(key).toString("hex");
    const owner = (await db.get<{ userId: string; ide?: boolean }>("settings", `mcp:${hash}`));
    if (!owner?.ide) return { status: 200, body: { ok: true } };
    await revokeIdeKey(owner.userId, hash.slice(0, 12));
    return { status: 200, body: { ok: true } };
  };
  /** Konto hinter einem persönlichen Schlüssel, nur solange es zugelassen ist */
  const keyOwner = async (authorization: string | undefined) => {
    const key = authorization?.match(/^Bearer (relvo_mcp_[\w-]{20,})$/)?.[1];
    const owner = key ? (await db.get<{ userId: string }>("settings", `mcp:${sha256(key).toString("hex")}`))?.userId : undefined;
    return owner && (owner === await adminId() || await db.get("member", owner)) ? owner : undefined;
  };
  /** Agent mit persönlichem Schlüssel statt Clerk. Gilt nur, solange das Konto zugelassen ist. */
  const mcp = async (req: ApiRequest): Promise<ApiResponse> => {
    if (req.method !== "POST") return { status: 405, body: { error: "Dieser MCP-Server spricht nur POST (Streamable HTTP ohne SSE)." } };
    const owner = await keyOwner(req.authorization);
    if (!owner) {
      return { status: 401, body: { error: "Schlüssel fehlt oder ist ungültig. Leg in Lenzo unter «Bauplan» einen neuen an." } };
    }
    return mcpHandle(req.body, () => db.get<Blueprint>("blueprint", owner), (bp) => db.put("blueprint", owner, { ...bp, updatedAt: now() }));
  };

  const desktopRelease = async () => {
    const releases = deps.desktopReleases;
    if (!releases) throw new HttpError(503, "Der Download der Desktop-App ist auf diesem Server nicht eingerichtet.");
    const token = await deps.githubToken(await adminId());
    const info = await releases.latest(token);
    if (!info) throw new HttpError(404, "Es gibt noch keine veröffentlichte Desktop-Version.");
    return { info, token, releases };
  };

  /** Updater der Desktop-App (Format von tauri-plugin-updater). Mit dem Lenzo-Schlüssel der App, also nur für zugelassene Konten. */
  const desktopUpdate = async (req: ApiRequest): Promise<ApiResponse> => {
    if (!await keyOwner(req.authorization)) return { status: 401, body: { error: "Für Updates die App mit deinem Lenzo-Konto verbinden." } };
    const { info, token, releases } = await desktopRelease();
    // Ohne Signatur kein Update: die App würde es ohnehin ablehnen
    if (!info.sigAssetId) return { status: 204, body: null };
    const [signature, url] = await Promise.all([releases.assetText(token, info.sigAssetId), releases.downloadUrl(token, info.assetId)]);
    return { status: 200, body: { version: info.version, notes: info.notes, pub_date: info.publishedAt, platforms: { "windows-x86_64": { signature, url } } } };
  };

  /** Gerät für die Übersicht merken (beim Start der App). Nur mit gültigen Angaben, höchstens 20 Geräte pro Konto. */
  const seen = async (owner: string, q: URLSearchParams) => {
    const id = q.get("device") ?? "", name = (q.get("name") ?? "").replace(/[^\p{L}\p{N} ._-]/gu, "").slice(0, 60), version = q.get("version") ?? "";
    if (!/^[a-f0-9]{32}$/.test(id) || !name || !/^\d+\.\d+\.\d+$/.test(version)) return;
    const mine = (await db.all<Device & { owner: string }>("device")).filter((d) => d.owner === owner);
    if (!mine.some((d) => d.id === id) && mine.length >= 20) return;
    await db.put("device", `${owner}:${id}`, { owner, id, name, version, lastSeen: now() });
  };

  /** Einstellungen und Agenten der Desktop-App zwischen Geräten abgleichen. Mit dem Lenzo-Schlüssel, nur zugelassene Konten. */
  const desktopSync = async (req: ApiRequest): Promise<ApiResponse> => {
    const owner = await keyOwner(req.authorization);
    if (!owner) return { status: 401, body: { error: "Für den Abgleich die App mit deinem Lenzo-Konto verbinden." } };
    const key = `sync:${owner}`;
    if (req.method === "GET") await seen(owner, req.query);
    if (req.method === "GET") return { status: 200, body: (await db.get<{ data: Record<string, string>; updatedAt: string }>("settings", key)) ?? { data: {}, updatedAt: "" } };
    if (req.method !== "PUT") throw new HttpError(405, "Nur GET und PUT.");
    const data = req.body?.data;
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new HttpError(400, "data fehlt.");
    const entries = Object.entries(data);
    // Nur Lenzo-Einstellungen als Text, damit hier nichts anderes landet
    if (entries.length > 200 || entries.some(([k, v]) => !/^lenzo\.[\w.-]{1,60}$/.test(k) || typeof v !== "string")) throw new HttpError(400, "Ungültige Einstellungen.");
    if (entries.length === 0) throw new HttpError(400, "Leere Einstellungen werden nicht abgelegt.");
    if (JSON.stringify(data).length > 512_000) throw new HttpError(413, "Die Einstellungen sind zu gross (höchstens 500 KB).");
    // Nur auf dem neuesten Stand aufbauen: sonst überschreibt ein Gerät mit altem Stand die Änderungen eines anderen.
    // shortcut: Prüfen und Schreiben sind nicht atomar (Db kennt kein bedingtes Schreiben). Zwei Geräte im selben
    // Augenblick können sich noch überschreiben. Bei einer Person mit wenigen Geräten selten, bei Teams ändern.
    const stored = await db.get<{ data: Record<string, string>; updatedAt: string }>("settings", key);
    if (stored && (req.body?.base ?? "") !== stored.updatedAt) return { status: 409, body: { error: "Ein anderes Gerät hat inzwischen abgelegt.", current: stored } };
    const updatedAt = now();
    await db.put("settings", key, { data, updatedAt });
    return { status: 200, body: { updatedAt } };
  };

  /** Desktop-App: Client-ID holen und den Code aus dem Browser gegen einen GitHub-Schlüssel tauschen. Kein Lenzo-Konto nötig. */
  const desktopGithub = async (req: ApiRequest): Promise<ApiResponse> => {
    const gh = deps.desktopGithub;
    if (!gh) return { status: 503, body: { error: "Die GitHub-Anmeldung ist auf lenzo.fun noch nicht eingerichtet." } };
    if (req.path === "/api/desktop/github/config" && req.method === "GET") return { status: 200, body: { clientId: gh.clientId } };
    if (req.path !== "/api/desktop/github/token" || req.method !== "POST") throw new HttpError(404, "Nicht gefunden.");
    const { code, redirectUri, codeVerifier } = req.body ?? {};
    // Nur der lokale Empfänger der App, damit niemand Codes für fremde Adressen tauscht
    if (typeof code !== "string" || !/^[\w-]{8,100}$/.test(code)) throw new HttpError(400, "Ungültiger Code.");
    if (typeof redirectUri !== "string" || !/^http:\/\/127\.0\.0\.1:\d{1,5}\/callback$/.test(redirectUri)) throw new HttpError(400, "Ungültige Rücksprung-Adresse.");
    if (typeof codeVerifier !== "string" || !/^[\w.~-]{43,128}$/.test(codeVerifier)) throw new HttpError(400, "Ungültiger Prüfwert.");
    const r = await gh.exchange({ code, redirect_uri: redirectUri, code_verifier: codeVerifier });
    if (!r.access_token) throw new HttpError(400, `GitHub hat die Anmeldung abgelehnt: ${r.error_description ?? r.error ?? "unbekannter Fehler"}`);
    return { status: 200, body: { accessToken: r.access_token } };
  };

  return async function handle(req: ApiRequest): Promise<ApiResponse> {
    try {
      if (req.path === "/api/mcp") return await mcp(req);
      if (req.path.startsWith("/api/desktop/github/")) return await desktopGithub(req);
      if (req.path === "/api/desktop/update" && req.method === "GET") return await desktopUpdate(req);
      if (req.path === "/api/desktop/sync") return await desktopSync(req);
      if (req.path === "/api/ide/token" && req.method === "POST") return await ideToken(req.body as Record<string, unknown> | undefined);
      if (req.path === "/api/ide/revoke" && req.method === "POST") return await ideRevoke(req.authorization);
      // Wer ist angemeldet? Für Lenzo IDE mit dem Geräte-Schlüssel
      if (req.path === "/api/ide/me" && req.method === "GET") {
        const owner = await keyOwner(req.authorization);
        return owner ? { status: 200, body: { id: owner } } : { status: 401, body: { error: "Nicht angemeldet." } };
      }
      // Bauplan aus dem Web in die Desktop-App holen, mit dem Lenzo-Schlüssel
      if (req.path === "/api/desktop/blueprint" && req.method === "GET") {
        const owner = await keyOwner(req.authorization);
        if (!owner) return { status: 401, body: { error: "Für den Bauplan die App mit deinem Lenzo-Konto verbinden." } };
        return { status: 200, body: (await db.get<Blueprint>("blueprint", owner)) ?? EMPTY_BLUEPRINT };
      }
      if (req.path === "/api/cron" && req.method === "GET") return { status: 200, body: await cron(req.authorization) };
      if (req.path === "/api/profile" && (req.method === "GET" || req.method === "POST")) return { status: 200, body: await profileRoute(req.method, req.authorization, req.body) };
      if (req.path === "/api/public/waitlist" && req.method === "POST") return { status: 200, body: await publicWaitlist(req.body, req.ip) };
      // Angemeldet, aber (noch) nicht zugelassen: Eintrag auf der Warteliste, samt Auftrag
      if (req.path === "/api/waitlist" && req.method === "POST") {
        if (await deps.verify(req.authorization)) return { status: 200, body: { owner: true } };
        const user = await deps.identify?.(req.authorization);
        if (!user) throw new HttpError(401, "Bitte anmelden.");
        if (await db.get("member", user.userId)) return { status: 200, body: { member: true } };
        const task = typeof req.body?.task === "string" ? req.body.task.slice(0, MAX_TASK_CHARS) : "";
        const existing = await db.get<{ at: string; task: string }>("waitlist", user.userId);
        await db.put("waitlist", user.userId, {
          userId: user.userId, email: user.email, at: existing?.at ?? now(), task: task || existing?.task || "",
        });
        return { status: 200, body: { waitlist: true } };
      }
      // Ein Workflow hat kein Clerk-Konto, sondern den OIDC-Nachweis von GitHub
      if (req.path === "/api/actions/claim" && req.method === "POST") return { status: 200, body: await claim(req.authorization, req.body) };

      // Die Sandbox hat kein Clerk-Konto, sondern ein Token, das nur für ihren Lauf gilt
      const internal = req.path.match(/^\/api\/internal\/runs\/([\w-]+)\/(log|finish|changelog)$/);
      if (internal && req.method === "POST") {
        const [, id, action] = internal;
        if (!await runnerAllowed(id, req.authorization)) throw new HttpError(401, "Nicht erlaubt.");
        const handler = action === "log" ? internalLog : action === "changelog" ? internalChangelog : internalFinish;
        return { status: 200, body: await handler(id, req.body) };
      }

      const identity = await authenticate(req.authorization);

      const found = match(req.method, req.path);
      if (!found) throw new HttpError(404, "Nicht gefunden.");
      return { status: 200, body: await found.handler({ params: found.params, body: req.body ?? {}, query: req.query, identity }) ?? {} };
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 500;
      if (status === 500) { console.error(err); await deps.reportError?.(err, { path: req.path, method: req.method }); }
      // Nur eigene Meldungen (HttpError) gehen wörtlich an den Browser. Rohe Fehler verraten Adressen und Abfragen.
      return { status, body: { error: err instanceof HttpError ? err.message : friendlyError(err) ?? GENERIC_ERROR, ...(err instanceof HttpError ? err.extra : {}) } };
    }
  };
}
