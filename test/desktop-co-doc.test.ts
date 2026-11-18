import assert from "node:assert/strict";
import { test } from "node:test";
import { CoDoc, colorFor, isCoMsg, type CoMsg } from "../desktop/src/coDoc.ts";

/** Wie das Team: jede Nachricht geht an alle anderen (über JSON, wie auf der Leitung) */
function room() {
  const docs: CoDoc[] = [];
  const queue: CoMsg[] = [];
  const add = (id: string, me: string, name: string) => {
    const d = new CoDoc(id, me, (m) => queue.push(JSON.parse(JSON.stringify(m))), { name, color: colorFor(me) });
    docs.push(d);
    return d;
  };
  const flush = () => { while (queue.length) { const m = queue.shift()!; for (const d of docs) d.receive(m); } };
  return { add, flush, docs, done: () => { for (const d of docs) d.close(); } };
}

test("Gastgeber gibt den Anfang vor, wer dazukommt, holt den Stand", () => {
  const r = room();
  const host = r.add("src/api.ts", "ilian", "Ilian");
  host.seed("export function login() {}\n");
  r.flush();
  const anna = r.add("src/api.ts", "anna", "Anna");
  anna.requestSync();
  r.flush();
  assert.equal(anna.text.toString(), "export function login() {}\n");
  assert.deepEqual(anna.peers().map((p) => p.name), ["Ilian"]);
  assert.deepEqual(host.peers().map((p) => p.name), ["Anna"]);
  r.done();
});

test("Gleichzeitig tippen: beide landen beim gleichen Text, nichts geht verloren", () => {
  const r = room();
  const a = r.add("plan", "a", "A");
  a.seed("Hallo Welt");
  r.flush();
  const b = r.add("plan", "b", "B");
  b.requestSync();
  r.flush();
  // Beide ändern, bevor sie voneinander wissen
  a.text.insert(5, " schöne");
  b.text.insert(10, "!");
  b.text.delete(0, 1);
  r.flush();
  assert.equal(a.text.toString(), b.text.toString());
  assert.equal(a.text.toString(), "allo schöne Welt!");
  r.done();
});

test("Andere Dokumente bleiben unberührt, Schliessen meldet den Cursor ab", () => {
  const r = room();
  const plan = r.add("plan", "a", "A");
  const file = r.add("README.md", "b", "B");
  plan.seed("Plan");
  r.flush();
  assert.equal(file.text.toString(), "");
  const p2 = r.add("plan", "b", "B");
  p2.requestSync();
  r.flush();
  assert.equal(plan.peers().length, 1);
  p2.close();
  r.flush();
  assert.equal(plan.peers().length, 0);
  assert.ok(isCoMsg({ k: "co-up" }) && !isCoMsg({ k: "chat" }));
  r.done();
});
