import assert from "node:assert/strict";
import { test } from "node:test";
import { addMemory, memoryBrief, parseMemory, parseRemember, serializeMemory } from "../desktop/src/memory.ts";

test("Merken-Blöcke aus Antworten lesen", () => {
  const r = parseRemember('Erledigt.\n\n```lenzo-merken\n{"text": "Wir nutzen Postgres, nicht MySQL.", "fuer": "projekt"}\n```\n```lenzo-merken\n[{"text": "Ilian mag kurze Antworten", "fuer": "mich"}, {"text": " "}]\n```');
  assert.equal(r.text, "Erledigt.");
  assert.deepEqual(r.notes, [{ text: "Wir nutzen Postgres, nicht MySQL.", scope: "projekt" }, { text: "Ilian mag kurze Antworten", scope: "mich" }]);
  assert.deepEqual(parseRemember("```lenzo-merken\nkaputt\n```").notes, []);
});

test("Gedächtnis speichern, ohne Doppeltes, und lesen", () => {
  let list = addMemory([], "projekt", "Wir nutzen Postgres", "Mila");
  list = addMemory(list, "projekt", "  wir nutzen postgres ", "Finn");
  list = addMemory(list, "mila", "Ich schreibe Tests zuerst", "Mila");
  list = addMemory(list, "projekt", "   ", "du");
  assert.equal(list.length, 2);
  assert.deepEqual(parseMemory(serializeMemory(list)), list);
  assert.deepEqual(parseMemory("kaputt"), []);
});

test("Ein Agent sieht Projekt-Gedächtnis und sein eigenes, nicht das der anderen", () => {
  let list = addMemory([], "projekt", "Deploy auf Vercel", "du");
  list = addMemory(list, "mila", "Mila-Notiz", "Mila");
  list = addMemory(list, "finn", "Finn-Notiz", "Finn");
  const brief = memoryBrief(list, "mila");
  assert.match(brief, /Deploy auf Vercel/);
  assert.match(brief, /Mila-Notiz/);
  assert.doesNotMatch(brief, /Finn-Notiz/);
  assert.match(brief, /```lenzo-merken/);
});
