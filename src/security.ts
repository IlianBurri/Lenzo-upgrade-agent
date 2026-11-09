// Sicherheits-Check vor dem Veröffentlichen, läuft im Lauf über den fertigen Stand des Projekts.
// Bewusst einfache Regeln ohne Fehlalarm-Flut. blocker: nicht veröffentlichen. warning: anschauen und bestätigen.
// Gefundene Geheimnisse werden nie wiedergegeben, nur die Datei.
import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { git } from "./shell.js";

export interface Finding { level: "blocker" | "warning"; file: string; text: string }

const SECRETS: [RegExp, string][] = [
  [/\bsk-(ant-)?[A-Za-z0-9_-]{24,}/, "KI-Schlüssel im Code"],
  [/\bgh[pousr]_[A-Za-z0-9]{30,}/, "GitHub-Token im Code"],
  [/\bAKIA[0-9A-Z]{16}\b/, "AWS-Schlüssel im Code"],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, "Privater Schlüssel im Code"],
  [/\bsk_live_[A-Za-z0-9]{16,}/, "Live-Schlüssel eines Zahlungsdienstes im Code"],
  [/postgres(ql)?:\/\/[^\s:"'`]+:[^\s@"'`$<{]+@/, "Datenbank-Passwort im Code"],
];
const TEXT_FILE = /\.(m?[jt]sx?|json|env|ya?ml|toml|html|css|sql)$|(^|\/)\.env/;

/** Was npm an schweren Lücken kennt. Ohne Netz oder Lockfile einfach nichts. */
function audit(root: string): Finding[] {
  let out = "";
  try {
    out = execFileSync("npm", ["audit", "--omit=dev", "--json"], { cwd: root, encoding: "utf8", timeout: 60_000, stdio: ["ignore", "pipe", "ignore"], maxBuffer: 20_000_000 });
  } catch (err) {
    out = String((err as { stdout?: string }).stdout ?? ""); // npm endet mit Fehler, sobald es Lücken gibt
  }
  try {
    const counts = JSON.parse(out).metadata?.vulnerabilities ?? {};
    const serious = (counts.high ?? 0) + (counts.critical ?? 0);
    return serious ? [{ level: "warning", file: "package.json", text: `${serious} Pakete mit schweren bekannten Sicherheitslücken` }] : [];
  } catch {
    return [];
  }
}

export function scanProject(root: string): Finding[] {
  const findings: Finding[] = [];
  for (const file of git(["-c", "core.quotepath=off", "ls-files"], root).split("\n").filter(Boolean)) {
    if (/(^|\/)\.env($|\.(?!example|sample))/.test(file)) findings.push({ level: "blocker", file, text: "Datei mit Zugangsdaten liegt im Repo" });
    const full = path.join(root, file);
    if (!TEXT_FILE.test(file) || /(package-lock\.json|yarn\.lock|pnpm-lock\.yaml)$/.test(file) || statSync(full).size > 300_000) continue;
    const text = readFileSync(full, "utf8");
    for (const [pattern, label] of SECRETS) if (pattern.test(text)) findings.push({ level: "blocker", file, text: label });
    if (/NEXT_PUBLIC_\w*(SECRET|PRIVATE|PASSWORD|SERVICE_ROLE|DATABASE)/.test(text)) findings.push({ level: "warning", file, text: "Geheimer Wert wird für alle Besucher sichtbar (NEXT_PUBLIC_)" });
    if (text.includes("dangerouslySetInnerHTML")) findings.push({ level: "warning", file, text: "HTML wird ungeprüft eingefügt" });
    if (/\.unsafe\(\s*`[^`]*\$\{/.test(text)) findings.push({ level: "warning", file, text: "SQL wird aus Text zusammengesetzt" });
    if (text.includes('"use server"') && /\bdb\(\)/.test(text) && !text.includes("currentUser(")) findings.push({ level: "warning", file, text: "Datenbank-Zugriff ohne Prüfung der Anmeldung" });
  }
  return [...findings, ...audit(root)].slice(0, 20);
}

/** Prüft, was vom Lauf zurückkommt */
export function cleanFindings(list: any): Finding[] | undefined {
  if (!Array.isArray(list)) return undefined;
  return list.slice(0, 20)
    .filter((f) => (f?.level === "blocker" || f?.level === "warning") && typeof f.file === "string" && typeof f.text === "string")
    .map((f) => ({ level: f.level, file: f.file.slice(0, 200), text: f.text.slice(0, 200) }));
}
