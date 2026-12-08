import { test } from "node:test";
import assert from "node:assert/strict";
import { diffRows, notesPrompt, notesShown, sameLine, type LineNote } from "../desktop/src/diffNotes.ts";
import { terminalPrompt, terminalShown } from "../desktop/src/terminalTask.ts";

const diff = ["diff --git a/x.sql b/x.sql", "index 1..2 100644", "--- a/x.sql", "+++ b/x.sql", "@@ -3,4 +3,4 @@ tabelle", " a", "--- alter Kommentar", "+++ neu", "+b", " c", "@@ -20 +20,2 @@", " z", "+y", "\\ No newline at end of file", ""].join("\n");

test("Vergleich: Zeilennummern stimmen, Code wie ein Kopf bleibt sichtbar", () => {
  assert.deepEqual(diffRows(diff).map((r) => [r.kind, r.line]), [["hunk", null], ["ctx", 3], ["del", 4], ["add", 4], ["add", 5], ["ctx", 6], ["hunk", null], ["ctx", 20], ["add", 21], ["info", null]]);
  assert.equal(diffRows(diff)[2].text, "--- alter Kommentar");
  assert.deepEqual(diffRows("Lädt…"), [{ kind: "info", text: "Lädt…", line: null }]);
});

test("Kommentare: sortiert, mit Stelle und Code, entfernte Zeilen erkennbar", () => {
  const n = (path: string, line: number, text: string, removed = false): LineNote => ({ path, line, text, removed, code: "  x = 1" });
  const notes = [n("b.ts", 2, "kürzer"), n("a.ts", 9, "anders"), n("a.ts", 4, "wieder rein", true)];
  const p = notesPrompt(notes);
  assert.ok(p.includes("3 Kommentare") && p.includes("1. a.ts, entfernte Zeile 4") && p.includes("2. a.ts, Zeile 9:\n   Code: x = 1\n   Kommentar: anders") && p.includes("3. b.ts"));
  assert.equal(notesShown([notes[0]]), "b.ts:2\nkürzer");
  assert.ok(!sameLine(n("a.ts", 4, ""), n("a.ts", 4, "", true)));
});

test("Terminal: lange Ausgabe behält das Ende, im Gespräch steht nur der Anfang", () => {
  const long = `start\n${"x".repeat(20_000)}\nError: kaputt`;
  assert.ok(terminalPrompt(long).includes("Error: kaputt") && !terminalPrompt(long).includes("start\n") && terminalPrompt(long).length < 13_000);
  assert.equal(terminalShown("a\nb"), "Aus dem Terminal:\na\nb");
  assert.ok(terminalShown("1\n2\n3\n4\n5\n6\n7\n8").endsWith("… 2 weitere Zeilen"));
});
