// Holt die Release Notes zwischen der alten und der neuen Version.
// Idee: Über die npm-Registry das GitHub-Repo und die Veröffentlichungsdaten
// der Versionen finden, dann alle GitHub-Releases in diesem Zeitraum nehmen.
// Das funktioniert auch bei Libraries mit eigenen Tag-Namen (Three.js: "r171").
import semver from "semver";

const MAX_CHARS = 40_000;

/** Woher das GitHub-Token kommt; der Server setzt hier die GitHub-Anmeldung ein */
let githubToken: () => string | undefined = () => process.env.GITHUB_TOKEN;
export const setGithubTokenProvider = (fn: () => string | undefined) => { githubToken = fn; };

interface RegistryInfo {
  latest: string;
  versions: string[];
  time: Record<string, string>;
  repo?: { owner: string; name: string };
}

/**
 * Holt die Paketdaten aus der npm-Registry. Mit `short` kommt die kleine
 * Variante (ohne Veröffentlichungsdaten und Repo), reicht für «Was ist veraltet?».
 */
export async function registryInfo(pkg: string, short = false): Promise<RegistryInfo> {
  const res = await fetch(`https://registry.npmjs.org/${pkg.replace("/", "%2F")}`, {
    headers: short ? { Accept: "application/vnd.npm.install-v1+json" } : {},
  });
  if (!res.ok) throw new Error(`npm-Registry: ${pkg} nicht gefunden (${res.status})`);
  const data = (await res.json()) as { "dist-tags": { latest: string }; versions?: object; time?: Record<string, string>; repository?: unknown };
  return {
    latest: data["dist-tags"]?.latest,
    versions: Object.keys(data.versions ?? {}),
    time: data.time ?? {},
    repo: parseGithubRepo(data.repository),
  };
}

/**
 * "git+https://github.com/mrdoob/three.js.git" → { owner: "mrdoob", name: "three.js" }
 * Auch die Kurzform "github:owner/name" bzw. "owner/name" (als String) geht.
 */
function parseGithubRepo(repository: unknown): { owner: string; name: string } | undefined {
  const url = typeof repository === "string" ? repository : String((repository as { url?: unknown } | undefined)?.url ?? "");
  const m =
    url.match(/github\.com[/:]([^/]+)\/([^/#?]+?)(?:\.git)?(?:[/#?]|$)/) ??
    url.match(/^(?:github:)?([\w.-]+)\/([\w.-]+?)(?:\.git)?$/);
  return m ? { owner: m[1], name: m[2] } : undefined;
}

/**
 * Zielversion bestimmen: "latest" = neueste, "next" = nächste stabile Version
 * nach der aktuellen (für kleine Schritte), sonst genau die angegebene.
 */
export function pickVersion(wanted: string, from: string, info: RegistryInfo): string {
  if (wanted === "latest") return info.latest;
  if (wanted === "next") {
    const newer = info.versions
      .filter((v) => !semver.prerelease(v) && semver.gt(v, from) && semver.lte(v, info.latest))
      .sort(semver.compare);
    return newer[0] ?? from;
  }
  return wanted;
}

/** "^0.170.0" → "0.170.0" (die tatsächlich gemeinte Version) */
export function currentVersion(spec: string, versions: string[]): string | null {
  return semver.minVersion(spec)?.version ?? semver.maxSatisfying(versions, spec);
}

export async function fetchChangelog(
  pkg: string,
  from: string,
  to: string,
  info: RegistryInfo,
  /** Sonst das Token aus setGithubTokenProvider bzw. GITHUB_TOKEN */
  token = githubToken(),
): Promise<string> {
  if (!info.repo) return `(Kein GitHub-Repo für ${pkg} gefunden – der Agent soll selbst nach einem Changelog suchen.)`;
  // +1 Tag an beiden Enden, weil das GitHub-Release oft kurz nach npm kommt:
  // So fällt das Release der alten Version heraus und das der neuen ist dabei.
  const DAY = 24 * 3600 * 1000;
  const since = Date.parse(info.time[from] ?? "1970-01-01") + DAY;
  const until = Date.parse(info.time[to] ?? new Date().toISOString()) + DAY;

  const headers: Record<string, string> = { Accept: "application/vnd.github+json" };
  if (token) headers.Authorization = `Bearer ${token}`;

  const notes: string[] = [];
  for (let page = 1; page <= 5; page++) {
    const res = await fetch(
      `https://api.github.com/repos/${info.repo.owner}/${info.repo.name}/releases?per_page=100&page=${page}`,
      { headers },
    );
    if (!res.ok) {
      // Z. B. 403 = Rate-Limit ohne GITHUB_TOKEN. Nicht als «keine Releases» verschweigen.
      notes.push(`(GitHub-API antwortete mit ${res.status} – Release Notes sind evtl. unvollständig. Tipp: mit GitHub anmelden oder GITHUB_TOKEN setzen.)`);
      break;
    }
    const releases = (await res.json()) as { published_at?: string; created_at: string; body?: string; name?: string; tag_name: string }[];
    if (releases.length === 0) break;
    for (const r of releases) {
      const t = Date.parse(r.published_at ?? r.created_at);
      if (t > since && t <= until && r.body) notes.push(`## ${r.name || r.tag_name}\n${r.body}`);
    }
    const oldest = Date.parse(releases.at(-1)!.published_at ?? releases.at(-1)!.created_at);
    if (oldest < since) break;
  }

  if (notes.length === 0) {
    return `(Keine GitHub-Releases zwischen ${from} und ${to} gefunden. Repo: https://github.com/${info.repo.owner}/${info.repo.name})`;
  }
  // Älteste zuerst, damit der Agent die Änderungen in der richtigen Reihenfolge liest.
  const text = notes.reverse().join("\n\n");
  return text.length > MAX_CHARS ? text.slice(0, MAX_CHARS) + "\n\n…(gekürzt)" : text;
}
