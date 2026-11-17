import assert from "node:assert/strict";
import { test } from "node:test";
import { emptyBauplan, isComplete, parse, serialize, REQUIRED } from "../desktop/src/bauplan.ts";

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
