// Gedächtnis und Einstellungen. Wie bei Hermes Agent: was sich Lenzo merken soll, liegt als lesbares Markdown
// in ~/.lenzo/memory.md (für dich) und .lenzo/memory.md (für das Projekt, über git fürs Team) und geht in den
// Systemprompt jeder Sitzung. Einstellungen in ~/.lenzo/config.json.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

/** Ordner für Lenzos eigene Dateien; LENZO_HOME für Tests */
export const lenzoHome = () => process.env.LENZO_HOME || path.join(os.homedir(), ".lenzo");

const MAX = 8000;

const read = (file: string) => {
  try { return readFileSync(file, "utf8").trim().slice(0, MAX); } catch { return ""; }
};

/** Gedächtnis als Abschnitt für den Systemprompt, leer wenn es nichts gibt */
export function memoryPrompt(cwd: string, home: string): string {
  const user = read(path.join(home, "memory.md"));
  const project = read(path.join(cwd, ".lenzo", "memory.md"));
  if (!user && !project) return "";
  return [
    "Was du dir merken sollst (Gedächtnis von Lenzo):",
    user && `Über mich und wie ich arbeite:\n${user}`,
    project && `Über dieses Projekt:\n${project}`,
  ].filter(Boolean).join("\n\n");
}

export type View = "dashboard" | "sitzungen" | "fokus";
export interface Config { view: View }
const DEFAULTS: Config = { view: "dashboard" };

export function loadConfig(home: string): Config {
  try {
    const c = JSON.parse(readFileSync(path.join(home, "config.json"), "utf8"));
    return { view: c?.view === "sitzungen" || c?.view === "fokus" ? c.view : "dashboard" };
  } catch { return { ...DEFAULTS }; }
}

export function saveConfig(home: string, c: Config) {
  try {
    mkdirSync(home, { recursive: true });
    writeFileSync(path.join(home, "config.json"), `${JSON.stringify(c, null, 2)}\n`);
  } catch { /* nur eine Bequemlichkeit */ }
}
