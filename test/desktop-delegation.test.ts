import assert from "node:assert/strict";
import { test } from "node:test";
import { parseDelegations, resultMessage, taskMessage, teamBrief, withoutBlocks } from "../desktop/src/delegation.ts";

const team = ["Mila", "Finn"];

test("Aufträge aus der Antwort des Buddys lesen", () => {
  const answer = "Ich teile das auf.\n\n```lenzo-auftrag\n{\"an\": \"mila\", \"auftrag\": \"Baue die API für Bestellungen.\"}\n```\n```lenzo-auftrag\n[{\"an\": \"Finn\", \"auftrag\": \"Schreib Tests.\"}, {\"an\": \"Unbekannt\", \"auftrag\": \"x\"}]\n```";
  const { text, delegations } = parseDelegations(answer, team);
  assert.equal(text, "Ich teile das auf.");
  assert.deepEqual(delegations, [{ to: "Mila", task: "Baue die API für Bestellungen." }, { to: "Finn", task: "Schreib Tests." }]);
});

test("kaputte oder leere Blöcke werden ignoriert", () => {
  const { text, delegations } = parseDelegations("A\n```lenzo-auftrag\nkein json\n```\nB\n```lenzo-auftrag\n{\"an\": \"Mila\", \"auftrag\": \"  \"}\n```", team);
  assert.deepEqual(delegations, []);
  assert.equal(text, "A\n\nB");
  assert.deepEqual(parseDelegations("Normale Antwort ohne Block.", team).delegations, []);
});

test("Team-Beschreibung und Nachrichten", () => {
  const brief = teamBrief([{ name: "Mila", title: "Backend-Entwicklerin", role: "Du baust APIs. Und mehr." }]);
  assert.match(brief, /- Mila \(Backend-Entwicklerin\): Du baust APIs\./);
  assert.match(brief, /```lenzo-auftrag/);
  assert.match(teamBrief([]), /noch keine weiteren Agenten/);
  assert.match(taskMessage("Noah", "Ilian", "Tests schreiben"), /^Auftrag von Noah, für Ilian:\n\nTests schreiben/);
  assert.match(resultMessage("Mila", "API", "Fertig."), /^Ergebnis von Mila zum Auftrag «API»:\n\nFertig\.$/);
  assert.ok(resultMessage("Mila", "API", "x".repeat(7000)).length < 6200);
});

test("Team-Vorschlag des Managers", async () => {
  const { parseTeamProposal, teamBrief } = await import("../desktop/src/delegation.ts");
  const r = parseTeamProposal('Dafür brauchen wir Hilfe.\n\n```lenzo-team\n{"dazu": ["mila", "Unbekannt", "Mila", "Finn"], "grund": "Frontend und Tests"}\n```', ["Mila", "Finn", "Ole"]);
  assert.equal(r.text, "Dafür brauchen wir Hilfe.");
  assert.deepEqual(r.proposal, { names: ["Mila", "Finn"], reason: "Frontend und Tests" });
  assert.equal(parseTeamProposal("```lenzo-team\nkaputt\n```", ["Mila"]).proposal, null);
  const brief = teamBrief([], [{ name: "Mila", title: "Frontend", role: "Baut Oberflächen. Mag Tests." }]);
  assert.ok(brief.includes("lenzo-team") && brief.includes("lenzo-auftrag") && brief.includes("- Mila (Frontend): Baut Oberflächen."));
  assert.ok(!teamBrief([], []).includes("lenzo-team"), "ohne weitere Agenten kein Team-Vorschlag");
});

test("Protokoll und Nachrichten zeigen die Antwort ohne Team- und Auftragsblöcke", () => {
  const answer = "Der Auftrag geht raus.\n\n```lenzo-auftrag\n{\"an\": \"Mila\", \"auftrag\": \"x\"}\n```\n```lenzo-team\n{\"dazu\": [\"Finn\"]}\n```";
  assert.equal(withoutBlocks(answer), "Der Auftrag geht raus.");
  assert.equal(withoutBlocks("Code:\n```ts\nlet a = 1;\n```"), "Code:\n```ts\nlet a = 1;\n```");
});
