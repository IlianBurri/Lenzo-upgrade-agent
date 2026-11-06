// Was der Server sonst aus einem lokalen Checkout liest, kommt hier von der
// GitHub-API: Repo-Liste, package.json, Branches, Pull Requests.
import semver from "semver";
import { currentVersion, pickVersion, registryInfo } from "../changelog.js";
import type { OutdatedPackage } from "../outdated.js";

export interface GithubRepo {
  fullName: string; name: string; private: boolean; description: string | null;
  defaultBranch: string; cloneUrl: string; pushedAt: string;
}
export interface RepoFacts {
  packageManager: string; branch: string; detectedChecks: string[]; packageJsonCount: number; upgradeBranches: string[];
}
export interface PullRequestInput { fullName: string; head: string; title: string; body: string; draft: boolean }

export interface GithubApi {
  repos(token: string): Promise<GithubRepo[]>;
  facts(token: string, fullName: string): Promise<RepoFacts>;
  outdated(token: string, fullName: string): Promise<OutdatedPackage[]>;
  pullRequest(token: string, pr: PullRequestInput): Promise<string>;
}

const DEP_FIELDS = ["dependencies", "devDependencies", "optionalDependencies"];
const CHECK_SCRIPTS = ["typecheck", "lint", "test", "build"];

async function gh<T>(token: string, url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`https://api.github.com${url}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "User-Agent": "Relvo", ...init?.headers },
  });
  if (!res.ok) throw new Error(`GitHub antwortet ${res.status} auf ${url}: ${(await res.text()).slice(0, 200)}`);
  return (await res.json()) as T;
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
    return {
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
};

/** "https://github.com/name/repo.git" → "name/repo" */
export function fullNameFromUrl(url: string): string | undefined {
  return url.match(/^https:\/\/github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/)?.[1];
}
