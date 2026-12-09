import assert from "node:assert/strict";
import { test } from "node:test";
import { addSpend, costByAgent, entry, overBudget, parseLog, spentToday } from "../desktop/src/log.ts";

const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };

test("Einträge schreiben und lesen, neueste zuerst", () => {
  const a = entry("mila", "Mila", "erlaubt", "Befehl  ausführen:\n npm test", undefined, new Date("2026-11-17T10:00:00Z"));
  assert.equal(a.text, "Befehl ausführen: npm test");
  const b = entry("mila", "Mila", "fertig", "API gebaut", 0.04213, new Date("2026-11-17T11:00:00Z"));
  assert.equal(b.cost, 0.0421);
  const parsed = parseLog(`${JSON.stringify(a)}\nkaputt\n${JSON.stringify(b)}\n`);
  assert.deepEqual(parsed.map((e) => e.kind), ["fertig", "erlaubt"]);
  assert.equal(entry("", "", "auftrag", "x".repeat(5000)).text.length, 1500);
});

test("Kosten pro Agent und Tag", () => {
  const log = parseLog([
    entry("mila", "Mila", "fertig", "a", 0.1, new Date("2026-11-17T10:00:00Z")),
    entry("mila", "Mila", "fertig", "b", 0.2, new Date("2026-11-17T12:00:00Z")),
    entry("finn", "Finn", "fertig", "c", 0.5, new Date("2026-11-16T12:00:00Z")),
  ].map((e) => JSON.stringify(e)).join("\n"));
  const c = costByAgent(log, "2026-11-17");
  assert.deepEqual(Object.keys(c), ["mila"]);
  assert.ok(Math.abs(c.mila.cost - 0.3) < 1e-9);
});

test("Tagesbudget: zählt pro Tag, ohne Budget nie gesperrt", () => {
  const s = mem();
  const day1 = new Date("2026-11-17T09:00:00Z");
  addSpend("mila", 0.6, s, day1);
  addSpend("mila", 0.5, s, day1);
  assert.ok(Math.abs(spentToday("mila", s, day1) - 1.1) < 1e-9);
  assert.equal(spentToday("mila", s, new Date("2026-11-18T09:00:00Z")), 0);
  assert.equal(overBudget(1.1, 1), true);
  assert.equal(overBudget(1.1, 1, 1), false);
  assert.equal(overBudget(99, undefined), false);
  assert.equal(overBudget(99, 0), false);
});

test("«Heute» nach Ortszeit, nicht nach UTC", async () => {
  const { dayOf, localDay } = await import("../desktop/src/log.ts");
  assert.equal(localDay(new Date(2026, 11, 4, 0, 30)), "2026-12-04", "kurz nach Mitternacht ist schon der neue Tag");
  assert.equal(localDay(new Date(2026, 11, 4, 23, 50)), "2026-12-04");
  const halfPastMidnight = new Date(2026, 11, 4, 0, 30);
  assert.equal(dayOf(halfPastMidnight.toISOString()), "2026-12-04", "gespeicherte UTC-Zeit wird in Ortszeit gelesen");
  assert.equal(dayOf("kaputt"), "kaputt", "ungültige Zeit bleibt, wie sie ist");
});
