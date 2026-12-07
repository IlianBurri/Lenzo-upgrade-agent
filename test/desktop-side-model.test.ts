import assert from "node:assert/strict";
import { test } from "node:test";
import { loadFolded, loadSide, markOf, peopleOf, saveFolded, saveSide, topMark } from "../desktop/src/sideModel.ts";

const store = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };

test("Seitenleiste: Leute eines Projekts, jeder einmal, Gelöschte fehlen", () => {
  const profiles = [{ id: "mila" }, { id: "noah", personal: true }, { id: "tom" }, { id: "eva" }];
  assert.deepEqual(peopleOf(profiles, ["tom", "mila", "weg"], ["", "noah", "tom", "eva", "weg2"]), ["", "noah", "mila", "tom", "eva"]);
  assert.deepEqual(peopleOf([], [], [""]), [""]);
});

test("Seitenleiste: ein Wort pro Agent, das Wichtigste zählt fürs Projekt", () => {
  assert.equal(markOf("arbeitet", 1), "frage", "eine offene Frage geht vor");
  assert.equal(markOf("freigabe"), "frage");
  assert.equal(markOf("denkt"), "arbeitet");
  assert.equal(markOf("bereit"), null);
  assert.equal(markOf(undefined), null);
  assert.equal(topMark([null, "fertig", "arbeitet"]), "arbeitet");
  assert.equal(topMark(["fehler", "frage"]), "frage");
  assert.equal(topMark([null]), null);
});

test("Seitenleiste: Zugeklapptes und Seite merken, alte Leisten-Einstellungen stören nicht", () => {
  const s = store();
  assert.deepEqual(loadFolded(s), []);
  saveFolded(["/a", "/a", "/b"], s);
  assert.deepEqual(loadFolded(s), ["/a", "/b"]);
  assert.equal(loadSide(s), "links");
  s.setItem("lenzo.layout", JSON.stringify({ actTop: ["wissen"], actShow: false, sidebarSide: "rechts" }));
  assert.equal(loadSide(s), "rechts");
  saveSide("links", s);
  assert.equal(loadSide(s), "links");
  s.setItem("lenzo.layout", "{kaputt");
  assert.equal(loadSide(s), "links");
});
