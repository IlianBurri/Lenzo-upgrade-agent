// Modell passend zur Aufgabe, nur wenn beim Agenten «Standard» gewählt ist und nur zu Beginn einer neuen Sitzung (der Cache gilt pro Modell,
// ein Wechsel mitten im Chat würde mehr kosten als sparen). Einfache, kurze Aufträge bekommen Sonnet, alles andere bleibt beim Standard
// von Claude Code. Schlägt danach die Prüfung fehl, bessert Lenzo mit dem Standardmodell nach (Chat.tsx, afterTurn).
export const LIGHT_MODEL = "sonnet";

const SIMPLE = /\b(erkl[äa]r|was (ist|macht|bedeutet)|wo (ist|steht|liegt)|wie heisst|zeig|liste|finde|such|umbenenn|benenn|tippfehler|typo|rechtschreib|kommentar|readme|doku|formatier|übersetz|zusammenfass|beschreib)/i;
const HARD = /\b(architektur|refactor|umbau|sicherheit|security|migration|datenbank|performance|langsam|race|deadlock|plan(e|ung)?\b|konzept|entwirf|design|baue? (eine?n?|die|das)|implementier|neue funktion|feature|warum (geht|funktioniert)|debug)/i;

export interface RouteInput { text: string; manager: boolean; repair: boolean }

/** "" = Standard von Claude Code (stark), sonst das leichte Modell */
export function pickModel({ text, manager, repair }: RouteInput): string {
  if (manager || repair) return "";
  const t = text.trim();
  if (!t || t.length > 400 || t.split("\n").length > 6) return "";
  return SIMPLE.test(t) && !HARD.test(t) ? LIGHT_MODEL : "";
}
