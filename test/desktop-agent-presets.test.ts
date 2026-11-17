import assert from "node:assert/strict";
import { test } from "node:test";
import { PRESETS, toProfile } from "../desktop/src/agentPresets.ts";
import { validate } from "../desktop/src/agentProfiles.ts";

test("alle Vorlagen ergeben gültige Profile und haben eindeutige Namen", () => {
  for (const p of PRESETS) assert.equal(validate(toProfile(p)), "", p.id);
  assert.equal(new Set(PRESETS.map((p) => p.id)).size, PRESETS.length);
  assert.equal(new Set(PRESETS.map((p) => p.name)).size, PRESETS.length);
});

test("Planung und Sicherheit bekommen das stärkste Modell, Doku das schnellste", () => {
  const by = (id: string) => PRESETS.find((p) => p.id === id)!;
  assert.equal(by("manager").model, "opus");
  assert.equal(by("security").model, "opus");
  assert.equal(by("docs").model, "haiku");
  assert.ok(by("marketing").temperature > by("testing").temperature);
});

import { avatarColor, avatarIcon } from "../desktop/src/avatar.ts";

test("Profilbilder: Symbol passt zur Rolle, gleicher Name ergibt dieselbe Farbe", () => {
  assert.equal(avatarIcon("Projektmanager"), "manager");
  assert.equal(avatarIcon("Security-Prüfer"), "security");
  assert.equal(avatarIcon("Mein Spezialagent"), "bot");
  assert.equal(avatarColor("Tester"), avatarColor(" tester "));
  for (const p of PRESETS) assert.notEqual(avatarIcon(p.name), "bot", p.name);
});
