import { test } from "node:test";
import assert from "node:assert/strict";
import { applyRemote, snapshot, synced } from "../desktop/src/sync.ts";

function store(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  return {
    get length() { return m.size; },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => { m.set(k, v); },
    map: m,
  };
}

test("Geräte-Sync: nur geräteunabhängige Einstellungen ohne Geheimnisse", () => {
  assert.equal(synced("lenzo.agents"), true);
  assert.equal(synced("lenzo.model.claude"), true);
  for (const k of ["lenzo.recent", "lenzo.openProjects", "lenzo.sleepless", "lenzo.wallpaperImage", "lenzo.limits", "lenzo.spend", "lenzo.syncAt", "fremd"]) assert.equal(synced(k), false, k);
  const s = store({ "lenzo.agents": "[1]", "lenzo.recent": "C:\\\\x", "lenzo.model.codex": "gpt" });
  assert.deepEqual(snapshot(s), { "lenzo.agents": "[1]", "lenzo.model.codex": "gpt" });
});

test("Geräte-Sync: neuerer Stand vom Server wird übernommen, älterer nicht", () => {
  const s = store({ "lenzo.appearance": "alt", "lenzo.recent": "bleibt" });
  assert.equal(applyRemote(s, { data: { "lenzo.appearance": "neu", "lenzo.recent": "fremd" }, updatedAt: "2026-11-19T10:00:00Z" }), true);
  assert.equal(s.getItem("lenzo.appearance"), "neu");
  assert.equal(s.getItem("lenzo.recent"), "bleibt", "Gerätedaten vom Server werden ignoriert");
  assert.equal(applyRemote(s, { data: { "lenzo.appearance": "älter" }, updatedAt: "2026-11-19T09:00:00Z" }), false);
  assert.equal(s.getItem("lenzo.appearance"), "neu");
  assert.equal(applyRemote(s, { data: {}, updatedAt: "" }), false, "leerer Server");
});
