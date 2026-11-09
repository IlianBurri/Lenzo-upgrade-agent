// Datenmodell der Weboberfläche. Der Server speichert alles als JSON in
// ~/.relvo (oder $RELVO_HOME), nie in den Projekten selbst.

export interface Repo {
  id: string;
  /** Nur in der Cloud: Clerk-Konto, dem der Eintrag gehört. Fehlt bei alten Einträgen (gehören dem Admin). */
  owner?: string;
  name: string;
  /** absoluter Pfad zum Git-Repo */
  path: string;
  /** Nur bei Repos, die Lenzo selbst geklont hat: woher (wird vor jedem Lauf aktualisiert) */
  url?: string;
  /** Eigene Checks. Leer = automatisch (typecheck/lint/test/build aus package.json) */
  checks: string[];
  createdAt: string;
  /** Nur bei Projekten aus dem Builder */
  builder?: BuilderInfo;
}

export interface AgentProfile {
  id: string;
  /** Nur in der Cloud: Clerk-Konto, dem der Eintrag gehört. Fehlt bei alten Einträgen (gehören dem Admin). */
  owner?: string;
  name: string;
  description: string;
  /** Agent-Backend; fehlt bei älteren Profilen = claude */
  provider?: "claude" | "codex" | "opencode";
  /** leer = Voreinstellung des Anbieters */
  model: string;
  budgetUsd: number;
  rounds: number;
  maxTurns: number;
  allowedTools: string[];
  /** wird an den Prompt angehängt */
  instructions: string;
  createdAt: string;
}

export type Schedule =
  | { kind: "manual" }
  | { kind: "interval"; hours: number }
  | { kind: "daily"; time: string }
  | { kind: "weekly"; day: number; time: string };

export interface Job {
  id: string;
  /** Nur in der Cloud: Clerk-Konto, dem der Eintrag gehört. Fehlt bei alten Einträgen (gehören dem Admin). */
  owner?: string;
  name: string;
  repoId: string;
  agentId: string;
  /** Bestimmte Pakete ("three" oder "three@0.172.0"). Leer = alle veralteten. */
  packages: string[];
  /** Wie weit pro Lauf: nächste Version oder gleich die neueste */
  step: "next" | "latest";
  /** Höchstens so viele Pakete pro Auslösung (nur bei «alle veralteten») */
  maxPackages: number;
  schedule: Schedule;
  enabled: boolean;
  lastRunAt?: string;
  nextRunAt?: string;
  /** Kurze Info zur letzten Auslösung, z. B. «Alles aktuell» */
  lastNote?: string;
  createdAt: string;
}

export type RunStatus = "queued" | "running" | "green" | "red" | "noop" | "error" | "cancelled";

/** Builder-Projekt: eine Website, die im Chat entsteht. Vorschau auf relvo/vorschau, veröffentlicht auf main. */
export interface BuilderInfo {
  /** website, app (mit Login und Datenbank): aus der Vorlage, Veröffentlichen geht live. existing: ein Repo, das es schon gab, Änderungen als Pull Request. */
  kind: "website" | "app" | "mobile" | "existing";
  /** Nur bei existing: der Pull Request vom Vorschau-Branch, sobald es einen gibt */
  prUrl?: string;
  /** Wächter: Die Live-Seite antwortet nicht. Pro Ausfall versucht Lenzo genau eine Reparatur. */
  outage?: { since: string; status: number; runId?: string };
  /** Das Projekt hat den OpenRouter-Schlüssel im Repo und im Workflow, kann also mit dem Lenzo-Agent laufen */
  openrouter?: boolean;
  /** Dateien, die der Agent nie ändern darf (Glob-Muster) */
  protectedPaths?: string[];
  /** Kleine Updates (Patch) grün automatisch übernehmen. Fehlt = an. */
  autoPatches?: boolean;
  /** Vercel-Projekt, das bei jedem Push baut */
  hostingId: string;
  productionUrl: string;
  publishedAt?: string;
  /** Skills pro Projekt: an oder aus. Fehlt ein Skill, gilt der Standard des Kontos. */
  skills?: Record<string, "on" | "off">;
}

export interface Run {
  id: string;
  /** Nur in der Cloud: Clerk-Konto, dem der Eintrag gehört. Fehlt bei alten Einträgen (gehören dem Admin). */
  owner?: string;
  jobId?: string;
  repoId: string;
  agentId: string;
  trigger: "manual" | "schedule";
  pkg: string;
  /** gewünschte Version: "next", "latest" oder genau */
  version: string;
  status: RunStatus;
  from?: string;
  to?: string;
  packageManager?: string;
  branch?: string;
  commit?: string;
  checks: string[];
  checkResults: { command: string; ok: boolean }[];
  rounds: number;
  costUsd: number;
  /** Verbrauchte Tokens aller Runden (fehlt bei älteren Läufen) */
  tokens?: { input: number; output: number; cacheRead: number; cacheWrite: number };
  model?: string;
  createdAt: string;
  startedAt?: string;
  finishedAt?: string;
  durationMs?: number;
  error?: string;
  diffStat?: string;
  /** Grün, aber ohne Checks: nichts wurde wirklich geprüft */
  unchecked?: boolean;
  /** Builder: vorübergehender Link zur Seite, solange der Lauf arbeitet */
  liveUrl?: string;
  /** Builder: vom Wächter gestartete Reparatur */
  repair?: boolean;
  /** Builder: Sicherheits-Check dieses Stands */
  security?: { level: "blocker" | "warning"; file: string; text: string }[];
  /** Builder: Upgrade übernommen, von selbst (Patch) oder per Knopf */
  applied?: "auto" | "manual";
  /** Builder: «Später» gedrückt, die Karte kommt danach wieder */
  deferredUntil?: string;
  /** Freier Auftrag statt Upgrade; dann steht in pkg der Titel und in task der ganze Text */
  kind?: "upgrade" | "task";
  task?: string;
  /** Nur in der Cloud: wo der Lauf läuft */
  runner?: "sandbox" | "actions";
  /** Nur bei GitHub Actions: Nummer des Workflow-Laufs, gesetzt sobald er sich gemeldet hat */
  workflowRunId?: string;
  /** Chat-Nachricht im Builder: committet direkt auf den Vorschau-Branch, ohne Pull Request */
  builder?: boolean;
  /** Skills, die bei diesem Lauf aktiv waren (beim Absenden festgehalten) */
  skills?: string[];
  /** Folge-Auftrag: arbeitet auf dem Branch dieses Laufs weiter, der Pull Request bleibt derselbe */
  parentRunId?: string;
  /** Nur in der Cloud: Name der Vercel Sandbox dieses Laufs */
  sandbox?: string;
  /** Nur in der Cloud: Pull Request mit dem Ergebnis */
  prUrl?: string;
}

/** Was nur in der Detailansicht gebraucht wird (gross, wird separat geladen) */
export interface RunDetail {
  /** Builder: Prüfung der fertigen Seite im Browser */
  proof?: { shots: { label: "desktop" | "phone"; jpeg: string }[]; pages: number; problems: string[] };
  report?: string;
  diff?: string;
  changelog?: string;
}

/** Einstellungen der Oberfläche und Standardwerte, gespeichert in settings.json */
export interface Settings {
  theme: "system" | "light" | "dark";
  density: "comfortable" | "compact";
  /** Agent, der in «Neuer Lauf» vorausgewählt ist. Leer = der erste. */
  defaultAgentId: string;
  /** Vorauswahl der Zielversion in «Neuer Lauf» */
  defaultVersion: "next" | "latest";
  /** Hält alle geplanten Jobs an, ohne sie einzeln auszuschalten */
  schedulerPaused: boolean;
  /** So viele Läufe gleichzeitig (in verschiedenen Repos) */
  maxParallel: number;
  /** Sprache der Oberfläche */
  language: "de" | "en" | "fr" | "it";
  /** Dev-Modus: im Builder Code, Logs und Kosten pro Lauf zeigen und den Agent wählen lassen */
  devMode?: boolean;
}

export interface LogLine {
  /** ISO-Zeit */
  t: string;
  kind: string;
  text: string;
  ok?: boolean;
}
