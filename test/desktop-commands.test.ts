import assert from "node:assert/strict";
import { test } from "node:test";
import { rankCommands, score, type Command } from "../desktop/src/commands.ts";

const cmd = (label: string, group = "X", detail = ""): Command => ({ id: label, label, group, detail, run: () => {} });

test("Palette: ganze Wörter zuerst, verstreute Buchstaben nur nah beieinander", () => {
  const list = [cmd("Von GitHub klonen…"), cmd("Gehe zu: Git"), cmd("Agenten-Chats als Fenster in der Mitte"), cmd("Neues Projekt"), cmd("Website", "Offene Projekte", "/home/ilian/Projekte/Website")];
  assert.deepEqual(rankCommands(list, "git").map((c) => c.id), ["Gehe zu: Git", "Von GitHub klonen…"]);
  assert.deepEqual(rankCommands(list, "nproj").map((c) => c.id), ["Neues Projekt"]);
  assert.deepEqual(rankCommands(list, "home/ilian").map((c) => c.id), ["Website"], "Pfad findet das Projekt");
  assert.equal(rankCommands(list, "").length, list.length);
  assert.ok((score("Gedächtnis", "gedachtnis") ?? 0) > 0, "ohne Umlaute tippen geht");
});
