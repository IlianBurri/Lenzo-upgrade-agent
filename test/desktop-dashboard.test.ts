import assert from "node:assert/strict";
import { test } from "node:test";
import { activityOf, since, sortCards, stateOf } from "../desktop/src/projectOverview.ts";
import type { LogEntry } from "../desktop/src/log.ts";

const now = new Date("2026-12-04T12:00:00Z");
const e = (t: string, kind: LogEntry["kind"], text: string, cost?: number): LogEntry => ({ t, agent: "mila", name: "Mila", kind, text, cost });

test("Übersicht: Kosten von heute und letzte Aktivität", () => {
  const log = [
    e("2026-12-04T11:59:00Z", "werkzeug", "Read src/app.ts"),
    e("2026-12-04T11:58:00Z", "fertig", "Login gebaut", 0.42),
    e("2026-12-04T09:00:00Z", "fertig", "Plan", 0.1),
    e("2026-12-03T20:00:00Z", "fertig", "gestern", 5),
  ];
  assert.deepEqual(activityOf(log, now), { costToday: 0.52, last: { name: "Mila", kind: "fertig", text: "Login gebaut", t: "2026-12-04T11:58:00Z" } });
  assert.deepEqual(activityOf([], now), { costToday: 0, last: null });
});

test("Übersicht: Zustand und Reihenfolge", () => {
  assert.equal(stateOf(["arbeitet"], 1), "frage");
  assert.equal(stateOf(["freigabe", "bereit"], 0), "frage");
  assert.equal(stateOf(["bereit", "denkt"], 0), "arbeitet");
  assert.equal(stateOf(["fehler", "arbeitet"], 0), "problem", "ein Fehler zählt vor der Arbeit");
  assert.equal(stateOf(["fehler"], 2), "frage", "Fragen zuerst");
  assert.equal(stateOf(["fertig"], 0), "fertig");
  assert.equal(stateOf([], 0), "ruhig");
  const cards = [{ id: "a", state: "ruhig" as const }, { id: "b", state: "arbeitet" as const }, { id: "c", state: "frage" as const }, { id: "d", state: "ruhig" as const }];
  assert.deepEqual(sortCards(cards).map((c) => c.id), ["c", "b", "a", "d"]);
  assert.equal(since("2026-12-04T11:55:00Z", now), "vor 5 min");
  assert.equal(since("2026-12-03T10:00:00Z", now), "gestern");
});
