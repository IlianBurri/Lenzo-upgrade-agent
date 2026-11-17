import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_ROUNDS, STACK_GROUPS, filterGroups, interviewPrompt, parseInterview } from "../desktop/src/planCatalog.ts";

const prefs = { experience: "anfaenger" as const, languages: ["Python"], priority: "lernen" as const, notes: "" };

test("Katalog ist gross und eindeutig, Suche findet über Gruppen hinweg", () => {
  const all = STACK_GROUPS.flatMap((g) => g.options);
  assert.ok(all.length >= 100, `nur ${all.length}`);
  assert.equal(new Set(all).size, all.length);
  assert.deepEqual(filterGroups(STACK_GROUPS, "postgres").flatMap((g) => g.options), ["PostgreSQL"]);
  assert.equal(filterGroups(STACK_GROUPS, "").length, STACK_GROUPS.length);
});

test("Interview: Rückfragen und Plan werden gelesen", () => {
  const q = parseInterview('Hier: {"fragen": [{"frage": "Brauchst du Login?", "optionen": ["Ja", "Nein", ""], "mehrfach": false}, {"frage": ""}]}');
  assert.deepEqual(q, { kind: "fragen", questions: [{ question: "Brauchst du Login?", options: ["Ja", "Nein"], multi: false }] });
  const p = parseInterview('{"plan": {"idee": "Buchungen für ein Café", "stack": "Next.js, Supabase", "unbekannt": "x"}, "gruende": {"stack": "Schnell gelernt."}}');
  assert.equal(p.kind, "plan");
  if (p.kind === "plan") {
    assert.deepEqual(p.plan, { idee: "Buchungen für ein Café", stack: "Next.js, Supabase" });
    assert.equal(p.reasons.stack, "Schnell gelernt.");
  }
  assert.throws(() => parseInterview("keine Ahnung"));
  assert.throws(() => parseInterview('{"plan": {}}'));
});

test("Interview: letzte Runde verlangt den Plan", () => {
  assert.match(interviewPrompt("Café-App", prefs, [], 1), /Runde 1 von 3/);
  assert.match(interviewPrompt("Café-App", prefs, [{ question: "Login?", answer: "Ja" }], MAX_ROUNDS), /Stell keine Fragen mehr/);
  assert.match(interviewPrompt("Café-App", prefs, [], 1), /Anfänger.*Dabei lernen.*Python/);
});
