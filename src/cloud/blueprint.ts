// Bauplan: Der Nutzer trifft die Entscheidungen eines AI-Engineers selbst (Problem, Kunden, Stack,
// Hosting, Budget), Lenzo macht daraus einen Skill für den eigenen Agent. Läuft auf Server und im Browser.
import { SKILLS } from "./skills.js";

/** Auswahl in einem Schritt. single: höchstens eine Option der Gruppe. */
export interface ChoiceGroup { label: string; options: readonly string[]; single?: boolean }

const AGENT_PICKS = "Agent soll empfehlen";

export const STEPS = [
  { id: "idea", label: "Idee", question: "Was willst du bauen? Eine eigene Idee, oder lass dir Problemfelder vorschlagen.", groups: [
    { label: "Art", single: true, options: ["Web-App", "Handy-App", "Website", "Automatisierung", "Bot oder Assistent", "Weiss noch nicht"] },
  ] },
  { id: "problem", label: "Problem", question: "Welches Problem löst es? Wer hat es (du, Leute die du kennst) und würden sie dafür zahlen, wie viel?", groups: [
    { label: "Wer hat es", options: ["Ich selbst", "Freunde oder Familie", "Schule oder Arbeit", "Vereine", "Lokale Geschäfte", "Firmen"] },
    { label: "Würden zahlen", single: true, options: ["Ja, sicher", "Vielleicht", "Eher nicht"] },
    { label: "Wie viel pro Monat", single: true, options: ["Gratis", "Bis 5 CHF", "5–20 CHF", "Über 20 CHF"] },
  ] },
  { id: "audience", label: "Kunden", question: "Für wen genau baust du es, und wie gross ist der Kreis am Anfang?", groups: [
    { label: "Wer", options: ["Privatpersonen", "Schüler und Studenten", "Selbstständige", "Kleine Firmen", "Vereine", "Grössere Firmen"] },
    { label: "Am Anfang", single: true, options: ["1–10", "10–100", "100–1000", "Über 1000"] },
    { label: "Wo", single: true, options: ["Lokal", "Schweiz", "Europa", "Weltweit"] },
  ] },
  { id: "platform", label: "Plattform", question: "Web, App oder beides? Wo benutzen deine Kunden es?", groups: [
    { label: "Plattform", single: true, options: ["Web im Browser", "Handy-App", "Web und App", "Desktop"] },
    { label: "Geräte", single: true, options: ["Vor allem Handy", "Vor allem Computer", "Beides"] },
  ] },
  { id: "budget", label: "Budget", question: "Wie viel darf Betrieb und Entwicklung pro Monat kosten?", groups: [
    { label: "Betrieb pro Monat", single: true, options: ["0 CHF", "Bis 10 CHF", "Bis 50 CHF", "Bis 200 CHF", "Mehr"] },
    { label: "KI-Kosten beim Bauen", single: true, options: ["Mein Abo reicht", "Bis 20 CHF", "Bis 100 CHF"] },
  ] },
  { id: "structure", label: "Aufbau", question: "Welche Screens braucht es, welche Daten, Login, Anbindungen an andere Dienste?", groups: [
    { label: "Funktionen", options: ["Login", "Datenbank", "Zahlungen", "Admin-Bereich", "E-Mails oder Benachrichtigungen", "Datei-Uploads", "Karte", "KI-Funktion", "Mehrsprachig"] },
    { label: "Anbindungen", options: ["Google", "Stripe", "WhatsApp oder Telegram", "Kalender", "Keine"] },
  ] },
  { id: "stack", label: "Stack", question: "Mit welchen Technologien baust du Frontend, Backend und Datenbank?", groups: [
    { label: "Frontend", single: true, options: ["Next.js", "React mit Vite", "SvelteKit", "Expo (React Native)", "Einfaches HTML", AGENT_PICKS] },
    { label: "Backend", single: true, options: ["Im Frontend-Framework", "Node mit Express", "Python mit FastAPI", "Supabase", "Firebase", "Kein Backend", AGENT_PICKS] },
    { label: "Datenbank", single: true, options: ["Postgres", "SQLite", "Supabase", "Firebase", "Keine", AGENT_PICKS] },
  ] },
  { id: "hosting", label: "Hosting", question: "Wo läuft es, und wie kommt eine neue Version online?", groups: [
    { label: "Wo", options: ["Vercel", "Netlify", "Cloudflare", "Eigener Server", "App Stores", AGENT_PICKS] },
    { label: "Veröffentlichen", single: true, options: ["Automatisch bei Push auf main", "Von Hand"] },
  ] },
] as const satisfies readonly { id: string; label: string; question: string; groups: readonly ChoiceGroup[] }[];

export type StepId = (typeof STEPS)[number]["id"];

export interface Blueprint {
  name: string;
  /** Eigener Text pro Schritt, optional */
  answers: Partial<Record<StepId, string>>;
  /** Angeklickte Optionen pro Schritt, als «Gruppe: Option» oder ein übernommener KI-Vorschlag */
  choices?: Partial<Record<StepId, string[]>>;
  /** Qualitätsregeln aus skills.ts, die der Agent mitbekommt */
  skills: string[];
  updatedAt?: string;
}

export const MAX_ANSWER_CHARS = 2000;
const MAX_CHOICE_CHARS = 160;
const MAX_CHOICES = 20;
export const EMPTY_BLUEPRINT: Blueprint = { name: "", answers: {}, choices: {}, skills: [] };

const isStep = (id: string): id is StepId => STEPS.some((s) => s.id === id);
/** Wert einer Option, so wie er gespeichert und im Skill gezeigt wird */
export const choiceValue = (group: ChoiceGroup, option: string) => `${group.label}: ${option}`;

/** Option an- oder abwählen. In einer single-Gruppe ersetzt sie die bisherige Wahl. */
export function toggleChoice(current: string[], group: ChoiceGroup, option: string): string[] {
  const value = choiceValue(group, option);
  if (current.includes(value)) return current.filter((c) => c !== value);
  const rest = group.single ? current.filter((c) => !c.startsWith(`${group.label}: `)) : current;
  return [...rest, value];
}

/** Hat der Schritt eine Wahl oder einen eigenen Text? */
export const stepDone = (bp: Blueprint, id: StepId) => !!bp.answers[id] || !!bp.choices?.[id]?.length;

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
  const choices: NonNullable<Blueprint["choices"]> = {};
  for (const [k, v] of Object.entries((b.choices ?? {}) as Record<string, unknown>)) {
    if (!isStep(k) || !Array.isArray(v)) continue;
    const list = [...new Set(v.filter((c): c is string => typeof c === "string").map((c) => c.trim().slice(0, MAX_CHOICE_CHARS)).filter(Boolean))].slice(0, MAX_CHOICES);
    if (list.length) choices[k] = list;
  }
  const skills = Array.isArray(b.skills) ? [...new Set(b.skills.filter((s): s is string => typeof s === "string" && Object.hasOwn(SKILLS, s)))] : [];
  return { name, answers, choices, skills };
}

/** Ein Schritt als Text: Wahl als Aufzählung, eigener Text darunter */
function stepText(bp: Blueprint, id: StepId): string {
  const picked = (bp.choices?.[id] ?? []).map((c) => `- ${c}`);
  return [...picked, ...(bp.answers[id] ? [bp.answers[id]!] : [])].join("\n");
}

/** Bisherige Antworten als Kontext für Vorschläge und Skill */
export function summary(bp: Blueprint, upTo?: StepId): string {
  const end = upTo ? STEPS.findIndex((s) => s.id === upTo) : STEPS.length;
  return STEPS.slice(0, end).filter((s) => stepDone(bp, s.id)).map((s) => `${s.label}:\n${stepText(bp, s.id)}`).join("\n");
}

export const slug = (name: string) =>
  name.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "mein-projekt";

const RULES = [
  "Du baust dieses Projekt mit dem Nutzer zusammen. Der Nutzer hat die Entscheidungen oben selbst getroffen: Halte dich daran. Willst du davon abweichen (anderer Stack, anderes Hosting, mehr Kosten), frag zuerst und begründe es.",
  `Steht «${AGENT_PICKS}», schlag zwei Optionen mit Begründung vor und lass den Nutzer wählen, bevor du baust.`,
  "Bau in kleinen Schritten, die man einzeln ausprobieren kann. Fang mit dem kleinsten Stück an, das das Problem für die ersten Kunden schon löst.",
  "Erkläre nach jedem Schritt in zwei, drei Sätzen, was du gebaut hast, wo es liegt und warum so. Der Nutzer soll am Ende verstehen, wie sein Projekt aufgebaut ist und funktioniert.",
  "Lege `ARCHITECTURE.md` an und halte sie aktuell: Aufbau von UI und Backend, Datenfluss, wo was liegt, wie man es startet, testet und veröffentlicht, laufende Kosten.",
  "Bleib im Budget. Nenne bei jedem neuen Dienst, was er im Monat kostet, bevor du ihn einbaust.",
  "Schreib keine Schlüssel oder Passwörter in den Code. Geheimnisse gehören in Umgebungsvariablen, eine `.env.example` zeigt, welche es braucht.",
  "Wenn etwas im Bauplan fehlt oder unklar ist, frag nach, statt zu raten.",
];

function body(bp: Blueprint): string {
  const title = bp.name || "Mein Projekt";
  const plan = STEPS.map((s) => `### ${s.label}\n${stepText(bp, s.id) || "_Noch offen: frag den Nutzer, bevor du diesen Teil baust._"}`).join("\n\n");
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
  const what = (bp.answers.idea ?? bp.choices?.idea?.join(", ") ?? "").replace(/\s+/g, " ").slice(0, 200);
  const description = `Bauplan für «${bp.name || "Mein Projekt"}»${what ? `: ${what}` : ""}. Nutze diesen Skill, wann immer du an diesem Projekt baust, planst oder etwas daran änderst.`;
  // JSON.stringify ergibt einen gültigen YAML-String, auch mit Doppelpunkten und Anführungszeichen
  return `---\nname: ${name}\ndescription: ${JSON.stringify(description)}\n---\n\n${body(bp)}`;
}

/** AGENTS.md für Codex, Cursor und andere: derselbe Inhalt ohne Kopf */
export const toAgentsMd = (bp: Blueprint) => body(bp);
