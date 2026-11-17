import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_APPEARANCE, STYLES, appearanceVars, loadAppearance, normalize, resolveTheme } from "../desktop/src/appearance.ts";

test("kaputte oder unbekannte Werte fallen auf die Grundeinstellung zurück", () => {
  assert.deepEqual(normalize({ theme: "neon", accent: "grün", fontSize: 99 }), DEFAULT_APPEARANCE);
  assert.deepEqual(normalize({ theme: "hell", accent: "petrol", fontSize: "gross" }), { ...DEFAULT_APPEARANCE, theme: "hell", accent: "petrol", fontSize: "gross" });
  assert.deepEqual(loadAppearance({ getItem: () => "kaputt{" }), DEFAULT_APPEARANCE);
  assert.equal(normalize({ customAccent: "red; x" }).customAccent, DEFAULT_APPEARANCE.customAccent);
});

test("System folgt dem Betriebssystem, Hell und Dunkel sind fest", () => {
  assert.equal(resolveTheme("system", true), "dark");
  assert.equal(resolveTheme("system", false), "light");
  assert.equal(resolveTheme("hell", true), "light");
});

test("Auf hellen Flächen kommt der dunklere Akzent mit weisser Schrift", () => {
  const v = appearanceVars({ ...DEFAULT_APPEARANCE, theme: "hell", accent: "messing", fontSize: "klein" }, "light");
  assert.equal(v["--accent"], "#8a5a14");
  assert.equal(v["--accent-ink"], "#ffffff");
  assert.equal(v["--font-size"], "12px");
});

test("Stile und eigene Farbe ergeben gültige Einstellungen", () => {
  for (const st of STYLES) assert.deepEqual(normalize({ ...DEFAULT_APPEARANCE, ...st.set }), { ...DEFAULT_APPEARANCE, ...st.set }, st.id);
  const own = appearanceVars({ ...DEFAULT_APPEARANCE, accent: "eigene", customAccent: "#ff8040" }, "light");
  assert.equal(own["--accent"], "#8c4623");
  assert.equal(appearanceVars({ ...DEFAULT_APPEARANCE, palette: "nord" }, "dark")["--bg"], "#242933");
});
