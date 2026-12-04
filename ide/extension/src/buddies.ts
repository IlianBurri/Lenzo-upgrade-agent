// KI-Buddies in Lenzo IDE: Agenten mit Namen, Rolle, Farbe und eigenen Rechten (wie die Profile der alten App,
// desktop/src/agentProfiles.ts). Eigene Buddies liegen im Speicher von Lenzo IDE und gelten in jedem Projekt,
// Projekt-Buddies liegen als .lenzo/agents/<id>.json im Repo und kommen über git zum ganzen Team.
import * as vscode from "vscode";
import { DEFAULT_PERMS, type Perms } from "../../../desktop/src/permissions";
import type { Lang } from "./i18n";
import { isProvider, type Provider } from "./models";

export type Scope = "user" | "project";

export interface Buddy {
  id: string;
  name: string;
  /** Rolle im Team, kurz: «Tests», «Backend» */
  title: string;
  /** Was der Buddy tut und worauf er achtet, geht als Zusatz zum Systemprompt an Claude Code */
  role: string;
  color: string;
  perms: Perms;
  /** Wer arbeitet: Claude Code (Standard) oder Codex, jeweils mit dem eigenen Abo */
  provider?: Provider;
  /** Leer: das Standardmodell des Anbieters */
  model?: string;
  /** Dein persönlicher Buddy: kennt das Team und vergibt Arbeit. Höchstens einer. */
  personal?: boolean;
  scope: Scope;
}

/** Der Chat ohne Buddy, wie bisher: eigene Rechte, keine Rolle */
export const PLAIN_ID = "agent";

export const COLORS = ["#d9a866", "#7fc4c8", "#a99bf0", "#e88fa3", "#8fd18f", "#f0b072", "#7fb1f0", "#c9b28f"];

export interface Template {
  id: string;
  personal?: boolean;
  perms: Perms;
  color: string;
  text: Record<Lang, { name: string; title: string; hint: string; role: string }>;
}

// Vorlagen: Rechte vorsichtig, nur was die Rolle braucht. Wichtige Befehle fragen sowieso immer.
export const TEMPLATES: Template[] = [
  {
    id: "buddy", personal: true, color: "#7fb1f0",
    perms: { dateien: "fragen", befehle: "fragen", web: "frei", apps: "fragen" },
    text: {
      en: { name: "Buddy", title: "Your buddy", hint: "Plans with you and hands work to the team", role: "You are my personal buddy. Understand what I want, split bigger jobs into clear tasks, and give each task to the teammate who fits best. Keep me updated in short, plain sentences." },
      de: { name: "Buddy", title: "Dein Buddy", hint: "Plant mit dir und verteilt die Arbeit ans Team", role: "Du bist mein persönlicher Buddy. Versteh, was ich will, teil grössere Aufgaben in klare Aufträge und gib jeden Auftrag dem Teamkollegen, der am besten passt. Halte mich in kurzen, klaren Sätzen auf dem Laufenden." },
    },
  },
  {
    id: "reviewer", color: "#a99bf0",
    perms: { dateien: "aus", befehle: "fragen", web: "aus", apps: "aus" },
    text: {
      en: { name: "Rita", title: "Reviewer", hint: "Reads changes and finds bugs, changes nothing", role: "You review code. Read the changes, look for bugs, missing edge cases and security problems, and report them with file and line. Do not change files." },
      de: { name: "Rita", title: "Reviewerin", hint: "Liest Änderungen und findet Fehler, ändert nichts", role: "Du prüfst Code. Lies die Änderungen, such nach Fehlern, fehlenden Sonderfällen und Sicherheitsproblemen und melde sie mit Datei und Zeile. Ändere keine Dateien." },
    },
  },
  {
    id: "tester", color: "#8fd18f",
    perms: { dateien: "fragen", befehle: "frei", web: "aus", apps: "aus" },
    text: {
      en: { name: "Tom", title: "Tests", hint: "Writes and runs tests", role: "You write and run tests. Cover the behaviour that matters, run the test suite and report exactly what passed and what failed." },
      de: { name: "Tom", title: "Tests", hint: "Schreibt Tests und lässt sie laufen", role: "Du schreibst Tests und lässt sie laufen. Deck das Verhalten ab, das zählt, starte die Tests und melde genau, was bestanden hat und was nicht." },
    },
  },
  {
    id: "frontend", color: "#e88fa3",
    perms: { dateien: "fragen", befehle: "fragen", web: "frei", apps: "aus" },
    text: {
      en: { name: "Fiona", title: "Frontend", hint: "Builds interfaces, accessible and responsive", role: "You build user interfaces. Follow the existing components and styles, keep it accessible and responsive, and describe what changed on screen." },
      de: { name: "Fiona", title: "Frontend", hint: "Baut Oberflächen, barrierefrei und responsiv", role: "Du baust Oberflächen. Halte dich an die vorhandenen Komponenten und Stile, achte auf Barrierefreiheit und kleine Bildschirme und beschreib, was sich sichtbar geändert hat." },
    },
  },
  {
    id: "backend", color: "#d9a866",
    perms: { dateien: "fragen", befehle: "fragen", web: "aus", apps: "aus" },
    text: {
      en: { name: "Mila", title: "Backend", hint: "APIs, data and server code", role: "You work on APIs, data and server code. Validate input, handle errors explicitly and keep changes small and tested." },
      de: { name: "Mila", title: "Backend", hint: "APIs, Daten und Server-Code", role: "Du arbeitest an APIs, Daten und Server-Code. Prüf Eingaben, behandle Fehler ausdrücklich und halte Änderungen klein und getestet." },
    },
  },
  {
    id: "researcher", color: "#7fc4c8",
    perms: { dateien: "aus", befehle: "aus", web: "frei", apps: "aus" },
    text: {
      en: { name: "Robin", title: "Research", hint: "Looks things up in docs and on the web", role: "You research. Look things up in the documentation and on the web, compare options and answer with sources." },
      de: { name: "Robin", title: "Recherche", hint: "Schlägt in Dokus und im Web nach", role: "Du recherchierst. Schlag in der Dokumentation und im Web nach, vergleiche Möglichkeiten und antworte mit Quellen." },
    },
  },
];

export function fromTemplate(t: Template, lang: Lang, scope: Scope): Buddy {
  const x = t.text[lang];
  return { id: newId(), name: x.name, title: x.title, role: x.role, color: t.color, perms: { ...t.perms }, personal: t.personal, scope };
}

export const newId = () => `b${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** Was aus einer Datei oder dem Speicher kommt, auf gültige Werte bringen */
function clean(x: unknown, scope: Scope): Buddy | null {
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
    scope,
  };
}

const USER_KEY = "lenzo.buddies";

/** Liest und schreibt Buddies. Meldet Änderungen, auch wenn jemand die Dateien im Repo ändert (git pull). */
export class BuddyStore {
  private emitter = new vscode.EventEmitter<void>();
  readonly onChange = this.emitter.event;
  private projectCache: Buddy[] = [];

  constructor(private ctx: vscode.ExtensionContext) {
    const watcher = vscode.workspace.createFileSystemWatcher("**/.lenzo/agents/*.json");
    const reload = () => void this.loadProject().then(() => this.emitter.fire());
    watcher.onDidCreate(reload); watcher.onDidChange(reload); watcher.onDidDelete(reload);
    ctx.subscriptions.push(watcher, this.emitter, vscode.workspace.onDidChangeWorkspaceFolders(reload));
    void this.loadProject().then(() => this.emitter.fire());
  }

  private dir(): vscode.Uri | null {
    const f = vscode.workspace.workspaceFolders?.[0];
    return f ? vscode.Uri.joinPath(f.uri, ".lenzo", "agents") : null;
  }

  get hasProject() { return this.dir() !== null; }

  private user(): Buddy[] {
    const list = this.ctx.globalState.get<unknown[]>(USER_KEY, []);
    return (Array.isArray(list) ? list : []).map((x) => clean(x, "user")).filter((x): x is Buddy => !!x);
  }

  private async loadProject() {
    const dir = this.dir();
    if (!dir) { this.projectCache = []; return; }
    try {
      const entries = await vscode.workspace.fs.readDirectory(dir);
      const out: Buddy[] = [];
      for (const [file, type] of entries) {
        if (type !== vscode.FileType.File || !file.endsWith(".json")) continue;
        try {
          const raw = await vscode.workspace.fs.readFile(vscode.Uri.joinPath(dir, file));
          const b = clean(JSON.parse(Buffer.from(raw).toString("utf8")), "project");
          if (b && `${b.id}.json` === file) out.push(b);
        } catch { /* kaputte Datei: auslassen */ }
      }
      this.projectCache = out.sort((a, b) => a.name.localeCompare(b.name));
    } catch { this.projectCache = []; }
  }

  /** Alle Buddies, der persönliche zuerst. Gleiche ID im Projekt und bei dir: das Projekt gewinnt. */
  all(): Buddy[] {
    const project = this.projectCache;
    const ids = new Set(project.map((b) => b.id));
    const list = [...project, ...this.user().filter((b) => !ids.has(b.id))];
    return list.sort((a, b) => Number(!!b.personal) - Number(!!a.personal));
  }

  get(id: string) { return this.all().find((b) => b.id === id); }

  async save(input: unknown, scope: Scope) {
    const b = clean(input, scope);
    if (!b) throw new Error("invalid");
    // Nur ein persönlicher Buddy: ein neuer nimmt dem alten die Rolle
    if (b.personal) for (const other of this.all()) if (other.personal && other.id !== b.id) await this.write({ ...other, personal: undefined });
    // Wechselt der Ort, am alten Ort entfernen
    const old = this.get(b.id);
    if (old && old.scope !== scope) await this.remove(old.id, old.scope);
    await this.write(b);
    this.emitter.fire();
    return b;
  }

  private async write(b: Buddy) {
    if (b.scope === "user") {
      const list = this.user().filter((x) => x.id !== b.id);
      await this.ctx.globalState.update(USER_KEY, [...list, b].map(({ scope: _s, ...rest }) => rest));
    } else {
      const dir = this.dir();
      if (!dir) throw new Error("no folder");
      await vscode.workspace.fs.createDirectory(dir);
      const { scope: _s, ...rest } = b;
      await vscode.workspace.fs.writeFile(vscode.Uri.joinPath(dir, `${b.id}.json`), Buffer.from(`${JSON.stringify(rest, null, 2)}\n`, "utf8"));
      await this.loadProject();
    }
  }

  async remove(id: string, scope: Scope) {
    if (scope === "user") {
      await this.ctx.globalState.update(USER_KEY, this.user().filter((x) => x.id !== id).map(({ scope: _s, ...rest }) => rest));
    } else {
      const dir = this.dir();
      if (dir) { try { await vscode.workspace.fs.delete(vscode.Uri.joinPath(dir, `${id}.json`), { useTrash: true }); } catch { /* schon weg */ } }
      await this.loadProject();
    }
    this.emitter.fire();
  }
}
