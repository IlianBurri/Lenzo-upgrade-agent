import assert from "node:assert/strict";
import { test } from "node:test";
import { finishJob, newJob, parseJobs, serializeJobs, startJob } from "../desktop/src/job-store.ts";

const now = new Date("2026-11-17T09:00:00Z");

test("ein Job braucht Titel und Auftrag", () => {
  assert.throws(() => newJob({ title: " ", prompt: "x", schedule: "einmalig" }, now, "a"), /Titel/);
  assert.throws(() => newJob({ title: "x", prompt: " ", schedule: "einmalig" }, now, "a"), /Agent/);
});

test("ein Job startet offen und wird nach dem Lauf erledigt", () => {
  const job = newJob({ title: "Three updaten", prompt: "Upgrade auf 0.171", schedule: "einmalig" }, now, "a");
  assert.equal(job.status, "offen");
  const running = startJob(job, now);
  assert.equal(running.status, "läuft");
  assert.equal(running.lastRun, now.toISOString());
  assert.equal(finishJob(running).status, "fertig");
});

test("wiederkehrende Jobs gehen nach dem Lauf wieder auf offen", () => {
  const job = newJob({ title: "Tests", prompt: "Tests laufen lassen", schedule: "täglich" }, now, "b");
  assert.equal(finishJob(startJob(job, now)).status, "offen");
});

test("Speichern und Lesen ergeben dieselben Jobs", () => {
  const jobs = [newJob({ title: "Tests", prompt: "Tests laufen lassen", schedule: "wöchentlich" }, now, "c")];
  assert.deepEqual(parseJobs(serializeJobs(jobs)), jobs);
  assert.deepEqual(parseJobs(""), []);
  assert.throws(() => parseJobs('{"jobs": 3}'), /beschädigt/);
});

test("Routinen: fällig zur eingestellten Zeit, verpasste Läufe einmal nachholen", async () => {
  const { isDue, lastDue, nextDue } = await import("../desktop/src/job-store.ts");
  // Ortszeit: Montag, 17. November 2026
  const created = new Date(2026, 10, 17, 7, 0);
  const daily = newJob({ title: "Bericht", prompt: "Fass zusammen", schedule: "täglich", time: "08:00" }, created, "d");
  assert.equal(isDue(daily, new Date(2026, 10, 17, 7, 59)), false);
  assert.equal(isDue(daily, new Date(2026, 10, 17, 8, 1)), true);
  const ran = startJob(daily, new Date(2026, 10, 17, 8, 1));
  assert.equal(isDue(ran, new Date(2026, 10, 17, 20, 0)), false);
  // App war zwei Tage zu: genau ein Lauf wird nachgeholt
  assert.equal(isDue(ran, new Date(2026, 10, 19, 12, 0)), true);
  assert.deepEqual(nextDue(ran, new Date(2026, 10, 17, 9, 0)), new Date(2026, 10, 18, 8, 0));

  // Wöchentlich am Freitag um 17:30, angelegt am Montag: erst am Freitag fällig
  const weekly = newJob({ title: "Wochenbericht", prompt: "x", schedule: "wöchentlich", time: "17:30", weekday: 5 }, created, "w");
  assert.equal(isDue(weekly, new Date(2026, 10, 20, 17, 0)), false);
  assert.equal(isDue(weekly, new Date(2026, 10, 20, 17, 31)), true);
  assert.deepEqual(lastDue(weekly, new Date(2026, 10, 24, 9, 0)), new Date(2026, 10, 20, 17, 30));
  assert.equal(isDue({ ...weekly, paused: true }, new Date(2026, 10, 20, 18, 0)), false);
  assert.throws(() => newJob({ title: "x", prompt: "y", schedule: "täglich", time: "25:00" }), /HH:MM/);
});
