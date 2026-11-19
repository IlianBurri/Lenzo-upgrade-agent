import { test } from "node:test";
import assert from "node:assert/strict";
import { adopt, merge, pending, snapshot, synced } from "../desktop/src/sync.ts";

function store(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  return {
    get length() { return m.size; },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => { m.set(k, v); },
    removeItem: (k: string) => { m.delete(k); },
  };
}

test("Geräte-Sync: nur geräteunabhängige Einstellungen ohne Geheimnisse", () => {
  assert.equal(synced("lenzo.agents"), true);
  assert.equal(synced("lenzo.model.claude"), true);
  for (const k of ["lenzo.recent", "lenzo.openProjects", "lenzo.sleepless", "lenzo.wallpaperImage", "lenzo.limits", "lenzo.spend", "lenzo.syncAt", "fremd"]) assert.equal(synced(k), false, k);
  assert.deepEqual(snapshot(store({ "lenzo.agents": "[1]", "lenzo.recent": "C:\\\\x", "lenzo.model.codex": "gpt" })), { "lenzo.agents": "[1]", "lenzo.model.codex": "gpt" });
});

test("Geräte-Sync: zusammenführen statt überschreiben", () => {
  const base = { "lenzo.agents": "A", "lenzo.user": "U", "lenzo.model.codex": "gpt" };
  // Hier geändert: Agenten. Dort geändert: Name, dort gelöscht: Modell.
  const merged = merge(base, { ...base, "lenzo.agents": "A2" }, { "lenzo.agents": "A", "lenzo.user": "U2" });
  assert.deepEqual(merged, { "lenzo.agents": "A2", "lenzo.user": "U2" });
  // Hier gelöscht zählt auch
  assert.deepEqual(merge(base, { "lenzo.agents": "A", "lenzo.user": "U" }, base), { "lenzo.agents": "A", "lenzo.user": "U" });
});

test("Geräte-Sync: neues oder langsames Gerät legt nichts ab, bevor es abgeglichen hat", () => {
  const s = store({ "lenzo.appearance": "standard" });
  assert.equal(pending(s), null, "ohne Abgleich nie ablegen");
  adopt(s, { data: { "lenzo.agents": "[team]" }, updatedAt: "2026-11-19T10:00:00Z" });
  assert.equal(s.getItem("lenzo.agents"), "[team]", "Agenten vom Server kommen an");
  assert.equal(s.getItem("lenzo.appearance"), "standard", "lokal neu Angelegtes bleibt");
  assert.deepEqual(pending(s), { "lenzo.appearance": "standard", "lenzo.agents": "[team]" });
  s.setItem("lenzo.recent", "pfad");
  adopt(s, { data: { "lenzo.appearance": "standard", "lenzo.agents": "[team]" }, updatedAt: "2026-11-19T10:01:00Z" });
  assert.equal(pending(s), null, "nichts geändert, nichts abzulegen");
  assert.equal(s.getItem("lenzo.recent"), "pfad", "Gerätedaten bleiben unberührt");
});

test("Geräte-Sync: beim ersten Abgleich gewinnt der Server bei gleichen Schlüsseln", () => {
  const s = store({ "lenzo.agents": "[standard]", "lenzo.appearance": "nur-hier" });
  adopt(s, { data: { "lenzo.agents": "[team von A]" }, updatedAt: "2026-11-19T10:00:00Z" });
  assert.equal(s.getItem("lenzo.agents"), "[team von A]", "Standardwerte überschreiben das Team nicht");
  assert.equal(s.getItem("lenzo.appearance"), "nur-hier");
});

test("Geräte-Sync: leerer Server zählt als Abgleich", () => {
  const s = store({ "lenzo.agents": "[1]" });
  adopt(s, { data: {}, updatedAt: "" });
  assert.equal(s.getItem("lenzo.agents"), "[1]");
  assert.deepEqual(pending(s), { "lenzo.agents": "[1]" });
});
