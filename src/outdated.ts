// Findet veraltete Pakete: liest alle package.json im Repo und fragt für
// jede Abhängigkeit die neueste Version bei der npm-Registry nach.
// Braucht kein installiertes node_modules (anders als `npm outdated`).
import { readFileSync } from "node:fs";
import semver from "semver";
import { registryInfo, currentVersion, pickVersion } from "./changelog.js";
import { findPackageJsons } from "./project.js";

export interface OutdatedPackage {
  name: string;
  current: string;
  next: string;
  latest: string;
  /** "major" | "minor" | "patch" … zwischen current und latest */
  diff: string | null;
}

const DEP_FIELDS = ["dependencies", "devDependencies", "optionalDependencies"];

export async function outdatedPackages(root: string): Promise<OutdatedPackage[]> {
  const specs = new Map<string, string>();
  for (const file of findPackageJsons(root)) {
    const json = JSON.parse(readFileSync(file, "utf8"));
    for (const field of DEP_FIELDS) {
      for (const [name, spec] of Object.entries<string>(json[field] ?? {})) {
        // workspace:, file:, git-URLs, npm:-Aliase usw. überspringen
        if (typeof spec !== "string" || !semver.validRange(spec)) continue;
        if (!specs.has(name)) specs.set(name, spec);
      }
    }
  }

  const out: OutdatedPackage[] = [];
  const queue = [...specs.entries()];
  const worker = async () => {
    for (let item = queue.shift(); item; item = queue.shift()) {
      const [name, spec] = item;
      try {
        const info = await registryInfo(name, true);
        const current = currentVersion(spec, info.versions);
        if (!current || !info.latest || !semver.lt(current, info.latest)) continue;
        out.push({
          name, current, latest: info.latest,
          next: pickVersion("next", current, info),
          diff: semver.diff(current, info.latest),
        });
      } catch { /* privates oder unbekanntes Paket: auslassen */ }
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  return out.sort((a, b) => a.name.localeCompare(b.name));
}
