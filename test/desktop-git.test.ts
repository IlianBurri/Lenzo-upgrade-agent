import assert from "node:assert/strict";
import { test } from "node:test";
import { branchSlug, cleanCommitMessage, commitPrompt, diffKind } from "../desktop/src/git.ts";

test("Branch-Namen aus einem Satz", () => {
  assert.equal(branchSlug("Login-Seite bauen!"), "lenzo/login-seite-bauen");
  assert.equal(branchSlug("Größe für Übersicht"), "lenzo/groesse-fuer-uebersicht");
  assert.equal(branchSlug("   "), "");
  assert.ok(branchSlug("x".repeat(100)).length <= 54);
});

test("Commit-Nachricht der KI wird gesäubert", () => {
  assert.equal(cleanCommitMessage("```\nLogin-Seite ergänzen\n```"), "Login-Seite ergänzen");
  assert.equal(cleanCommitMessage("«Tests reparieren»"), "Tests reparieren");
  assert.match(commitPrompt("M src/a.ts"), /höchstens 72 Zeichen[\s\S]*M src\/a\.ts/);
});

test("Diff-Zeilen", () => {
  assert.deepEqual(["+++ b/a", "@@ -1 +1 @@", "+neu", "-alt", " gleich"].map(diffKind), ["meta", "hunk", "add", "del", "ctx"]);
});
