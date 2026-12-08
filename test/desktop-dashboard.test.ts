import assert from "node:assert/strict";
import { test } from "node:test";
import { activityOf, feedOf, greeting, since, sortCards, stateOf, summaryLine, weekOf } from "../desktop/src/projectOverview.ts";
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

test("Dashboard: sieben Tage, heute zuletzt, ältere Einträge zählen nicht", () => {
  const at = new Date(2026, 11, 7, 12);
  const iso = (d: number, h = 10) => new Date(2026, 11, d, h).toISOString();
  const w = weekOf([[e(iso(7), "fertig", "a", 0.5), e(iso(7), "werkzeug", "x"), e(iso(1), "fertig", "b", 0.25)], [e(iso(7), "fehler", "c", 0.1), e(new Date(2026, 10, 30, 23).toISOString(), "fertig", "alt", 9)]], at);
  assert.deepEqual(w.map((d) => d.day.slice(-2)), ["01", "02", "03", "04", "05", "06", "07"]);
  assert.deepEqual([w[0].done, w[0].cost, w[6].done, w[6].cost], [1, 0.25, 1, 0.6]);
  assert.equal(w[6].short, "Mo");
});

test("Dashboard: Verlauf mischt Projekte nach Zeit und lässt Werkzeuge weg", () => {
  const f = feedOf([{ project: "shop", entries: [e("2026-12-04T11:00:00Z", "werkzeug", "x"), e("2026-12-04T10:00:00Z", "fertig", "a")] }, { project: "app", entries: [e("2026-12-04T10:30:00Z", "frage", "b"), e("2026-12-04T09:00:00Z", "auftrag", "c")] }], 2);
  assert.deepEqual(f.map((x) => [x.project, x.text]), [["app", "b"], ["shop", "a"]]);
});

test("Dashboard: Begrüssung und Satz darunter", () => {
  assert.equal(greeting(new Date(2026, 1, 1, 8)), "Guten Morgen");
  assert.equal(greeting(new Date(2026, 1, 1, 20)), "Guten Abend");
  assert.equal(summaryLine({ asks: 1, open: 2, working: 0 }), "1 Anfrage wartet auf dich, 2 Ergebnisse sind bereit zum Übernehmen");
  assert.equal(summaryLine({ asks: 0, open: 0, working: 0 }), "Nichts offen.");
});
