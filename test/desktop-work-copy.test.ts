import assert from "node:assert/strict";
import { test } from "node:test";
import { conflictPrompt, copyBrief, filesLabel, pendingNote } from "../desktop/src/workCopy.ts";

const file = (path: string) => ({ path, status: "geändert", added: 1, removed: 0 });

test("Auftraggeber erfährt, dass Änderungen noch nicht im Projekt sind", () => {
  const n = pendingNote("Mila", { tree: "a", files: [file("a.ts"), file("b.ts")] });
  assert.match(n, /Mila hat 2 Dateien geändert: a\.ts, b\.ts\./);
  assert.match(n, /wartet darauf, dass der Nutzer es übernimmt/);
  assert.equal(pendingNote("Mila", null), "");
  assert.match(pendingNote("Mila", { tree: "a", files: Array.from({ length: 12 }, (_, i) => file(`f${i}`)) }), /f7 und 4 weitere/);
});

test("Texte an den Agenten", () => {
  assert.match(copyBrief("/p/x"), /nicht im Projektordner \/p\/x selbst/);
  assert.match(conflictPrompt(["a.ts"]), /Konflikte.*a\.ts/s);
  assert.match(conflictPrompt([]), /Konflikte gab es keine/);
  assert.equal(filesLabel(1), "1 Datei");
});
