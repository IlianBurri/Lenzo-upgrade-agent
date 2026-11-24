// Skills für die Vorlagen-Agenten. Eigene Kurzfassungen, angelehnt an die verbreitetsten Skill-Sammlungen
// (Stand November 2026): mattpocock/skills (MIT), obra/superpowers (MIT), anthropics/skills (teils Apache 2.0).
// Die Texte sind selbst geschrieben, nicht kopiert. Beim Auswählen eines Agenten landen sie als
// .claude/skills/<id>/SKILL.md im Projekt, Claude Code lädt sie dort von selbst.

export interface Skill {
  id: string;            // Ordnername, klein mit Bindestrichen
  title: string;
  description: string;   // wann der Agent den Skill benutzt (steht im Kopf der SKILL.md)
  steps: string[];       // die Anleitung
  inspiredBy: { repo: string; url: string; license: string };
  /** Selbst in den Einstellungen angelegt oder aus Claude importiert */
  custom?: boolean;
  /** Importiert: Ordner des Claude-Skills (wird beim Installieren ganz kopiert) und woher er stammt */
  source?: string;
  origin?: string;
  /** Kategorie in den Einstellungen; ohne Angabe ergibt sie sich aus Id und Titel (categoryOf) */
  category?: SkillCategory;
}

export type SkillCategory = "planen" | "pruefen" | "gestalten" | "ausliefern" | "weitere";
export const SKILL_CATEGORIES: [SkillCategory, string][] = [
  ["planen", "Planen"], ["pruefen", "Testen & prüfen"], ["gestalten", "Gestalten & schreiben"], ["ausliefern", "Ausliefern"], ["weitere", "Weitere"],
];
const FIXED: Record<string, SkillCategory> = {
  brainstorming: "planen", "writing-plans": "planen", "to-tickets": "planen", research: "planen",
  "test-driven-development": "pruefen", "systematic-debugging": "pruefen", "verification-before-completion": "pruefen", "webapp-testing": "pruefen", "code-review": "pruefen", "security-review": "pruefen",
  "frontend-design": "gestalten", "brand-voice": "gestalten", "doc-coauthoring": "gestalten",
  "launch-check": "ausliefern", "finishing-a-branch": "ausliefern",
};
const GUESS: [SkillCategory, RegExp][] = [
  ["pruefen", /test|debug|review|prüf|pruef|security|sicher|audit|verif|lint|qa\b|fehler/i],
  ["ausliefern", /deploy|release|launch|ship|publish|branch|merge|git\b|ci\b|veröffentlich/i],
  ["planen", /plan|brainstorm|research|recherch|ticket|spec|idea|idee|architect|requirement/i],
  ["gestalten", /design|ui\b|ux\b|frontend|brand|style|css|doc|write|schreib|text|copy|slide|präsent/i],
];
/** Kategorie eines Skills: gesetzt, bei den mitgelieferten fest, sonst nach Stichworten im Namen und in der Beschreibung */
export function categoryOf(s: Pick<Skill, "id" | "title" | "description" | "category">): SkillCategory {
  if (s.category && SKILL_CATEGORIES.some(([c]) => c === s.category)) return s.category;
  if (FIXED[s.id]) return FIXED[s.id];
  const text = `${s.id} ${s.title}`;
  return GUESS.find(([, re]) => re.test(text))?.[0] ?? GUESS.find(([, re]) => re.test(s.description))?.[0] ?? "weitere";
}

const SUPERPOWERS = { repo: "obra/superpowers", url: "https://github.com/obra/superpowers", license: "MIT" };
const POCOCK = { repo: "mattpocock/skills", url: "https://github.com/mattpocock/skills", license: "MIT" };
const LENZO = { repo: "Lenzo", url: "https://lenzo.fun/docs", license: "eigene Regeln" };
const ANTHROPIC = { repo: "anthropics/skills", url: "https://github.com/anthropics/skills", license: "Apache-2.0 (je Skill prüfen)" };

export const SKILLS: Skill[] = [
  { id: "brainstorming", title: "Erst verstehen, dann bauen", inspiredBy: SUPERPOWERS,
    description: "Vor jedem grösseren Auftrag: Ziel, Nutzer und Grenzen klären, bevor Code entsteht.",
    steps: ["Formuliere in einem Satz, was am Ende anders sein soll.", "Stell höchstens drei Rückfragen, die die Lösung wirklich ändern.", "Nenne zwei Lösungswege mit Vor- und Nachteil und empfiehl einen."] },
  { id: "writing-plans", title: "Plan in kleinen Schritten", inspiredBy: SUPERPOWERS,
    description: "Wenn ein Auftrag mehr als eine Datei betrifft: einen Plan mit prüfbaren Schritten schreiben.",
    steps: ["Teile die Arbeit in Schritte, die jeweils allein testbar sind.", "Schreib zu jedem Schritt, woran man erkennt, dass er fertig ist.", "Ordne die Schritte nach Abhängigkeit und markiere, was parallel geht."] },
  { id: "to-tickets", title: "Aufträge in Tickets zerlegen", inspiredBy: POCOCK,
    description: "Wenn ein Plan steht: daraus Tickets mit Abhängigkeiten machen, die andere Agenten übernehmen.",
    steps: ["Ein Ticket ist ein vertikaler Schnitt, nicht eine Schicht.", "Jedes Ticket nennt Ziel, Akzeptanzkriterien und blockierende Tickets.", "Weise jedem Ticket die passende Rolle zu (Backend, Frontend, Tester …)."] },
  { id: "test-driven-development", title: "Test zuerst", inspiredBy: SUPERPOWERS,
    description: "Bei jeder Verhaltensänderung und jedem Fehler: zuerst einen Test, der rot ist.",
    steps: ["Schreib einen Test, der das gewünschte Verhalten prüft, und sieh ihn rot.", "Schreib den kleinsten Code, der ihn grün macht.", "Räum auf, ohne dass ein Test rot wird. Ein Schritt nach dem anderen."] },
  { id: "systematic-debugging", title: "Fehler an der Wurzel suchen", inspiredBy: SUPERPOWERS,
    description: "Wenn etwas nicht funktioniert: Ursache finden statt raten.",
    steps: ["Mach den Fehler zuerst zuverlässig reproduzierbar.", "Stell eine prüfbare Vermutung auf und teste genau sie.", "Behebe die Ursache, nicht das Symptom, und sichere sie mit einem Test ab."] },
  { id: "verification-before-completion", title: "Erst prüfen, dann fertig melden", inspiredBy: SUPERPOWERS,
    description: "Bevor eine Aufgabe als erledigt gilt: belegen, dass sie wirklich funktioniert.",
    steps: ["Führe Tests, Typprüfung und Build aus und lies das Ergebnis.", "Melde nur «fertig», wenn alles grün ist, sonst sag ehrlich, was rot ist.", "Nenne, was du nicht prüfen konntest."] },
  { id: "code-review", title: "Änderungen prüfen", inspiredBy: POCOCK,
    description: "Wenn Code fertig ist: die Änderungen gegen Plan und Regeln des Projekts lesen.",
    steps: ["Nenne zuerst echte Fehler mit Datei und Zeile, dann Vereinfachungen.", "Prüf, ob die Änderung den Plan in .lenzo/bauplan.md erfüllt.", "Kein Lob, keine Stilfragen, die ein Formatierer löst."] },
  { id: "research", title: "Mit Quellen recherchieren", inspiredBy: POCOCK,
    description: "Wenn eine Frage Fakten aus Dokumentation oder APIs braucht.",
    steps: ["Lies die offizielle Dokumentation, nicht nur Blogartikel.", "Halte die Antwort mit Quellenlinks in einer Markdown-Datei fest.", "Trenne klar zwischen belegt und vermutet."] },
  { id: "frontend-design", title: "Oberflächen, die gebaut aussehen", inspiredBy: ANTHROPIC,
    description: "Beim Bauen von Seiten und Komponenten: klare Hierarchie, eigenes Design, keine Standardvorlage.",
    steps: ["Halte dich an Farben, Schrift und Abstände, die das Projekt schon hat.", "Jede Ansicht hat Lade-, Leer- und Fehlerzustand.", "Prüf Tastaturbedienung, Kontrast und die Ansicht auf dem Handy."] },
  { id: "webapp-testing", title: "Im Browser testen", inspiredBy: ANTHROPIC,
    description: "Wenn sich Verhalten nur im Browser zeigt: die Seite wirklich bedienen und prüfen.",
    steps: ["Starte die App lokal und öffne die betroffene Seite.", "Klick den Ablauf durch, den der Auftrag ändert, und lies die Konsole.", "Halte Fehler mit Schritten zum Nachstellen fest."] },
  { id: "security-review", title: "Sicherheitsprüfung", inspiredBy: ANTHROPIC,
    description: "Bei Eingaben von aussen, Anmeldung, Daten und Abhängigkeiten: Lücken suchen.",
    steps: ["Prüf Rechte bei jedem Zugriff auf fremde Daten.", "Such nach Injection, offenen Geheimnissen und unsicheren Abhängigkeiten.", "Nenne zu jedem Fund ein Angriffsbeispiel und eine Behebung. Ändere nichts ohne Rückfrage."] },
  { id: "doc-coauthoring", title: "Dokumentation schreiben", inspiredBy: ANTHROPIC,
    description: "Für README, Anleitungen und Entscheidungen: kurz, aktuell, für Einsteiger verständlich.",
    steps: ["Beginne mit dem, was man zuerst tun muss: installieren, starten, testen.", "Ein Gedanke pro Absatz, Beispiele statt Theorie.", "Passe Texte an, wenn sich der Code ändert."] },
  { id: "brand-voice", title: "Texte im Ton der Marke", inspiredBy: ANTHROPIC,
    description: "Für Website, Launch und Kundenansprache: ehrlich, klar, passend zur Zielgruppe im Plan.",
    steps: ["Lies Zielgruppe und Idee in .lenzo/bauplan.md.", "Keine erfundenen Zahlen, keine Übertreibungen.", "Mach zu jedem Text zwei Varianten mit unterschiedlichem Ton."] },
  { id: "launch-check", title: "Bereit für den Launch", inspiredBy: LENZO,
    description: "Bevor echte Nutzer kommen: Backups, Datenschutz, Login, Geheimnisse und Fehler-Überwachung prüfen.",
    steps: ["Geh die Liste durch und nenne pro Punkt erledigt, offen oder nicht nötig: Backups der Datenbank (bei Supabase erst ab Pro), Datenschutz und Impressum, Passwort-Reset und E-Mail-Bestätigung, HTTPS und echte Domain, keine Schlüssel im Repo oder Git-Verlauf, Fehler-Überwachung ohne persönliche Daten.",
      "Nur wenn es zutrifft: Steuern und Rückerstattung bei Zahlungen, bei Store-Apps «Käufe wiederherstellen», Datenschutz-Angaben im Store und ein sicher aufbewahrter Signierschlüssel.",
      "Was Konten, Kosten oder Rechtstexte betrifft, änderst du nicht selbst: du listest es auf und fragst."] },
  { id: "finishing-a-branch", title: "Branch sauber abschliessen", inspiredBy: SUPERPOWERS,
    description: "Wenn ein Auftrag fertig ist: Commit, Branch und Pull Request vorbereiten.",
    steps: ["Arbeite nie direkt auf main, sondern auf einem eigenen Branch.", "Fasse die Änderung in einer klaren Commit-Nachricht zusammen.", "Bereite den Pull Request mit Testergebnis vor, gemergt wird vom Menschen."] },
];

// ------------------------------------------------------------ Eigene Skills (Einstellungen → Skills)

const CUSTOM_KEY = "lenzo.customSkills";
const OWN = { repo: "", url: "", license: "" };

export function loadCustomSkills(storage: Pick<Storage, "getItem"> | undefined = globalThis.localStorage): Skill[] {
  try {
    const list = JSON.parse(storage?.getItem(CUSTOM_KEY) ?? "[]");
    return Array.isArray(list)
      ? list.filter((x) => x && typeof x.id === "string" && typeof x.title === "string" && Array.isArray(x.steps)).map((x) => ({ ...x, inspiredBy: OWN, custom: true }))
      : [];
  } catch { return []; }
}
export const saveCustomSkills = (list: Skill[], storage: Pick<Storage, "setItem"> = localStorage) => storage.setItem(CUSTOM_KEY, JSON.stringify(list));

/** Ordnername aus dem Titel: klein, mit Bindestrichen, ohne Umlaute */
export function skillId(title: string): string {
  return title.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "skill";
}

export const allSkills = () => [...SKILLS, ...loadCustomSkills()];
export const skillById = (id: string) => allSkills().find((s) => s.id === id);

/** Inhalt der SKILL.md: Kopf mit name und description, darunter die Anleitung und die Quelle. */
export function skillFile(s: Skill): string {
  const steps = s.steps.map((x, i) => `${i + 1}. ${x}`).join("\n");
  // Eine Zeile, damit der Kopf gültiges YAML bleibt
  const description = s.description.replace(/\s+/g, " ").trim();
  const source = s.custom || !s.inspiredBy.repo ? "Eigener Skill, angelegt in Lenzo." : `Angelehnt an ${s.inspiredBy.repo} (${s.inspiredBy.license}), eigene Kurzfassung von Lenzo.`;
  return `---\nname: ${s.id}\ndescription: ${description}\n---\n\n# ${s.title}\n\n${steps}\n\n${source}\n`;
}
