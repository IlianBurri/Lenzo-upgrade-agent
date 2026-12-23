// Rechte pro Agent: was er ohne Rückfrage darf, wofür er fragen muss und was gesperrt ist.
// Claude Code fragt die App vor jedem Werkzeug (control_request «can_use_tool»); hier fällt die Entscheidung.
import { redact } from "./redact";
import { t } from "./i18n";

export type Level = "aus" | "fragen" | "frei";
export type Area = "dateien" | "befehle" | "web" | "apps";
export type Perms = Record<Area, Level>;

export const AREAS: { id: Area; label: string; hint: string }[] = [
  { id: "dateien", label: t("Dateien ändern"), hint: t("Dateien im Projekt anlegen, bearbeiten, löschen. Lesen ist immer erlaubt.") },
  { id: "befehle", label: t("Befehle ausführen"), hint: t("Terminal-Befehle wie npm install oder Tests.") },
  { id: "web", label: t("Browser und Web"), hint: t("Webseiten abrufen und im Web suchen.") },
  { id: "apps", label: t("Verbundene Apps"), hint: t("Kalender, Mail, GitHub und weitere Verbindungen.") },
];

export const LEVELS: { id: Level; label: string }[] = [
  { id: "aus", label: t("Nein") },
  { id: "fragen", label: t("Fragen") },
  { id: "frei", label: t("Ja") },
];

/** Dein eigener Chat ohne Agenten-Profil */
export const OWN_PERMS: Perms = { dateien: "frei", befehle: "fragen", web: "frei", apps: "fragen" };
/** Neuer eigener Agent: vorsichtig, alles mit Rückfrage */
export const DEFAULT_PERMS: Perms = { dateien: "fragen", befehle: "fragen", web: "aus", apps: "fragen" };

/** Rechte eines Profils, auch für ältere Profile ohne `perms` (dort zählte nur der Browser-Schalter) */
export function permsOf(p: { name?: string; browser?: boolean; perms?: Partial<Perms> } | undefined): Perms {
  if (!p) return OWN_PERMS;
  const web: Level = (p.browser ?? p.name === "Researcher") ? "frei" : "aus";
  return { ...DEFAULT_PERMS, web, ...p.perms };
}

/** Werkzeuge, die nur lesen oder nur den Ablauf steuern: immer erlaubt */
const SAFE = new Set(["Read", "Glob", "Grep", "LS", "TodoWrite", "Task", "TaskOutput", "ExitPlanMode", "EnterPlanMode", "AskUserQuestion", "Skill", "ToolSearch", "ListMcpResourcesTool", "ReadMcpResourceTool"]);
const FILES = new Set(["Edit", "Write", "MultiEdit", "NotebookEdit"]);
const WEB = new Set(["WebFetch", "WebSearch"]);

/** Befehle, die nach aussen wirken oder schwer rückgängig zu machen sind: immer mit Rückfrage, egal welche Rechte */
const CRITICAL = [
  /\bgit\s+push\b/, /\bgit\s+reset\s+--hard\b/, /\bgit\s+clean\b/, /\bgit\s+branch\s+-D\b/,
  /\brm\s+(-[a-z]*r[a-z]*f|-[a-z]*f[a-z]*r)\b/i, /\bsudo\b/, /\b(npm|pnpm|yarn)\s+publish\b/, /\bcargo\s+publish\b/,
  /\b(vercel|netlify|fly|firebase|wrangler)\b.*\b(deploy|--prod)\b/, /\bvercel\s+--prod\b/, /\bgh\s+(pr\s+merge|release\s+create|repo\s+delete)\b/,
  /\bcurl\b[^|]*\|\s*(ba|z)?sh\b/, /\bwget\b[^|]*\|\s*(ba|z)?sh\b/, /\bdocker\s+push\b/, /\bdrop\s+(table|database)\b/i,
];

export type Kind = "lesen" | Area | "kritisch";

/** Browser-Steuerung (browsectl.rs). Klicks und Eingaben, die kaufen, senden, anmelden oder löschen, fragen immer. */
export const BROWSER = "mcp__lenzo-browser__";
const BROWSER_CRITICAL = /(kauf|bestell|bezahl|zahlung|kasse|checkout|buy|order|pay|purchase|senden|absenden|send|submit|post(en)?\b|veröffentlich|publish|teilen|share|anmelden|einloggen|log ?in|sign ?in|registrier|sign ?up|konto erstellen|lösch|delete|entfern|remove|kündig|cancel|bestätig|confirm|abonnier|subscribe|überweis|transfer)/i;
/** Ist dieser Klick oder diese Eingabe kritisch? `el` kommt aus browser_agent «describe». */
export function browserCritical(action: string, el: { label?: string; submits?: boolean; password?: boolean } | undefined, submit = false): boolean {
  if (action !== "browser_click" && action !== "browser_type") return false;
  if (!el) return true;
  if (el.password && (el.submits || submit)) return true;
  if (action === "browser_type") return submit && BROWSER_CRITICAL.test(el.label ?? "");
  return BROWSER_CRITICAL.test(el.label ?? "") || (!!el.submits && BROWSER_CRITICAL.test(el.label ?? "senden"));
}

/** Wissen (wissen_tools.rs): Suchen und Lesen sind frei, ein neues Ticket zählt wie eine geänderte Datei */
const WISSEN = "mcp__lenzo-wissen__";
/** Obsidian-Vault des Projekts (obsidian.rs): Suchen, Auflisten und Lesen sind frei, Schreiben fragt immer */
const OBSIDIAN = "mcp__lenzo-obsidian__";

export function classify(tool: string, input: unknown): Kind {
  if (SAFE.has(tool) || tool.startsWith("mcp__lenzo__")) return "lesen";
  if (tool.startsWith(WISSEN)) return tool === `${WISSEN}wissen_ticket_create` ? "dateien" : "lesen";
  if (tool.startsWith(OBSIDIAN)) return tool === `${OBSIDIAN}obsidian_write` ? "kritisch" : "lesen";
  // Eine Routine kann alles anklicken, was aufgezeichnet wurde: immer mit Rückfrage
  if (tool === `${BROWSER}browser_routine`) return "kritisch";
  if (tool.startsWith(BROWSER)) return (input as { _critical?: boolean })?._critical ? "kritisch" : "web";
  if (FILES.has(tool)) return "dateien";
  if (WEB.has(tool)) return "web";
  if (tool === "Bash" || tool === "BashOutput" || tool === "KillShell" || tool === "Monitor") {
    const cmd = typeof (input as { command?: unknown })?.command === "string" ? (input as { command: string }).command : "";
    return CRITICAL.some((r) => r.test(cmd)) ? "kritisch" : "befehle";
  }
  if (tool.startsWith("mcp__")) return "apps";
  // Unbekannte Werkzeuge lieber nachfragen
  return "kritisch";
}

export type Decision = "allow" | "deny" | "ask";

export function decide(perms: Perms, tool: string, input: unknown): Decision {
  const kind = classify(tool, input);
  if (kind === "lesen") return "allow";
  if (kind === "kritisch") return perms.befehle === "aus" && tool === "Bash" ? "deny" : "ask";
  const level = perms[kind];
  return level === "frei" ? "allow" : level === "aus" ? "deny" : "ask";
}

/** Kurzer Satz für die Freigabe-Karte: «Befehl ausführen: npm install» */
function describeRaw(tool: string, input: any): { title: string; detail: string } {
  const kind = classify(tool, input);
  if (tool === "Bash") return { title: kind === "kritisch" ? "Wichtiger Befehl" : "Befehl ausführen", detail: `${input?.command ?? ""}${input?.cwd ? `\n(im Ordner ${input.cwd})` : ""}` };
  // Codex ändert mehrere Dateien in einem Schritt (codexApprovals.ts)
  if (FILES.has(tool) && Array.isArray(input?.files)) {
    const files: { path: string; neu?: boolean; weg?: boolean }[] = input.files;
    return {
      title: files.length === 1 ? (files[0].neu ? "Datei schreiben" : files[0].weg ? "Datei löschen" : "Datei ändern") : files.length ? `${files.length} Dateien ändern` : "Dateien ändern",
      detail: files.map((f) => `${f.path}${files.length > 1 && f.neu ? " (neu)" : files.length > 1 && f.weg ? " (gelöscht)" : ""}`).join("\n"),
    };
  }
  if (FILES.has(tool)) return { title: tool === "Write" ? "Datei schreiben" : "Datei ändern", detail: String(input?.file_path ?? input?.notebook_path ?? "") };
  if (tool === "WebFetch") return { title: "Webseite abrufen", detail: String(input?.url ?? "") };
  if (tool === "WebSearch") return { title: "Im Web suchen", detail: String(input?.query ?? "") };
  if (tool.startsWith(BROWSER)) {
    const what: Record<string, string> = { browser_routine: "Browser: Routine abspielen", browser_routines: "Browser: Routinen ansehen", browser_open: "Browser: Seite öffnen", browser_read: "Browser: Seite lesen", browser_click: "Browser: klicken", browser_type: "Browser: eintippen", browser_scroll: "Browser: scrollen", browser_back: "Browser: zurück" };
    const name = tool.slice(BROWSER.length);
    const detail = name === "browser_routine" ? `«${input?.name ?? ""}»${input?.values && Object.keys(input.values).length ? ` mit ${Object.entries(input.values).map(([k, v]) => `${k}: ${v}`).join(", ")}` : ""}` : name === "browser_open" ? String(input?.url ?? "") : name === "browser_type" ? `«${input?._label ?? input?.ref}»: ${String(input?.text ?? "").slice(0, 120)}${input?.submit ? " (und abschicken)" : ""}` : name === "browser_click" ? `«${input?._label ?? input?.ref}»` : "";
    return { title: kind === "kritisch" ? `${what[name] ?? name} (wichtig)` : what[name] ?? name, detail };
  }
  if (tool.startsWith(WISSEN)) {
    const name = tool.slice(WISSEN.length);
    if (name === "wissen_ticket_create") return { title: "Wissen: Ticket anlegen", detail: `«${input?.title ?? ""}»${input?.project ? ` in ${input.project}` : ""}${input?.milestone ? `, Meilenstein ${input.milestone}` : ""}` };
    const what: Record<string, string> = { wissen_search: "Wissen: suchen", wissen_read: "Wissen: Seite lesen", wissen_tickets: "Wissen: Tickets ansehen" };
    return { title: what[name] ?? name, detail: String(input?.query ?? input?.path ?? input?.project ?? "") };
  }
  if (tool.startsWith(OBSIDIAN)) {
    const name = tool.slice(OBSIDIAN.length);
    if (name === "obsidian_write") {
      const how: Record<string, string> = { neu: "anlegen", anhaengen: "ergänzen", ersetzen: "ersetzen" };
      return { title: `Obsidian: Notiz ${how[String(input?.mode ?? "neu")] ?? "schreiben"}`, detail: `${input?.path ?? ""}\n\n${String(input?.content ?? "").slice(0, 600)}` };
    }
    const what: Record<string, string> = { obsidian_search: "Obsidian: suchen", obsidian_list: "Obsidian: Notizen ansehen", obsidian_read: "Obsidian: Notiz lesen" };
    return { title: what[name] ?? name, detail: String(input?.query ?? input?.path ?? input?.folder ?? "") };
  }
  if (tool.startsWith("mcp__")) {
    const [, server, name] = tool.split("__");
    return { title: `${server}: ${name ?? ""}`.trim(), detail: JSON.stringify(input ?? {}).slice(0, 300) };
  }
  return { title: tool, detail: JSON.stringify(input ?? {}).slice(0, 300) };
}

/** Titel und Detail für Freigaben und Verlauf. Schlüssel im Detail sind geschwärzt (redact.ts); `input` selbst bleibt unverändert. */
export function describe(tool: string, input: any): { title: string; detail: string } {
  const d = describeRaw(tool, input);
  return { title: d.title, detail: redact(d.detail) };
}

/** Werkzeuge, die für Claude Code ganz gesperrt werden (zusätzlich zur Entscheidung pro Anfrage) */
export function blockedTools(perms: Perms): string[] {
  const out: string[] = [];
  if (perms.dateien === "aus") out.push("Edit", "Write", "MultiEdit", "NotebookEdit");
  if (perms.befehle === "aus") out.push("Bash");
  if (perms.web === "aus") out.push("WebFetch", "WebSearch");
  return out;
}

/**
 * Darf ein erlaubter Schritt von Codex auch wirklich etwas bewirken? In der Absperrung von Codex scheitert zum Beispiel jedes
 * `npm install`, obwohl du es erlaubt hast. Sicher ist das nur, weil Lenzo dort jeden Schritt einzeln entscheidet.
 */
export const codexFull = (perms: Perms, plan: boolean) => !plan && perms.dateien !== "aus" && perms.befehle !== "aus";

/** Nur für ein altes Codex, das nicht nachfragen kann: «Fragen» wirkt dort wie «Nein», «Ja» bei Dateien und Befehlen öffnet die Sandbox */
export function codexSandbox(perms: Perms): "read-only" | "workspace-write" | "full" {
  if (perms.dateien === "frei" && perms.befehle === "frei") return "full";
  return perms.dateien === "frei" ? "workspace-write" : "read-only";
}

const DEFAULT_KEY = "lenzo.defaultPerms";

/** Standard-Rechte für neue eigene Agenten (Einstellungen → Rechte) */
export function loadDefaultPerms(storage: Pick<Storage, "getItem"> | undefined = globalThis.localStorage): Perms {
  try {
    const v = JSON.parse(storage?.getItem(DEFAULT_KEY) ?? "{}");
    const ok = (x: unknown): x is Level => x === "aus" || x === "fragen" || x === "frei";
    return Object.fromEntries(AREAS.map((a) => [a.id, ok(v?.[a.id]) ? v[a.id] : DEFAULT_PERMS[a.id]])) as Perms;
  } catch { return DEFAULT_PERMS; }
}
export const saveDefaultPerms = (p: Perms, storage: Pick<Storage, "setItem"> = localStorage) => storage.setItem(DEFAULT_KEY, JSON.stringify(p));
