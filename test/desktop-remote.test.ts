import assert from "node:assert/strict";
import { test } from "node:test";
import { announceApproval, announceDone, buttonData, onRemote, parseButton, parseCommand, resolveRemote, withdrawApproval, type RemoteEvent } from "../desktop/src/remote.ts";

test("Freigabe vom Handy erreicht genau den wartenden Chat, und nur einmal", () => {
  const seen: RemoteEvent[] = [];
  const off = onRemote((e) => seen.push(e));
  const decided: boolean[] = [];
  announceApproval({ id: "r1", agent: "Mila", project: "shop", title: "Wichtiger Befehl", detail: "git push", critical: true }, (a) => decided.push(a));
  assert.equal(seen[0].type, "approval");
  assert.equal(resolveRemote("r1", true), true);
  assert.equal(resolveRemote("r1", false), false);
  assert.deepEqual(decided, [true]);
  announceApproval({ id: "r2", agent: "Mila", project: "shop", title: "x", detail: "", critical: false }, () => decided.push(false));
  withdrawApproval("r2");
  assert.equal(resolveRemote("r2", true), false);
  announceDone({ agent: "Mila", project: "shop", text: "fertig", ok: true, visible: false });
  assert.equal(seen.at(-1)?.type, "done");
  off();
});

test("Knöpfe und Befehle", () => {
  const id = "0b9c2c1e-8f3a-4d7e-9a61-2f4c5d6e7f80";
  assert.ok(buttonData(true, id).length <= 64);
  assert.deepEqual(parseButton(buttonData(false, id)), { allow: false, id });
  assert.equal(parseButton("irgendwas"), null);
  assert.deepEqual(parseCommand("/status"), { kind: "status" });
  assert.deepEqual(parseCommand("/start"), { kind: "hilfe" });
  assert.deepEqual(parseCommand("/auftrag Bau die Login-Seite"), { kind: "auftrag", text: "Bau die Login-Seite" });
  assert.deepEqual(parseCommand("Mach die Tests grün"), { kind: "auftrag", text: "Mach die Tests grün" });
});
