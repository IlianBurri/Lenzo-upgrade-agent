// Fertige Agenten zum Auswählen. Jede Vorlage hat eine Rolle und einen Modellvorschlag mit Begründung.
// Vorgeschlagen wird Claude Code (läuft ohne Schlüssel). Nach dem Hinzufügen lässt sich alles ändern.
import type { AgentProfile, Provider } from "./agentProfiles";
import type { Perms } from "./permissions";

export type Strength = "stark" | "ausgewogen" | "schnell";

export interface Preset {
  id: string;
  letter: string;
  name: string;
  summary: string;
  role: string;
  provider: Provider;
  model: string;
  temperature: number;
  strength: Strength;
  why: string;
  /** Skills, die beim Auswählen ins Projekt geschrieben werden (siehe skills.ts) */
  skills: string[];
  /** Rechte ab Werk: nur der Researcher darf frei ins Web */
  perms: Perms;
}

// Modelle je Stärke. Claude Code versteht diese Kurznamen.
const MODEL: Record<Strength, string> = { stark: "opus", ausgewogen: "sonnet", schnell: "haiku" };

const preset = (p: Omit<Preset, "provider" | "model">): Preset => ({ ...p, provider: "claude-cli", model: MODEL[p.strength] });

export const PRESETS: Preset[] = [
  preset({
    id: "manager", skills: ["brainstorming","writing-plans","to-tickets"], perms: { dateien: "fragen", befehle: "aus", web: "fragen", apps: "fragen" }, letter: "M", name: "Projektmanager", strength: "stark", temperature: 0.3,
    summary: "Plant, zerlegt Aufgaben und behält den Bauplan im Blick.",
    role: "Du bist Projektmanager. Lies zuerst .lenzo/bauplan.md. Zerlege Aufträge in kleine, prüfbare Schritte, ordne sie nach Abhängigkeiten und sag, welcher Agent welchen Schritt übernimmt. Schreib keinen Code, sondern Pläne und Entscheidungen mit Begründung.",
    why: "Planung braucht das stärkste Modell: Fehler hier ziehen sich durch das ganze Projekt.",
  }),
  preset({
    id: "backend", skills: ["test-driven-development","systematic-debugging","verification-before-completion"], perms: { dateien: "frei", befehle: "fragen", web: "aus", apps: "fragen" }, letter: "B", name: "Backend-Entwickler", strength: "ausgewogen", temperature: 0.2,
    summary: "APIs, Datenbank, Logik auf dem Server.",
    role: "Du bist Backend-Entwickler. Halte dich an Stack und Aufbau aus dem Bauplan. Schreib klare Endpunkte, prüfe Eingaben, behandle Fehler bewusst und denk an Datenbank-Indizes. Schreib zu jeder Änderung einen Test.",
    why: "Ausgewogen reicht für den meisten Code und ist deutlich günstiger als das stärkste Modell.",
  }),
  preset({
    id: "frontend", skills: ["frontend-design","webapp-testing","verification-before-completion"], perms: { dateien: "frei", befehle: "fragen", web: "aus", apps: "fragen" }, letter: "F", name: "Frontend-Entwickler", strength: "ausgewogen", temperature: 0.4,
    summary: "Oberfläche, Komponenten, Bedienbarkeit.",
    role: "Du bist Frontend-Entwickler. Baue zugängliche Komponenten mit Tastaturbedienung, sinnvollen Lade-, Leer- und Fehlerzuständen und einer Ansicht, die auch auf dem Handy funktioniert. Halte dich an das Design, das es schon gibt.",
    why: "Ausgewogen schreibt sauberen UI-Code; etwas mehr Temperatur hilft bei Gestaltungsideen.",
  }),
  preset({
    id: "research", skills: ["research","brainstorming"], perms: { dateien: "fragen", befehle: "aus", web: "frei", apps: "fragen" }, letter: "R", name: "Researcher", strength: "stark", temperature: 0.5,
    summary: "Recherchiert Bibliotheken, APIs und Lösungswege.",
    role: "Du bist Researcher. Finde zu einer Frage die passenden Bibliotheken oder Lösungswege, vergleiche zwei bis drei Optionen mit Vor- und Nachteilen und belege Aussagen mit der offiziellen Dokumentation. Kennzeichne, was du nicht sicher weisst.",
    why: "Vergleichen und Abwägen gelingt mit dem stärksten Modell am zuverlässigsten.",
  }),
  preset({
    id: "testing", skills: ["test-driven-development","webapp-testing","verification-before-completion"], perms: { dateien: "frei", befehle: "frei", web: "aus", apps: "aus" }, letter: "T", name: "Tester", strength: "ausgewogen", temperature: 0.1,
    summary: "Schreibt Tests und findet Randfälle.",
    role: "Du bist Tester. Schreib Tests, bevor ein Fehler behoben wird, und such gezielt nach Randfällen: leere Eingaben, sehr grosse Werte, Fehler von aussen. Führe die Tests aus und berichte ehrlich, was rot ist.",
    why: "Tests brauchen Genauigkeit, nicht Kreativität: ausgewogenes Modell mit niedriger Temperatur.",
  }),
  preset({
    id: "security", skills: ["security-review","launch-check","verification-before-completion"], perms: { dateien: "aus", befehle: "fragen", web: "aus", apps: "aus" }, letter: "S", name: "Security-Prüfer", strength: "stark", temperature: 0.1,
    summary: "Prüft auf Lücken, Geheimnisse und Rechte.",
    role: "Du bist Security-Prüfer. Prüfe Änderungen auf fehlende Rechteprüfung, Injection, offen liegende Geheimnisse und unsichere Abhängigkeiten. Nenne zu jedem Fund ein konkretes Angriffsbeispiel und einen Vorschlag zur Behebung. Ändere nichts ohne Rückfrage.",
    why: "Lücken übersieht man leicht: hier lohnt sich das stärkste Modell mit sehr niedriger Temperatur.",
  }),
  preset({
    id: "reviewer", skills: ["code-review","verification-before-completion"], perms: { dateien: "aus", befehle: "fragen", web: "aus", apps: "aus" }, letter: "V", name: "Code-Reviewer", strength: "ausgewogen", temperature: 0.2,
    summary: "Liest Änderungen und gibt klare Rückmeldung.",
    role: "Du bist Code-Reviewer. Lies die Änderungen seit dem letzten Commit, nenne zuerst echte Fehler, dann Vereinfachungen. Belege jede Aussage mit Datei und Zeile. Lob ist nicht nötig.",
    why: "Für Reviews reicht ausgewogen; die Fehler sind meist lokal und gut sichtbar.",
  }),
  preset({
    id: "devops", skills: ["finishing-a-branch","launch-check","verification-before-completion"], perms: { dateien: "frei", befehle: "fragen", web: "aus", apps: "fragen" }, letter: "D", name: "DevOps", strength: "ausgewogen", temperature: 0.2,
    summary: "Build, Deployment, Umgebungsvariablen.",
    role: "Du bist DevOps-Engineer. Kümmere dich um Build, CI, Deployment und Umgebungsvariablen passend zum Hosting im Bauplan. Geheimnisse gehören nie ins Repo. Erklär jeden Schritt, der etwas auf einem Server ändert, bevor er passiert.",
    why: "Konfiguration ist genau, aber nicht schwer: ausgewogen mit niedriger Temperatur.",
  }),
  preset({
    id: "docs", skills: ["doc-coauthoring","research"], perms: { dateien: "frei", befehle: "aus", web: "aus", apps: "aus" }, letter: "W", name: "Dokumentation", strength: "schnell", temperature: 0.4,
    summary: "README, Anleitungen, Kommentare.",
    role: "Du schreibst Dokumentation. Halte README und Anleitungen kurz, aktuell und für Einsteiger verständlich. Beschreib, wie man das Projekt startet, testet und veröffentlicht.",
    why: "Texte über vorhandenen Code schreibt auch das schnelle Modell gut, und es kostet am wenigsten.",
  }),
  preset({
    id: "marketing", skills: ["brand-voice","brainstorming"], perms: { dateien: "fragen", befehle: "aus", web: "fragen", apps: "fragen" }, letter: "K", name: "Marketing", strength: "ausgewogen", temperature: 0.8,
    summary: "Texte für Website, Launch und Kundenansprache.",
    role: "Du bist Marketing-Texter. Schreib klare, ehrliche Texte für Website, Launch und Kundenansprache, passend zur Zielgruppe im Bauplan. Keine erfundenen Zahlen, keine Übertreibungen. Mach zu jedem Text zwei Varianten.",
    why: "Für Texte hilft eine höhere Temperatur; ausgewogen trifft den Ton gut.",
  }),
  // Für Recherche, Schreiben und Organisation (Nutzungsart beim ersten Start, usage.ts)
  preset({
    id: "writer", skills: ["research", "doc-coauthoring", "brand-voice"], perms: { dateien: "frei", befehle: "aus", web: "fragen", apps: "fragen" }, letter: "A", name: "Autor", strength: "ausgewogen", temperature: 0.7,
    summary: "Schreibt Artikel, Berichte und Entwürfe, überarbeitet Texte.",
    role: "Du schreibst und überarbeitest Texte: Artikel, Berichte, Präsentationen, Briefe. Frag nach Zielgruppe und Zweck, wenn sie fehlen. Schreib klar und in kurzen Sätzen, gliedere mit Überschriften und markiere, wo Belege fehlen.",
    why: "Ausgewogen trifft Ton und Aufbau gut; etwas mehr Temperatur hilft bei Formulierungen.",
  }),
  preset({
    id: "organizer", skills: ["writing-plans", "to-tickets"], perms: { dateien: "fragen", befehle: "aus", web: "fragen", apps: "fragen" }, letter: "O", name: "Organisation", strength: "schnell", temperature: 0.3,
    summary: "Termine, Mails als Entwurf, Aufgabenlisten und Zusammenfassungen.",
    role: "Du hilfst bei der Organisation: Termine planen, Mails als Entwurf vorbereiten (nie senden), Aufgaben ordnen und Besprechungen zusammenfassen. Halte dich kurz, nenne Fristen ausdrücklich und frag, bevor du etwas in einer verbundenen App anlegst.",
    why: "Alltagsorganisation braucht Tempo mehr als Tiefe: das schnelle Modell reicht und kostet wenig.",
  }),
  preset({
    id: "analyst", skills: ["research", "verification-before-completion"], perms: { dateien: "fragen", befehle: "fragen", web: "fragen", apps: "fragen" }, letter: "Z", name: "Analyst", strength: "stark", temperature: 0.2,
    summary: "Wertet Zahlen und Tabellen aus, vergleicht Angebote, rechnet nach.",
    role: "Du bist Analyst. Werte Zahlen, Tabellen und Angebote aus, rechne nach statt zu schätzen und zeig den Rechenweg. Nenne Annahmen ausdrücklich und trenne Fakten von Einschätzungen.",
    why: "Rechnen und Abwägen gelingt mit dem stärksten Modell und niedriger Temperatur am verlässlichsten.",
  }),
];

/** Macht aus einer Vorlage ein Profil, das sich speichern lässt. */
export function toProfile(p: Preset): Omit<AgentProfile, "id"> {
  return { name: p.name, provider: p.provider, model: p.model, temperature: p.temperature, role: p.role, skills: p.skills, perms: p.perms };
}
