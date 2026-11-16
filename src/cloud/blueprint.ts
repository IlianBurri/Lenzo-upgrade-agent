// Bauplan: Der Nutzer trifft die Entscheidungen eines AI-Engineers selbst (Problem, Kunden, Stack,
// Hosting, Budget), Lenzo macht daraus einen Skill für den eigenen Agent. Läuft auf Server und im Browser.
import { SKILLS } from "./skills.js";

export const STEPS = [
  { id: "idea", label: "Idee", question: "Was willst du bauen? Eine eigene Idee, oder lass dir Problemfelder vorschlagen." },
  { id: "problem", label: "Problem", question: "Welches Problem löst es? Wer hat es (du, Leute die du kennst) und würden sie dafür zahlen, wie viel?" },
  { id: "audience", label: "Kunden", question: "Für wen genau baust du es, und wie gross ist der Kreis am Anfang?" },
  { id: "platform", label: "Plattform", question: "Web, App oder beides? Wo benutzen deine Kunden es?" },
  { id: "budget", label: "Budget", question: "Wie viel darf Betrieb und Entwicklung pro Monat kosten?" },
  { id: "structure", label: "Aufbau", question: "Welche Screens braucht es, welche Daten, Login, Anbindungen an andere Dienste?" },
  { id: "stack", label: "Stack", question: "Mit welchen Technologien baust du Frontend, Backend und Datenbank?" },
  { id: "hosting", label: "Hosting", question: "Wo läuft es, und wie kommt eine neue Version online?" },
] as const;

export type StepId = (typeof STEPS)[number]["id"];

export interface Blueprint {
  name: string;
  answers: Partial<Record<StepId, string>>;
  /** Qualitätsregeln aus skills.ts, die der Agent mitbekommt */
  skills: string[];
  updatedAt?: string;
}

export const MAX_ANSWER_CHARS = 2000;
export const EMPTY_BLUEPRINT: Blueprint = { name: "", answers: {}, skills: [] };

const isStep = (id: string): id is StepId => STEPS.some((s) => s.id === id);

/** Prüft, was vom Browser kommt. Wirft mit einer Meldung für den Nutzer. */
export function parseBlueprint(body: unknown): Blueprint {
  const b = (body ?? {}) as Record<string, unknown>;
  const name = typeof b.name === "string" ? b.name.trim().slice(0, 80) : "";
  const answers: Blueprint["answers"] = {};
  for (const [k, v] of Object.entries((b.answers ?? {}) as Record<string, unknown>)) {
    if (!isStep(k) || typeof v !== "string") continue;
    if (v.length > MAX_ANSWER_CHARS) throw new Error(`«${STEPS.find((s) => s.id === k)!.label}» ist zu lang: höchstens ${MAX_ANSWER_CHARS} Zeichen.`);
    if (v.trim()) answers[k] = v.trim();
  }
  const skills = Array.isArray(b.skills) ? [...new Set(b.skills.filter((s): s is string => typeof s === "string" && Object.hasOwn(SKILLS, s)))] : [];
  return { name, answers, skills };
}

/** Bisherige Antworten als Kontext für Vorschläge und Skill */
export function summary(bp: Blueprint, upTo?: StepId): string {
  const end = upTo ? STEPS.findIndex((s) => s.id === upTo) : STEPS.length;
  return STEPS.slice(0, end).filter((s) => bp.answers[s.id]).map((s) => `${s.label}: ${bp.answers[s.id]}`).join("\n");
}

export const slug = (name: string) =>
  name.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "mein-projekt";

const RULES = [
  "Du baust dieses Projekt mit dem Nutzer zusammen. Der Nutzer hat die Entscheidungen oben selbst getroffen: Halte dich daran. Willst du davon abweichen (anderer Stack, anderes Hosting, mehr Kosten), frag zuerst und begründe es.",
  "Bau in kleinen Schritten, die man einzeln ausprobieren kann. Fang mit dem kleinsten Stück an, das das Problem für die ersten Kunden schon löst.",
  "Erkläre nach jedem Schritt in zwei, drei Sätzen, was du gebaut hast, wo es liegt und warum so. Der Nutzer soll am Ende verstehen, wie sein Projekt aufgebaut ist und funktioniert.",
  "Lege `ARCHITECTURE.md` an und halte sie aktuell: Aufbau von UI und Backend, Datenfluss, wo was liegt, wie man es startet, testet und veröffentlicht, laufende Kosten.",
  "Bleib im Budget. Nenne bei jedem neuen Dienst, was er im Monat kostet, bevor du ihn einbaust.",
  "Schreib keine Schlüssel oder Passwörter in den Code. Geheimnisse gehören in Umgebungsvariablen, eine `.env.example` zeigt, welche es braucht.",
  "Wenn etwas im Bauplan fehlt oder unklar ist, frag nach, statt zu raten.",
];

function body(bp: Blueprint): string {
  const title = bp.name || "Mein Projekt";
  const plan = STEPS.map((s) => `### ${s.label}\n${bp.answers[s.id] ?? "_Noch offen: frag den Nutzer, bevor du diesen Teil baust._"}`).join("\n\n");
  const quality = bp.skills.map((id) => SKILLS[id].instructions).join("\n\n");
  return [
    `# ${title}`,
    "Bauplan, den der Nutzer in Lenzo erarbeitet hat. Er beschreibt, was gebaut wird, für wen und womit.",
    "## Bauplan", plan,
    "## So arbeitest du", RULES.map((r) => `- ${r}`).join("\n"),
    ...(quality ? ["## Qualitätsregeln", quality] : []),
  ].join("\n\n") + "\n";
}

/** SKILL.md für Claude Code (Ordner .claude/skills/<name>/) */
export function toSkillMd(bp: Blueprint): string {
  const name = slug(bp.name);
  const what = (bp.answers.idea ?? bp.name ?? "").replace(/\s+/g, " ").slice(0, 200);
  const description = `Bauplan für «${bp.name || "Mein Projekt"}»${what ? `: ${what}` : ""}. Nutze diesen Skill, wann immer du an diesem Projekt baust, planst oder etwas daran änderst.`;
  // JSON.stringify ergibt einen gültigen YAML-String, auch mit Doppelpunkten und Anführungszeichen
  return `---\nname: ${name}\ndescription: ${JSON.stringify(description)}\n---\n\n${body(bp)}`;
}

/** AGENTS.md für Codex, Cursor und andere: derselbe Inhalt ohne Kopf */
export const toAgentsMd = (bp: Blueprint) => body(bp);
