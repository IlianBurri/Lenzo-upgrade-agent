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
import type { AgentProfile, BuilderInfo, Job, LogLine, Repo, Run, RunDetail, Settings } from "../server/types.js";
import { appTemplate, mobileTemplate } from "./app-template.js";
import type { AppDbApi } from "./appdb.js";
import { cleanProof } from "../proof.js";
import { cleanFindings } from "../security.js";
import { validSubscription, type PushApi, type PushSubscription } from "./push.js";
import type { Deploy, HostingAccounts, HostingApi } from "./hosting.js";
import type { Db, Kind } from "./db.js";
import { fullNameFromUrl, type GithubApi, type RepoFacts } from "./github.js";
import { RUN_LIMIT_MS, sandboxName, type SandboxApi, type WorkerConfig } from "./sandbox.js";
import type { Identity } from "./auth.js";
import { verifyActionsToken, workflowYaml, type ActionsClaims } from "./actions.js";
import { AiError, type AiService } from "../ai/service.js";
import { AGENT_SECRETS, checkSecretValue, isAgentSecret, sealSecret } from "./secrets.js";
import { MEMBER_LIMITS } from "./limits.js";
import { TEMPLATES } from "./templates.js";
import { activeSkills, isSkill, SKILLS } from "./skills.js";

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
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
  if (/Clerk hat kein GitHub-Token/.test(msg)) return "Dein GitHub-Konto ist nicht mehr verbunden. Melde dich bei Lenzo ab und wieder an.";
  if (/fetch failed|ECONNRESET|ETIMEDOUT|ENOTFOUND|CONNECT_TIMEOUT|socket hang up/i.test(msg)) return "Ein Dienst war gerade nicht erreichbar. Versuch es gleich nochmal.";
  return undefined;
}
const GENERIC_ERROR = "Etwas ist schiefgelaufen. Versuch es nochmal. Wenn es bleibt, schreib an lenzoupgrade.ai@gmail.com.";

export interface ApiRequest { method: string; path: string; query: URLSearchParams; authorization?: string; body: any; ip?: string }
export interface ApiResponse { status: number; body: unknown }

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
  env: { apiKey: boolean; openaiKey: boolean };
  /** Release Notes holen; Standard: npm-Registry und GitHub-Releases mit dem Token des Kontos */
  changelog?: (pkg: string, from: string, to: string, githubToken: string) => Promise<string>;
  /** OIDC-Token eines Workflows prüfen; Standard: Signatur von GitHub, Zielgruppe publicUrl */
  verifyActions?: (token: string) => Promise<ActionsClaims | null>;
  /** Hosting-Konten der Kunden (Vercel, Tokens verschlüsselt). Ohne: Builder-Routen antworten mit 409. */
  hostings?: HostingAccounts;
  /** Status einer Adresse, 0 wenn sie nicht antwortet. Für Tests ersetzbar. */
  probe?: (url: string) => Promise<number>;
  /** Nachrichten aufs Handy; ohne VAPID-Schlüssel gibt es keine */
  push?: PushApi;
  /** OpenRouter-Schlüssel: Neue Builder-Projekte bekommen ihn als Secret und arbeiten mit dem günstigen Lenzo-Agent */
  openrouterKey?: string;
  /** Datenbank für Apps mit Login; ohne sie gibt es nur Websites */
  appDb?: AppDbApi;
  /** Höchstens so viele Dollar KI-Kosten pro Tag im Builder (geschätzt, falls über das Abo) */
  builderDailyUsd?: number;
  /** Höchstens so viele Dollar KI-Kosten pro Projekt und Monat, Upgrades eingerechnet (Standard 25) */
  projectMonthlyUsd?: number;
  /** KI mit Credits (Gratis-Anbieter); ohne sie antworten die /api/ai-Routen mit 503 */
  ai?: AiService;
}

interface Ctx { params: Record<string, string>; body: any; query: URLSearchParams; identity: Identity }
interface Member { userId: string; email: string; addedAt: string }
type Handler = (c: Ctx) => unknown | Promise<unknown>;

const newId = () => randomUUID().slice(0, 8);
const now = () => new Date().toISOString();
const sha256 = (s: string) => createHash("sha256").update(s).digest();
const OWNER = "owner";
/** Name für Repo und Adresse: «Café Sonne» wird cafe-sonne, «Bäckerei» baeckerei */
const slugName = (text: string) => text.toLowerCase()
  .replace(/[äöü]/g, (c) => ({ ä: "ae", ö: "oe", ü: "ue" })[c]!).replace(/ß/g, "ss")
  .normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
  .replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "");
/** Füllwörter, die in keinen Projektnamen gehören («Mach mir eine Website für mein Café» wird cafe) */
const FILLER = new Set("mach mache baue bau erstelle bitte mir mich ich eine einen ein einer der die das den dem für fuer mit und oder von zu zum zur auf in im an am mein meine meinen meinem unser unsere neue neuen neues website webseite seite homepage landingpage app web make build create a an the for my with and of to new site".split(" "));
const nameFromMessage = (message: string) =>
  slugName(message.split(/[^\p{L}\p{N}]+/u).filter((w) => w && !FILLER.has(w.toLowerCase())).slice(0, 3).join(" ")) || "projekt";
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
/** Branch, auf dem der Builder arbeitet. Vercel zeigt ihn als Vorschau, «Veröffentlichen» spult main darauf vor. */
const BUILDER_BRANCH = "relvo/vorschau";
/** Zusätzliche Regeln für den Agent im Builder: die Antwort liest jemand ohne Programmierkenntnisse */
const BUILDER_INSTRUCTIONS = [
  "Du baust eine Website mit Next.js (App Router, JavaScript) und Tailwind. Halte dich an AGENTS.md im Repo.",
  "Die Person im Chat programmiert nicht. Schreib im Report zuerst zwei, drei kurze Sätze ohne Fachjargon, was sich auf der Seite geändert hat.",
  "Die Seite muss mit npm run build fehlerfrei bauen.",
].join("\n");
const MEMORY_RULE = "Lies zuerst PROJEKT.md, falls es die Datei gibt: Dort stehen Zweck, Zielgruppe, Stil und Regeln, an die du dich halten musst. Aktualisiere sie am Ende in wenigen Stichworten (neue Entscheide, höchstens 40 Zeilen). Regeln, die die Person dort geschrieben hat, entfernst du nie.";
const MEMORY_FILE = "PROJEKT.md";
/** Modell des Lenzo-Agents im Builder: günstig, kann Werkzeuge benutzen, über OpenCode und OpenRouter */
const LENZO_MODEL = "openrouter/deepseek/deepseek-v4.1-flash-1017";
const MOBILE_INSTRUCTIONS = [
  "Du baust eine Handy-App mit Expo und React Native (JavaScript). Halte dich an AGENTS.md im Repo.",
  "Die Person im Chat programmiert nicht. Schreib im Report zuerst zwei, drei kurze Sätze ohne Fachjargon, was sich in der App geändert hat.",
  "Die App muss mit npx expo export -p web fehlerfrei bauen.",
].join("\n");
const EXISTING_INSTRUCTIONS = [
  "Du änderst ein bestehendes Projekt. Lies zuerst README und AGENTS.md (falls vorhanden) und halte dich an Aufbau, Stil und Werkzeuge, die schon da sind.",
  "Kleine, gezielte Änderungen statt Umbauten. Keine neuen Pakete ohne Grund.",
  "Die Person im Chat programmiert vielleicht nicht. Schreib im Report zuerst zwei, drei kurze Sätze ohne Fachjargon, was sich geändert hat.",
].join("\n");
/** Vercel-Framework pro Projektart: die Vorlage ist Next.js, bestehende Repos erkennt Vercel selbst */
/** Letzter Live-Stand, der sich vom aktuellen unterscheidet */
const previousLive = (deploys: Deploy[]) => {
  const live = deploys.filter((d) => d.branch === "main" && d.state === "ready" && d.sha);
  return live.find((d) => d.sha !== live[0].sha);
};
/** Spanne der letzten fertigen Nachrichten im Projekt. Nur eine Orientierung, verlässlich ist die Grenze pro Nachricht. */
const costEstimate = (runs: Run[]) => {
  const costs = runs.filter((r) => r.builder && r.finishedAt && r.costUsd > 0).slice(-5).map((r) => r.costUsd);
  return costs.length ? { low: Math.min(...costs), high: Math.max(...costs) } : null;
};
/** Nach so vielen Fehlversuchen in Folge fragt Lenzo nach, statt weiter Geld auszugeben */
const FAIL_STREAK_STOP = 3;
/** Gescheiterte Nachrichten in Folge, die neuesten zuerst gezählt */
const failStreak = (runs: Run[]) => {
  const tried = runs.filter((r) => r.builder && r.status !== "cancelled" && !isActive(r)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const firstOk = tried.findIndex((r) => r.status !== "error" && r.status !== "red");
  return firstOk === -1 ? tried.length : firstOk;
};
/** Upgrade fertig und grün, Pull Request offen: wartet auf «Übernehmen» */
const pendingUpgrade = (r: Run) => r.status === "green" && !!r.prUrl && !r.applied && r.kind !== "task" && !r.builder;
const framework = (site: { kind: string }) => site.kind === "existing" || site.kind === "mobile" ? null : "nextjs";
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

  const withAi = async <T>(fn: (ai: AiService) => Promise<T>) => {
    if (!deps.ai) throw new HttpError(503, "Die KI ist auf diesem Server nicht eingerichtet.");
    try {
      return await fn(deps.ai);
    } catch (err) {
      throw err instanceof AiError ? new HttpError(err.status, err.message) : err;
    }
  };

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
  const skillDefaults = async (userId: string) => (await db.get<{ defaults: string[] }>("settings", `skills:${userId}`))?.defaults?.filter(isSkill) ?? [];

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
    await notifyRun(run).catch((err) => console.error(err));
    await dispatch();
  };

  /** Nachricht an alle Geräte des Kontos */
  const notify = async (owner: string, message: { title: string; body: string; url: string }) => {
    if (!deps.push) return;
    for (const device of (await db.all<{ id: string; owner: string; subscription: PushSubscription }>("push")).filter((d) => d.owner === owner)) {
      if (await deps.push.send(device.subscription, JSON.stringify(message)) === "gone") await db.del("push", device.id);
    }
  };

  /** Builder: melden, wenn eine Nachricht fertig ist oder ein Update eine Entscheidung braucht */
  const notifyRun = async (run: Run) => {
    if (!run.owner || run.status === "cancelled") return;
    const repo = await db.get<Repo>("repo", run.repoId);
    if (!repo?.builder) return;
    const en = (await settings(run.owner)).language === "en";
    const url = `/app#/builder/${repo.id}`;
    if (run.builder) {
      const failed = run.status === "error";
      if (run.repair && run.status === "green") {
        await notify(run.owner, { url, title: repo.name, body: en ? "Fix is ready. Tap to check it and put it live." : "Die Korrektur ist bereit. Tippe, um sie zu prüfen und live zu stellen." });
        return;
      }
      await notify(run.owner, { url, title: repo.name, body: failed ? (en ? "That didn't work. Have a look." : "Das hat nicht geklappt. Schau es dir an.") : (en ? "Done. The preview is being built." : "Fertig. Die Vorschau wird gebaut.") });
    } else if (pendingUpgrade(run)) {
      await notify(run.owner, { url, title: repo.name, body: en ? `Update ready: ${run.pkg} ${run.to ?? ""}` : `Update bereit: ${run.pkg} ${run.to ?? ""}` });
    }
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
    runId: run.id, kind: run.kind ?? "upgrade", task: run.task, branch: run.parentRunId || run.builder ? run.branch : undefined,
    pkg: run.pkg, version: run.version, checks: repo.checks, rounds: agent.rounds,
    budgetUsd: agent.budgetUsd, maxTurns: agent.maxTurns, model: agent.model || undefined,
    provider: agent.provider ?? "claude", allowedTools: agent.allowedTools,
    instructions: run.builder
      ? [agent.instructions, repo.builder?.kind === "existing" ? EXISTING_INSTRUCTIONS : repo.builder?.kind === "mobile" ? MOBILE_INSTRUCTIONS : BUILDER_INSTRUCTIONS, MEMORY_RULE, ...(run.skills ?? []).filter(isSkill).map((id) => SKILLS[id].instructions)].filter(Boolean).join("\n\n")
      : agent.instructions,
    protectedPaths: run.builder ? repo.builder?.protectedPaths : undefined,
    guardDeletions: run.builder ? true : undefined,
    // App mit Login: Beim Bauen fehlen die Zugangsdaten, sie läuft erst in der Vorschau richtig
    // Mit Login: Ohne Zugangsdaten läuft die App erst in der Vorschau. Handy-App: Expo braucht einen eigenen Weg.
    live: run.builder && repo.builder?.kind === "website" ? true : undefined,
    proof: run.builder ? ({ website: "next", mobile: "static" } as const)[repo.builder?.kind as "website" | "mobile"] : undefined,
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

  const enqueue = async (o: Pick<Run, "owner" | "repoId" | "agentId" | "trigger" | "pkg" | "version" | "jobId" | "kind" | "task" | "parentRunId" | "branch" | "prUrl" | "builder" | "skills" | "repair">) => {
    const run: Run = { ...o, id: newId(), status: "queued", checks: [], checkResults: [], rounds: 0, costUsd: 0, createdAt: now() };
    await saveRun(run);
    return run;
  };

  const triggerJob = async (job: Job, trigger: Run["trigger"], token: string) => {
    const repo = need(await db.get<Repo>("repo", job.repoId), "Repo dieses Jobs");
    const specs = job.packages.length ? job.packages
      : (await github.outdated(token, fullName(repo))).map((p) => p.name).slice(0, job.maxPackages);
    // Builder: Ein offenes Upgrade (Karte im Chat) nicht jede Woche neu anfangen, sein Pull Request existiert schon.
    // shortcut: auf GitHub von Hand gemergte Pull Requests merkt Lenzo nicht, die Karte bleibt bis «Übernehmen» scheitert.
    const busy = new Set((await db.all<Run>("run")).filter((r) => r.repoId === repo.id && (isActive(r) || (repo.builder && pendingUpgrade(r)))).map((r) => r.pkg));
    const runs: Run[] = [];
    // Monatslimit gilt auch für automatische Updates
    if (repo.builder && monthSpent(await db.all<Run>("run"), repo.id) >= monthlyCap()) {
      await db.put("job", job.id, { ...job, lastRunAt: now(), lastNote: "Monatslimit des Projekts erreicht" });
      return runs;
    }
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

  /** Live-Link des Laufs. Wird im Dashboard eingebettet, darum nur echte Tunnel-Adressen und nur für laufende Builder-Nachrichten. */
  const internalLive = async (id: string, body: any) => {
    const run = need(await db.get<Run>("run", id), "Lauf");
    if (typeof body?.url !== "string" || !/^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/.test(body.url)) throw new HttpError(400, "Ungültige Adresse.");
    if (run.builder && isActive(run)) await saveRun({ ...run, liveUrl: body.url });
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
    const detail: RunDetail = { report, diff: r.diff, changelog: r.changelog, proof: run.builder ? cleanProof(r.proof) : undefined };
    // Screenshots brauchen Platz in der Datenbank: Nur die letzten Nachrichten pro Projekt behalten sie
    if (detail.proof) {
      const older = (await db.all<Run>("run")).filter((x) => x.repoId === run.repoId && x.builder && x.id !== run.id).sort(newestFirst).slice(4, 14);
      for (const old of older) {
        const saved = await db.get<RunDetail>("detail", old.id);
        if (saved?.proof) await db.put("detail", old.id, { ...saved, proof: undefined });
      }
    }
    await db.put("detail", id, detail);
    const checks: string[] = Array.isArray(r.checks) ? r.checks : [];
    // Selbst bestimmt statt aus der Sandbox übernommen: grün ohne einen Check ist nicht geprüft
    const unchecked = status === "green" && checks.length === 0;
    const patch: Partial<Run> = {
      status, unchecked, from: r.from, to: r.to, packageManager: r.packageManager, branch, commit: r.commit,
      checks, checkResults: r.checkResults ?? [], rounds: Number(r.rounds) || 0,
      costUsd: Number(r.costUsd) || 0, tokens: r.tokens, diffStat: r.diffStat,
      security: run.builder ? cleanFindings(r.security) : undefined,
    };
    if (branch && r.commit) {
      try {
        const repo = need(await db.get<Repo>("repo", run.repoId), "Repo");
        const name = fullName(repo);
        const token = await tokenFor(run);
        // Den Branch pusht bei Actions der Workflow selbst, mit seinem eigenen GITHUB_TOKEN
        if (run.runner !== "actions") await sandbox.push({ sandbox: need(run.sandbox, "Sandbox"), fullName: name, branch, githubToken: token });
        // Folge-Auftrag auf demselben Branch: der Pull Request existiert schon und zeigt die neuen Commits von selbst
        if (run.builder) patch.prUrl = undefined;
        else if (run.parentRunId && run.prUrl && branch === run.branch) patch.prUrl = run.prUrl;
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
    // Builder: Vorschau selbst auslösen. Scheitert das, bleibt der Lauf trotzdem gültig, nur ohne neue Vorschau.
    if (run.builder && branch && r.commit && patch.status !== "error" && deps.hostings) {
      const repo = await db.get<Repo>("repo", run.repoId);
      const hosting = repo?.builder ? await deps.hostings.get(run.owner ?? "") : undefined;
      if (repo?.builder && hosting) {
        await hosting.deploy(repo.builder.hostingId, fullName(repo), branch, String(r.commit), false, framework(repo.builder)).catch((err) => {
          console.error(err);
          patch.error = `Die Änderung ist gespeichert, aber die Vorschau konnte nicht gestartet werden. ${friendlyError(err) ?? ""}`.trim();
        });
      }
    }
    // Builder-Website: Kleine Updates gehen von selbst live, wenn alle Checks grün sind. Scheitert es, bleibt die Karte im Chat.
    if (!run.builder && run.kind !== "task" && patch.prUrl && patch.status !== "error" && status === "green" && !unchecked) {
      const repo = await db.get<Repo>("repo", run.repoId);
      if (repo?.builder && repo.builder.kind !== "existing" && repo.builder.autoPatches !== false && semver.valid(r.from) && semver.valid(r.to) && semver.diff(r.from, r.to) === "patch") {
        await applyUpgrade(repo, patch.prUrl, await tokenFor(run), run.pkg, r.to).then(() => { patch.applied = "auto"; }, (err) => console.error(err));
      }
    }
    await stopSandbox(run);
    await finishRun(run, patch);
    return { ok: true };
  };

  /** Upgrade-Pull-Request mergen, Vorschau-Branch nachziehen und die Live-Seite neu bauen (falls schon veröffentlicht) */
  const applyUpgrade = async (repo: Repo, prUrl: string, token: string, pkg: string, to: string | undefined) => {
    const site = need(repo.builder, "Projekt");
    const number = Number(prUrl.match(/\/pull\/(\d+)/)?.[1]);
    if (!number) throw new HttpError(409, "Zu diesem Update gibt es keinen Pull Request.");
    const name = fullName(repo);
    await github.mergePullRequest(token, name, number, `chore(deps): ${pkg}${to ? ` auf ${to}` : ""}`);
    // Sonst liesse sich die Vorschau später nicht mehr veröffentlichen (main wäre voraus)
    await github.mergeBranch(token, name, BUILDER_BRANCH, "main").catch((err) => console.error(err));
    if (site.publishedAt) await (await hostingOf(repo.owner ?? "")).deploy(site.hostingId, name, "main", undefined, true, framework(site));
  };

  /** Eine Chat-Nachricht im Builder: Kostenbremse, Tageslimit, Lauf auf dem Vorschau-Branch mit den aktiven Skills */
  // Vercel macht den ersten Deploy eines neuen Projekts immer zur Live-Seite, egal was man angibt. Darum zuerst
  // den Standard-Branch bauen, sonst stünde der erste Entwurf vor dem Veröffentlichen öffentlich unter der festen Adresse.
  const claimFirstDeploy = (hosting: HostingApi, siteId: string, name: string, kind: BuilderInfo["kind"]) =>
    hosting.deploy(siteId, name, "main", undefined, true, framework({ kind })).catch((err) => console.error(err));

  /** Reihenfolge: in den Einstellungen gewählter Agent, sonst Lenzo (wenn das Projekt dafür eingerichtet ist), sonst der erste */
  const builderAgent = async (identity: Identity, repo: Repo) => {
    const list = await agents(identity);
    const defaultId = (await settings(identity.userId)).defaultAgentId;
    const chosen = list.find((a) => a.id === defaultId);
    if (chosen) return chosen;
    if (!repo.builder?.openrouter) return list[0];
    const existing = list.find((a) => a.provider === "opencode" && a.model === LENZO_MODEL);
    if (existing) return existing;
    const lenzo: AgentProfile = {
      id: newId(), owner: identity.userId, name: "Lenzo", description: "Günstiges Modell für den Builder", provider: "opencode", model: LENZO_MODEL,
      budgetUsd: 1, rounds: 3, maxTurns: 60, allowedTools: DEFAULT_TOOLS, instructions: "", createdAt: now(),
    };
    await db.put("agent", lenzo.id, lenzo);
    return lenzo;
  };
  /** Vercel-Anbindung des Kontos. Ohne verbundenes Konto ein klarer Hinweis statt eines Fehlers. */
  const hostingOf = async (userId: string): Promise<HostingApi> => {
    const hosting = await deps.hostings?.get(userId);
    if (!hosting) throw new HttpError(409, "Verbinde zuerst dein Vercel-Konto unter Einstellungen, dann kann Lenzo Vorschauen bauen.");
    return hosting;
  };
  /** Zugänge für den Agent ins neue Builder-Repo legen */
  const putBuilderSecrets = async (token: string, name: string) => {
    if (deps.openrouterKey) await github.putSecret(token, name, "OPENROUTER_API_KEY", (key) => sealSecret(deps.openrouterKey!, key));
  };

  const monthlyCap = () => deps.projectMonthlyUsd ?? 25;
  const monthSpent = (runs: Run[], repoId: string) => {
    const month = now().slice(0, 7);
    return runs.filter((r) => r.repoId === repoId && r.createdAt.startsWith(month)).reduce((s, r) => s + r.costUsd, 0);
  };

  const builderChat = async (identity: Identity, repo: Repo, task: string, { force = false, agentId, retry = false, repair = false }: { force?: boolean; agentId?: string; retry?: boolean; repair?: boolean } = {}) => {
    // Dev-Modus: anderer Agent für diese Nachricht
    const agent = agentId ? await own<AgentProfile>("agent", agentId, identity, "Agent") : await builderAgent(identity, repo);
    const day = now().slice(0, 10);
    const spent = (await mine<Run>("run", identity)).filter((r) => r.builder && r.createdAt.startsWith(day)).reduce((s, r) => s + r.costUsd, 0);
    const cap = deps.builderDailyUsd ?? 10;
    if (spent >= cap) throw new HttpError(429, `Tageslimit für KI-Kosten erreicht (${cap} $). Morgen geht es weiter, oder erhöhe BUILDER_DAILY_USD.`);
    const projectRuns = (await mine<Run>("run", identity)).filter((r) => r.repoId === repo.id);
    if (monthSpent(projectRuns, repo.id) >= monthlyCap()) throw new HttpError(429, `Monatslimit für dieses Projekt erreicht (${monthlyCap()} $). Nächsten Monat geht es weiter.`);
    if (!retry && failStreak(projectRuns) >= FAIL_STREAK_STOP) throw new HttpError(409, "Lenzo ist hier mehrmals hintereinander gescheitert. Beschreib den Auftrag anders und bestätige, dass es weitergehen soll.");
    await needRunQuota(identity.userId);
    const run = await enqueue({
      owner: identity.userId, repoId: repo.id, agentId: agent.id, trigger: "manual", kind: "task", task, pkg: taskTitle(task),
      version: "auftrag", branch: BUILDER_BRANCH, builder: true, repair: repair || undefined,
      skills: activeSkills(await skillDefaults(identity.userId), repo.builder?.skills),
    });
    // Läuft schon etwas, wartet die Nachricht (ein Lauf pro Repo, siehe dispatch). Mit force geht sie dazwischen.
    if (force) await jumpQueue(run, repo.id, identity.userId);
    else await dispatch();
    return need(await db.get<Run>("run", run.id), "Lauf");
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

  /**
   * «Jetzt» im Builder: die laufende Nachricht abbrechen und diese hier als Nächstes starten, mit beiden Aufträgen,
   * damit nichts verloren geht. Erst nach vorne stellen, dann abbrechen, sonst startet die älteste wartende.
   */
  const jumpQueue = async (run: Run, repoId: string, owner: string) => {
    const runs = (await db.all<Run>("run")).filter((r) => r.repoId === repoId && r.owner === owner);
    const active = runs.find((r) => r.status === "running");
    const queued = runs.filter((r) => r.status === "queued" && r.id !== run.id);
    const first = queued.map((r) => r.createdAt).sort()[0];
    if (active) run.task = `${active.task ?? ""}\n\nNachtrag: ${run.task ?? ""}`.slice(0, MAX_TASK_CHARS);
    if (first && first <= run.createdAt) run.createdAt = new Date(Date.parse(first) - 1).toISOString();
    await saveRun(run);
    if (active) await cancelRun(active);
    else await dispatch();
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
    ["GET", "/api/hosting", async ({ identity }) => (await deps.hostings?.status(identity.userId)) ?? {}],
    ["PUT", "/api/hosting/vercel", async ({ body: b, identity }) => {
      if (!deps.hostings) throw new HttpError(503, "Hosting ist auf diesem Server nicht eingerichtet.");
      const token = str(b.token, "Token", { max: 300 });
      try {
        return await deps.hostings.connectVercel(identity.userId, token);
      } catch (err) {
        if (/antwortet (401|403)/.test((err as Error).message)) throw new HttpError(400, "Vercel hat diesen Token nicht akzeptiert. Prüf, ob du ihn vollständig kopiert hast und ob er noch gilt.");
        throw new HttpError(502, "Vercel ist gerade nicht erreichbar. Versuch es in ein paar Minuten nochmal.");
      }
    }],
    ["DELETE", "/api/hosting/vercel", async ({ identity }) => {
      await deps.hostings?.disconnectVercel(identity.userId);
      return { ok: true };
    }],
    ["GET", "/api/github", async (c) => ({
      configured: true, connected: await deps.githubToken(c.identity.userId).then(() => true, () => false),
      login: c.identity.login, scopes: null, envToken: false,
    })],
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
      if (typeof b.devMode === "boolean") patch.devMode = b.devMode;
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
    // ---------------------------------------------------------- Skills für den Builder
    ["GET", "/api/skills", async ({ identity }) => {
      builderOnly(identity);
      const defaults = await skillDefaults(identity.userId);
      const projects = (await mine<Repo>("repo", identity)).filter((r) => r.builder).map((r) => ({ id: r.id, name: r.name, skills: r.builder!.skills ?? {} }));
      return { skills: Object.entries(SKILLS).map(([id, s]) => ({ id, label: s.label, description: s.description, source: s.source })), defaults, projects };
    }],
    ["PUT", "/api/skills", async ({ identity, body: b }) => {
      builderOnly(identity);
      const defaults = Array.isArray(b.defaults) ? [...new Set(b.defaults.filter(isSkill))] as string[] : [];
      await db.put("settings", `skills:${identity.userId}`, { defaults });
      return { defaults };
    }],
    ["PUT", "/api/builder/projects/:id/skills", async ({ params, identity, body: b }) => {
      builderOnly(identity);
      const repo = await own<Repo>("repo", params.id, identity, "Projekt");
      const site = need(repo.builder, "Projekt");
      if (!isSkill(b.skill)) throw new HttpError(400, "Unbekannter Skill.");
      const skills = { ...site.skills };
      if (b.mode === "on" || b.mode === "off") skills[b.skill] = b.mode; else delete skills[b.skill];
      const next = { ...repo, builder: { ...site, skills } };
      await db.put("repo", repo.id, next);
      return { skills };
    }],

    // ---------------------------------------------------------- Builder (vorerst nur der Admin)
    ["GET", "/api/builder/projects", async ({ identity }) => {
      builderOnly(identity);
      const runs = await mine<Run>("run", identity);
      return (await mine<Repo>("repo", identity)).filter((r) => r.builder).map((r) => ({
        ...r, costUsd: runs.filter((x) => x.repoId === r.id).reduce((s, x) => s + x.costUsd, 0),
      }));
    }],
    ["POST", "/api/builder/projects", async ({ body: b, identity }) => {
      builderOnly(identity);
      const hosting = await hostingOf(identity.userId);
      const kind = b.kind === "app" || b.kind === "mobile" ? b.kind as "app" | "mobile" : "website";
      if (kind === "app" && !deps.appDb) throw new HttpError(409, "Für Apps mit Login fehlt noch die Datenbank. Die Einrichtung steht in docs/apps-supabase.md.");
      const makeTemplate = kind === "app" ? appTemplate : kind === "mobile" ? mobileTemplate : TEMPLATES.website;
      // Mit erster Nachricht (Startseite «Was willst du bauen?»): Name aus dem Satz, falls keiner angegeben
      const message = str(b.message, "Nachricht", { required: false, max: MAX_TASK_CHARS });
      const auto = !b.name;
      const base = auto ? nameFromMessage(message) : slugName(str(b.name, "Name", { max: 60 }));
      if (!base) throw new HttpError(400, "Bitte einen Namen mit Buchstaben oder Ziffern eingeben.");
      const token = await deps.githubToken(identity.userId);
      const mineRepos = await mine<Repo>("repo", identity);
      let name = base, fullName = "";
      for (let attempt = 1; !fullName; attempt++) {
        try {
          fullName = await github.createRepo(token, { name, private: true, files: makeTemplate(name).files });
        } catch (err) {
          if (!/antwortet 422/.test((err as Error).message)) throw err;
          // Repo gibt es schon. Stammt es aus unserer Vorlage und ist noch nicht eingetragen (früherer Versuch
          // mittendrin abgebrochen), dort weitermachen. Ein fremdes Repo wird nie übernommen.
          const existing = `${identity.login}/${name}`;
          const registered = mineRepos.some((r) => r.path?.toLowerCase() === existing.toLowerCase());
          if (!registered && await github.hasFile(token, existing, "AGENTS.md").catch(() => false)) { fullName = existing; break; }
          if (!auto || attempt >= 5) throw new HttpError(409, `Auf GitHub gibt es schon ein Repo «${name}». Wähl einen anderen Namen.`);
          name = `${base}-${attempt + 1}`;
        }
      }
      const template = makeTemplate(name);
      // Workflow gleich übernehmen: das Repo gehört dir und ist neu, ein Review des Vorschlags braucht es nicht
      try {
        if (!(await github.facts(token, fullName)).workflow) {
          await github.proposeWorkflow(token, fullName, workflowYaml(deps.publicUrl));
          const pr = await github.setupPullRequest(token, fullName);
          if (pr) await github.mergePullRequest(token, fullName, pr.number);
        }
      } catch (err) {
        if ((err as Error).message === "workflow-scope") {
          throw new HttpError(403, "Das Repo ist angelegt, aber GitHub erlaubt Lenzo noch keine Workflow-Dateien (Berechtigung «workflow» fehlt). Melde dich ab und wieder an.");
        }
        throw err;
      }
      // Branch gibt es schon (Wiederholung): kein Fehler
      await github.createBranch(token, fullName, BUILDER_BRANCH).catch((err) => { if (!/antwortet 422/.test((err as Error).message)) throw err; });
      await putBuilderSecrets(token, fullName);
      const site = await hosting.createProject(name, fullName, framework({ kind }));
      if (kind === "app") await hosting.setEnv(site.id, await deps.appDb!.create(name));
      await claimFirstDeploy(hosting, site.id, fullName, kind);
      const repo: Repo = {
        id: newId(), owner: identity.userId, name, path: fullName, url: `https://github.com/${fullName}.git`, checks: template.checks, createdAt: now(),
        builder: { kind, hostingId: site.id, productionUrl: site.productionUrl, openrouter: !!deps.openrouterKey || undefined },
      };
      await db.put("repo", repo.id, repo);
      // Jede Woche nach Updates schauen, Montag früh
      const [agent] = await agents(identity);
      const schedule = { kind: "weekly", day: 1, time: "06:00" } as const;
      const job: Job = {
        id: newId(), owner: identity.userId, createdAt: now(), name: `Updates ${name}`, repoId: repo.id, agentId: agent.id,
        packages: [], step: "next", maxPackages: 3, schedule, enabled: true, nextRunAt: nextRun(schedule)?.toISOString(),
      };
      await db.put("job", job.id, job);
      const firstRun = message ? await builderChat(identity, repo, message) : undefined;
      return { ...repo, firstRun };
    }],
    // Ein Repo, das schon in Lenzo eingerichtet ist, im Builder öffnen: eigener Vorschau-Branch und eigenes Vercel-Projekt
    // nur für die Vorschau (dein bisheriges Hosting bleibt unberührt)
    ["POST", "/api/builder/projects/import", async ({ body: b, identity }) => {
      builderOnly(identity);
      const hosting = await hostingOf(identity.userId);
      const repo = await own<Repo>("repo", str(b.repoId, "Repo"), identity, "Repo");
      if (repo.builder) throw new HttpError(409, "Dieses Repo ist schon im Builder.");
      const token = await deps.githubToken(identity.userId);
      const name = fullName(repo);
      if (!(await github.facts(token, name)).workflow) throw new HttpError(409, "Richte das Repo zuerst unter Upgrades → Repos ein, dann kann Lenzo darin arbeiten.");
      await github.createBranch(token, name, BUILDER_BRANCH).catch((err) => { if (!/antwortet 422/.test((err as Error).message)) throw err; });
      await putBuilderSecrets(token, name);
      // Eigener Name, damit ein Vercel-Projekt, das du schon für dieses Repo hast, nicht kollidiert
      const site = await hosting.createProject(`${slugName(repo.name)}-lenzo`, name, null);
      await claimFirstDeploy(hosting, site.id, name, "existing");
      const next: Repo = { ...repo, builder: { kind: "existing", hostingId: site.id, productionUrl: site.productionUrl } };
      await db.put("repo", repo.id, next);
      return next;
    }],
    ["GET", "/api/builder/projects/:id", async ({ params, identity }) => {
      builderOnly(identity);
      const repo = await own<Repo>("repo", params.id, identity, "Projekt");
      const site = need(repo.builder, "Projekt");
      const hosting = await deps.hostings?.get(identity.userId);
      const deploys = hosting ? await hosting.deploys(site.hostingId).catch(() => []) : [];
      // Zurückgenommene Nachrichten, die nie gestartet sind, gehören nicht in den Verlauf
      const runs = (await mine<Run>("run", identity))
        .filter((r) => r.repoId === repo.id && r.builder && !(r.status === "cancelled" && !r.startedAt))
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      await sweep(runs);
      const upgradeRuns = (await mine<Run>("run", identity)).filter((r) => r.repoId === repo.id && !r.builder && r.kind !== "task").sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      return {
        project: repo, runs, costUsd: runs.reduce((s, r) => s + r.costUsd, 0),
        upgrades: upgradeRuns.filter((r) => pendingUpgrade(r) && !(r.deferredUntil && r.deferredUntil > now())),
        applied: upgradeRuns.filter((r) => r.applied),
        canRollback: site.kind !== "existing" && !!previousLive(deploys),
        limits: {
          perMessageUsd: (await builderAgent(identity, repo)).budgetUsd, monthlyUsd: monthlyCap(), monthSpentUsd: monthSpent([...runs, ...upgradeRuns], repo.id),
          failStreak: failStreak(runs), failStreakStop: FAIL_STREAK_STOP, estimate: costEstimate(runs),
        },
        preview: deploys.find((d) => d.branch === BUILDER_BRANCH) ?? null,
        published: site.kind !== "existing" ? deploys.find((d) => d.branch === "main" && d.state === "ready") ?? null : null,
      };
    }],
    ["GET", "/api/push/key", ({ identity }) => { builderOnly(identity); return { key: deps.push?.publicKey ?? null }; }],
    ["POST", "/api/push/subscribe", async ({ body: b, identity }) => {
      builderOnly(identity);
      if (!validSubscription(b.subscription)) throw new HttpError(400, "Dieses Gerät kann keine Nachrichten empfangen.");
      const id = sha256(b.subscription.endpoint).toString("hex");
      await db.put("push", id, { id, owner: identity.userId, subscription: b.subscription });
      return { ok: true };
    }],
    ["POST", "/api/push/unsubscribe", async ({ body: b, identity }) => {
      builderOnly(identity);
      const id = sha256(str(b.endpoint, "Adresse", { max: 1000 })).toString("hex");
      const device = await db.get<{ owner: string }>("push", id);
      if (device?.owner === identity.userId) await db.del("push", id);
      return { ok: true };
    }],
    // Entfernt das Projekt aus Lenzo samt Update-Job und Vercel-Projekt. Das GitHub-Repo und die Daten einer App bleiben.
    // Ein bestehendes Repo bleibt in den Upgrades, nur die Vorschau verschwindet.
    ["DELETE", "/api/builder/projects/:id", async ({ params, identity }) => {
      builderOnly(identity);
      const repo = await own<Repo>("repo", params.id, identity, "Projekt");
      const site = need(repo.builder, "Projekt");
      if ((await mine<Run>("run", identity)).some((r) => r.repoId === repo.id && isActive(r))) throw new HttpError(409, "Lenzo arbeitet gerade an diesem Projekt. Stopp das zuerst.");
      await (await deps.hostings?.get(identity.userId))?.removeProject(site.hostingId).catch((err) => { if (!/antwortet 404/.test((err as Error).message)) throw err; });
      for (const job of await mine<Job>("job", identity)) if (job.repoId === repo.id) await db.del("job", job.id);
      if (site.kind === "existing") { const { builder: _removed, ...plain } = repo; await db.put("repo", repo.id, plain); }
      else await db.del("repo", repo.id);
      return { ok: true };
    }],
    ["POST", "/api/builder/projects/:id/chat", async ({ params, body: b, identity }) => {
      builderOnly(identity);
      const repo = await own<Repo>("repo", params.id, identity, "Projekt");
      need(repo.builder, "Projekt");
      return builderChat(identity, repo, str(b.message, "Nachricht", { max: MAX_TASK_CHARS }), { force: b.force === true, agentId: b.agentId ? str(b.agentId, "Agent") : undefined, retry: b.retry === true });
    }],
    ["POST", "/api/builder/projects/:id/runs/:runId/now", async ({ params, identity }) => {
      builderOnly(identity);
      const repo = await own<Repo>("repo", params.id, identity, "Projekt");
      const run = await own<Run>("run", params.runId, identity, "Nachricht");
      if (run.repoId !== repo.id || run.status !== "queued") throw new HttpError(409, "Diese Nachricht wartet nicht mehr.");
      await jumpQueue(run, repo.id, identity.userId);
      return need(await db.get<Run>("run", run.id), "Lauf");
    }],
    // Was Lenzo über das Projekt weiss: eine Datei im Repo, die der Agent pflegt und du ändern kannst
    ["GET", "/api/builder/projects/:id/memory", async ({ params, identity }) => {
      builderOnly(identity);
      const repo = await own<Repo>("repo", params.id, identity, "Projekt");
      return { text: await github.readFile(await deps.githubToken(identity.userId), fullName(repo), BUILDER_BRANCH, MEMORY_FILE) ?? "" };
    }],
    ["PUT", "/api/builder/projects/:id/memory", async ({ params, identity, body: b }) => {
      builderOnly(identity);
      const repo = await own<Repo>("repo", params.id, identity, "Projekt");
      if ((await mine<Run>("run", identity)).some((r) => r.repoId === repo.id && isActive(r))) throw new HttpError(409, "Lenzo arbeitet gerade an diesem Projekt. Speichere, wenn er fertig ist.");
      await github.writeFile(await deps.githubToken(identity.userId), fullName(repo), BUILDER_BRANCH, MEMORY_FILE, str(b.text, "Text", { required: false, max: 8000 }), "Lenzo: Projektgedächtnis geändert");
      return { ok: true };
    }],
    // Stand einer früheren Nachricht wiederherstellen, als neuer Commit auf dem Vorschau-Branch
    ["POST", "/api/builder/projects/:id/restore/:runId", async ({ params, identity }) => {
      builderOnly(identity);
      const repo = await own<Repo>("repo", params.id, identity, "Projekt");
      const site = need(repo.builder, "Projekt");
      const run = await own<Run>("run", params.runId, identity, "Version");
      if (run.repoId !== repo.id || !run.builder || !run.commit) throw new HttpError(409, "Zu dieser Nachricht gibt es keine Version.");
      if ((await mine<Run>("run", identity)).some((r) => r.repoId === repo.id && isActive(r))) throw new HttpError(409, "Lenzo arbeitet gerade an diesem Projekt. Warte, bis er fertig ist.");
      const sha = await github.restoreVersion(await deps.githubToken(identity.userId), fullName(repo), BUILDER_BRANCH, run.commit, `Lenzo: Stand von «${run.pkg}» wiederhergestellt`);
      await (await hostingOf(identity.userId)).deploy(site.hostingId, fullName(repo), BUILDER_BRANCH, sha, false, framework(site));
      return { ok: true };
    }],
    ["PUT", "/api/builder/projects/:id/protected", async ({ params, identity, body: b }) => {
      builderOnly(identity);
      const repo = await own<Repo>("repo", params.id, identity, "Projekt");
      const paths = strList(b.paths, "Dateien");
      if (paths.length > 30 || paths.some((p) => p.length > 200 || !/^[\w.*@[\]-][\w./*@[\]-]*$/.test(p) || p.includes(".."))) throw new HttpError(400, "Bitte Pfade im Projekt angeben, zum Beispiel app/impressum/page.jsx oder lib/*.");
      const next = { ...repo, builder: { ...need(repo.builder, "Projekt"), protectedPaths: paths } };
      await db.put("repo", repo.id, next);
      return next;
    }],
    // Update aus der Karte im Chat übernehmen oder eine Woche liegen lassen
    ["POST", "/api/builder/projects/:id/upgrades/:runId/:action", async ({ params, identity }) => {
      builderOnly(identity);
      const repo = await own<Repo>("repo", params.id, identity, "Projekt");
      const run = await own<Run>("run", params.runId, identity, "Update");
      if (run.repoId !== repo.id || !pendingUpgrade(run)) throw new HttpError(409, "Dieses Update wartet nicht mehr.");
      if (params.action === "later") {
        run.deferredUntil = new Date(Date.now() + 7 * 24 * 3600_000).toISOString();
      } else if (params.action === "apply") {
        await applyUpgrade(repo, run.prUrl!, await deps.githubToken(identity.userId), run.pkg, run.to);
        run.applied = "manual";
      } else throw new HttpError(404, "Unbekannte Aktion.");
      await saveRun(run);
      return run;
    }],
    ["PUT", "/api/builder/projects/:id/auto-patches", async ({ params, identity, body: b }) => {
      builderOnly(identity);
      const repo = await own<Repo>("repo", params.id, identity, "Projekt");
      const next = { ...repo, builder: { ...need(repo.builder, "Projekt"), autoPatches: b.on === true } };
      await db.put("repo", repo.id, next);
      return next;
    }],
    // Zurück: den vorherigen Live-Stand neu als Live-Seite bauen. Absichtlich kein Vercel-Rollback: danach kämen
    // neue Veröffentlichungen nicht mehr von selbst live. Der Code bleibt, die nächste Veröffentlichung bringt ihn zurück.
    ["POST", "/api/builder/projects/:id/rollback", async ({ params, identity }) => {
      builderOnly(identity);
      const repo = await own<Repo>("repo", params.id, identity, "Projekt");
      const site = need(repo.builder, "Projekt");
      const hosting = await hostingOf(identity.userId);
      const target = site.kind !== "existing" ? previousLive(await hosting.deploys(site.hostingId)) : undefined;
      if (!target) throw new HttpError(409, "Es gibt noch keine ältere Live-Version.");
      await hosting.deploy(site.hostingId, fullName(repo), "main", target.sha, true, framework(site));
      return { ok: true };
    }],
    ["POST", "/api/builder/projects/:id/publish", async ({ params, identity, body: b }) => {
      builderOnly(identity);
      const repo = await own<Repo>("repo", params.id, identity, "Projekt");
      const site = need(repo.builder, "Projekt");
      // Sicherheits-Check des letzten Stands. shortcut: nach «Wiederherstellen» gilt das Ergebnis der letzten Nachricht, bis die nächste läuft.
      const last = (await mine<Run>("run", identity)).filter((r) => r.repoId === repo.id && r.builder && r.commit).sort(newestFirst)[0];
      const blockers = last?.security?.filter((f) => f.level === "blocker") ?? [];
      const warnings = last?.security?.filter((f) => f.level === "warning") ?? [];
      if (blockers.length || (warnings.length && b.ack !== true)) return { review: { blockers, warnings } };
      // Bestehendes Repo: nie direkt live, sondern ein Pull Request, den du auf GitHub prüfst und mergst.
      // Weitere Nachrichten landen von selbst darin, er zeigt immer den neuesten Stand des Vorschau-Branches.
      if (site.kind === "existing") {
        if (site.prUrl) return repo;
        const prUrl = await github.pullRequest(await deps.githubToken(identity.userId), {
          fullName: fullName(repo), head: BUILDER_BRANCH, draft: false, title: "Lenzo: Änderungen aus dem Builder",
          body: "Diese Änderungen sind im Chat mit Lenzo entstanden. Die Vorschau zeigt den Stand dieses Branches.",
        });
        const next = { ...repo, builder: { ...site, prUrl } };
        await db.put("repo", repo.id, next);
        return next;
      }
      try {
        const sha = await github.fastForward(await deps.githubToken(identity.userId), fullName(repo), "main", BUILDER_BRANCH);
        await (await hostingOf(identity.userId)).deploy(site.hostingId, fullName(repo), "main", sha, true, framework(site));
      } catch (err) {
        if (/antwortet 422/.test((err as Error).message)) throw new HttpError(409, "Veröffentlichen ging nicht, weil sich die veröffentlichte Version inzwischen geändert hat.");
        throw err;
      }
      const next = { ...repo, builder: { ...site, publishedAt: now(), outage: undefined } };
      await db.put("repo", repo.id, next);
      return next;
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
      const members = (await db.all<Member>("member")).sort((a, b) => b.addedAt.localeCompare(a.addedAt));
      // Plan und Credits dazu, falls die KI eingerichtet ist
      return Promise.all(members.map(async (m) => ({ ...m, credits: deps.ai ? await deps.ai.credits(m.userId).catch(() => null) : null })));
    }],
    ["POST", "/api/admin/members", async ({ identity, body }) => {
      adminOnly(identity);
      const entry = need(await db.get<{ userId: string; email: string }>("waitlist", str(body.userId, "Konto")), "Eintrag auf der Warteliste");
      const member: Member = { userId: entry.userId, email: entry.email, addedAt: now() };
      await db.put("member", member.userId, member);
      await db.del("waitlist", member.userId);
      return member;
    }],
    ["PUT", "/api/admin/plan/:id", async ({ identity, params, body }) => {
      adminOnly(identity);
      // Nur für freigeschaltete Konten und den Admin selbst, nicht für beliebige IDs
      if (params.id !== identity.userId) need(await db.get<Member>("member", params.id), "Konto");
      return withAi((ai) => ai.setPlan(params.id, body.plan));
    }],
    ["DELETE", "/api/admin/members/:id", async ({ identity, params }) => {
      adminOnly(identity);
      // Repos, Läufe und Jobs des Kontos bleiben gespeichert, es kommt nur nicht mehr rein
      return { ok: await db.del("member", params.id) };
    }],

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

    // KI mit Credits. Der Server legt die Anweisung fest, das Frontend schickt nur den Auftrag.
    ["GET", "/api/ai/credits", ({ identity }) => withAi((ai) => ai.credits(identity.userId))],
    ["GET", "/api/ai/usage", ({ identity }) => withAi((ai) => ai.usage(identity.userId))],

    // Läufe mit Lenzo-Credits statt eigenem Schlüssel gibt es noch nicht. Wer es will, meldet Interesse,
    // der Admin sieht die Zahl. Später: Lenzo leitet die KI-Anfragen des Workflows weiter und zieht
    // Credits ab, der eigene Schlüssel darf nie als Secret in fremde Repos (der Workflow könnte ihn lesen).
    ["GET", "/api/interest", async ({ identity }) => {
      const all = (await db.all<{ userId: string }>("settings")).filter((d) => d.userId && (d as { feature?: string }).feature === "lenzo-model");
      return { interested: all.some((d) => d.userId === identity.userId), count: identity.admin ? all.length : undefined };
    }],
    ["POST", "/api/interest", async ({ identity }) => {
      await db.put("settings", `interest:lenzo-model:${identity.userId}`, { feature: "lenzo-model", userId: identity.userId, email: identity.login, at: now() });
      return { interested: true };
    }],
    ["POST", "/api/ai/improve", ({ identity, body }) => withAi((ai) => ai.improveTask(identity.userId, body.task))],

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
    await watchSites();
    await dispatch();
    return { due: due.length };
  };

  /** Wächter: Antwortet eine veröffentlichte Seite nicht, einmal pro Ausfall reparieren lassen und Bescheid geben. Live geht nichts ohne dich. */
  const watchSites = async () => {
    const probe = deps.probe ?? (async (url: string) => {
      try { return (await fetch(url, { signal: AbortSignal.timeout(10_000) })).status; } catch { return 0; }
    });
    for (const repo of await db.all<Repo>("repo")) {
      const site = repo.builder;
      if (!site?.publishedAt || site.kind === "existing" || !repo.owner) continue;
      if (!await isAdmin(repo.owner) && !await db.get("member", repo.owner)) continue;
      const status = await probe(site.productionUrl);
      const healthy = status > 0 && status < 500 && status !== 404;
      if (healthy) {
        if (site.outage) await db.put("repo", repo.id, { ...repo, builder: { ...site, outage: undefined } });
        continue;
      }
      if (site.outage) continue;
      const outage = { since: now(), status };
      const down: Repo = { ...repo, builder: { ...site, outage } };
      await db.put("repo", repo.id, down);
      const en = (await settings(repo.owner)).language === "en";
      const url = `/app#/builder/${repo.id}`;
      try {
        const run = await builderChat({ userId: repo.owner, login: "", admin: true }, down,
          `Die veröffentlichte Seite ${site.productionUrl} antwortet nicht richtig (Status ${status || "keine Antwort"}). Finde die Ursache im Code und behebe sie mit einer möglichst kleinen Änderung.`, { retry: true, repair: true });
        await db.put("repo", repo.id, { ...down, builder: { ...down.builder!, outage: { ...outage, runId: run.id } } });
        await notify(repo.owner, { url, title: repo.name, body: en ? "Your site is down. Lenzo is preparing a fix." : "Deine Seite antwortet nicht. Lenzo bereitet eine Korrektur vor." });
      } catch (err) {
        console.error(err);
        await notify(repo.owner, { url, title: repo.name, body: en ? "Your site is down and Lenzo could not start a fix." : "Deine Seite antwortet nicht, und Lenzo konnte keine Korrektur starten." }).catch((e) => console.error(e));
      }
    }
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
  // Später: freigeschaltete Konten mit Haken «Builder» (docs/chat-builder-plan.md)
  const builderOnly = (identity: Identity) => { if (!identity.admin) throw new HttpError(403, "Der Builder ist noch nicht für dein Konto freigeschaltet. Du stehst auf der Warteliste."); };

  return async function handle(req: ApiRequest): Promise<ApiResponse> {
    try {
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
      const internal = req.path.match(/^\/api\/internal\/runs\/([\w-]+)\/(log|finish|changelog|live)$/);
      if (internal && req.method === "POST") {
        const [, id, action] = internal;
        if (!await runnerAllowed(id, req.authorization)) throw new HttpError(401, "Nicht erlaubt.");
        const handler = action === "log" ? internalLog : action === "changelog" ? internalChangelog : action === "live" ? internalLive : internalFinish;
        return { status: 200, body: await handler(id, req.body) };
      }

      const identity = await authenticate(req.authorization);

      const found = match(req.method, req.path);
      if (!found) throw new HttpError(404, "Nicht gefunden.");
      return { status: 200, body: await found.handler({ params: found.params, body: req.body ?? {}, query: req.query, identity }) ?? {} };
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 500;
      if (status === 500) console.error(err);
      // Nur eigene Meldungen (HttpError) gehen wörtlich an den Browser. Rohe Fehler verraten Adressen und Abfragen.
      return { status, body: { error: err instanceof HttpError ? err.message : friendlyError(err) ?? GENERIC_ERROR } };
    }
  };
}
