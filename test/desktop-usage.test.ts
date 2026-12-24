import assert from "node:assert/strict";
import { test } from "node:test";
import { TEAM, USAGES, areas, loadUsage, saveUsage } from "../desktop/src/usage.ts";
import { PRESETS } from "../desktop/src/agentPresets.ts";

test("Bereiche: sechs sichtbar (mit Businessplan und Board), der Rest unter Mehr, nichts fehlt doppelt", () => {
  for (const u of USAGES) {
    const { main, more } = areas(u.id);
    assert.equal(main.length, 6);
    assert.ok(main.includes("board") && main.includes("business"));
    assert.equal(new Set([...main, ...more]).size, 12);
    assert.ok(main.includes("chat"));
  }
  assert.ok(areas("schreiben").more.includes("code"));
  assert.ok(areas("code").main.includes("code"));
});

test("Vorgeschlagenes Team gibt es als Vorlagen", () => {
  for (const ids of Object.values(TEAM)) for (const id of ids) assert.ok(PRESETS.some((p) => p.id === id), id);
});

test("Nutzungsart speichern und lesen, Unbekanntes wird Programmieren", () => {
  const m = new Map<string, string>();
  const st = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  assert.equal(loadUsage(st), "code");
  saveUsage("business", st);
  assert.equal(loadUsage(st), "business");
  m.set("lenzo.usage", "quatsch");
  assert.equal(loadUsage(st), "code");
});
