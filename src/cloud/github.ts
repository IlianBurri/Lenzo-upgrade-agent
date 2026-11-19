// Was der Server sonst aus einem lokalen Checkout liest, kommt hier von der
// GitHub-API: Repo-Liste, package.json, Branches, Pull Requests.
import semver from "semver";
import { currentVersion, pickVersion, registryInfo } from "../changelog.js";
import type { OutdatedPackage } from "../outdated.js";
import { WORKFLOW_PATH } from "./actions.js";

export interface GithubRepo {
  fullName: string; name: string; private: boolean; description: string | null;
  defaultBranch: string; cloneUrl: string; pushedAt: string;
}
export interface RepoFacts {
  packageManager: string; branch: string; detectedChecks: string[]; packageJsonCount: number; upgradeBranches: string[];
  /** Liegt der Lenzo-Workflow im Standard-Branch? Dann laufen Läufe in den Actions des Repos. */
  workflow: boolean;
}
export interface PullRequestInput { fullName: string; head: string; title: string; body: string; draft: boolean }

export interface GithubApi {
  repos(token: string): Promise<GithubRepo[]>;
  facts(token: string, fullName: string): Promise<RepoFacts>;
  outdated(token: string, fullName: string): Promise<OutdatedPackage[]>;
  pullRequest(token: string, pr: PullRequestInput): Promise<string>;
  /** Startet den Lenzo-Workflow im Standard-Branch */
  dispatch(token: string, fullName: string, inputs: Record<string, string>): Promise<void>;
  cancelWorkflowRun(token: string, fullName: string, workflowRunId: string): Promise<void>;
  /** Schlägt die Workflow-Datei per Pull Request vor, gibt dessen Adresse zurück */
  proposeWorkflow(token: string, fullName: string, content: string): Promise<string>;
  /** Offener Einrichtungs-PR von Lenzo (Branch relvo/einrichten-…), falls es einen gibt */
  setupPullRequest(token: string, fullName: string): Promise<{ number: number; url: string } | null>;
  mergePullRequest(token: string, fullName: string, number: number, title?: string): Promise<void>;
  /** Textdatei auf einem Branch lesen, null wenn es sie nicht gibt */
  readFile(token: string, fullName: string, branch: string, path: string): Promise<string | null>;
  /** Textdatei auf einem Branch anlegen oder ersetzen */
  writeFile(token: string, fullName: string, branch: string, path: string, content: string, message: string): Promise<void>;
  /** Neuer Commit auf branch mit dem Dateistand von sha. Nichts geht verloren, die Geschichte läuft weiter. Gibt den Commit zurück. */
  restoreVersion(token: string, fullName: string, branch: string, sha: string, message: string): Promise<string>;
  /** head in base mergen (Stand nachziehen). Ist base schon aktuell, passiert nichts. */
  mergeBranch(token: string, fullName: string, base: string, head: string): Promise<void>;
  /** Nur die Namen der Actions-Secrets, Werte gibt GitHub nie heraus */
  secretNames(token: string, fullName: string): Promise<string[]>;
  /** Legt ein Actions-Secret an oder ersetzt es. encrypt bekommt den öffentlichen Schlüssel des Repos. */
  putSecret(token: string, fullName: string, name: string, encrypt: (publicKey: string) => Promise<string>): Promise<void>;
  /** Gibt es diese Datei im Standard-Branch? */
  hasFile(token: string, fullName: string, path: string): Promise<boolean>;
  /** Branch vom Stand des Standard-Branches anlegen */
  createBranch(token: string, fullName: string, branch: string): Promise<void>;
  /** target auf den Stand von source vorspulen (nur vorwärts, nie überschreiben). Gibt den neuen Commit zurück. */
  fastForward(token: string, fullName: string, target: string, source: string): Promise<string>;
  /** Neues Repo im eigenen Konto, alle Dateien in einem ersten Commit. Gibt den Namen «name/repo» zurück. */
  createRepo(token: string, repo: { name: string; private: boolean; files: Record<string, string> }): Promise<string>;
}

const DEP_FIELDS = ["dependencies", "devDependencies", "optionalDependencies"];
const CHECK_SCRIPTS = ["typecheck", "lint", "test", "build"];

async function gh<T>(token: string, url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`https://api.github.com${url}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "User-Agent": "Lenzo", ...init?.headers },
  });
  if (!res.ok) throw new Error(`GitHub antwortet ${res.status} auf ${url}: ${(await res.text()).slice(0, 200)}`);
  // 202/204 ohne Inhalt, z. B. beim Starten oder Abbrechen eines Workflows
  return (res.status === 202 || res.status === 204 ? undefined : await res.json()) as T;
}

/** Wie gh(), aber «gibt es nicht» (404) ist kein Fehler */
async function ghOptional<T>(token: string, url: string): Promise<T | null> {
  try {
    return await gh<T>(token, url);
  } catch (err) {
    if (/antwortet 404/.test((err as Error).message)) return null;
    throw err;
  }
}

async function packageJson(token: string, fullName: string): Promise<any> {
  const file = await gh<{ content: string }>(token, `/repos/${fullName}/contents/package.json`);
  return JSON.parse(Buffer.from(file.content, "base64").toString("utf8"));
}

export const github: GithubApi = {
  async repos(token) {
    const out: GithubRepo[] = [];
    for (let page = 1; page <= 10; page++) {
      const list = await gh<any[]>(token, `/user/repos?per_page=100&page=${page}&sort=pushed&affiliation=owner,collaborator,organization_member`);
      out.push(...list.map((r) => ({
        fullName: r.full_name, name: r.name, private: r.private, description: r.description,
        defaultBranch: r.default_branch, cloneUrl: r.clone_url, pushedAt: r.pushed_at,
      })));
      if (list.length < 100) break;
    }
    return out;
  },

  async facts(token, fullName) {
    const repo = await gh<{ default_branch: string }>(token, `/repos/${fullName}`);
    const root = await gh<{ name: string }[]>(token, `/repos/${fullName}/contents`);
    const names = new Set(root.map((f) => f.name));
    const packageManager = names.has("pnpm-lock.yaml") ? "pnpm" : names.has("yarn.lock") ? "yarn" : "npm";
    const pkg = names.has("package.json") ? await packageJson(token, fullName) : {};
    const run = packageManager === "npm" ? "npm run" : packageManager;
    const branches = await gh<{ ref: string }[]>(token, `/repos/${fullName}/git/matching-refs/heads/upgrade/`);
    const workflow = await ghOptional(token, `/repos/${fullName}/contents/${WORKFLOW_PATH}`);
    return {
      workflow: workflow !== null,
      packageManager, branch: repo.default_branch, packageJsonCount: names.has("package.json") ? 1 : 0,
      detectedChecks: CHECK_SCRIPTS.filter((s) => pkg.scripts?.[s]).map((s) => `${run} ${s}`),
      upgradeBranches: branches.map((b) => b.ref.replace("refs/heads/", "")),
    };
  },

  // Nur die package.json im Wurzelordner. Monorepos prüft der Lauf selbst, er sieht den ganzen Checkout.
  async outdated(token, fullName) {
    const pkg = await packageJson(token, fullName);
    const specs = new Map<string, string>();
    for (const field of DEP_FIELDS) {
      for (const [name, spec] of Object.entries<string>(pkg[field] ?? {})) {
        if (typeof spec === "string" && semver.validRange(spec) && !specs.has(name)) specs.set(name, spec);
      }
    }
    const out: OutdatedPackage[] = [];
    const queue = [...specs];
    await Promise.all(Array.from({ length: 8 }, async () => {
      for (let item = queue.shift(); item; item = queue.shift()) {
        const [name, spec] = item;
        try {
          const info = await registryInfo(name, true);
          const current = currentVersion(spec, info.versions);
          if (!current || !info.latest || !semver.lt(current, info.latest)) continue;
          out.push({ name, current, latest: info.latest, next: pickVersion("next", current, info), diff: semver.diff(current, info.latest) });
        } catch { /* Paket nicht in der Registry */ }
      }
    }));
    return out.sort((a, b) => a.name.localeCompare(b.name));
  },

  async pullRequest(token, pr) {
    const repo = await gh<{ default_branch: string }>(token, `/repos/${pr.fullName}`);
    const created = await gh<{ html_url: string }>(token, `/repos/${pr.fullName}/pulls`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: pr.title, head: pr.head, base: repo.default_branch, body: pr.body, draft: pr.draft }),
    });
    return created.html_url;
  },

  async dispatch(token, fullName, inputs) {
    const repo = await gh<{ default_branch: string }>(token, `/repos/${fullName}`);
    await gh(token, `/repos/${fullName}/actions/workflows/relvo.yml/dispatches`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ref: repo.default_branch, inputs }),
    });
  },

  async cancelWorkflowRun(token, fullName, workflowRunId) {
    await gh(token, `/repos/${fullName}/actions/runs/${encodeURIComponent(workflowRunId)}/cancel`, { method: "POST" });
  },

  // Eigener Branch vom Standard-Branch, Datei darauf, dann der PR. Gemergt wird vom Nutzer.
  async proposeWorkflow(token, fullName, content) {
    const repo = await gh<{ default_branch: string }>(token, `/repos/${fullName}`);
    const head = await gh<{ object: { sha: string } }>(token, `/repos/${fullName}/git/ref/heads/${encodeURIComponent(repo.default_branch)}`);
    const branch = `relvo/einrichten-${Date.now().toString(36)}`;
    const json = { "Content-Type": "application/json" };
    await gh(token, `/repos/${fullName}/git/refs`, {
      method: "POST", headers: json, body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: head.object.sha }),
    });
    try {
      const existing = await ghOptional<{ sha: string }>(token, `/repos/${fullName}/contents/${WORKFLOW_PATH}?ref=${encodeURIComponent(branch)}`);
      await gh(token, `/repos/${fullName}/contents/${WORKFLOW_PATH}`, {
        method: "PUT", headers: json,
        body: JSON.stringify({
          message: "ci: Lenzo-Workflow einrichten", branch,
          content: Buffer.from(content, "utf8").toString("base64"), ...(existing ? { sha: existing.sha } : {}),
        }),
      });
    } catch (err) {
      // Kein leerer Branch pro Fehlversuch im Repo des Nutzers
      await gh(token, `/repos/${fullName}/git/refs/heads/${branch}`, { method: "DELETE" }).catch(() => undefined);
      // Ohne Berechtigung «workflow» antwortet GitHub beim Schreiben unter .github/workflows mit 404
      if (/antwortet (403|404|422)/.test((err as Error).message)) throw new Error("workflow-scope");
      throw err;
    }
    return this.pullRequest(token, {
      fullName, head: branch, draft: false, title: "Lenzo einrichten",
      body: [
        "Mit diesem Workflow laufen Lenzo-Upgrades in den GitHub Actions dieses Repos.",
        "",
        "**Vor dem ersten Lauf:** Hinterlege im Lenzo-Dashboard unter «Repos → Einrichten» deinen Schlüssel.",
        "Lenzo legt ihn verschlüsselt als Secret an (`ANTHROPIC_API_KEY` oder `OPENAI_API_KEY`)",
        "und speichert ihn selbst nicht. Du kannst ihn auch selbst unter Settings → Secrets and variables → Actions eintragen.",
        "",
        "Der Workflow startet nur, wenn Lenzo ihn auslöst. Er darf Branches pushen, aber nicht mergen.",
      ].join("\n"),
    });
  },

  async setupPullRequest(token, fullName) {
    const open = await gh<{ number: number; html_url: string; head: { ref: string } }[]>(token, `/repos/${fullName}/pulls?state=open&per_page=50`);
    const pr = open.find((p) => p.head.ref.startsWith("relvo/einrichten-"));
    return pr ? { number: pr.number, url: pr.html_url } : null;
  },

  async mergePullRequest(token, fullName, number, title = "ci: Lenzo-Workflow einrichten") {
    await gh(token, `/repos/${fullName}/pulls/${number}/merge`, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ merge_method: "squash", commit_title: title }),
    });
  },

  async readFile(token, fullName, branch, path) {
    const file = await ghOptional<{ content: string }>(token, `/repos/${fullName}/contents/${path}?ref=${encodeURIComponent(branch)}`);
    return file ? Buffer.from(file.content, "base64").toString("utf8") : null;
  },

  async writeFile(token, fullName, branch, path, content, message) {
    const existing = await ghOptional<{ sha: string }>(token, `/repos/${fullName}/contents/${path}?ref=${encodeURIComponent(branch)}`);
    await gh(token, `/repos/${fullName}/contents/${path}`, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message, branch, content: Buffer.from(content, "utf8").toString("base64"), ...(existing ? { sha: existing.sha } : {}) }),
    });
  },

  async restoreVersion(token, fullName, branch, sha, message) {
    const old = await gh<{ tree: { sha: string } }>(token, `/repos/${fullName}/git/commits/${sha}`);
    const head = await gh<{ object: { sha: string } }>(token, `/repos/${fullName}/git/ref/heads/${branch}`);
    const created = await gh<{ sha: string }>(token, `/repos/${fullName}/git/commits`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message, tree: old.tree.sha, parents: [head.object.sha] }),
    });
    await gh(token, `/repos/${fullName}/git/refs/heads/${branch}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sha: created.sha }),
    });
    return created.sha;
  },

  async mergeBranch(token, fullName, base, head) {
    await gh(token, `/repos/${fullName}/merges`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ base, head, commit_message: `Stand von ${head} übernehmen` }),
    });
  },

  async secretNames(token, fullName) {
    const res = await gh<{ secrets: { name: string }[] }>(token, `/repos/${fullName}/actions/secrets?per_page=100`);
    return res.secrets.map((x) => x.name);
  },

  async putSecret(token, fullName, name, encrypt) {
    const { key_id, key } = await gh<{ key_id: string; key: string }>(token, `/repos/${fullName}/actions/secrets/public-key`);
    await gh(token, `/repos/${fullName}/actions/secrets/${encodeURIComponent(name)}`, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ encrypted_value: await encrypt(key), key_id }),
    });
  },

  async hasFile(token, fullName, path) {
    return (await ghOptional(token, `/repos/${fullName}/contents/${path}`)) !== null;
  },

  async createBranch(token, fullName, branch) {
    const repo = await gh<{ default_branch: string }>(token, `/repos/${fullName}`);
    const head = await gh<{ object: { sha: string } }>(token, `/repos/${fullName}/git/ref/heads/${encodeURIComponent(repo.default_branch)}`);
    await gh(token, `/repos/${fullName}/git/refs`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: head.object.sha }),
    });
  },

  async fastForward(token, fullName, target, source) {
    const from = await gh<{ object: { sha: string } }>(token, `/repos/${fullName}/git/ref/heads/${source}`);
    await gh(token, `/repos/${fullName}/git/refs/heads/${target}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sha: from.object.sha, force: false }),
    });
    return from.object.sha;
  },

  // auto_init legt main mit einer README an, darauf kommt ein Commit mit allen Dateien der Vorlage
  async createRepo(token, { name, private: priv, files }) {
    const json = { "Content-Type": "application/json" };
    const repo = await gh<{ full_name: string; default_branch: string }>(token, "/user/repos", {
      method: "POST", headers: json, body: JSON.stringify({ name, private: priv, auto_init: true }),
    });
    const fullName = repo.full_name;
    const ref = `/repos/${fullName}/git/refs/heads/${encodeURIComponent(repo.default_branch)}`;
    const head = await gh<{ object: { sha: string } }>(token, ref);
    const tree = await gh<{ sha: string }>(token, `/repos/${fullName}/git/trees`, {
      method: "POST", headers: json,
      body: JSON.stringify({ base_tree: head.object.sha, tree: Object.entries(files).map(([path, content]) => ({ path, mode: "100644", type: "blob", content })) }),
    });
    const commit = await gh<{ sha: string }>(token, `/repos/${fullName}/git/commits`, {
      method: "POST", headers: json, body: JSON.stringify({ message: "Projekt angelegt mit Lenzo", tree: tree.sha, parents: [head.object.sha] }),
    });
    await gh(token, ref, { method: "PATCH", headers: json, body: JSON.stringify({ sha: commit.sha }) });
    return fullName;
  },
};

/** "https://github.com/name/repo.git" → "name/repo" */
export function fullNameFromUrl(url: string): string | undefined {
  return url.match(/^https:\/\/github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/)?.[1];
}

/** Code aus dem Browser gegen einen GitHub-Schlüssel tauschen (Desktop-App). Das Secret bleibt auf dem Server. */
export function githubCodeExchange(clientId: string, clientSecret: string) {
  return async (form: Record<string, string>) => {
    const res = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json", "User-Agent": "Lenzo" },
      body: JSON.stringify({ client_id: clientId, client_secret: clientSecret, ...form }),
      signal: AbortSignal.timeout(15_000),
    });
    return (await res.json()) as { access_token?: string; error?: string; error_description?: string };
  };
}

export interface DesktopRelease { version: string; publishedAt: string; notes: string; fileName: string; size: number; assetId: number; sigAssetId?: number }

/** Desktop-App: neuestes Release mit Tag «desktop-v…» und einer .exe. Das Repo ist privat, darum mit dem Token des Besitzers. */
export function desktopReleases(fullName: string) {
  return {
    async latest(token: string): Promise<DesktopRelease | null> {
      const list = await gh<{ tag_name: string; draft: boolean; published_at: string; body: string | null; assets: { id: number; name: string; size: number }[] }[]>(token, `/repos/${fullName}/releases?per_page=20`);
      for (const r of list) {
        const exe = r.assets.find((a) => a.name.toLowerCase().endsWith(".exe"));
        if (r.draft || !r.tag_name.startsWith("desktop-v") || !exe) continue;
        // Signatur für den Updater der App: liegt als «<installer>.sig» im selben Release
        const sig = r.assets.find((a) => a.name === `${exe.name}.sig`);
        return { version: r.tag_name.slice("desktop-v".length), publishedAt: r.published_at, notes: (r.body ?? "").slice(0, 4000), fileName: exe.name, size: exe.size, assetId: exe.id, sigAssetId: sig?.id };
      }
      return null;
    },
    /** GitHub antwortet mit einer Weiterleitung auf eine signierte Adresse, die nur wenige Minuten gilt */
    async downloadUrl(token: string, assetId: number): Promise<string> {
      const res = await fetch(`https://api.github.com/repos/${fullName}/releases/assets/${assetId}`, {
        headers: { Authorization: `Bearer ${token}`, Accept: "application/octet-stream", "User-Agent": "Lenzo" }, redirect: "manual",
      });
      const url = res.headers.get("location");
      if (!url) throw new Error(`GitHub antwortet ${res.status} auf den Download der Desktop-App.`);
      return url;
    },
    /** Kleine Textdatei aus dem Release, z. B. die Signatur des Installers */
    async assetText(token: string, assetId: number): Promise<string> {
      const res = await fetch(`https://api.github.com/repos/${fullName}/releases/assets/${assetId}`, {
        headers: { Authorization: `Bearer ${token}`, Accept: "application/octet-stream", "User-Agent": "Lenzo" },
      });
      if (!res.ok) throw new Error(`GitHub antwortet ${res.status} auf die Signatur der Desktop-App.`);
      return (await res.text()).trim();
    },
  };
}
