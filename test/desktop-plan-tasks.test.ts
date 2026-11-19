import assert from "node:assert/strict";
import { test } from "node:test";
import { finishJob, newJob, nextPlanJob, parsePlanTasks, planTasksPrompt, replacePlanJobs, startJob } from "../desktop/src/job-store.ts";

const agents = [{ id: "fe", name: "Frontend-Entwickler" }, { id: "be", name: "Backend-Entwickler" }];

test("Bauplan zu Aufgaben: Prompt nennt das Team, Antwort wird zu Bauplan-Jobs", () => {
  const p = planTasksPrompt("# Coiffeur\n## Idee\nTermine online", agents.map((a) => a.name));
  assert.match(p, /Frontend-Entwickler, Backend-Entwickler, Allgemein/);
  assert.match(p, /<bauplan>\n# Coiffeur/);

  const answer = 'Hier: [{"titel":"Grundgerüst","auftrag":"Next.js anlegen. Fertig, wenn npm run dev läuft.","an":"frontend-entwickler"},'
    + '{"titel":"API","auftrag":"Termine speichern.","an":"Unbekannt"},{"titel":"","auftrag":"leer"},{"titel":"ohne Auftrag"}] Ende';
  const jobs = parsePlanTasks(answer, agents, new Date("2026-11-19T10:00:00Z"));
  assert.deepEqual(jobs.map((j) => [j.title, j.agent ?? "", j.plan, j.status, j.schedule]), [
    ["Grundgerüst", "fe", true, "offen", "einmalig"],
    ["API", "", true, "offen", "einmalig"],
  ]);
  assert.notEqual(jobs[0].id, jobs[1].id);
  assert.deepEqual(parsePlanTasks("kein json", agents), []);
});

test("Bauplan zu Aufgaben: nächste offene in Reihenfolge, Neu-Erstellen behält Erledigtes", () => {
  const [a, b] = parsePlanTasks('[{"titel":"A","auftrag":"a"},{"titel":"B","auftrag":"b"}]', agents);
  const other = newJob({ title: "Routine", prompt: "x", schedule: "täglich" });
  assert.equal(nextPlanJob([other, a, b])?.title, "A");
  const after = [other, finishJob(startJob(a)), startJob(b)];
  assert.equal(nextPlanJob(after), undefined, "laufende und fertige zählen nicht");
  const fresh = parsePlanTasks('[{"titel":"C","auftrag":"c"}]', agents);
  assert.deepEqual(replacePlanJobs(after, fresh).map((j) => j.title), ["Routine", "A", "C"]);
});
