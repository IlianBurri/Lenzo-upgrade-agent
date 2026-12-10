// Roboterköpfe: gleicher Name, gleicher Kopf; verschiedene Namen sehen verschieden aus; Zustand aus der Seitenleiste.
import assert from "node:assert/strict";
import { test } from "node:test";
import { moodOf, robotOf } from "../desktop/src/avatar.ts";

test("gleicher Name ergibt immer denselben Kopf, Gross-/Kleinschreibung egal", () => {
  assert.deepEqual(robotOf("Mila|"), robotOf("mila|"));
  assert.deepEqual(robotOf("Tom|bot"), robotOf("Tom|bot"));
});

test("die Köpfe eines Teams unterscheiden sich", () => {
  const team = ["Mila", "Noah", "Tom", "Rita", "Buddy", "Lea", "Max", "Ava"].map((n) => JSON.stringify({ ...robotOf(`${n}|`), delay: 0 }));
  assert.ok(new Set(team).size >= 6, `zu viele gleiche Köpfe: ${team.length - new Set(team).size}`);
});

test("alle Bauteile liegen im gültigen Bereich", () => {
  for (const n of ["a", "Bob", "Ζεύς", "🤖", "x".repeat(200)]) {
    const r = robotOf(n);
    assert.ok(r.shape <= 2 && r.eyes <= 3 && r.mouth <= 2 && r.top <= 2 && r.delay >= 0 && r.delay < 4);
  }
});

test("Zustand: braucht dich nickt, arbeitet schaut herum, sonst ruhig", () => {
  assert.equal(moodOf("frage"), "wartet");
  assert.equal(moodOf("arbeitet"), "arbeitet");
  assert.equal(moodOf("fertig"), "ruhig");
  assert.equal(moodOf(null), "ruhig");
});
