import assert from "node:assert/strict";
import { test } from "node:test";
import { loadProfiles, saveProfiles, temperatureApplies, validate, type AgentProfile } from "../desktop/src/agentProfiles.ts";

const ok = { name: "Reviewer", provider: "anthropic-api" as const, model: "claude-sonnet-5-5", temperature: 0.2, role: "Prüft Code" };

test("ein Profil braucht Name, bekannten Anbieter, Modell und Temperatur zwischen 0 und 1", () => {
  assert.equal(validate(ok), "");
  assert.match(validate({ ...ok, name: " " }), /Namen/);
  assert.match(validate({ ...ok, provider: "unbekannt" as never }), /Anbieter/);
  assert.match(validate({ ...ok, model: "" }), /Modell/);
  assert.match(validate({ ...ok, temperature: 1.5 }), /Temperatur/);
});

test("Temperatur gilt nur bei API-Anbietern", () => {
  assert.equal(temperatureApplies("anthropic-api"), true);
  assert.equal(temperatureApplies("claude-cli"), false);
});

test("Profile werden gespeichert und wieder gelesen", () => {
  const store = new Map<string, string>();
  const fake = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  const list: AgentProfile[] = [{ id: "a", ...ok }];
  saveProfiles(list, fake);
  assert.deepEqual(loadProfiles(fake), list);
  store.set("lenzo.agents", "kaputt{");
  assert.deepEqual(loadProfiles(fake), []);
});
