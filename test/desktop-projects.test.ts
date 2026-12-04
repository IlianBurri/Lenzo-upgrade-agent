import assert from "node:assert/strict";
import { test } from "node:test";
import { addToTeam, loadOpenProjects, loadTeam, moveProject, removeFromTeam, saveDefaultTeam, saveOpenProjects } from "../desktop/src/projects.ts";

const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };

test("Team pro Projekt", () => {
  const s = mem();
  assert.deepEqual(loadTeam("/a", s), []);
  addToTeam("/a", "mila", s);
  addToTeam("/a", "mila", s);
  addToTeam("/b", "finn", s);
  assert.deepEqual(loadTeam("/a", s), ["mila"]);
  assert.deepEqual(loadTeam("/b", s), ["finn"]);
  assert.deepEqual(removeFromTeam("/a", "mila", s), []);
});

test("offene Projekte überleben einen Neustart, auch beim Verschieben", () => {
  const s = mem();
  saveOpenProjects(["/entwurf", "/repo", "/repo"], s);
  addToTeam("/entwurf", "mila", s);
  moveProject("/entwurf", "/home/app", s);
  assert.deepEqual(loadOpenProjects(s), ["/home/app", "/repo"]);
  assert.deepEqual(loadTeam("/home/app", s), ["mila"]);
  assert.deepEqual(loadOpenProjects({ getItem: () => "kaputt" }), []);
});

test("Standard-Team aus der Einrichtung gilt, bis ein Projekt ein eigenes hat", () => {
  const s = mem();
  saveDefaultTeam(["org", "analyst"], s);
  assert.deepEqual(loadTeam("/neu", s), ["org", "analyst"]);
  assert.deepEqual(removeFromTeam("/neu", "org", s), ["analyst"]);
  assert.deepEqual(loadTeam("/neu", s), ["analyst"]);
  assert.deepEqual(loadTeam("/anders", s), ["org", "analyst"]);
});

test("Manager pro Projekt: gewählt, sonst der Buddy", async () => {
  const { loadManager, managerOf, saveManager } = await import("../desktop/src/projects.ts");
  const s = mem();
  const profiles = [{ id: "buddy", personal: true }, { id: "mila" }, { id: "finn" }];
  assert.equal(managerOf("/a", profiles, ["mila"], s), "buddy");
  saveManager("/a", "mila", s);
  assert.equal(loadManager("/a", s), "mila");
  assert.equal(managerOf("/a", profiles, ["mila"], s), "mila");
  assert.equal(managerOf("/a", profiles, [], s), "buddy", "nicht mehr im Team: der Buddy übernimmt");
  assert.equal(managerOf("/a", [{ id: "finn" }], ["mila"], s), null, "Agent gelöscht und kein Buddy");
  saveManager("/a", null, s);
  assert.equal(loadManager("/a", s), null);
  saveManager("/entwurf", "finn", s);
  moveProject("/entwurf", "/repo", s);
  assert.equal(loadManager("/repo", s), "finn");
});
