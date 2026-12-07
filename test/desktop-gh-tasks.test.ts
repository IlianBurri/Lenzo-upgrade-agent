import { test } from "node:test";
import assert from "node:assert/strict";
import { checkPrompt, checksLabel, issueBranch, issuePrompt, logExcerpt, prDraft, sortChecks, type GhCheck } from "../desktop/src/ghTasks.ts";

const c = (name: string, state: GhCheck["state"]): GhCheck => ({ id: 1, name, state, url: "https://x", log: true, summary: "" });

test("Prüfungen: rote zuerst, Zusammenfassung stimmt", () => {
  const list = [c("b", "gut"), c("a", "laeuft"), c("z", "rot")];
  assert.deepEqual(sortChecks(list).map((x) => x.name), ["z", "a", "b"]);
  assert.equal(checksLabel(list), "1 von 3 fehlgeschlagen, 1 läuft noch");
  assert.equal(checksLabel([c("a", "gut"), c("b", "egal")]), "Alles bestanden");
  assert.equal(checksLabel([]), "Für diesen Stand gibt es keine Prüfungen.");
});

test("Ausgabe: endet beim letzten Fehler, ohne Zeitstempel, Farben und Aufräumen", () => {
  const t = "2026-12-07T20:40:28.0755750Z ";
  const log = [...Array.from({ length: 300 }, (_, i) => `${t}alt ${i}`), `${t}test x ... FAILED`, `${t}\x1b[1m\x1b[91merror\x1b[0m: test failed`, `${t}##[error]Process completed with exit code 101.`, `${t}Post job cleanup.`].join("\r\n");
  const e = logExcerpt(log);
  assert.ok(e.endsWith("test x ... FAILED\nerror: test failed\n##[error]Process completed with exit code 101."));
  assert.ok(!e.includes("alt 10\n") && e.split("\n").length <= 160);
  assert.equal(logExcerpt("nur das\n"), "nur das");
  assert.ok(checkPrompt(c("Rust", "rot"), { branch: "b", sha: "0dd78b5aa", checks: [] }, "").includes("https://x"));
});

test("Issue: Branch, Auftrag und vorbereiteter Pull Request", () => {
  const i = { number: 12, title: "Login geht nicht über Safari", author: "x", body: "", labels: [], url: "" };
  assert.equal(issueBranch(i), "lenzo/12-login-geht-nicht-ueber-safari");
  assert.ok(issuePrompt(i).includes("(keine Beschreibung)"));
  assert.deepEqual(prDraft([i], "branch"), { title: i.title, body: "Closes #12" });
  assert.deepEqual(prDraft([], "branch"), { title: "branch", body: "" });
});
