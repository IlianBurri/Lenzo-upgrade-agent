import { test } from "node:test";
import assert from "node:assert/strict";
import { opencodeReader } from "../src/opencode.js";

test("OpenCode: Ereignisse ergeben Antwort, Log, Tokens und Kosten; Unbekanntes bricht nichts", () => {
  const log: { kind: string; text: string }[] = [];
  const reader = opencodeReader((e) => log.push(e));
  [
    JSON.stringify({ type: "tool_use", part: { type: "tool", tool: "edit", state: { input: { filePath: "app/page.jsx" } } } }),
    "kein JSON",
    JSON.stringify({ type: "something_new", whatever: true }),
    JSON.stringify({ type: "text", part: { type: "text", text: "Startseite gebaut." } }),
    JSON.stringify({ type: "step_finish", part: { type: "step-finish", tokens: { input: 100, output: 20, reasoning: 5, cache: { read: 7, write: 3 } }, cost: 0.012 } }),
  ].forEach(reader.line);
  const out = reader.result();
  assert.equal(out.summary, "Startseite gebaut.");
  assert.deepEqual(out.tokens, { input: 100, output: 25, cacheRead: 7, cacheWrite: 3 });
  assert.equal(out.costUsd, 0.012);
  assert.deepEqual(log.map((l) => l.kind), ["tool", "agent"]);
  assert.match(log[0].text, /edit app\/page\.jsx/);
});
