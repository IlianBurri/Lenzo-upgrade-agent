// Fragen der Agenten an dich: ein Agent, der ohne deine Entscheidung nicht sinnvoll weiterkommt, schreibt am Ende
// seiner Antwort einen Block ```lenzo-frage```. Lenzo nimmt ihn aus dem Text, zeigt ihn im Chat und im Posteingang
// (mit Projekt und Manager) und meldet ihn als Systembenachrichtigung.

const BLOCK = /```lenzo-frage\s*\n([\s\S]*?)```/g;
const MAX = 2000;

/** Was jeder Agent zu Beginn einer Sitzung über Fragen erfährt */
export const questionBrief = () => [
  "Wenn du ohne eine Entscheidung oder Auskunft von mir nicht sinnvoll weiterkommst, stell mir eine Frage.",
  "Schreib sie dafür am Ende deiner Antwort in genau diesen Block und hör danach auf, bis ich antworte:",
  "```lenzo-frage",
  "<deine Frage, kurz und so, dass ich sie ohne den ganzen Chat verstehe>",
  "- <mögliche Antwort, nur wenn es klare Möglichkeiten gibt: zwei bis vier, kurz, jede auf einer eigenen Zeile>",
  "```",
  "Frag nur, wenn es wirklich nötig ist. Kleinigkeiten entscheidest du selbst und erwähnst sie.",
].join("\n");

/** Fragen aus einer Antwort lesen. Der Text kommt ohne die Blöcke zurück. */
export function parseQuestions(text: string): { text: string; questions: string[] } {
  const questions: string[] = [];
  const clean = text.replace(BLOCK, (_, body: string) => {
    const q = body.trim();
    if (q) questions.push(q.length > MAX ? `${q.slice(0, MAX)}…` : q);
    return "";
  });
  return { text: clean.replace(/\n{3,}/g, "\n\n").trim(), questions };
}

/** Möglichkeiten am Ende der Frage. Auf dem Handy werden daraus Knöpfe. */
export function optionsOf(question: string): string[] {
  const lines = question.trim().split("\n");
  let at = lines.length;
  while (at > 0 && /^\s*[-*] \S/.test(lines[at - 1])) at--;
  const out = lines.slice(at).map((l) => l.replace(/^\s*[-*] /, "").trim());
  return at > 0 && out.length >= 2 && out.length <= 4 && out.every((o) => o.length <= 60) ? out : [];
}

/** Die Frage allein, wenn die Möglichkeiten schon als Knöpfe dastehen */
export const withoutOptions = (question: string) => question.trim().split("\n").slice(0, -optionsOf(question).length || undefined).join("\n").trim();

/** Absender im Posteingang und in der Benachrichtigung: «Projekt · Manager» */
export const senderLine = (project: string, manager: string | null | undefined) => (manager ? `${project} · ${manager}` : project);

/** Wer eine offene Frage beantwortet: du selbst (ohne Absender), über den Posteingang («Du») oder vom Handy */
const USER_SOURCES = ["Du", "Handy"];
export const answersQuestion = (fromName: string | undefined) => !fromName || USER_SOURCES.includes(fromName);
