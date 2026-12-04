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

/** Absender im Posteingang und in der Benachrichtigung: «Projekt · Manager» */
export const senderLine = (project: string, manager: string | null | undefined) => (manager ? `${project} · ${manager}` : project);

/** Wer eine offene Frage beantwortet: du selbst (ohne Absender), über den Posteingang («Du») oder vom Handy */
export const USER_SOURCES = ["Du", "Handy"];
export const answersQuestion = (fromName: string | undefined) => !fromName || USER_SOURCES.includes(fromName);
