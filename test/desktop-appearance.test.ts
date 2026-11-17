import assert from "node:assert/strict";
import { test } from "node:test";
import { appearanceVars, loadAppearance, normalize, resolveTheme } from "../desktop/src/appearance.ts";

test("kaputte oder unbekannte Werte fallen auf die Grundeinstellung zurück", () => {
  assert.deepEqual(normalize({ theme: "neon", accent: "grün", fontSize: 99 }), { theme: "dunkel", accent: "messing", fontSize: "normal" });
  assert.deepEqual(normalize({ theme: "hell", accent: "petrol", fontSize: "gross" }), { theme: "hell", accent: "petrol", fontSize: "gross" });
  assert.deepEqual(loadAppearance({ getItem: () => "kaputt{" }), { theme: "dunkel", accent: "messing", fontSize: "normal" });
});

test("System folgt dem Betriebssystem, Hell und Dunkel sind fest", () => {
  assert.equal(resolveTheme("system", true), "dark");
  assert.equal(resolveTheme("system", false), "light");
  assert.equal(resolveTheme("hell", true), "light");
});

test("Auf hellen Flächen kommt der dunklere Akzent mit weisser Schrift", () => {
  const v = appearanceVars({ theme: "hell", accent: "messing", fontSize: "klein" }, "light");
  assert.equal(v["--accent"], "#8a5a14");
  assert.equal(v["--accent-ink"], "#ffffff");
  assert.equal(v["--font-size"], "12px");
});
