import assert from "node:assert/strict";
import { test } from "node:test";
import { PRESETS } from "../desktop/src/agentPresets.ts";
import { ISLAND_GAP, PLACES, WELL, errandsBetween, goalOf, islandAt, placeOf, route, seeded, type WorldPerson } from "../desktop/src/world/model.ts";

const person = (id: string, o: Partial<WorldPerson> = {}): WorldPerson => ({ id, name: id, color: "#888888", manager: false, open: true, status: "bereit", ...o });

test("Berufe: Vorlagen landen am passenden Ort, der Manager in der Leitung", () => {
  const at = (id: string) => { const p = PRESETS.find((x) => x.id === id)!; return placeOf({ id, name: p.name, role: p.role, manager: false }); };
  assert.deepEqual(["manager", "backend", "devops", "frontend", "testing", "security", "reviewer", "research", "docs"].map(at),
    ["leitung", "backend", "backend", "design", "tests", "tests", "tests", "recherche", "recherche"]);
  assert.equal(placeOf({ id: "x", name: "Mila", title: "Backend-Entwicklerin", manager: false }), "backend");
  assert.equal(placeOf({ id: "x", name: "Mila", title: "Backend-Entwicklerin", manager: true }), "leitung");
  assert.equal(placeOf({ id: "", name: "Allgemein", manager: false }), "werkstatt");
  assert.equal(placeOf({ id: "y", name: "Kim", manager: false }), "werkstatt");
});

test("Ziel: eine offene Frage geht vor, sonst zählt der Zustand des Chats", () => {
  assert.equal(goalOf({ status: "bereit" }, 1), "frage");
  assert.equal(goalOf({ status: "freigabe" }, 0), "frage");
  assert.equal(goalOf({ status: "schreibt" }, 0), "arbeit");
  assert.equal(goalOf({ status: "bereit" }, 0), "frei");
});

test("Besuche: Auftrag bringen, Ergebnis abliefern, nichts beim ersten Stand", () => {
  const a = [person("noah"), person("pm")], b = [person("noah"), person("pm", { workingFor: "noah" })];
  assert.deepEqual(errandsBetween(undefined, b), []);
  assert.deepEqual(errandsBetween(a, b), [{ who: "noah", to: "pm", kind: "auftrag" }]);
  assert.deepEqual(errandsBetween(b, b), []);
  assert.deepEqual(errandsBetween(b, a), [{ who: "pm", to: "noah", kind: "ergebnis" }]);
  // Chat geschlossen oder Auftrag aus dem Bauplan: kein Besuch
  assert.deepEqual(errandsBetween(b, [person("noah"), person("pm", { open: false })]), []);
  assert.deepEqual(errandsBetween(a, [person("noah"), person("pm", { workingFor: "plan:1" })]), []);
  // Auftrag vom allgemeinen Chat (ID "")
  assert.deepEqual(errandsBetween([person(""), person("pm")], [person(""), person("pm", { workingFor: "" })]), [{ who: "", to: "pm", kind: "auftrag" }]);
});

test("Inseln überlappen sich nicht", () => {
  const pts = Array.from({ length: 40 }, (_, i) => islandAt(i));
  for (let i = 0; i < pts.length; i++) for (let j = 0; j < i; j++)
    assert.ok(Math.hypot(pts[i].x - pts[j].x, pts[i].z - pts[j].z) > ISLAND_GAP * 0.99, `${i} und ${j}`);
});

test("Wege führen um den Brunnen herum", () => {
  const clear = (a: { x: number; z: number }, b: { x: number; z: number }) => {
    let from = a;
    for (const to of route(a, b)) {
      for (let t = 0; t <= 1; t += 0.02) assert.ok(Math.hypot(from.x + (to.x - from.x) * t, from.z + (to.z - from.z) * t) > WELL * 0.95);
      from = to;
    }
    assert.deepEqual(from, b);
  };
  clear({ x: -4, z: 0 }, { x: 4, z: 0 });
  clear({ x: -4, z: 0.5 }, { x: 4, z: -0.2 });
  assert.equal(route({ x: -4, z: 3 }, { x: 4, z: 3 }).length, 1);
});

test("Gleiches Projekt, gleicher Zufall", () => {
  const a = seeded("/a"), b = seeded("/a"), c = seeded("/b");
  const x = [a(), a(), a()];
  assert.deepEqual(x, [b(), b(), b()]);
  assert.notDeepEqual(x, [c(), c(), c()]);
  assert.ok(x.every((v) => v >= 0 && v < 1));
});

test("Looks: gleiche Orte, gültiger Arbeitsplatz, gespeicherte Wahl", async () => {
  const { LOOKS, loadLook, saveLook } = await import("../desktop/src/world/looks.ts");
  assert.deepEqual(LOOKS.map((l) => l.id), ["dorf", "buero", "weltraum"]);
  for (const l of LOOKS) for (const p of PLACES) assert.ok(l.places[p] && l.motion[p] && l.fx[p], `${l.id}: ${p}`);
  const store = new Map<string, string>(), s = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  assert.equal(loadLook(s).id, "dorf");
  saveLook(LOOKS[2], s);
  assert.equal(loadLook(s).id, "weltraum");
});
