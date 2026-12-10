// Skills wie bei Hermes Agent, im offenen Format von agentskills.io: ein Ordner pro Skill mit SKILL.md, oben
// name und description als Frontmatter, darunter die Anleitung. Eigene Skills in ~/.lenzo/skills/, Projekt-Skills
// in .lenzo/skills/ (kommen über git zum Team). Im Systemprompt stehen nur Name, Beschreibung und Pfad; den Rest
// liest der Agent erst, wenn ein Skill passt (Lesen ist frei). Neue Skills schlägt ein Agent als Block vor,
// gespeichert wird erst nach deiner Freigabe.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { redact } from "../../../desktop/src/redact";

export interface Skill { name: string; description: string; file: string; scope: "projekt" | "ich" }

const NAME = /^[a-z0-9][a-z0-9-]{0,63}$/;
const MAX_BODY = 20000;
const MAX_LIST = 60;

/** Frontmatter lesen: nur einfache «schlüssel: wert»-Zeilen, wie sie in SKILL.md vorkommen */
export function parseSkill(text: string): { name: string; description: string; body: string } | null {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (!m) return null;
  const meta: Record<string, string> = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = /^([a-zA-Z_-]+):\s*(.*)$/.exec(line);
    if (kv) meta[kv[1].toLowerCase()] = kv[2].trim().replace(/^["']|["']$/g, "");
  }
  if (!meta.name || !NAME.test(meta.name) || !meta.description) return null;
  return { name: meta.name, description: meta.description.slice(0, 300), body: m[2].trim() };
}

function readDir(dir: string, scope: Skill["scope"]): Skill[] {
  let names: string[];
  try { names = readdirSync(dir); } catch { return []; }
  const out: Skill[] = [];
  for (const n of names.sort()) {
    const file = path.join(dir, n, "SKILL.md");
    try {
      const s = parseSkill(readFileSync(file, "utf8"));
      if (s) out.push({ name: s.name, description: s.description, file, scope });
    } catch { /* kein Skill-Ordner */ }
  }
  return out;
}

/** Alle Skills, Projekt vor eigenen bei gleichem Namen */
export function loadSkills(cwd: string, home: string): Skill[] {
  const project = readDir(path.join(cwd, ".lenzo", "skills"), "projekt");
  const names = new Set(project.map((s) => s.name));
  return [...project, ...readDir(path.join(home, "skills"), "ich").filter((s) => !names.has(s.name))];
}

export function skillBody(s: Skill): string {
  try { return parseSkill(readFileSync(s.file, "utf8"))?.body ?? ""; } catch { return ""; }
}

/** Abschnitt für den Systemprompt: welche Skills es gibt und wie man neue vorschlägt */
export function skillsPrompt(skills: Skill[]): string {
  const list = skills.slice(0, MAX_LIST).map((s) => `- ${s.name}: ${s.description} (${s.file})`).join("\n");
  return [
    skills.length
      ? `Skills: Anleitungen für wiederkehrende Aufgaben. Wenn einer passt, lies zuerst seine Datei und folge ihr.\n${list}`
      : "Es gibt noch keine Skills.",
    "Wenn du eine schwierige Aufgabe gelöst hast und das Vorgehen sich wiederholen lässt, schlag am Ende einen Skill vor, oder eine bessere Fassung eines vorhandenen (gleicher Name). Schreib dafür genau diesen Block:",
    "```lenzo-skill",
    '{"name": "<kleinbuchstaben-mit-bindestrich>", "description": "<wann man ihn braucht, ein Satz>", "inhalt": "<Anleitung als Markdown: Schritte, Befehle, Stolperfallen>", "ort": "ich oder projekt"}',
    "```",
    "Der Nutzer entscheidet, ob er gespeichert wird.",
  ].join("\n");
}

export interface SkillProposal { name: string; description: string; body: string; scope: Skill["scope"] }

const BLOCK = /```lenzo-skill\s*\n([\s\S]*?)```/g;

/** Skill-Vorschläge aus einer Antwort lesen. Der Text kommt ohne die Blöcke zurück. */
export function parseSkillProposals(text: string): { text: string; proposals: SkillProposal[] } {
  const proposals: SkillProposal[] = [];
  const clean = text.replace(BLOCK, (_, raw: string) => {
    try {
      const d = JSON.parse(raw.trim());
      const name = typeof d?.name === "string" ? d.name.trim().toLowerCase() : "";
      const description = typeof d?.description === "string" ? d.description.replace(/\s+/g, " ").trim().slice(0, 300) : "";
      const body = typeof d?.inhalt === "string" ? d.inhalt.trim().slice(0, MAX_BODY) : "";
      if (NAME.test(name) && description && body) proposals.push({ name, description, body, scope: d?.ort === "projekt" ? "projekt" : "ich" });
    } catch { /* kaputter Block: weglassen */ }
    return "";
  });
  return { text: clean.replace(/\n{3,}/g, "\n\n").trim(), proposals };
}

/** Skill speichern (neu oder ersetzt). Gibt den Pfad zurück. */
export function saveSkill(cwd: string, home: string, p: SkillProposal): string {
  const dir = p.scope === "projekt" ? path.join(cwd, ".lenzo", "skills", p.name) : path.join(home, "skills", p.name);
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "SKILL.md");
  // Beschreibung ohne Zeilenumbruch und Anführungszeichen, damit die Frontmatter einfach bleibt
  writeFileSync(file, `---\nname: ${p.name}\ndescription: ${redact(p.description).replace(/"/g, "'")}\n---\n\n${redact(p.body)}\n`);
  return file;
}

/**
 * Führende /skill-Aufrufe in einer Nachricht (höchstens fünf, wie bei Hermes): «/deploy-check /tests mach weiter».
 * Gibt die gefundenen Skills und den Rest zurück; unbekannte Namen beenden die Liste.
 */
export function leadingSkills(text: string, skills: Skill[]): { used: Skill[]; rest: string } {
  const used: Skill[] = [];
  let rest = text.trim();
  while (used.length < 5) {
    const m = /^\/([a-z0-9][a-z0-9-]*)(?:\s+|$)/.exec(rest);
    const s = m && skills.find((x) => x.name === m[1]);
    if (!s) break;
    used.push(s);
    rest = rest.slice(m![0].length);
  }
  return { used, rest: rest.trim() };
}
