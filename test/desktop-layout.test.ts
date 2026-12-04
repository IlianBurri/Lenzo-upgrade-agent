import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_LAYOUT, gridOf, moveAct, moveSb, normalize, swapActGroup, swapSbSide, toggleAct, toggleSb } from "../desktop/src/layout.ts";

test("Leisten: gespeichertes Layout wird repariert, neue Knöpfe kommen dazu", () => {
  assert.deepEqual(normalize(null), DEFAULT_LAYOUT);
  const l = normalize({ actTop: ["wissen", "quatsch", "wissen"], sbLeft: ["abo"], actSide: "oben", sbShow: false });
  assert.deepEqual(l.actTop, ["wissen", "uebersicht", "projekte", "posteingang", "team", "agenten", "befehle"], "neue Knöpfe (Übersicht, Posteingang, Team) kommen dazu");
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
  assert.deepEqual(l.actTop, ["uebersicht", "projekte", "posteingang", "wissen", "team", "agenten", "befehle"]);
  assert.deepEqual([1, 2, 3, 4].reduce((x) => moveAct(x, "wissen", -1), l).actTop[0], "wissen", "oben bleibt oben");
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

test("Leisten: Symbol per Ziehen einsetzen, ausgeblendete zählen nicht mit", async () => {
  const { placeAct } = await import("../desktop/src/layout.ts");
  assert.deepEqual(placeAct(DEFAULT_LAYOUT, "befehle", "top", 0).actTop, ["befehle", "uebersicht", "projekte", "posteingang", "team", "wissen", "agenten"]);
  const moved = placeAct(DEFAULT_LAYOUT, "projekte", "bottom", 1);
  assert.deepEqual([moved.actTop, moved.actBottom], [["uebersicht", "posteingang", "team", "wissen", "agenten", "befehle"], ["konto", "projekte", "einstellungen"]]);
  const hidden = { ...DEFAULT_LAYOUT, actHidden: ["uebersicht" as const, "posteingang" as const, "team" as const] };
  assert.deepEqual(placeAct(hidden, "agenten", "top", 1).actTop, ["uebersicht", "projekte", "posteingang", "team", "agenten", "wissen", "befehle"], "vor «Wissen», das sichtbar an Stelle 1 steht");
  assert.deepEqual(placeAct(DEFAULT_LAYOUT, "wissen", "top", 99).actTop, ["uebersicht", "projekte", "posteingang", "team", "agenten", "befehle", "wissen"]);
});
