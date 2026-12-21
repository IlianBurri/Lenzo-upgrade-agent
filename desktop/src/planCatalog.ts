// Auswahl für die Planung: Techniken nach Gruppen (Sprachen, Frameworks, Datenbanken …) und das KI-Interview,
// das mit Rückfragen und deinen Vorlieben einen ganzen Plan schreibt.
import { OPTIONAL, REQUIRED, type Bauplan, type FieldKey } from "./bauplan";

interface TechGroup { id: string; label: string; options: string[] }

/** Stack zum Anklicken, nach Gruppen. Mehrere Einträge pro Gruppe möglich. */
export const STACK_GROUPS: TechGroup[] = [
  { id: "sprachen", label: "Sprachen", options: ["TypeScript", "JavaScript", "Python", "Go", "Rust", "Java", "Kotlin", "Swift", "C#", "PHP", "Ruby", "Dart", "Elixir", "C++", "Scala", "Zig"] },
  { id: "frontend", label: "Frontend", options: ["React", "Next.js", "Vue", "Nuxt", "Svelte", "SvelteKit", "Angular", "Astro", "Solid", "Remix", "Qwik", "HTMX", "Alpine.js", "Tailwind CSS", "shadcn/ui", "Three.js"] },
  { id: "mobile", label: "Mobile", options: ["Expo (React Native)", "Flutter", "SwiftUI", "Jetpack Compose", "Kotlin Multiplatform", "Ionic / Capacitor"] },
  { id: "desktop", label: "Desktop", options: ["Tauri", "Electron", ".NET MAUI", "Qt", "Wails"] },
  { id: "backend", label: "Backend", options: ["Node.js + Express", "Fastify", "NestJS", "Hono", "Bun", "Deno", "FastAPI", "Django", "Flask", "Ruby on Rails", "Laravel", "Spring Boot", "ASP.NET Core", "Go + Gin", "Phoenix", "Axum (Rust)"] },
  { id: "daten", label: "Datenbanken", options: ["PostgreSQL", "MySQL", "SQLite", "MongoDB", "Redis", "Supabase", "Firebase", "Neon", "Turso", "Convex", "PocketBase", "DynamoDB", "Prisma", "Drizzle"] },
  { id: "login", label: "Login", options: ["Clerk", "Auth.js", "Supabase Auth", "Firebase Auth", "Better Auth", "Keycloak", "Passkeys"] },
  { id: "zahlung", label: "Zahlungen", options: ["Stripe", "Paddle", "Lemon Squeezy", "PayPal", "TWINT"] },
  { id: "ki", label: "KI", options: ["Claude API", "OpenAI API", "Vercel AI SDK", "LangChain", "Ollama (lokal)", "pgvector", "Pinecone"] },
  { id: "tests", label: "Tests", options: ["Vitest", "Jest", "Playwright", "Cypress", "pytest", "Testing Library"] },
  { id: "werkzeuge", label: "Werkzeuge", options: ["GitHub Actions", "Docker", "Turborepo", "pnpm", "ESLint + Prettier", "Biome", "Sentry", "PostHog"] },
];

/** Hosting nach Art */
const HOSTING_GROUPS: TechGroup[] = [
  { id: "web", label: "Web", options: ["Vercel", "Netlify", "Cloudflare", "GitHub Pages"] },
  { id: "server", label: "Server", options: ["Fly.io", "Railway", "Render", "Hetzner", "DigitalOcean", "Eigener Server", "Docker"] },
  { id: "cloud", label: "Grosse Clouds", options: ["AWS", "Google Cloud", "Azure"] },
  { id: "stores", label: "Stores", options: ["App Store", "Google Play", "Microsoft Store", "Chrome Web Store"] },
];

/** Gruppen pro Feld (sonst gelten die einfachen Knöpfe aus bauplan.ts) */
export const GROUPED: Partial<Record<FieldKey, TechGroup[]>> = { stack: STACK_GROUPS, hosting: HOSTING_GROUPS };

/** Suche über alle Gruppen, ohne Gross-/Kleinschreibung */
export function filterGroups(groups: TechGroup[], query: string): TechGroup[] {
  const q = query.trim().toLowerCase();
  if (!q) return groups;
  return groups.map((g) => ({ ...g, options: g.options.filter((o) => o.toLowerCase().includes(q) || g.label.toLowerCase().includes(q)) })).filter((g) => g.options.length > 0);
}

// ------------------------------------------------------------ KI-Interview

export interface Preferences {
  experience: "anfaenger" | "fortgeschritten" | "profi";
  languages: string[];
  priority: "schnell" | "guenstig" | "skalierbar" | "lernen";
  notes: string;
}
export const EXPERIENCE: [Preferences["experience"], string][] = [["anfaenger", "Anfänger"], ["fortgeschritten", "Fortgeschritten"], ["profi", "Profi"]];
export const PRIORITY: [Preferences["priority"], string][] = [["schnell", "Schnell fertig"], ["guenstig", "Günstig"], ["skalierbar", "Wächst mit"], ["lernen", "Dabei lernen"]];

export interface InterviewQuestion { question: string; options: string[]; multi: boolean }
export type InterviewTurn = { question: string; answer: string };
type InterviewResult =
  | { kind: "fragen"; questions: InterviewQuestion[] }
  | { kind: "plan"; plan: Partial<Bauplan>; reasons: Partial<Record<FieldKey, string>> };

const FIELDS = [...REQUIRED, ...OPTIONAL];
export const MAX_ROUNDS = 3;

/** Auftrag an die KI: entweder Rückfragen stellen oder (spätestens in der letzten Runde) den Plan schreiben */
export function interviewPrompt(idea: string, prefs: Preferences, turns: InterviewTurn[], round: number): string {
  const last = round >= MAX_ROUNDS;
  const fields = FIELDS.map((f) => `- ${f.key}: ${f.label} (${f.hint})`).join("\n");
  const exp = EXPERIENCE.find(([e]) => e === prefs.experience)?.[1];
  const prio = PRIORITY.find(([p]) => p === prefs.priority)?.[1];
  return [
    "Du bist ein erfahrener Software-Architekt und planst mit mir ein Projekt. Sprich Deutsch und erkläre Fachbegriffe kurz.",
    `Idee: ${idea.trim()}`,
    `Erfahrung: ${exp}. Wichtig ist mir: ${prio}.${prefs.languages.length ? ` Bevorzugte Sprachen und Techniken: ${prefs.languages.join(", ")}.` : ""}${prefs.notes.trim() ? ` Sonst: ${prefs.notes.trim()}` : ""}`,
    turns.length ? `Bisherige Antworten:\n${turns.map((t) => `- ${t.question} → ${t.answer}`).join("\n")}` : "Noch keine Rückfragen beantwortet.",
    last
      ? "Stell keine Fragen mehr. Schreib jetzt den Plan."
      : `Runde ${round} von ${MAX_ROUNDS}. Wenn dir noch Wichtiges fehlt, stell höchstens 3 Rückfragen mit je 2 bis 5 Antworten zum Anklicken. Wenn du genug weisst, schreib den Plan.`,
    "Antworte nur mit JSON, ohne Text davor oder danach, in genau einer dieser Formen:",
    '{"fragen": [{"frage": "…", "optionen": ["…", "…"], "mehrfach": false}]}',
    '{"plan": {"<feld>": "<konkrete Antwort, höchstens zwei Sätze>"}, "gruende": {"<feld>": "<warum, ein kurzer Satz>"}}',
    `Felder des Plans:\n${fields}`,
    "Beim Stack nenne konkrete Techniken (Sprache, Framework, Datenbank, Login, Tests), passend zu meiner Erfahrung.",
  ].join("\n");
}

/** Antwort der KI lesen. Unbekannte Felder und kaputte Teile fallen weg. */
export function parseInterview(text: string): InterviewResult {
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) throw new Error("Die KI hat nicht im erwarteten Format geantwortet. Versuch es noch einmal.");
  const data = JSON.parse(match[0]) as Record<string, unknown>;
  if (data.plan && typeof data.plan === "object") {
    const plan: Partial<Bauplan> = {};
    const reasons: Partial<Record<FieldKey, string>> = {};
    const p = data.plan as Record<string, unknown>;
    const r = (data.gruende && typeof data.gruende === "object" ? data.gruende : {}) as Record<string, unknown>;
    for (const f of FIELDS) {
      if (typeof p[f.key] === "string" && (p[f.key] as string).trim()) plan[f.key] = (p[f.key] as string).trim().slice(0, 600);
      if (typeof r[f.key] === "string" && (r[f.key] as string).trim()) reasons[f.key] = (r[f.key] as string).trim().slice(0, 300);
    }
    if (Object.keys(plan).length === 0) throw new Error("Der Plan der KI war leer.");
    return { kind: "plan", plan, reasons };
  }
  const raw = Array.isArray(data.fragen) ? data.fragen : [];
  const questions = raw.slice(0, 3).flatMap((q: { frage?: unknown; optionen?: unknown; mehrfach?: unknown } | null) => {
    const question = typeof q?.frage === "string" ? q.frage.trim().slice(0, 300) : "";
    const options = Array.isArray(q?.optionen) ? q.optionen.filter((o: unknown) => typeof o === "string" && o.trim()).map((o: string) => o.trim().slice(0, 120)).slice(0, 6) : [];
    return question ? [{ question, options, multi: q?.mehrfach === true }] : [];
  });
  if (questions.length === 0) throw new Error("Die KI hat weder Fragen noch einen Plan geliefert.");
  return { kind: "fragen", questions };
}
