import assert from "node:assert/strict";
import { test } from "node:test";
import { Mirror, Outbox, chatLog, type ShareMsg } from "../desktop/src/liveShare.ts";

test("Outbox: neue und geänderte Einträge, offener Text gebremst", () => {
  const o = new Outbox(800);
  assert.deepEqual(o.changes("mila", [{ kind: "user", text: "Bau den Login" }], 0).map((c) => c.index), [0]);
  assert.deepEqual(o.changes("mila", [{ kind: "user", text: "Bau den Login" }], 10), []);
  const streaming = (t: string) => [{ kind: "user", text: "Bau den Login" }, { kind: "assistant", text: t, open: true }];
  assert.equal(o.changes("mila", streaming("Ich"), 1000).length, 1);
  assert.equal(o.changes("mila", streaming("Ich schaue"), 1200).length, 0, "zu früh");
  assert.equal(o.changes("mila", streaming("Ich schaue mir"), 1900).length, 1);
  const done = o.changes("mila", [{ kind: "user", text: "Bau den Login" }, { kind: "assistant", text: "Ich schaue mir das an." }], 1950);
  assert.deepEqual(done.map((c) => [c.index, c.item.open ?? false]), [[1, false]], "fertig: sofort, auch innerhalb der Bremse");
  assert.equal(o.changes("mila", [{ kind: "user", text: "neu" }], 3000)[0].index, 0, "geleerter Chat beginnt von vorne");
});

test("Mirror: Agenten, Chat-Einträge, Verlauf nur für mich, eigene Nachrichten ignoriert", () => {
  const m = new Mirror();
  const msgs: ShareMsg[] = [
    { k: "agents", from: "anna", agents: [{ id: "mila", name: "Mila", status: "arbeitet" }] },
    { k: "chat", from: "anna", agent: "mila", index: 2, item: { kind: "assistant", text: "Fertig." } },
    chatLog("anna", "finn", "mila", [{ kind: "user", text: "für Finn" }]),
    { k: "agents", from: "ich", agents: [] },
  ];
  assert.deepEqual(msgs.map((x) => m.apply(x, "ich")), [true, true, false, false]);
  assert.equal(m.members.get("anna")!.agents[0].status, "arbeitet");
  assert.deepEqual(m.chat("anna", "mila").map((i) => i.text), ["Fertig."]);
  assert.equal(m.apply(chatLog("anna", "ich", "mila", [{ kind: "user", text: "Bau den Login" }, { kind: "assistant", text: "Fertig." }]), "ich"), true);
  assert.deepEqual(m.chat("anna", "mila").map((i) => i.text), ["Bau den Login", "Fertig."]);
  assert.ok(m.forget("anna"));
  assert.deepEqual(m.chat("anna", "mila"), []);
});

test("Lange Texte werden gekürzt", () => {
  const o = new Outbox();
  const [c] = o.changes("x", [{ kind: "tool", text: "x".repeat(50_000) }], 0);
  assert.ok(c.item.text.length < 21_000);
});
