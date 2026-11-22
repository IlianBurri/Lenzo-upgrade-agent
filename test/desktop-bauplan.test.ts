import assert from "node:assert/strict";
import { test } from "node:test";
import { emptyBauplan, isComplete, parse, serialize, REQUIRED } from "../desktop/src/bauplan.ts";
import { fromWeb } from "../desktop/src/bauplan.ts";

test("Pflicht: erst mit Idee, Kunden, Plattform und Stack ist der Bauplan vollständig", () => {
  const bp = emptyBauplan();
  assert.equal(isComplete(bp), false);
  for (const f of REQUIRED) bp[f.key] = "ja";
  assert.equal(isComplete(bp), true);
});

test("«offen» zählt bei Pflichtfeldern nicht als gefüllt", () => {
  const bp = emptyBauplan();
  for (const f of REQUIRED) bp[f.key] = "ja";
  bp.stack = "offen";
  assert.equal(isComplete(bp), false);
});

test("Schreiben und Lesen ergeben denselben Bauplan", () => {
  const bp = emptyBauplan();
  bp.idee = "Terminbuchung für Coiffeure";
  bp.kunden = "Coiffeure in Luzern, am Anfang 3";
  bp.plattform = "Web";
  bp.stack = "Next.js, Postgres";
  const md = serialize(bp, "Termin-Coiffeur");
  assert.match(md, /^# Termin-Coiffeur/);
  assert.match(md, /## Budget\n\noffen/);
  assert.equal(parse(md).idee, bp.idee);
  assert.equal(parse(md).kunden, bp.kunden);
  assert.equal(parse(md).stack, "Next.js, Postgres");
  assert.equal(parse(md).budget, "offen");
});

import { mergeSuggestion, parseSuggestion, suggestionPrompt, toggleChoice } from "../desktop/src/bauplan.ts";

test("Knöpfe: Einzelwahl ersetzt, Mehrfachwahl sammelt und entfernt", () => {
  assert.equal(toggleChoice("Web-App", "Website", false), "Website");
  assert.equal(toggleChoice("Website", "Website", false), "");
  assert.equal(toggleChoice("Website", "Handy-App", true), "Website, Handy-App");
  assert.equal(toggleChoice("Website, Handy-App", "Website", true), "Handy-App");
});

test("KI-Vorschlag: JSON aus der Antwort lesen, nur leere Felder füllen", () => {
  const s = parseSuggestion('Hier mein Vorschlag:\n{"kunden": "Coiffeure in Luzern", "stack": "Next.js", "unbekannt": "x", "budget": 3}');
  assert.deepEqual(s, { kunden: "Coiffeure in Luzern", stack: "Next.js" });
  const bp = emptyBauplan();
  bp.idee = "Termine buchen";
  bp.stack = "Astro";
  const merged = mergeSuggestion(bp, s);
  assert.equal(merged.kunden, "Coiffeure in Luzern");
  assert.equal(merged.stack, "Astro", "eigene Wahl bleibt");
  assert.throws(() => parseSuggestion("keine Ahnung"), /keinen Vorschlag/);
  assert.match(suggestionPrompt(bp), /Idee: Termine buchen/);
});

test("Plan-Dokument: KI-Antwort wird zu sauberem Markdown", async () => {
  const { extractMarkdown, revisePrompt, parse } = await import("../desktop/src/bauplan.ts");
  assert.match(revisePrompt("# P\n\n## Idee\n\nX\n", "kürzer"), /Anweisung: kürzer[\s\S]*## Idee/);
  assert.equal(extractMarkdown("```markdown\n# P\n\n## Idee\n\nY\n```"), "# P\n\n## Idee\n\nY\n");
  assert.equal(extractMarkdown("Hier ist der Plan:\n\n# P\n## Idee\nZ"), "# P\n## Idee\nZ\n");
  assert.throws(() => extractMarkdown("Ich kann das nicht."));
  assert.equal(parse(extractMarkdown("# P\n\n## Idee\n\nApp für Cafés\n\n## Notizen\n\nfrei")).idee, "App für Cafés");
});

test("Bauplan aus dem Web: Schritte landen in den passenden Feldern, Problem bei der Idee", () => {
  const got = fromWeb({
    answers: { idea: "Termine online buchen", problem: "Kunden rufen an", stack: "" },
    choices: { idea: ["Art: Web-App"], audience: ["Wer: Kleine Firmen", "Am Anfang: 10–100"], hosting: ["Vercel"] },
  });
  assert.deepEqual(got, {
    idee: "Art: Web-App, Termine online buchen\nProblem: Kunden rufen an",
    kunden: "Wer: Kleine Firmen, Am Anfang: 10–100",
    hosting: "Vercel",
  });
  assert.deepEqual(fromWeb({}), {});
});
