// HTTP-Server der Weboberfläche: JSON-API, Live-Ereignisse (Server-Sent Events)
// und die gebaute Oberfläche aus web/dist.
//
// Sicherheit: Der Agent darf in den Repos Befehle ausführen. Deshalb hört der
// Server nur auf 127.0.0.1 und lehnt Anfragen ab, die nicht von localhost kommen
// (Host- und Origin-Prüfung gegen DNS-Rebinding und fremde Webseiten).
import http from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_TOOLS } from "../agent.js";
import { detectChecks, detectPackageManager, findPackageJsons } from "../project.js";
import { outdatedPackages, type OutdatedPackage } from "../outdated.js";
import { git, childEnv } from "../shell.js";
import { claudeCodeUsage, codexUsage } from "../usage.js";
import { availableModels } from "../models.js";
import { parseRateLimit } from "../agent.js";
import { query } from "@anthropic-ai/claude-agent-sdk";
import { HOME, Store, newId, now } from "./store.js";
import { Runner, type ServerEvent } from "./runner.js";
import { describeSchedule, nextRun, validSchedule } from "./schedule.js";
import type { AgentProfile, Job, Repo, Settings } from "./types.js";
import { Auth } from "./auth.js";
import { cloneRepo, repoNameFromUrl, setCloneTokenProvider, updateRepo, validRepoUrl } from "./remote.js";
import { GitHub } from "./github.js";
import { setGithubTokenProvider } from "../changelog.js";
import { mkdirSync } from "node:fs";

const WEB_DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../web/dist");
const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".json": "application/json",
  ".webmanifest": "application/manifest+json",
};
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

type Handler = (req: http.IncomingMessage, params: Record<string, string>, body: any) => unknown | Promise<unknown>;

export function startServer({ port, host = process.env.RELVO_HOST ?? "127.0.0.1" }: { port: number; host?: string }) {
  // Lokal (Standard) wie bisher. Sobald Lenzo von aussen erreichbar ist (eigener
  // Server, Docker, Tailscale), ist ein Passwort Pflicht.
  const local = host === "127.0.0.1" || host === "localhost" || host === "::1";
  const password = process.env.RELVO_PASSWORD || undefined;
  if (!local && !password) {
    console.error("\nLenzo soll auf " + host + " lauschen, aber RELVO_PASSWORD ist nicht gesetzt.");
    console.error("Ohne Passwort könnte jeder im Netz Agents in deinen Repos starten. Abbruch.\n");
    process.exit(1);
  }
  if (password && password.length < 12) {
    console.error("\nRELVO_PASSWORD ist zu kurz (mindestens 12 Zeichen). Abbruch.\n");
    process.exit(1);
  }
  // Erlaubte Hostnamen im Fernbetrieb, z. B. «relvo.example.ch,mein-pc.tail1234.ts.net». Leer = alle.
  const allowedHosts = new Set((process.env.RELVO_ALLOWED_HOSTS ?? "").split(",").map((h) => h.trim().toLowerCase()).filter(Boolean));
  const store = new Store();
  const auth = new Auth(HOME, password, process.env.RELVO_TRUST_PROXY === "1");
  const github = new GitHub(HOME);
  setCloneTokenProvider(() => github.token());
  setGithubTokenProvider(() => github.token());
  const clients = new Set<http.ServerResponse>();
  const emit = (e: ServerEvent) => {
    const data = `data: ${JSON.stringify(e)}\n\n`;
    for (const res of clients) res.write(data);
  };
  const runner = new Runner(store, emit);
  const outdatedCache = new Map<string, { at: number; list: OutdatedPackage[] }>();

  // ------------------------------------------------------------ Hilfen
  const need = <T>(value: T | undefined, what: string): T => {
    if (value === undefined) throw new HttpError(404, `${what} nicht gefunden.`);
    return value;
  };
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

  /** Prüft einen Ordner und gibt die Wurzel des Git-Repos zurück */
  const resolveRepoPath = (p: string) => {
    const abs = path.resolve(p.replace(/^~(?=$|\/)/, process.env.HOME ?? "~"));
    if (!existsSync(abs) || !statSync(abs).isDirectory()) throw new HttpError(400, `Ordner ${abs} gibt es nicht.`);
    let top: string;
    try { top = git(["rev-parse", "--show-toplevel"], abs); } catch { throw new HttpError(400, `${abs} ist kein Git-Repo.`); }
    if (!existsSync(path.join(top, "package.json"))) throw new HttpError(400, `In ${top} gibt es keine package.json.`);
    return top;
  };

  const repoInfo = (repo: Repo) => {
    const pm = detectPackageManager(repo.path);
    let branch = "", dirty = false, exists = existsSync(repo.path);
    if (exists) {
      try {
        branch = git(["branch", "--show-current"], repo.path) || "(detached)";
        dirty = git(["status", "--porcelain"], repo.path) !== "";
      } catch { exists = false; }
    }
    return {
      ...repo, exists, packageManager: pm, branch, dirty,
      detectedChecks: exists ? detectChecks(repo.path, pm) : [],
      packageJsonCount: exists ? findPackageJsons(repo.path).length : 0,
      upgradeBranches: exists
        ? git(["branch", "--list", "upgrade/*", "--format=%(refname:short)"], repo.path).split("\n").filter(Boolean)
        : [],
    };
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

  const jobFromBody = (b: any): Omit<Job, "id" | "createdAt"> => {
    const repoId = str(b.repoId, "Repo");
    const agentId = str(b.agentId, "Agent");
    need(store.repos.get(repoId), "Repo");
    need(store.agents.get(agentId), "Agent");
    if (!validSchedule(b.schedule)) throw new HttpError(400, "Zeitplan ist ungültig.");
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

  // ------------------------------------------------------------ Routen
  const routes: [string, string, Handler][] = [
    ["GET", "/api/status", () => ({
      home: HOME, version: "0.2.0", node: process.version,
      // Nur ob etwas gesetzt ist, nie den Wert selbst
      auth: process.env.ANTHROPIC_API_KEY ? "api-key" : "claude-login",
      githubToken: !!github.token(),
      authRequired: auth.enabled,
    })],

    ["GET", "/api/models", () => availableModels()],

    ["GET", "/api/github", () => github.status()],
    ["POST", "/api/github/device", () => github.startDeviceFlow().catch((err) => { throw new HttpError(400, (err as Error).message); })],
    ["POST", "/api/github/device/:id", (_r, p) => github.pollDeviceFlow(p.id).catch((err) => { throw new HttpError(400, (err as Error).message); })],
    ["DELETE", "/api/github", () => { github.logout(); return github.status(); }],
    ["GET", "/api/github/repos", () => github.repos().catch((err) => { throw new HttpError(400, (err as Error).message); })],
    ["GET", "/api/settings", () => store.settings],
    ["PUT", "/api/settings", (_r, _p, b) => {
      const patch: Partial<Settings> = {};
      if (b.theme !== undefined) {
        if (!["system", "light", "dark"].includes(b.theme)) throw new HttpError(400, "Ungültiges Farbschema.");
        patch.theme = b.theme;
      }
      if (b.density !== undefined) {
        if (!["comfortable", "compact"].includes(b.density)) throw new HttpError(400, "Ungültige Dichte.");
        patch.density = b.density;
      }
      if (b.defaultAgentId !== undefined) {
        if (b.defaultAgentId !== "") need(store.agents.get(str(b.defaultAgentId, "Agent")), "Agent");
        patch.defaultAgentId = b.defaultAgentId;
      }
      if (b.defaultVersion !== undefined) {
        if (b.defaultVersion !== "next" && b.defaultVersion !== "latest") throw new HttpError(400, "Zielversion: next oder latest.");
        patch.defaultVersion = b.defaultVersion;
      }
      if (b.schedulerPaused !== undefined) patch.schedulerPaused = b.schedulerPaused === true;
      if (b.maxParallel !== undefined) patch.maxParallel = num(b.maxParallel, "Gleichzeitige Läufe", 1, 4);
      if (b.language !== undefined) {
        if (!["de", "en", "fr", "it"].includes(b.language)) throw new HttpError(400, "Ungültige Sprache.");
        patch.language = b.language;
      }
      const settings = store.saveSettings(patch);
      emit({ type: "settings", settings });
      if (patch.maxParallel) runner.kick();
      return settings;
    }],

    ["GET", "/api/usage", async () => {
      const runs = store.allRuns();
      const ownDays: Record<string, { input: number; output: number; cacheRead: number; cacheWrite: number }> = {};
      for (const r of runs) {
        if (!r.tokens) continue;
        const d = new Date(r.createdAt);
        const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        const t = (ownDays[day] ??= { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });
        t.input += r.tokens.input; t.output += r.tokens.output; t.cacheRead += r.tokens.cacheRead; t.cacheWrite += r.tokens.cacheWrite;
      }
      const [claudeCode, codex] = await Promise.all([claudeCodeUsage(), codexUsage()]);
      return {
        claudeLimits: store.claudeLimits(),
        auth: process.env.ANTHROPIC_API_KEY ? "api-key" : "claude-login",
        own: { days: ownDays, costUsd: runs.reduce((s, r) => s + r.costUsd, 0), runs: runs.filter((r) => r.tokens).length },
        claudeCode,
        codex,
      };
    }],
    // Holt die aktuelle Auslastung der Claude-Limits mit einer kleinstmöglichen Anfrage
    ["POST", "/api/usage/claude/check", async () => {
      if (process.env.ANTHROPIC_API_KEY) throw new HttpError(409, "Mit API-Key gibt es keine Abo-Limits zu prüfen.");
      let limits = null;
      for await (const msg of query({
        prompt: "Antworte nur mit: OK",
        options: {
          cwd: HOME, model: "claude-haiku-5-5", tools: [], settingSources: [], maxTurns: 1,
          permissionMode: "dontAsk", env: childEnv(),
        },
      })) {
        if (msg.type === "rate_limit_event") limits = parseRateLimit((msg as any).rate_limit_info) ?? limits;
      }
      if (!limits) throw new HttpError(502, "Claude hat keine Limit-Angaben geschickt.");
      store.saveClaudeLimits(limits);
      emit({ type: "usage" });
      return limits;
    }],

    ["GET", "/api/repos", () => store.repos.all().map(repoInfo)],
    ["POST", "/api/repos", async (_r, _p, b) => {
      let url: string | undefined;
      let repoPath: string;
      if (b.url) {
        // Klonen per URL (für den Betrieb auf einem Server)
        url = str(b.url, "URL", { max: 300 }).replace(/\/$/, "");
        if (!validRepoUrl(url)) throw new HttpError(400, "Bitte eine HTTPS-Adresse wie https://github.com/name/repo angeben.");
        if (store.repos.all().some((r) => r.url === url)) throw new HttpError(409, "Dieses Repo ist schon eingetragen.");
        const base = path.join(HOME, "repos");
        mkdirSync(base, { recursive: true });
        let dest = path.join(base, repoNameFromUrl(url));
        for (let i = 2; existsSync(dest); i++) dest = path.join(base, `${repoNameFromUrl(url)}-${i}`);
        try { await cloneRepo(url, dest); }
        catch (err) { throw new HttpError(400, `Klonen fehlgeschlagen: ${(err as Error).message}`); }
        repoPath = resolveRepoPath(dest);
      } else {
        repoPath = resolveRepoPath(str(b.path, "Pfad", { max: 1000 }));
      }
      if (store.repos.all().some((r) => r.path === repoPath)) throw new HttpError(409, "Dieses Repo ist schon eingetragen.");
      const repo = store.repos.insert({
        id: newId(), name: str(b.name, "Name", { required: false, max: 80 }) || path.basename(repoPath),
        path: repoPath, url, checks: strList(b.checks, "Checks"), createdAt: now(),
      });
      return repoInfo(repo);
    }],
    ["PUT", "/api/repos/:id", (_r, p, b) => repoInfo(need(store.repos.update(p.id, {
      name: str(b.name, "Name", { max: 80 }), checks: strList(b.checks, "Checks"),
    }), "Repo"))],
    ["DELETE", "/api/repos/:id", (_r, p) => {
      if (store.jobs.all().some((j) => j.repoId === p.id)) throw new HttpError(409, "Es gibt noch Jobs für dieses Repo.");
      return { ok: need(store.repos.remove(p.id) || undefined, "Repo") };
    }],
    ["GET", "/api/repos/:id/outdated", async (req, p) => {
      const repo = need(store.repos.get(p.id), "Repo");
      const fresh = new URL(req.url!, "http://x").searchParams.has("refresh");
      if (fresh && repo.url) await updateRepo(repo.url, repo.path).catch(() => { /* offline: alter Stand */ });
      const cached = outdatedCache.get(repo.id);
      if (cached && !fresh && Date.now() - cached.at < 10 * 60_000) return cached.list;
      const list = await outdatedPackages(repo.path);
      outdatedCache.set(repo.id, { at: Date.now(), list });
      return list;
    }],

    ["GET", "/api/agents", () => store.agents.all()],
    ["POST", "/api/agents", (_r, _p, b) => store.agents.insert({ id: newId(), createdAt: now(), ...agentFromBody(b) })],
    ["PUT", "/api/agents/:id", (_r, p, b) => need(store.agents.update(p.id, agentFromBody(b)), "Agent")],
    ["DELETE", "/api/agents/:id", (_r, p) => {
      if (store.jobs.all().some((j) => j.agentId === p.id)) throw new HttpError(409, "Dieser Agent wird noch in einem Job benutzt.");
      if (store.agents.all().length <= 1) throw new HttpError(409, "Mindestens ein Agent muss bleiben.");
      const ok = need(store.agents.remove(p.id) || undefined, "Agent");
      if (store.settings.defaultAgentId === p.id) emit({ type: "settings", settings: store.saveSettings({ defaultAgentId: "" }) });
      return { ok };
    }],

    ["GET", "/api/jobs", () => store.jobs.all().map(withScheduleText)],
    ["POST", "/api/jobs", (_r, _p, b) => withScheduleText(store.jobs.insert({ id: newId(), createdAt: now(), ...jobFromBody(b) }))],
    ["PUT", "/api/jobs/:id", (_r, p, b) => withScheduleText(need(runner.updateJob(p.id, jobFromBody(b)), "Job"))],
    ["DELETE", "/api/jobs/:id", (_r, p) => ({ ok: need(store.jobs.remove(p.id) || undefined, "Job") })],
    ["POST", "/api/jobs/:id/run", async (_r, p) => runner.triggerJob(p.id, "manual")],

    ["GET", "/api/runs", () => store.allRuns()],
    ["POST", "/api/runs", (_r, _p, b) => {
      const repo = need(store.repos.get(str(b.repoId, "Repo")), "Repo");
      const agent = need(store.agents.get(str(b.agentId, "Agent")), "Agent");
      const pkg = str(b.pkg, "Paket", { max: 214 });
      if (!/^(@[\w.-]+\/)?[\w.-]+$/.test(pkg)) throw new HttpError(400, "Ungültiger Paketname.");
      const version = str(b.version, "Version", { required: false, max: 50 }) || "next";
      if (!/^(next|latest|\d+\.\d+\.\d+[\w.+-]*)$/.test(version)) throw new HttpError(400, "Version: next, latest oder z. B. 1.2.3");
      return runner.enqueue({ repoId: repo.id, agentId: agent.id, trigger: "manual", pkg, version });
    }],
    ["GET", "/api/runs/:id", (_r, p) => ({
      run: need(store.getRun(p.id), "Lauf"), ...store.runDetail(p.id), log: store.readLog(p.id),
    })],
    ["POST", "/api/runs/:id/cancel", (_r, p) => ({ ok: runner.cancel(p.id) })],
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

  // ------------------------------------------------------------ Server
  const server = http.createServer(async (req, res) => {
    const send = (status: number, data: unknown) => {
      res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
      res.end(JSON.stringify(data));
    };
    try {
      const reqHost = (req.headers.host ?? "").replace(/:\d+$/, "").toLowerCase();
      const origin = req.headers.origin;
      const originHost = origin && URL.canParse(origin) ? new URL(origin).hostname.toLowerCase() : origin ? "" : undefined;
      if (local) {
        if (!LOCAL_HOSTS.has(reqHost)) throw new HttpError(403, "Nur über localhost erreichbar.");
        if (originHost !== undefined && !LOCAL_HOSTS.has(originHost)) throw new HttpError(403, "Fremde Herkunft.");
      } else {
        if (allowedHosts.size && !allowedHosts.has(reqHost)) throw new HttpError(403, "Unbekannter Hostname.");
        // Schreibende Anfragen nur von derselben Adresse (zusätzlich zum SameSite-Cookie)
        if (originHost !== undefined && originHost !== reqHost) throw new HttpError(403, "Fremde Herkunft.");
      }

      const url = new URL(req.url ?? "/", "http://localhost").pathname;

      // Sitzung: ohne Anmeldung erreichbar
      if (url === "/api/session" && req.method === "GET") {
        return send(200, { authRequired: auth.enabled, authenticated: auth.isAuthenticated(req) });
      }
      if (url === "/api/login" && req.method === "POST") {
        if (!String(req.headers["content-type"]).startsWith("application/json")) throw new HttpError(415, "Nur JSON.");
        const body = (await readBody(req)) as { password?: unknown };
        try {
          res.setHeader("Set-Cookie", auth.login(req, body.password));
        } catch (err) {
          throw new HttpError((err as { status?: number }).status ?? 401, (err as Error).message);
        }
        return send(200, { ok: true });
      }
      if (url === "/api/logout" && req.method === "POST") {
        res.setHeader("Set-Cookie", auth.logout(req));
        return send(200, { ok: true });
      }
      if (url.startsWith("/api/") && !auth.isAuthenticated(req)) throw new HttpError(401, "Bitte anmelden.");

      if (url === "/api/events" && req.method === "GET") {
        res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store", Connection: "keep-alive" });
        res.write(": verbunden\n\n");
        clients.add(res);
        const ping = setInterval(() => res.write(": ping\n\n"), 20_000);
        req.on("close", () => { clearInterval(ping); clients.delete(res); });
        return;
      }

      if (url.startsWith("/api/")) {
        const found = match(req.method ?? "GET", url);
        if (!found) throw new HttpError(404, "Unbekannte Adresse.");
        let body: unknown = {};
        if (req.method !== "GET") {
          // Nur JSON annehmen: einfache Formulare fremder Seiten können das nicht senden.
          if (!String(req.headers["content-type"]).startsWith("application/json")) throw new HttpError(415, "Nur JSON.");
          body = await readBody(req);
        }
        return send(200, await found.handler(req, found.params, body));
      }

      return serveStatic(url, res);
    } catch (err) {
      if (err instanceof HttpError) return send(err.status, { error: err.message });
      console.error(err);
      return send(500, { error: err instanceof Error ? err.message : "Interner Fehler" });
    }
  });

  server.listen(port, host, () => {
    runner.start();
    console.log(`\nLenzo läuft auf http://${local ? "localhost" : host}:${port}${auth.enabled ? " (mit Passwort)" : ""}`);
    console.log(`   Daten: ${HOME}`);
    if (!existsSync(WEB_DIST)) console.log("   Hinweis: Oberfläche noch nicht gebaut: npm run build");
    console.log("   Beenden mit Ctrl+C. Geplante Läufe laufen nur, solange dieser Server läuft.\n");
  });

  const shutdown = () => { runner.stop(); server.close(); process.exit(0); };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

function readBody(req: http.IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (c) => {
      raw += c;
      if (raw.length > 1_000_000) { reject(new HttpError(413, "Zu gross.")); req.destroy(); }
    });
    req.on("end", () => {
      try { resolve(raw ? JSON.parse(raw) : {}); } catch { reject(new HttpError(400, "Ungültiges JSON.")); }
    });
  });
}

function serveStatic(url: string, res: http.ServerResponse) {
  const file = path.join(WEB_DIST, path.normalize(url).replace(/^(\.\.[/\\])+/, ""));
  const target = file.startsWith(WEB_DIST) && existsSync(file) && statSync(file).isFile()
    ? file
    : path.join(WEB_DIST, "app.html"); // Lokal gibt es keine Startseite, alles andere → Dashboard
  if (!existsSync(target)) {
    res.writeHead(503, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end("Oberfläche noch nicht gebaut. Im Projektordner: npm run build");
  }
  res.writeHead(200, {
    "Content-Type": MIME[path.extname(target)] ?? "application/octet-stream",
    "Cache-Control": target.includes(`${path.sep}assets${path.sep}`) ? "public, max-age=31536000, immutable" : "no-cache",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'",
  });
  res.end(readFileSync(target));
}
