import assert from "node:assert/strict";
import { test } from "node:test";
import { changesMsg, diffLines, diffMsg, isShared, overlaps, personalBranch, touchedPath } from "../desktop/src/liveChanges.ts";

test("Welche Datei ein Werkzeug ändert (Claude Code, Codex, API-Agent)", () => {
  assert.equal(touchedPath('Edit  {"file_path":"/home/a/proj/src/api.ts","old_string":"x"}', "/home/a/proj"), "src/api.ts");
  assert.equal(touchedPath('Write  {"file_path":"/home/a/proj/README.md","content":"…"}', "/home/a/proj/"), "README.md");
  assert.equal(touchedPath("Edit  src/login.tsx, src/app.tsx", "/home/a/proj"), "src/login.tsx");
  assert.equal(touchedPath('edit_file  {"path":"./lib/db.ts","old":"a","new":"b"}', "/p"), "lib/db.ts");
  assert.equal(touchedPath('Bash  {"command":"npm test"}', "/p"), null);
  assert.equal(touchedPath('Edit  {"file_path":"/etc/hosts"}', "/home/a/proj"), null, "ausserhalb des Projekts");
});

test("Gleiche Datei bei mir und bei anderen", () => {
  const mine = [{ path: "src/api.ts", status: "M", by: "Mila" }, { path: "README.md", status: "M" }];
  const o = overlaps(mine, [
    { member: "anna", name: "Anna", changes: { branch: "lenzo/anna", files: [{ path: "src/api.ts", status: "M", by: "Finn" }] } },
    { member: "max", name: "Max", changes: { branch: "lenzo/max", files: [{ path: "src/other.ts", status: "A" }] } },
  ]);
  assert.deepEqual(o, [{ path: "src/api.ts", mine: "Mila", others: [{ member: "anna", name: "Anna", by: "Finn", branch: "lenzo/anna" }] }]);
});

test("Nachrichten, Branches, Diff-Zeilen", () => {
  const m = changesMsg("me", "lenzo/ilian", [{ path: "a.ts", status: "M" }, { path: "b.ts", status: "??" }], { "a.ts": "Mila" });
  assert.deepEqual(m, { k: "changes", from: "me", branch: "lenzo/ilian", files: [{ path: "a.ts", status: "M", by: "Mila" }, { path: "b.ts", status: "??" }] });
  assert.ok((diffMsg("a", "b", "x", "y".repeat(200_000)) as { diff: string }).diff.length < 101_000);
  assert.equal(personalBranch("Anna Müller"), "lenzo/anna-mueller");
  assert.equal(personalBranch(""), "lenzo/ich");
  assert.ok(isShared("main") && isShared("master") && !isShared("lenzo/anna"));
  assert.deepEqual(diffLines("@@ -1 +1 @@\n-alt\n+neu\n gleich").map((l) => l.kind), ["hunk", "del", "add", "ctx"]);
});
