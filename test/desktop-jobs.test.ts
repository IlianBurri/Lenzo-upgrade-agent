import assert from "node:assert/strict";
import { test } from "node:test";
import { finishJob, newJob, parseJobs, serializeJobs, startJob } from "../desktop/src/jobs.ts";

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
