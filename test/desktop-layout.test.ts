import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_LAYOUT, gridOf, moveAct, moveSb, normalize, swapActGroup, swapSbSide, toggleAct, toggleSb } from "../desktop/src/layout.ts";

test("Leisten: gespeichertes Layout wird repariert, neue Knöpfe kommen dazu", () => {
  assert.deepEqual(normalize(null), DEFAULT_LAYOUT);
  const l = normalize({ actTop: ["wissen", "quatsch", "wissen"], sbLeft: ["abo"], actSide: "oben", sbShow: false });
  assert.deepEqual(l.actTop, ["wissen", "projekte", "agenten", "befehle"]);
  assert.deepEqual(l.actBottom, ["konto", "einstellungen"]);
  assert.deepEqual(l.sbLeft, ["abo", "branch", "freigaben", "agenten", "team"]);
  assert.ok(!l.sbRight.includes("abo"));
  assert.equal(l.actSide, "links");
  assert.equal(l.sbShow, false);
});

test("Leisten: ausblenden, verschieben, Seite wechseln", () => {
  let l = toggleAct(DEFAULT_LAYOUT, "agenten");
  assert.deepEqual(l.actHidden, ["agenten"]);
  assert.deepEqual(toggleAct(l, "agenten").actHidden, []);
  l = moveAct(DEFAULT_LAYOUT, "wissen", -1);
  assert.deepEqual(l.actTop, ["wissen", "projekte", "agenten", "befehle"]);
  assert.deepEqual(moveAct(l, "wissen", -1).actTop, l.actTop, "oben bleibt oben");
  l = swapActGroup(DEFAULT_LAYOUT, "befehle");
  assert.deepEqual(l.actBottom, ["befehle", "konto", "einstellungen"]);
  l = swapSbSide(DEFAULT_LAYOUT, "branch");
  assert.deepEqual([l.sbLeft[0], l.sbRight[0]], ["freigaben", "branch"]);
  assert.deepEqual(moveSb(DEFAULT_LAYOUT, "theme", -1).sbRight, ["abo", "update", "theme", "befehle"]);
  assert.deepEqual(toggleSb(DEFAULT_LAYOUT, "abo").sbHidden, ["abo"]);
});

test("Leisten: Raster für Seiten und ausgeblendete Leisten", () => {
  assert.deepEqual(gridOf(DEFAULT_LAYOUT, true), { areas: `"act side main" "status status status"`, columns: "auto var(--sidebar-w, 240px) minmax(0, 1fr)", rows: "minmax(0, 1fr) auto" });
  assert.equal(gridOf({ ...DEFAULT_LAYOUT, sidebarSide: "rechts" }, true).areas, `"act main side" "status status status"`);
  assert.equal(gridOf({ ...DEFAULT_LAYOUT, actSide: "rechts", sidebarSide: "rechts" }, true).areas, `"main side act" "status status status"`);
  assert.deepEqual(gridOf({ ...DEFAULT_LAYOUT, actShow: false, sbShow: false }, false), { areas: `"main"`, columns: "minmax(0, 1fr)", rows: "minmax(0, 1fr)" });
});
