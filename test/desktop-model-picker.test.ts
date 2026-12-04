import assert from "node:assert/strict";
import { test } from "node:test";
import { pickerEntries } from "../desktop/src/ModelPicker.tsx";

test("Modellauswahl: Standard, Vorschläge, Suche und eigener Name", () => {
  const all = pickerEntries("claude", "", "");
  assert.deepEqual(all.map((e) => e.id), ["", "sonnet", "opus", "haiku"]);
  assert.equal(all[2].depth, 5);
  assert.deepEqual(pickerEntries("claude", "", "hai").filter((e) => !e.custom).map((e) => e.id), ["haiku"], "Suche filtert");
  const typed = pickerEntries("claude", "", "claude-sonnet-4");
  assert.equal(typed.at(-1)?.custom, true, "unbekannter Name kann direkt verwendet werden");
  assert.equal(typed.at(-1)?.id, "claude-sonnet-4");
  assert.equal(pickerEntries("claude", "", "Opus").filter((e) => e.custom).length, 0, "bekannter Name: kein «verwenden»");
  assert.ok(pickerEntries("claude", "mein-modell", "").some((e) => e.id === "mein-modell"), "gewählter eigener Wert steht in der Liste");
  assert.ok(!pickerEntries("ollama", "", "").some((e) => e.id === ""), "API ohne Standard: kein Standard-Eintrag");
});
