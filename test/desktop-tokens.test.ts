import assert from "node:assert/strict";
import { test } from "node:test";
import { addTokens, formatTokens, shortCount, turnTokens } from "../desktop/src/tokens.ts";
import { LIGHT_MODEL, pickModel } from "../desktop/src/route.ts";

test("Token einer Runde aus result.usage von Claude Code", () => {
  const t = turnTokens({ input_tokens: 2, cache_creation_input_tokens: 33084, cache_read_input_tokens: 44625, output_tokens: 77 });
  assert.deepEqual(t, { fresh: 33086, cached: 44625, out: 77 });
  assert.deepEqual(turnTokens(null), { fresh: 0, cached: 0, out: 0 });
  assert.deepEqual(turnTokens({ input_tokens: -5, output_tokens: "x" }), { fresh: 0, cached: 0, out: 0 });
  assert.deepEqual(addTokens(t, t), { fresh: 66172, cached: 89250, out: 154 });
});

test("Token kurz und lesbar", () => {
  assert.equal(shortCount(950), "950");
  assert.equal(shortCount(45_600), "45,6k");
  assert.equal(shortCount(120_000), "120k");
  assert.equal(shortCount(2_000_000), "2 Mio.");
  assert.equal(formatTokens({ fresh: 31_288, cached: 0, out: 4 }), "31,3k neu · 4 raus");
});

test("Einfache kurze Aufträge bekommen das leichte Modell, alles andere den Standard", () => {
  const w = { manager: false, repair: false };
  assert.equal(pickModel({ ...w, text: "Erklär mir, was die Funktion parseMemory macht" }), LIGHT_MODEL);
  assert.equal(pickModel({ ...w, text: "Benenne die Variable x in count um" }), LIGHT_MODEL);
  assert.equal(pickModel({ ...w, text: "Bau eine Anmeldung mit Passwort und Datenbank" }), "");
  assert.equal(pickModel({ ...w, text: "Erklär die Architektur und plane den Umbau" }), "");
  assert.equal(pickModel({ ...w, text: "Mach das schöner" }), "");
  assert.equal(pickModel({ ...w, text: `Erklär das: ${"a".repeat(500)}` }), "");
  assert.equal(pickModel({ manager: true, repair: false, text: "Erklär mir den Code" }), "");
  assert.equal(pickModel({ manager: false, repair: true, text: "Erklär mir den Code" }), "");
});
