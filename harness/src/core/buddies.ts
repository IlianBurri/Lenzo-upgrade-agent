// Buddies für Lenzo im Terminal: Name, Rolle, Farbe, Rechte, Anbieter und Modell, als JSON in .lenzo/agents/.
// Projekt-Buddies liegen als .lenzo/agents/<id>.json im Repo, eigene unter ~/.lenzo/agents/. Gibt es noch keine,
// arbeitet ein kleines Startteam aus den Vorlagen, ohne dass etwas auf die Platte geschrieben wird.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { DEFAULT_PERMS, type Perms } from "../../../desktop/src/permissions";
import { isProvider, type Provider } from "../agents/models";

export type Scope = "user" | "project" | "start";

export interface Buddy {
  id: string;
  name: string;
  title: string;
  role: string;
  color: string;
  perms: Perms;
  provider?: Provider;
  model?: string;
  /** Dein persönlicher Buddy: kennt das Team und verteilt Arbeit. Höchstens einer. */
  personal?: boolean;
  /** Kostenlimit pro Sitzung in Dollar; ohne Angabe kein Limit */
  budget?: number;
  scope: Scope;
}

export const COLORS = ["#d9a866", "#7fc4c8", "#a99bf0", "#e88fa3", "#8fd18f", "#f0b072", "#7fb1f0", "#c9b28f"];

/** Der Agent ohne Buddy: eigene Rechte, keine Rolle */
export const PLAIN: Buddy = {
  id: "agent", name: "Agent", title: "Ohne Rolle", role: "", color: "#c9b28f",
  perms: { dateien: "frei", befehle: "fragen", web: "frei", apps: "fragen" }, scope: "start",
};

// Startteam: Rechte vorsichtig, wichtige Befehle fragen sowieso immer
export const START_TEAM: Buddy[] = [
  { id: "buddy", name: "Buddy", title: "Dein Buddy", personal: true, color: "#7fb1f0", scope: "start",
    perms: { dateien: "fragen", befehle: "fragen", web: "frei", apps: "fragen" },
    role: "Du bist mein persönlicher Buddy. Versteh, was ich will, teil grössere Aufgaben in klare Aufträge und gib jeden Auftrag dem Teamkollegen, der am besten passt. Halte mich in kurzen, klaren Sätzen auf dem Laufenden." },
  { id: "reviewer", name: "Rita", title: "Reviewerin", color: "#a99bf0", scope: "start",
    perms: { dateien: "aus", befehle: "fragen", web: "aus", apps: "aus" },
    role: "Du prüfst Code. Lies die Änderungen, such nach Fehlern, fehlenden Sonderfällen und Sicherheitsproblemen und melde sie mit Datei und Zeile. Ändere keine Dateien." },
  { id: "tester", name: "Tom", title: "Tests", color: "#8fd18f", scope: "start",
    perms: { dateien: "fragen", befehle: "frei", web: "aus", apps: "aus" },
    role: "Du schreibst Tests und lässt sie laufen. Deck das Verhalten ab, das zählt, starte die Tests und melde genau, was bestanden hat und was nicht." },
];

/** Was aus einer Datei kommt, auf gültige Werte bringen */
export function cleanBuddy(x: unknown, scope: Scope): Buddy | null {
  const b = x as Partial<Buddy> | null;
  if (!b || typeof b.id !== "string" || !/^[a-z0-9-]{1,40}$/i.test(b.id) || typeof b.name !== "string" || !b.name.trim()) return null;
  const level = (v: unknown, d: Perms[keyof Perms]) => (v === "aus" || v === "fragen" || v === "frei" ? v : d);
  const p = (b.perms ?? {}) as Partial<Perms>;
  return {
    id: b.id,
    name: b.name.trim().slice(0, 40),
    title: typeof b.title === "string" ? b.title.trim().slice(0, 40) : "",
    role: typeof b.role === "string" ? b.role.slice(0, 4000) : "",
    color: typeof b.color === "string" && /^#[0-9a-f]{6}$/i.test(b.color) ? b.color : COLORS[0],
    perms: { dateien: level(p.dateien, DEFAULT_PERMS.dateien), befehle: level(p.befehle, DEFAULT_PERMS.befehle), web: level(p.web, DEFAULT_PERMS.web), apps: level(p.apps, DEFAULT_PERMS.apps) },
    provider: isProvider(b.provider) && b.provider !== "claude" ? b.provider : undefined,
    model: typeof b.model === "string" && b.model.trim() ? b.model.trim().slice(0, 80) : undefined,
    personal: b.personal === true || undefined,
    budget: typeof b.budget === "number" && b.budget > 0 && b.budget <= 10_000 ? b.budget : undefined,
    scope,
  };
}

function readDir(dir: string, scope: Scope): Buddy[] {
  let files: string[];
  try { files = readdirSync(dir).filter((f) => f.endsWith(".json")); } catch { return []; }
  const out: Buddy[] = [];
  for (const f of files.sort()) {
    try {
      const b = cleanBuddy(JSON.parse(readFileSync(path.join(dir, f), "utf8")), scope);
      if (b) out.push(b);
    } catch { /* kaputte Datei überspringen */ }
  }
  return out;
}

/** Alle Buddies: Projekt vor eigenen (gleiche ID), höchstens ein persönlicher. Ohne Dateien das Startteam. */
export function loadBuddies(cwd: string, home: string): Buddy[] {
  const project = readDir(path.join(cwd, ".lenzo", "agents"), "project");
  const ids = new Set(project.map((b) => b.id));
  const list = [...project, ...readDir(path.join(home, "agents"), "user").filter((b) => !ids.has(b.id))];
  if (!list.length) return START_TEAM.map((b) => ({ ...b, perms: { ...b.perms } }));
  let personal = false;
  for (const b of list) {
    if (b.personal && personal) b.personal = undefined;
    if (b.personal) personal = true;
  }
  return list;
}
