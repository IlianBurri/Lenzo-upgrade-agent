// Vorschau und Veröffentlichen für Builder-Projekte. Heute Vercel Hobby (gratis für persönliche Projekte):
// Ein Vercel-Projekt ist mit dem GitHub-Repo verbunden. Gebaut wird nicht bei jedem Push, sondern wenn Lenzo es
// auslöst: Vercel Hobby baut bei privaten Repos nur Commits des Kontos selbst, die Commits des Agents würden
// blockiert. Ein Deploy über die API mit dem Token des Kontos geht. relvo/vorschau wird zur Vorschau, main zur Live-Seite. Hinter HostingApi, damit sich
// später eine andere Vorschau (Docker, WebContainers, Cloud-Sandbox) einstecken lässt.

export type DeployState = "building" | "ready" | "error";
export interface Deploy { url: string; state: DeployState; branch: string; createdAt: string; sha?: string }

export interface HostingApi {
  /** Projekt für ein GitHub-Repo anlegen, ohne Login-Schutz für Vorschauen. Gibt Projekt-ID und feste Adresse zurück. */
  /** framework null: Vercel erkennt es selbst (bestehende Repos) */
  createProject(name: string, fullName: string, framework: string | null): Promise<{ id: string; productionUrl: string }>;
  /** Deploy eines Branches auslösen; production für die Live-Seite, sonst Vorschau */
  deploy(projectId: string, fullName: string, ref: string, sha: string | undefined, production: boolean, framework: string | null): Promise<void>;
  /** Projekt entfernen, die Seite geht damit offline */
  removeProject(projectId: string): Promise<void>;
  /** Umgebungsvariablen für Live, Vorschau und Entwicklung setzen (ersetzt vorhandene) */
  setEnv(projectId: string, vars: Record<string, string>): Promise<void>;
  /** Neueste Deploys des Projekts, neueste zuerst */
  deploys(projectId: string): Promise<Deploy[]>;
}

const STATE: Record<string, DeployState> = { READY: "ready", ERROR: "error", CANCELED: "error" };

export function vercelHosting(token: string, teamId: string): HostingApi {
  const vc = async <T>(path: string, init?: RequestInit): Promise<T> => {
    const url = `https://api.vercel.com${path}${path.includes("?") ? "&" : "?"}teamId=${encodeURIComponent(teamId)}`;
    const res = await fetch(url, { ...init, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...init?.headers } });
    if (!res.ok) throw new Error(`Vercel antwortet ${res.status} auf ${path}: ${(await res.text()).slice(0, 200)}`);
    return (res.status === 204 ? undefined : await res.json()) as T;
  };
  return {
    async createProject(name, fullName, framework) {
      const project = await vc<{ id: string; name: string }>("/v11/projects", {
        method: "POST", body: JSON.stringify({ name, framework, gitRepository: { type: "github", repo: fullName } }),
      });
      // Vorschauen sollen im Lenzo-Fenster ohne Vercel-Anmeldung laden
      await vc(`/v9/projects/${project.id}`, { method: "PATCH", body: JSON.stringify({ ssoProtection: null }) });
      const domains = await vc<{ domains: { name: string }[] }>(`/v9/projects/${project.id}/domains`).catch(() => ({ domains: [] }));
      return { id: project.id, productionUrl: `https://${domains.domains[0]?.name ?? `${project.name}.vercel.app`}` };
    },
    async deploy(projectId, fullName, ref, sha, production, framework) {
      const [org, repo] = fullName.split("/");
      await vc("/v13/deployments?forceNew=1&skipAutoDetectionConfirmation=1", {
        method: "POST",
        body: JSON.stringify({
          name: repo, project: projectId, ...(production ? { target: "production" } : {}),
          gitSource: { type: "github", org, repo, ref, ...(sha ? { sha } : {}) },
          ...(framework ? { projectSettings: { framework } } : {}),
        }),
      });
    },
    async removeProject(projectId) {
      await vc(`/v9/projects/${projectId}`, { method: "DELETE" });
    },
    async setEnv(projectId, vars) {
      await vc(`/v10/projects/${projectId}/env?upsert=true`, {
        method: "POST",
        body: JSON.stringify(Object.entries(vars).map(([key, value]) => ({ key, value, type: "encrypted", target: ["production", "preview", "development"] }))),
      });
    },
    async deploys(projectId) {
      const { deployments } = await vc<{ deployments: { url: string; state?: string; readyState?: string; created: number; meta?: { githubCommitRef?: string; githubCommitSha?: string } }[] }>(
        `/v6/deployments?projectId=${encodeURIComponent(projectId)}&limit=20`);
      return deployments.map((d) => ({
        url: `https://${d.url}`, state: STATE[d.state ?? d.readyState ?? ""] ?? "building",
        branch: d.meta?.githubCommitRef ?? "", sha: d.meta?.githubCommitSha, createdAt: new Date(d.created).toISOString(),
      }));
    },
  };
}
