// Lernmodus: Der Agent erklärt einfach, baut nicht alles selbst und gibt dir eine Vorlage mit Lücken (ExerciseCard.tsx).
// Er prüft deine Lösung und hilft mit Tipps. Ins Projekt schreibt er sie erst, wenn sie stimmt. Hier die Regeln und Texte.
import { fence } from "./fence";
import { FROM_YOU } from "./start";

export type Level = "viel" | "mittel" | "wenig";
export const LEVELS: { id: Level; label: string; hint: string }[] = [
  { id: "viel", label: "Viel Hilfe", hint: "Kleine Lücken in fast fertigem Code" },
  { id: "mittel", label: "Mittel", hint: "Du schreibst ganze Funktionen" },
  { id: "wenig", label: "Wenig Hilfe", hint: "Du bekommst nur die Aufgabe" },
];

export interface Exercise {
  title: string; file: string; task: string;
  /** Code mit Lücken (___1___) */
  code: string;
  answers: string[];
  state: "offen" | "richtig" | "loesung";
  /** Wie oft geprüft und wie viele Tipps */
  tries: number; hints: number;
}

const HOW: Record<Level, string> = {
  viel: "Gib mir fast fertigen Code mit ein bis drei kleinen Lücken, jede höchstens eine Zeile. Schreib über jede Lücke als Kommentar, was dort hingehört.",
  mittel: "Gib mir das Gerüst und lass den Inhalt einer ganzen Funktion oder eines zusammenhängenden Blocks frei, etwa drei bis zehn Zeilen. Ein Kommentar nennt das Ziel, nicht die Schritte.",
  wenig: "Gib mir nur die Aufgabe mit klaren Anforderungen. Der Code besteht höchstens aus der Signatur und einer einzigen Lücke.",
};

/** Regeln für den Agenten, wenn der Lernmodus an ist oder die Stufe wechselt */
export const learnBrief = (level: Level) => [
  "Lernmodus ist an: Ich will es selbst lernen. Deshalb gilt ab jetzt:",
  "- Erkläre in einfachen, kurzen Sätzen, warum etwas so gemacht wird. Höchstens ein neues Thema auf einmal, Fachwörter erklärst du beim ersten Mal.",
  "- Bau nicht alles selbst. Drumherum, an dem ich wenig lerne (Einrichtung, Importe, Wiederholungen), darfst du übernehmen. Den lehrreichen Teil schreibe ich.",
  "- Dafür gibst du mir am Ende der Antwort genau eine Übung und wartest dann auf mich. Schreib den Teil, den ich lösen soll, vorher nirgends hin, auch nicht ins Projekt.",
  `- ${HOW[level]}`,
  "- Stelle ich nur eine Frage, beantworte sie einfach. Eine Übung gibt es, wenn es etwas zu bauen oder zu üben gibt.",
  "Schreib die Übung genau in diesem Block, oben die drei Angaben, unter dem Strich der Code. Jede Lücke heisst ___1___, ___2___ und so weiter. Eine Lücke für mehrere Zeilen steht allein auf ihrer Zeile.",
  "```lenzo-uebung",
  "titel: <kurz, höchstens sechs Wörter>",
  "datei: <Pfad im Projekt, in den der Code gehört>",
  "aufgabe: <ein bis drei Sätze, was ich schreiben soll>",
  "---",
  "<Code mit ___1___>",
  "```",
].join("\n");
export const learnReminder = "(Lernmodus ist weiter an, die Regeln von vorhin gelten.)";
export const learnOff = "(Der Lernmodus ist für diesen Auftrag aus. Arbeite normal und ohne Übungen.)";

const FENCE = /^```lenzo-uebung[^\n]*\n([\s\S]*?)\n```[ \t]*$/gm;
const GAP = /___(\d+)___/g;

/** Übung aus einer Antwort lesen, höchstens eine. Der Text kommt ohne die Blöcke zurück. */
export function parseExercise(text: string): { text: string; exercise: Exercise | null } {
  let exercise: Exercise | null = null;
  const clean = text.replace(FENCE, (_, body: string) => {
    const at = body.search(/^---[ \t]*$/m);
    if (exercise || at < 0) return "";
    const head = body.slice(0, at), field = (k: string) => new RegExp(`^${k}:[ \\t]*([\\s\\S]*?)(?=^(?:titel|datei|aufgabe):|$(?![\\s\\S]))`, "im").exec(head)?.[1].trim() ?? "";
    let code = body.slice(at).replace(/^---[ \t]*\n?/, "").replace(/\s+$/, "");
    const task = field("aufgabe").slice(0, 2000);
    if (!task) return "";
    // Lücke vergessen: dann schreibst du darunter
    if (!code.match(GAP)) code = `${code}${code ? "\n" : ""}___1___`;
    exercise = { title: field("titel").slice(0, 120) || "Übung", file: field("datei").slice(0, 300), task, code: code.slice(0, 20_000), answers: [], state: "offen", tries: 0, hints: 0 };
    return "";
  });
  return { text: clean.replace(/\n{3,}/g, "\n\n").trim(), exercise };
}
/** Solange die Antwort noch entsteht: der halbe Block soll nicht als Code dastehen */
export const hideDraft = (text: string) => text.replace(/^```lenzo-(uebung|bewertung|korrektur|businessplan)[\s\S]*$/m, (_, k) => (k === "uebung" ? "*Deine Übung entsteht…*" : "")).trim();

/** Stück der Vorlage: fester Code oder eine Lücke. `block`: die Lücke steht allein auf ihrer Zeile, `indent` ist ihr Einzug. */
type Piece = { gap: false; text: string } | { gap: true; n: number; block: boolean; indent: string };
export function pieces(code: string): Piece[] {
  const out: Piece[] = [];
  let last = 0, n = 0;
  for (const m of code.matchAll(GAP)) {
    const start = m.index, end = start + m[0].length;
    const lineStart = code.lastIndexOf("\n", start - 1) + 1, lineEnd = code.indexOf("\n", end);
    const before = code.slice(lineStart, start), block = !before.trim() && !code.slice(end, lineEnd < 0 ? undefined : lineEnd).trim();
    const text = code.slice(last, block ? Math.max(last, lineStart) : start);
    if (text) out.push({ gap: false, text });
    out.push({ gap: true, n: n++, block, indent: block ? before : "" });
    last = block && lineEnd >= 0 ? lineEnd + 1 : block ? code.length : end;
  }
  if (last < code.length) out.push({ gap: false, text: code.slice(last) });
  return out;
}
/** Die Vorlage mit deinen Antworten. Mehrzeiliges bekommt den Einzug der Lücke. */
export const filled = (e: Pick<Exercise, "code" | "answers">) => pieces(e.code).map((p) => (!p.gap ? p.text : p.block
  ? `${(e.answers[p.n] ?? "").replace(/\s+$/, "").split("\n").map((l) => (l ? p.indent + l : l)).join("\n")}\n`
  : e.answers[p.n] ?? "")).join("").replace(/\n$/, "");
export const isFilled = (e: Pick<Exercise, "code">, answers: string[]) => pieces(e.code).every((p) => !p.gap || !!answers[p.n]?.trim());

const about = (e: Exercise) => `Übung «${e.title}»${e.file ? ` (${e.file})` : ""}: ${e.task}`;
const mine = (e: Exercise) => `Mein Stand:\n${fence("loesung", filled(e))}`;

/** Deine Lösung prüfen. `e.tries` zählt diesen Versuch schon mit. */
export const checkPrompt = (e: Exercise) => [
  about(e), mine(e),
  "Prüfe sie. Es zählt, ob sie tut, was verlangt ist, nicht ob sie aussieht wie deine. Probier sie aus, wenn das schnell geht, aber ohne sie ins Projekt zu schreiben.",
  "Beginne deine Antwort mit genau einem dieser Blöcke, «richtig» oder «falsch»:\n```lenzo-bewertung\nrichtig\n```",
  "Ist sie richtig: Sag kurz, was gut ist, und zeig höchstens eine sinnvolle Verbesserung mit Begründung. Schreib meine Lösung dann ins Projekt und gib mir die nächste Übung, wenn noch etwas zu bauen ist.",
  `Ist sie falsch: Sag zuerst, was schon stimmt. ${e.tries <= 1 ? "Gib mir dann einen kleinen Tipp, der mich in die richtige Richtung denken lässt." : "Gib mir dann einen genaueren Tipp: nenn die Stelle und erkläre, was dort passiert."} Verrate die Lösung nicht, schreib nichts ins Projekt und gib mir keine neue Übung. Ich versuche es auf derselben Karte nochmals.`,
].join("\n\n");
export const checkShown = (e: Exercise) => `Meine Lösung zu «${e.title}»:\n\n${e.answers.map((a) => a.trim()).join("\n")}`;

export const hintPrompt = (e: Exercise) => [
  about(e), mine(e),
  `Gib mir ${e.hints <= 1 ? "einen kleinen Tipp" : "einen genaueren Tipp als vorher"}, höchstens drei Sätze. Verrate die Lösung nicht, schreib nichts ins Projekt und gib mir keine neue Übung.`,
].join("\n\n");
export const hintShown = (e: Exercise) => `Gib mir einen Tipp zu «${e.title}».`;

export const solutionPrompt = (e: Exercise) => [
  about(e), mine(e),
  "Zeig mir jetzt die Lösung und erkläre sie Schritt für Schritt. Sag auch, was an meinem Stand schon gut war. Schreib die Lösung dann ins Projekt. Ist noch etwas zu bauen, gib mir danach eine Übung, in der ich dasselbe an einer anderen Stelle selbst anwende.",
].join("\n\n");
export const solutionShown = (e: Exercise) => `Zeig mir die Lösung zu «${e.title}».`;

/** Urteil des Agenten über deine Lösung, null ohne klaren Block */
export function parseGrade(text: string): { text: string; right: boolean | null } {
  let right: boolean | null = null;
  const clean = text.replace(/```lenzo-bewertung\s*\n([\s\S]*?)```/g, (_, b: string) => { const w = b.trim().toLowerCase(); if (right === null && (w === "richtig" || w === "falsch")) right = w === "richtig"; return ""; });
  return { text: clean.replace(/\n{3,}/g, "\n\n").trim(), right };
}

// ---- Einstellung pro Chat, und was der Agent darüber schon weiss ----
/** Nur was du selbst am Rechner schreibst, wird zur Übung: Routinen, Jobs und das Handy könnten keine Karte ausfüllen */
export const canLearn = (from: string | undefined) => !from || from === "Du" || FROM_YOU.includes(from);
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const isLevel = (v: unknown): v is Level => LEVELS.some((l) => l.id === v);
const read = (key: string, s: Store) => { const v = s.getItem(key); return isLevel(v) ? v : null; };
const write = (key: string, v: Level | null, s: Store) => (v ? s.setItem(key, v) : s.removeItem(key));
const keys = (root: string, agent: string) => ({ level: `lenzo.learn:${root}:${agent}`, told: `lenzo.learnTold:${root}:${agent}` });
export const loadLevel = (root: string, agent: string, s: Store = localStorage) => read(keys(root, agent).level, s);
export const saveLevel = (root: string, agent: string, v: Level | null, s: Store = localStorage) => write(keys(root, agent).level, v, s);

/** Zusatz zur Nachricht: volle Regeln beim Einschalten, Wechseln oder in einer neuen Sitzung, sonst nur ein Satz */
export function learnNote(root: string, agent: string, want: Level | null, known: boolean, s: Store = localStorage): string {
  const { told: key } = keys(root, agent), told = known ? read(key, s) : null;
  write(key, want, s);
  if (want) return told === want ? learnReminder : learnBrief(want);
  return told ? learnOff : "";
}
