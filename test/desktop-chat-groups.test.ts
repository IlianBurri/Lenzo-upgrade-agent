import assert from "node:assert/strict";
import { test } from "node:test";
import { groupItems, workLabel, type GroupItem } from "../desktop/src/chatGroups.ts";

const u = (): GroupItem => ({ kind: "user" });
const a = (open = false): GroupItem => ({ kind: "assistant", open });
const t = (): GroupItem => ({ kind: "tool" });

test("Schritte eines Auftrags werden ein Block, die Antwort bleibt sichtbar", () => {
  const items = [u(), a(), t(), t(), a(), t(), a()];
  assert.deepEqual(groupItems(items, false), [
    { type: "item", index: 0 },
    { type: "work", key: 1, indices: [1, 2, 3, 4, 5], running: false },
    { type: "item", index: 6 },
  ]);
  assert.equal(workLabel(["assistant", "tool", "tool", "assistant", "tool"], false), "3 Schritte · 2 Gedanken");
});

test("Fehler und Karten bleiben sichtbar, laufender Auftrag zeigt nur den Text, der gerade entsteht", () => {
  const items = [u(), t(), { kind: "error" }, t(), { kind: "assistant", hasCard: true }];
  assert.deepEqual(groupItems(items, false).map((s) => s.type === "item" ? s.index : s.indices), [0, [1], 2, [3], 4]);
  const running = [u(), a(), t(), a(true)];
  assert.deepEqual(groupItems(running, true), [
    { type: "item", index: 0 },
    { type: "work", key: 1, indices: [1, 2], running: true },
    { type: "item", index: 3 },
  ], "Schritte laufen, der entstehende Text ist sichtbar");
  assert.deepEqual(groupItems([u(), a(true)], true), [{ type: "item", index: 0 }, { type: "item", index: 1 }], "nur Text: kein leerer Block");
  const justStarted = groupItems([u()], true);
  assert.deepEqual(justStarted.at(-1), { type: "work", key: -1, indices: [], running: true });
  assert.equal(workLabel([], true), "Arbeitet");
});

test("Hinweise wie «Unterbrochen» bleiben sichtbar", () => {
  const seg = groupItems([{ kind: "user" }, { kind: "tool" }, { kind: "note" }], false);
  assert.deepEqual(seg.map((x) => x.type), ["item", "work", "item"]);
});
