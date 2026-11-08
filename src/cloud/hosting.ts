// Vorschau und Veröffentlichen für Builder-Projekte. Heute Vercel Hobby (gratis für persönliche Projekte):
// Ein Vercel-Projekt ist mit dem GitHub-Repo verbunden und baut bei jedem Push von selbst. Der Branch
// relvo/vorschau wird zur Vorschau, main zur veröffentlichten Seite. Hinter HostingApi, damit sich
// später eine andere Vorschau (Docker, WebContainers, Cloud-Sandbox) einstecken lässt.

export type DeployState = "building" | "ready" | "error";
export interface Deploy { url: string; state: DeployState; branch: string; createdAt: string }

export interface HostingApi {
  /** Projekt für ein GitHub-Repo anlegen, ohne Login-Schutz für Vorschauen. Gibt Projekt-ID und feste Adresse zurück. */
  createProject(name: string, fullName: string): Promise<{ id: string; productionUrl: string }>;
  /** Neueste Deploys des Projekts, neueste zuerst */
  deploys(projectId: string): Promise<Deploy[]>;
}

const STATE: Record<string, DeployState> = { READY: "ready", ERROR: "error", CANCELED: "error" };

export function vercelHosting(token: string, teamId: string): HostingApi {
  const vc = async <T>(path: string, init?: RequestInit): Promise<T> => {
    const url = `https://api.vercel.com${path}${path.includes("?") ? "&" : "?"}teamId=${encodeURIComponent(teamId)}`;
    const res = await fetch(url, { ...init, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...init?.headers } });
    if (!res.ok) throw new Error(`Vercel antwortet ${res.status} auf ${path}: ${(await res.text()).slice(0, 200)}`);
    return await res.json() as T;
  };
  return {
    async createProject(name, fullName) {
      const project = await vc<{ id: string; name: string }>("/v11/projects", {
        method: "POST", body: JSON.stringify({ name, framework: "nextjs", gitRepository: { type: "github", repo: fullName } }),
      });
      // Vorschauen sollen im Lenzo-Fenster ohne Vercel-Anmeldung laden
      await vc(`/v9/projects/${project.id}`, { method: "PATCH", body: JSON.stringify({ ssoProtection: null }) });
      const domains = await vc<{ domains: { name: string }[] }>(`/v9/projects/${project.id}/domains`).catch(() => ({ domains: [] }));
      return { id: project.id, productionUrl: `https://${domains.domains[0]?.name ?? `${project.name}.vercel.app`}` };
    },
    async deploys(projectId) {
      const { deployments } = await vc<{ deployments: { url: string; state?: string; readyState?: string; created: number; meta?: { githubCommitRef?: string } }[] }>(
        `/v6/deployments?projectId=${encodeURIComponent(projectId)}&limit=20`);
      return deployments.map((d) => ({
        url: `https://${d.url}`, state: STATE[d.state ?? d.readyState ?? ""] ?? "building",
        branch: d.meta?.githubCommitRef ?? "", createdAt: new Date(d.created).toISOString(),
      }));
    },
  };
}
