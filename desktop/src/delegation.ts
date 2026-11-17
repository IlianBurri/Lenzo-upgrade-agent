// Buddy als Manager: er kennt das Team und schlägt Aufträge an Spezialisten vor.
// Ein Vorschlag steht als Block ```lenzo-auftrag {"an": …, "auftrag": …}``` in seiner Antwort. Lenzo zeigt ihn als Karte,
// du schickst ihn los, und das Ergebnis des Spezialisten geht an den Buddy zurück.
import type { AgentProfile } from "./agentProfiles";

export interface Delegation { to: string; task: string }

const BLOCK = /```lenzo-auftrag\s*\n([\s\S]*?)```/g;
const MAX_TASK = 4000;
const MAX_RESULT = 6000;

/** Was der Buddy beim ersten Auftrag über sein Team erfährt */
export function teamBrief(team: Pick<AgentProfile, "name" | "title" | "role">[]): string {
  if (team.length === 0) return "Du bist mein Manager. Zurzeit gibt es noch keine weiteren Agenten im Team, du arbeitest allein.";
  const list = team.map((a) => `- ${a.name}${a.title ? ` (${a.title})` : ""}: ${a.role.split(/(?<=\.)\s/)[0] ?? ""}`.trim()).join("\n");
  return [
    "Du bist mein Manager. Das ist dein Team:",
    list,
    "Wenn ein Teil der Arbeit besser zu einem Spezialisten passt, schlag einen Auftrag vor. Schreib dafür am Ende deiner Antwort genau diesen Block, einen pro Auftrag:",
    "```lenzo-auftrag",
    '{"an": "<Name aus dem Team>", "auftrag": "<klarer Auftrag mit Ziel und woran man erkennt, dass er fertig ist>"}',
    "```",
    "Ich entscheide, ob der Auftrag losgeht. Das Ergebnis bekommst du danach als Nachricht. Erledige vergebene Arbeit nicht selbst.",
  ].join("\n");
}

/** Vorschläge aus einer Antwort lesen. Nur Namen aus dem Team, ohne Gross-/Kleinschreibung. Der Text kommt ohne die Blöcke zurück. */
export function parseDelegations(text: string, teamNames: string[]): { text: string; delegations: Delegation[] } {
  const delegations: Delegation[] = [];
  const clean = text.replace(BLOCK, (_, body: string) => {
    try {
      const data = JSON.parse(body.trim());
      const items = Array.isArray(data) ? data : [data];
      for (const d of items) {
        const name = teamNames.find((n) => typeof d?.an === "string" && n.toLowerCase() === d.an.trim().toLowerCase());
        const task = typeof d?.auftrag === "string" ? d.auftrag.trim().slice(0, MAX_TASK) : "";
        if (name && task) delegations.push({ to: name, task });
      }
    } catch { /* kaputter Block: weglassen */ }
    return "";
  });
  return { text: clean.replace(/\n{3,}/g, "\n\n").trim(), delegations };
}

/** Auftrag, wie ihn der Spezialist bekommt */
export const taskMessage = (from: string, user: string, task: string) =>
  `Auftrag von ${from}${user ? `, für ${user}` : ""}:\n\n${task}\n\nMelde dich am Ende mit einer kurzen Zusammenfassung: was du gemacht hast, was offen ist.`;

/** Ergebnis, wie es zurück an den Buddy geht */
export function resultMessage(agent: string, task: string, result: string, ok = true): string {
  const r = result.trim() || "(keine Antwort)";
  const short = r.length > MAX_RESULT ? `${r.slice(0, MAX_RESULT)}…` : r;
  const t = task.length > 160 ? `${task.slice(0, 160)}…` : task;
  return `${ok ? "Ergebnis" : "Abgebrochen"} von ${agent} zum Auftrag «${t}»:\n\n${short}`;
}
