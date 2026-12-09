import assert from "node:assert/strict";
import { test } from "node:test";
import { loadOpenChats, packItems, parseChat, recap, resumeId, saveOpenChats, titleOf, turnCost } from "../desktop/src/chatStore.ts";

test("Titel ist der erste Auftrag in einer Zeile", () => {
  assert.equal(titleOf([{ kind: "tool", text: "x" }, { kind: "user", text: "Baue\n  einen Highscore" }]), "Baue einen Highscore");
  assert.equal(titleOf([]), "Neuer Chat");
  assert.ok(titleOf([{ kind: "user", text: "wort ".repeat(40) }]).length <= 71);
});

test("Gespeichert wird nichts Laufendes, und kaputte Dateien schaden nicht", () => {
  const items = packItems([{ kind: "assistant", text: "Hallo", open: true }, { kind: "search", text: "", search: { query: "q", sources: [], searching: true, tools: [] } }]);
  assert.equal(items[0].open, undefined);
  assert.equal(items[1].search?.searching, false);
  assert.equal(packItems(Array.from({ length: 700 }, (_, i) => ({ kind: "user" as const, text: String(i) })))[0].text, "200");
  const c = parseChat(JSON.stringify({ version: 1, id: "c1", agent: "noah", title: "T", at: 5, items: [...items, null, { kind: 3 }], session: { provider: "claude", profile: "noah", id: "s" }, asks: ["Wohin?", 4], knows: { m1: "Nie Tabs.", m2: 4 } }));
  assert.deepEqual(c?.knows, { m1: "Nie Tabs." });
  assert.equal(c?.items.length, 2);
  assert.deepEqual(c?.asks, ["Wohin?"]);
  assert.deepEqual([c?.api, c?.cost, c?.busy], [[], 0, false]);
  for (const bad of ["", "{", "null", '{"version":2,"id":"x","items":[]}', '{"version":1,"id":"x"}']) assert.equal(parseChat(bad), null);
});

test("Fortsetzen nur mit demselben Anbieter und derselben Rolle", () => {
  const s = { provider: "claude", profile: "noah", id: "abc" };
  assert.equal(resumeId(s, "claude", "noah"), "abc");
  assert.equal(resumeId(s, "codex", "noah"), "");
  assert.equal(resumeId(s, "claude", "mila"), "");
  assert.equal(resumeId(null, "claude", "noah"), "");
});

test("Auszug: nur Gespräch, neueste Nachrichten behalten, begrenzt", () => {
  const r = recap([{ kind: "user", text: "Frage" }, { kind: "tool", text: "Bash ls" }, { kind: "assistant", text: "Antwort" }, { kind: "user", text: "Fertig", from: "Mila" }]);
  assert.match(r, /Ich: Frage\n\nDu: Antwort\n\nMila: Fertig$/);
  assert.ok(!r.includes("Bash"));
  const long = recap(Array.from({ length: 60 }, (_, i) => ({ kind: "user" as const, text: `${i} ${"x".repeat(900)}` })));
  assert.ok(long.length < 9000 && long.includes("Ich: 59 ") && !long.includes("Ich: 0 "));
  assert.equal(recap([]), "");
});

test("Offene Chats je Projekt, gelöschte Agenten fallen weg", () => {
  const m = new Map<string, string>(), s = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  saveOpenChats("/p", ["", "noah", "weg"], s);
  assert.deepEqual(loadOpenChats("/p", ["noah", "mila"], s), ["noah"]);
  assert.deepEqual(loadOpenChats("/q", ["noah"], s), []);
});

test("Kosten: aus der Summe des Prozesses wird der Anteil der Antwort", () => {
  assert.equal(turnCost(0.2, 0), 0.2);
  assert.ok(Math.abs(turnCost(0.35, 0.2) - 0.15) < 1e-9);
  assert.equal(turnCost(0.05, 0.2), 0.05);
});
