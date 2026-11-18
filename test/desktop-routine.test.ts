import assert from "node:assert/strict";
import { test } from "node:test";
import { describeStep, fieldsOf, makeField, newRoutine, tidy, type Step } from "../desktop/src/routine.ts";

const q = { tag: "input", name: "q", label: "Suche" };
const raw: Step[] = [
  { a: "open", url: "https://portal.example/" },
  { a: "open", url: "https://portal.example/login" },
  { a: "click", target: q },
  { a: "type", target: q, text: "Rech" },
  { a: "type", target: q, text: "Rechnung November", submit: true },
  { a: "open", url: "https://portal.example/suche?q=Rechnung" },
  { a: "open", url: "https://portal.example/suche?q=Rechnung" },
  { a: "type", target: { tag: "input", name: "pw", type: "password" }, text: "", secret: true },
];

test("Aufnahme aufräumen", () => {
  const t = tidy(raw);
  assert.deepEqual(t.map((s) => s.a), ["open", "type", "open", "type"]);
  assert.equal((t[1] as { text: string }).text, "Rechnung November");
  assert.equal((t[1] as { submit?: boolean }).submit, true);
});

test("Felder: Eingabe zum Feld machen, Passwort bleibt geheim", () => {
  let t = tidy(raw);
  t = makeField(t, 1, "Suchbegriff!");
  t = makeField(t, 3, "pw");
  assert.equal((t[1] as { text: string }).text, "{suchbegriff}");
  assert.equal((t[3] as { text: string }).text, "", "geheime Felder werden nie zu Werten");
  assert.deepEqual(fieldsOf(t), ["suchbegriff"]);
  const r = newRoutine(" Rechnung holen ", t);
  assert.equal(r.name, "Rechnung holen");
  assert.deepEqual(r.fields, ["suchbegriff"]);
});

test("Schritte in einem Satz", () => {
  assert.equal(describeStep({ a: "open", url: "https://portal.example/login" }), "Öffnet portal.example/login");
  assert.equal(describeStep({ a: "click", target: { tag: "button", text: "Anmelden" } }), "Klickt «Anmelden»");
  assert.equal(describeStep(raw[7]), "«pw»: gibst du selbst ein");
  assert.equal(describeStep(raw[4]), "Tippt «Rechnung November» in «Suche» und schickt ab");
});
