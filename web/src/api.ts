import { locale, t } from "./i18n";
// Zugriff auf die Server-API und gemeinsamer Zustand mit Live-Updates (SSE).
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { AgentProfile, Job, LogLine, Repo, Run, RunDetail, Schedule, Settings } from "../../src/server/types";

export type { AgentProfile, Job, LogLine, Repo, Run, RunDetail, Schedule, Settings };

export const DEFAULT_SETTINGS: Settings = {
  theme: "system", density: "comfortable", defaultAgentId: "", defaultVersion: "next", schedulerPaused: false,
  maxParallel: 1, language: "de",
};

export interface RepoInfo extends Repo {
  exists: boolean;
  packageManager: string;
  branch: string;
  dirty: boolean;
  detectedChecks: string[];
  packageJsonCount: number;
  upgradeBranches: string[];
  /** Nur in der Cloud: Lenzo-Workflow im Repo, Läufe gehen dann in dessen GitHub Actions */
  workflow?: boolean;
}
export interface JobInfo extends Job { scheduleText: string }
export interface Outdated { name: string; current: string; next: string; latest: string; diff: string | null }
export interface RunFull extends RunDetail { run: Run; log: LogLine[] }

/** Läuft die Oberfläche auf Vercel? Dann kommt die Anmeldung von Clerk (siehe cloud.tsx). */
export const CLOUD = !!import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;
let authToken: (() => Promise<string | null>) | null = null;
export const setAuthToken = (fn: () => Promise<string | null>) => { authToken = fn; };

/** Falls der Server keine eigene Meldung schickt: ein Satz, den man ohne Technikwissen versteht */
const HTTP_TEXT: Record<number, string> = {
  400: "Die Eingabe passt nicht. Prüf die Felder und versuch es nochmal.",
  401: "Du bist nicht mehr angemeldet. Bitte melde dich neu an.",
  403: "Dafür hast du keinen Zugriff.",
  404: "Das gibt es nicht oder nicht mehr.",
  413: "Das ist zu gross. Bitte kürzer fassen.",
  429: "Zu viele Anfragen auf einmal. Warte kurz und versuch es nochmal.",
};
export const statusText = (status: number) =>
  HTTP_TEXT[status] ?? (status >= 500 ? "Lenzo hat gerade ein Problem. Versuch es in ein paar Minuten nochmal." : `Etwas hat nicht geklappt (Fehler ${status}).`);

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  const token = await authToken?.();
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: { ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw Object.assign(new Error("Keine Verbindung zu Lenzo. Prüf dein Internet und versuch es nochmal."), { status: 0 });
  }
  const data = await res.json().catch(() => ({}));
  // Sitzung abgelaufen: die Oberfläche zeigt wieder die Anmeldung
  if (res.status === 401 && url !== "/api/login") window.dispatchEvent(new Event("relvo:logout"));
  if (!res.ok) throw Object.assign(new Error(data.error ?? statusText(res.status)), { status: res.status });
  return data as T;
}

export const api = {
  get: <T,>(url: string) => request<T>("GET", url),
  post: <T,>(url: string, body: unknown = {}) => request<T>("POST", url, body),
  put: <T,>(url: string, body: unknown) => request<T>("PUT", url, body),
  del: <T,>(url: string) => request<T>("DELETE", url),
};

// ------------------------------------------------------------------ Zustand

export interface AppData {
  repos: RepoInfo[];
  agents: AgentProfile[];
  jobs: JobInfo[];
  runs: Run[];
  settings: Settings;
  /** Zählt hoch, wenn der Server neue Nutzungsdaten meldet */
  usageTick: number;
  /** Ändert Einstellungen sofort (optimistisch) und speichert sie auf dem Server */
  saveSettings: (patch: Partial<Settings>) => Promise<void>;
  loaded: boolean;
  /** Fehler beim ersten Laden, sonst leer */
  loadError: string;
  connected: boolean;
  reload: () => Promise<void>;
  /** Live-Logzeilen eines Laufs abonnieren */
  onLog: (runId: string, fn: (line: LogLine) => void) => () => void;
}

export const DataContext = createContext<AppData | null>(null);
export const useData = () => useContext(DataContext)!;

export function useAppData(): AppData {
  const [repos, setRepos] = useState<RepoInfo[]>([]);
  const [agents, setAgents] = useState<AgentProfile[]>([]);
  const [jobs, setJobs] = useState<JobInfo[]>([]);
  const [runs, setRuns] = useState<Run[]>([]);
  const [settings, setSettings] = useState<Settings>(() => {
    // Zuletzt bekannte Einstellungen sofort nutzen, damit das Farbschema nicht flackert
    try { return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem("settings") ?? "{}") }; } catch { return DEFAULT_SETTINGS; }
  });
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [usageTick, setUsageTick] = useState(0);
  const [connected, setConnected] = useState(false);
  const logListeners = useRef(new Map<string, Set<(l: LogLine) => void>>());

  const reload = useCallback(async () => {
    try {
      const [r, a, j, ru, s] = await Promise.all([
        api.get<RepoInfo[]>("/api/repos"), api.get<AgentProfile[]>("/api/agents"),
        api.get<JobInfo[]>("/api/jobs"), api.get<Run[]>("/api/runs"), api.get<Settings>("/api/settings"),
      ]);
      setRepos(r); setAgents(a); setJobs(j); setRuns(ru); setSettings(s); setLoaded(true); setLoadError("");
    } catch (err) {
      // Sonst bleibt die Oberfläche ohne Hinweis bei «Lade …» stehen
      setLoadError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    void reload();
    // Auf Vercel gibt es keine dauerhafte Verbindung, dort fragt die Oberfläche regelmässig nach
    if (CLOUD) {
      let alive = true;
      let timer = 0;
      const poll = async () => {
        try {
          const [ru, j] = await Promise.all([api.get<Run[]>("/api/runs"), api.get<JobInfo[]>("/api/jobs")]);
          if (!alive) return;
          setRuns(ru); setJobs(j); setConnected(true);
          timer = window.setTimeout(poll, ru.some(isActive) ? 3000 : 20000);
        } catch {
          if (alive) { setConnected(false); timer = window.setTimeout(poll, 10000); }
        }
      };
      void poll();
      return () => { alive = false; clearTimeout(timer); };
    }
    const es = new EventSource("/api/events");
    es.onopen = () => { setConnected(true); void reload(); };
    es.onerror = () => setConnected(false);
    es.onmessage = (msg) => {
      const e = JSON.parse(msg.data);
      if (e.type === "run") {
        setRuns((list) => {
          const rest = list.filter((r) => r.id !== e.run.id);
          return [e.run, ...rest].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        });
        // Nach einem Lauf gibt es evtl. einen neuen Branch im Repo
        if (!["queued", "running"].includes(e.run.status)) void api.get<RepoInfo[]>("/api/repos").then(setRepos);
      } else if (e.type === "job") {
        setJobs((list) => list.map((j) => (j.id === e.job.id ? { ...j, ...e.job } : j)));
      } else if (e.type === "usage") {
        setUsageTick((n) => n + 1);
      } else if (e.type === "settings") {
        setSettings(e.settings);
      } else if (e.type === "log") {
        logListeners.current.get(e.runId)?.forEach((fn) => fn(e.line));
      }
    };
    return () => es.close();
  }, [reload]);

  const onLog = useCallback((runId: string, fn: (l: LogLine) => void) => {
    const map = logListeners.current;
    if (!map.has(runId)) map.set(runId, new Set());
    map.get(runId)!.add(fn);
    return () => { map.get(runId)?.delete(fn); };
  }, []);

  useEffect(() => {
    try { localStorage.setItem("settings", JSON.stringify(settings)); } catch { /* egal */ }
  }, [settings]);

  const saveSettings = useCallback(async (patch: Partial<Settings>) => {
    setSettings((s) => ({ ...s, ...patch }));
    try {
      setSettings(await api.put<Settings>("/api/settings", patch));
    } catch (err) {
      setSettings(await api.get<Settings>("/api/settings"));
      throw err;
    }
  }, []);

  return { repos, agents, jobs, runs, settings, usageTick, saveSettings, loaded, loadError, connected, reload, onLog };
}

// ------------------------------------------------------------------ Router (Hash)

export function useRoute(): string[] {
  const read = () => window.location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  const [route, setRoute] = useState(read);
  useEffect(() => {
    // Seitenwechsel als weicher Übergang, wo der Browser es kann (CSS: ::view-transition-* in styles.css)
    const fn = () => {
      const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
      if (!doc.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return setRoute(read());
      // Sicherung: Zeichnet der Browser gerade nicht (Fenster im Hintergrund), käme der Übergang nie dran
      let done = false;
      const update = () => { if (!done) { done = true; flushSync(() => setRoute(read())); } };
      doc.startViewTransition(update);
      setTimeout(update, 300);
    };
    window.addEventListener("hashchange", fn);
    return () => window.removeEventListener("hashchange", fn);
  }, []);
  return route;
}

export const go = (path: string) => { window.location.hash = path; };

// ------------------------------------------------------------------ Formatierung

export const money = (n: number) => `$${n.toFixed(2)}`;

export const totalTokens = (r: Run) => r.tokens ? r.tokens.input + r.tokens.output + r.tokens.cacheRead + r.tokens.cacheWrite : 0;

/** 1234567 → «1.23 Mio.», 45200 → «45.2 k» */
export function tokens(n: number) {
  if (!n) return "–";
  if (n >= 1_000_000) return t("{x} Mio.", { x: (n / 1_000_000).toFixed(2) });
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)} k`;
  return String(n);
}

export function duration(ms?: number) {
  if (ms === undefined) return "–";
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  return m < 60 ? `${m}:${String(s % 60).padStart(2, "0")} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

export function when(iso?: string) {
  if (!iso) return "–";
  const d = new Date(iso);
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff >= 0 && diff < 60) return t("gerade eben");
  if (diff >= 0 && diff < 3600) return t("vor {n} min", { n: Math.floor(diff / 60) });
  if (diff < 0 && diff > -86400) return t("in {n} h", { n: Math.ceil(-diff / 3600) });
  return d.toLocaleString(locale(), { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });
}

export const STATUS_TEXT: Record<Run["status"], string> = {
  queued: "Wartet", running: "Läuft", green: "Grün", red: "Rot", noop: "Aktuell", error: "Fehler", cancelled: "Abgebrochen",
};

/** Zeitplan als Text in der eingestellten Sprache; Wochentage liefert der Browser */
export function scheduleText(s: Schedule): string {
  switch (s.kind) {
    case "manual": return t("nur von Hand");
    case "interval": return t("alle {n} h", { n: s.hours });
    case "daily": return t("täglich {time}", { time: s.time });
    case "weekly": {
      // 2023-01-01 war ein Sonntag: + day ergibt den gewünschten Wochentag
      const day = new Date(2023, 0, 1 + s.day).toLocaleDateString(locale(), { weekday: "long" });
      return t("jeden {day} {time}", { day, time: s.time });
    }
  }
}

export const isActive = (r: Run) => r.status === "queued" || r.status === "running";
