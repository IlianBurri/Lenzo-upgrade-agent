// Der Manager eines Projekts kennt das Team und schlägt Aufträge an Spezialisten vor.
// Ein Vorschlag steht als Block ```lenzo-auftrag {"an": …, "auftrag": …}``` in seiner Antwort. Lenzo zeigt ihn als Karte,
// du schickst ihn los, und das Ergebnis des Spezialisten geht an den Manager zurück.
// Fehlen Spezialisten im Team, schlägt er sie mit ```lenzo-team {"dazu": […], "grund": …}``` vor; du bestätigst.
import type { AgentProfile } from "./agentProfiles";

export interface Delegation { to: string; task: string }
/** Vorschlag des Managers, wer für einen Auftrag ins Team kommt */
export interface TeamProposal { names: string[]; reason: string }

const BLOCK = /```lenzo-auftrag\s*\n([\s\S]*?)```/g;
const TEAM_BLOCK = /```lenzo-team\s*\n([\s\S]*?)```/g;
const MAX_TASK = 4000;
const MAX_RESULT = 6000;

type Brief = Pick<AgentProfile, "name" | "title" | "role">;
const line = (a: Brief) => `- ${a.name}${a.title ? ` (${a.title})` : ""}: ${a.role.split(/(?<=\.)\s/)[0] ?? ""}`.trim();

/** Was der Manager beim ersten Auftrag über sein Team und die weiteren Agenten erfährt */
export function teamBrief(team: Brief[], others: Brief[] = []): string {
  const pool = others.length === 0 ? [] : [
    "Weitere Agenten, die noch nicht im Team sind:",
    others.map(line).join("\n"),
    "Wenn ein Auftrag Spezialisten braucht, die noch nicht im Team sind, schlag sie vor, bevor du Aufträge an sie vergibst. Schreib dafür genau diesen Block:",
    "```lenzo-team",
    '{"dazu": ["<Name>", "<Name>"], "grund": "<ein Satz, warum genau diese>"}',
    "```",
    "Ich bestätige den Vorschlag, dann sind sie im Team. Hol nur, wer für den Auftrag wirklich nötig ist.",
  ];
  if (team.length === 0 && others.length === 0) return "Du bist mein Manager. Zurzeit gibt es noch keine weiteren Agenten im Team, du arbeitest allein.";
  return [
    ...(team.length ? ["Du bist mein Manager. Das ist dein Team:", team.map(line).join("\n")] : ["Du bist mein Manager. Zurzeit ist noch niemand sonst im Team."]),
    ...pool,
    "Wenn ein Teil der Arbeit besser zu einem Spezialisten passt, schlag einen Auftrag vor. Schreib dafür am Ende deiner Antwort genau diesen Block, einen pro Auftrag:",
    "```lenzo-auftrag",
    '{"an": "<Name aus dem Team>", "auftrag": "<klarer Auftrag mit Ziel und woran man erkennt, dass er fertig ist>"}',
    "```",
    "Ich entscheide, ob der Auftrag losgeht. Das Ergebnis bekommst du danach als Nachricht. Erledige vergebene Arbeit nicht selbst.",
  ].join("\n");
}

/** Antwort ohne die Blöcke für Team und Aufträge (für Protokoll und Nachrichten) */
export const withoutBlocks = (text: string) => text.replace(/```lenzo-(?:team|auftrag|offen|uebung|bewertung|korrektur)\s*\n[\s\S]*?```/g, "").replace(/\n{3,}/g, "\n\n").trim();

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

/** Team-Vorschlag aus einer Antwort lesen: nur bekannte Namen, die noch nicht im Team sind. Der Text kommt ohne den Block zurück. */
export function parseTeamProposal(text: string, candidates: string[]): { text: string; proposal: TeamProposal | null } {
  const names: string[] = [];
  let reason = "";
  const clean = text.replace(TEAM_BLOCK, (_, body: string) => {
    try {
      const d = JSON.parse(body.trim());
      for (const n of Array.isArray(d?.dazu) ? d.dazu : []) {
        const hit = candidates.find((c) => typeof n === "string" && c.toLowerCase() === n.trim().toLowerCase());
        if (hit && !names.includes(hit)) names.push(hit);
      }
      if (typeof d?.grund === "string" && !reason) reason = d.grund.trim().slice(0, 400);
    } catch { /* kaputter Block: weglassen */ }
    return "";
  });
  return { text: clean.replace(/\n{3,}/g, "\n\n").trim(), proposal: names.length ? { names, reason } : null };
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
