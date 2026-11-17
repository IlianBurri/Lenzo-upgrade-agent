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
