// Baut die Datei latest.json, die die automatische Aktualisierung der Desktop-App liest (Tauri-Updater):
// pro System die Adresse der Datei auf GitHub und ihre Signatur. Nur Systeme mit Datei UND Signatur kommen hinein.
// Aufruf im Release-Ablauf (.github/workflows/release.yml):
//   node scripts/release-manifest.mjs --dir sigs --assets sigs/assets.txt --version 0.3.0 --repo Besitzer/Repo --tag desktop-v0.3.0 --out latest.json
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * @param {{ version: string; repo: string; tag: string; assets: string[]; signatures: Record<string, string>; notes?: string; date?: Date }} o
 *   assets: Namen aller Dateien der Version; signatures: Dateiname (ohne «.sig») → Inhalt der Signatur
 */
export function manifest({ version, repo, tag, assets, signatures, notes = "", date = new Date() }) {
  const url = (name) => `https://github.com/${repo}/releases/download/${tag}/${encodeURIComponent(name)}`;
  /** Datei samt Signatur; null, wenn eins von beiden fehlt */
  const entry = (re) => {
    const name = assets.find((a) => re.test(a) && signatures[a]);
    return name ? { signature: signatures[name].trim(), url: url(name) } : null;
  };
  const windows = entry(/-setup\.exe$/i);
  const linux = entry(/\.AppImage$/i);
  const mac = entry(/\.app\.tar\.gz$/i);
  const platforms = {
    ...(windows && { "windows-x86_64": windows }),
    ...(linux && { "linux-x86_64": linux }),
    // Ein Paket für Apple-Chips und Intel: beide Einträge zeigen darauf
    ...(mac && { "darwin-aarch64": mac, "darwin-x86_64": mac }),
  };
  if (!Object.keys(platforms).length) throw new Error("Keine Datei mit Signatur gefunden: ohne sie gibt es keine automatische Aktualisierung.");
  return { version, notes, pub_date: date.toISOString(), platforms };
}

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = arg("dir");
  const need = (v, n) => { if (!v) { console.error(`--${n} fehlt`); process.exit(1); } return v; };
  const signatures = {};
  for (const f of readdirSync(need(dir, "dir"))) if (f.endsWith(".sig")) signatures[f.slice(0, -4)] = readFileSync(path.join(dir, f), "utf8");
  const assets = readFileSync(need(arg("assets"), "assets"), "utf8").split("\n").map((l) => l.trim()).filter(Boolean);
  const m = manifest({ version: need(arg("version"), "version"), repo: need(arg("repo"), "repo"), tag: need(arg("tag"), "tag"), assets, signatures, notes: arg("notes") ?? "" });
  writeFileSync(need(arg("out"), "out"), `${JSON.stringify(m, null, 2)}\n`);
  console.log(`${arg("out")}: ${Object.keys(m.platforms).join(", ")}`);
}
