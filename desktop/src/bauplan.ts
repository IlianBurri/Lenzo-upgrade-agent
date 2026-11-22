// Der Bauplan eines neuen Projekts, gespeichert als .lenzo/bauplan.md im Projektordner.
// Pflicht vor dem ersten Agenten-Lauf: Idee, Kunden, Plattform und Stack. Die übrigen Felder
// können später ausgefüllt werden, bis dahin steht dort «offen».

export const BAUPLAN_PATH = ".lenzo/bauplan.md";

export const REQUIRED = [
  { key: "idee", label: "Idee", hint: "Was baust du? Ein Satz reicht." },
  { key: "kunden", label: "Kunden", hint: "Für wen genau, und wie viele am Anfang?" },
  { key: "plattform", label: "Plattform", hint: "Web, App, Desktop oder beides?" },
  { key: "stack", label: "Stack", hint: "Mit welchen Technologien baust du es?" },
] as const;

export const OPTIONAL = [
  { key: "budget", label: "Budget", hint: "Wie viel darf Betrieb und Entwicklung kosten?" },
  { key: "aufbau", label: "Aufbau", hint: "Welche Bildschirme, Daten und Anbindungen?" },
  { key: "hosting", label: "Hosting", hint: "Wo läuft es, und wie kommt eine neue Version online?" },
  { key: "design", label: "Design", hint: "Wie soll es aussehen und sich anfühlen?" },
  { key: "qualitaet", label: "Qualität", hint: "Tests, Barrierefreiheit, Sicherheit, Sprachen der Oberfläche." },
] as const;

export type FieldKey = (typeof REQUIRED)[number]["key"] | (typeof OPTIONAL)[number]["key"];
export type Bauplan = Record<FieldKey, string>;

const ALL = [...REQUIRED, ...OPTIONAL];
const OPEN = "offen";

export const emptyBauplan = (): Bauplan => Object.fromEntries(ALL.map((f) => [f.key, ""])) as Bauplan;

/** Pflichtfelder gefüllt? Leer oder «offen» zählt als nicht gefüllt. */
export function isComplete(bp: Bauplan): boolean {
  return REQUIRED.every((f) => bp[f.key].trim() !== "" && bp[f.key].trim().toLowerCase() !== OPEN);
}

/** Schreibt den Bauplan als Markdown mit einer Überschrift pro Feld. Leere optionale Felder stehen als «offen». */
export function serialize(bp: Bauplan, name = "Mein Projekt"): string {
  const sections = ALL.map((f) => `## ${f.label}\n\n${bp[f.key].trim() || OPEN}\n`).join("\n");
  return `# ${name}\n\n${sections}`;
}

/** Liest eine Bauplan-Datei zurück. Unbekannte Abschnitte werden ignoriert, fehlende Felder bleiben leer. */
export function parse(md: string): Bauplan {
  const bp = emptyBauplan();
  const parts = md.split(/^## /m).slice(1);
  for (const part of parts) {
    const [heading, ...body] = part.split("\n");
    const field = ALL.find((f) => f.label.toLowerCase() === heading.trim().toLowerCase());
    if (field) bp[field.key] = body.join("\n").trim();
  }
  return bp;
}

// Knöpfe zum Anklicken statt Tippen. «multi» heisst: mehrere Antworten gleichzeitig möglich.
// Stack und Hosting haben zusätzlich einen Katalog nach Gruppen (planCatalog.ts).
export const CHOICES: Record<FieldKey, { options: string[]; multi: boolean }> = {
  idee: { options: ["Online-Shop", "Buchungssystem", "Portfolio", "Landingpage", "Blog", "Vereinsseite", "Marktplatz", "Community / Social", "Lern-App", "Dashboard", "Chatbot / KI-App", "Interne App für ein Team", "SaaS-Produkt", "Spiel", "Browser-Erweiterung", "Automatisierung", "API-Dienst"], multi: false },
  kunden: { options: ["Nur für mich", "Freunde und Bekannte", "Ein Verein oder eine Schule", "Kleine Firmen", "Grössere Firmen", "Entwickler", "Mein Team intern", "Alle im Internet"], multi: false },
  plattform: { options: ["Website", "Web-App", "Handy-App (iOS)", "Handy-App (Android)", "Desktop-App", "API / Backend", "Browser-Erweiterung", "Kommandozeile", "Chat-Bot (Discord, Telegram)"], multi: true },
  stack: { options: ["Next.js + Postgres", "React + Supabase", "Astro", "SvelteKit", "Expo (React Native)", "Flutter", "Tauri", "Python + FastAPI", "Django", "Laravel", "Ruby on Rails", "Go"], multi: true },
  budget: { options: ["Kostenlos", "Bis 10 $ im Monat", "Bis 50 $ im Monat", "Bis 200 $ im Monat", "Spielt keine Rolle"], multi: false },
  aufbau: { options: ["Login", "Datenbank", "Zahlungen", "Abos", "Admin-Bereich", "E-Mails", "Benachrichtigungen", "Datei-Uploads", "Suche", "Chat", "Kalender", "Karten", "KI-Funktionen", "Mehrsprachig", "Offline nutzbar", "Statistiken", "Schnittstelle (API)"], multi: true },
  hosting: { options: ["Vercel", "Netlify", "Cloudflare", "Fly.io", "Railway", "Hetzner", "Eigener Server", "App Stores"], multi: true },
  design: { options: ["Schlicht und ruhig", "Modern mit Farbverläufen", "Verspielt", "Seriös / Business", "Dunkel", "Hell", "Wie Apple", "Komponenten von shadcn/ui", "Eigenes Designsystem"], multi: true },
  qualitaet: { options: ["Automatische Tests", "End-to-End-Tests", "Barrierefrei", "Sicherheits-Check", "Schnelle Ladezeit", "SEO", "Datenschutz (DSGVO)", "Deutsch und Englisch", "Fehler-Überwachung"], multi: true },
};

/** Ein Knopf wurde angeklickt: bei Einzelwahl ersetzt er den Wert, bei Mehrfachwahl wird er hinzugefügt oder entfernt. */
export function toggleChoice(current: string, option: string, multi: boolean): string {
  if (!multi) return current.trim() === option ? "" : option;
  const parts = current.split(",").map((s) => s.trim()).filter(Boolean);
  return (parts.includes(option) ? parts.filter((p) => p !== option) : [...parts, option]).join(", ");
}

export function isChosen(current: string, option: string, multi: boolean): boolean {
  return multi ? current.split(",").map((s) => s.trim()).includes(option) : current.trim() === option;
}

/** Frage an die KI: aus der Idee die übrigen Felder vorschlagen, Antwort nur als JSON. */
export function suggestionPrompt(bp: Bauplan): string {
  const known = [...REQUIRED, ...OPTIONAL].filter((f) => bp[f.key].trim()).map((f) => `${f.label}: ${bp[f.key].trim()}`).join("\n");
  return [
    "Du hilfst, ein Softwareprojekt zu planen. Schlag für die leeren Felder je eine kurze, konkrete Antwort vor.",
    "Antworte nur mit einem JSON-Objekt mit diesen Schlüsseln (Text, höchstens ein Satz): kunden, plattform, stack, budget, aufbau, hosting, design, qualitaet.",
    "Was schon feststeht:",
    known || "(noch nichts)",
  ].join("\n");
}

/** Liest die Antwort der KI. Nimmt das erste JSON-Objekt im Text, unbekannte Schlüssel fallen weg. */
export function parseSuggestion(text: string): Partial<Bauplan> {
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) throw new Error("Die KI hat keinen Vorschlag geliefert.");
  const data = JSON.parse(match[0]) as Record<string, unknown>;
  const out: Partial<Bauplan> = {};
  for (const f of [...REQUIRED, ...OPTIONAL]) {
    const v = data[f.key];
    if (typeof v === "string" && v.trim()) out[f.key] = v.trim().slice(0, 300);
  }
  return out;
}

/** Füllt nur leere Felder: was du schon gewählt hast, überschreibt die KI nie. */
export function mergeSuggestion(bp: Bauplan, s: Partial<Bauplan>): Bauplan {
  const next = { ...bp };
  for (const [k, v] of Object.entries(s) as [FieldKey, string][]) if (!next[k].trim()) next[k] = v;
  return next;
}

/** Bauplan aus dem Web (lenzo.fun, src/cloud/blueprint.ts): Schritte auf die Felder hier abbilden.
 *  Pro Schritt die angeklickten Optionen, dann der eigene Text. Das Problem landet bei der Idee. */
interface WebBlueprint { answers?: Record<string, string | undefined>; choices?: Record<string, string[] | undefined> }
const FROM_WEB: Record<string, FieldKey> = { idea: "idee", problem: "idee", audience: "kunden", platform: "plattform", stack: "stack", budget: "budget", structure: "aufbau", hosting: "hosting" };

export function fromWeb(web: WebBlueprint): Partial<Bauplan> {
  const out: Partial<Bauplan> = {};
  for (const [step, key] of Object.entries(FROM_WEB)) {
    const text = [...(web.choices?.[step] ?? []), web.answers?.[step]?.trim() ?? ""].filter(Boolean).join(", ");
    if (text) out[key] = out[key] ? `${out[key]}
Problem: ${text}` : text;
  }
  return out;
}

// ------------------------------------------------------------ Plan als freies Dokument

/** Auftrag an die KI: das ganze Plan-Dokument nach deiner Anweisung überarbeiten */
export function revisePrompt(md: string, instruction: string): string {
  return [
    "Du überarbeitest den Projektplan unten (Markdown). Halte dich genau an die Anweisung.",
    "Behalte die Überschriften mit ## bei, damit Lenzo die Abschnitte wiederfindet. Neue Abschnitte sind erlaubt.",
    "Antworte nur mit dem vollständigen, überarbeiteten Markdown, ohne Einleitung und ohne Erklärung.",
    "",
    `Anweisung: ${instruction.trim()}`,
    "",
    "--- PLAN ---",
    md,
  ].join("\n");
}

/** Markdown aus der Antwort der KI: ohne umschliessenden ```-Block und ohne Text vor der ersten Überschrift */
export function extractMarkdown(text: string): string {
  let t = text.trim();
  const fence = t.match(/^```(?:markdown|md)?\s*\n([\s\S]*?)\n```\s*$/i);
  if (fence) t = fence[1].trim();
  const first = t.search(/^#{1,2} /m);
  if (first > 0) t = t.slice(first);
  if (!/^#{1,2} /m.test(t)) throw new Error("Die KI hat keinen Plan zurückgegeben.");
  return t.endsWith("\n") ? t : `${t}\n`;
}
