import assert from "node:assert/strict";
import { test } from "node:test";
import { addMemory, knownOf, memoryBrief, memoryNews, parseLessons, parseMemory, parseRemember, serializeMemory } from "../desktop/src/memory.ts";

test("Merken-Blöcke aus Antworten lesen", () => {
  const r = parseRemember('Erledigt.\n\n```lenzo-merken\n{"text": "Wir nutzen Postgres, nicht MySQL.", "fuer": "projekt"}\n```\n```lenzo-merken\n[{"text": "Ilian mag kurze Antworten", "fuer": "mich"}, {"text": " "}]\n```');
  assert.equal(r.text, "Erledigt.");
  assert.deepEqual(r.notes, [{ text: "Wir nutzen Postgres, nicht MySQL.", scope: "projekt" }, { text: "Ilian mag kurze Antworten", scope: "mich" }]);
  assert.deepEqual(parseRemember("```lenzo-merken\nkaputt\n```").notes, []);
});

test("Gedächtnis speichern, ohne Doppeltes, und lesen", () => {
  let list = addMemory([], "projekt", "Wir nutzen Postgres", "Mila");
  list = addMemory(list, "projekt", "  wir nutzen postgres ", "Finn");
  list = addMemory(list, "mila", "Ich schreibe Tests zuerst", "Mila");
  list = addMemory(list, "projekt", "   ", "du");
  assert.equal(list.length, 2);
  assert.deepEqual(parseMemory(serializeMemory(list)), list);
  assert.deepEqual(parseMemory("kaputt"), []);
});

test("Ein Agent sieht Projekt-Gedächtnis und sein eigenes, nicht das der anderen", () => {
  let list = addMemory([], "projekt", "Deploy auf Vercel", "du");
  list = addMemory(list, "mila", "Mila-Notiz", "Mila");
  list = addMemory(list, "finn", "Finn-Notiz", "Finn");
  const brief = memoryBrief(list, "mila");
  assert.match(brief, /Deploy auf Vercel/);
  assert.match(brief, /Mila-Notiz/);
  assert.doesNotMatch(brief, /Finn-Notiz/);
  assert.match(brief, /```lenzo-merken/);
});

const fixBlock = (o: unknown) => `\`\`\`lenzo-korrektur\n${JSON.stringify(o)}\n\`\`\``;
test("Korrektur: Vorschlag aus der Antwort, ohne Bekanntes und Doppeltes", () => {
  let list = addMemory([], "projekt", "Knöpfe sind blau.", "du");
  list = addMemory(list, "finn", "Kurze Commits.", "du");
  const r = parseLessons(`Geändert.\n\n${fixBlock([{ text: "knöpfe  sind blau.", fuer: "projekt" }, { text: "Kurze Commits.", fuer: "mich" }, { text: "kurze commits." }])}`, list, "mila");
  assert.equal(r.text, "Geändert.");
  // Was nur Finn weiss, ist für Mila neu
  assert.deepEqual(r.lessons, [{ text: "Kurze Commits.", scope: "mich" }]);
  assert.deepEqual(parseLessons("```lenzo-korrektur\nkaputt\n```", [], ""), { text: "", lessons: [] });
  assert.equal(parseLessons(fixBlock(["a", "b", "c", "d"].map((text) => ({ text }))), [], "").lessons.length, 3);
  // «Merken» und Korrektur bleiben getrennt: eine Korrektur wird nie ohne Frage gespeichert
  assert.deepEqual(parseRemember(fixBlock({ text: "x" })).notes, []);
});

test("Korrekturen stehen für sich und werden nicht von anderen Notizen verdrängt", () => {
  let list = addMemory([], "projekt", "Nie Tabs.", "du", new Date(), true);
  for (let i = 0; i < 60; i++) list = addMemory(list, "projekt", `Notiz ${i}`, "Mila");
  assert.deepEqual(parseMemory(serializeMemory(list)), list);
  const brief = memoryBrief(list, "mila");
  assert.match(brief, /früher korrigiert[^\n]*\n- Nie Tabs\./);
  assert.doesNotMatch(brief, /Notiz 3\n/);
});

test("Laufende Sitzung: nur was neu, geändert oder gelöscht ist", () => {
  let list = addMemory([], "projekt", "Alt", "du");
  list = addMemory(list, "projekt", "Falsch", "du");
  const first = memoryNews(list, "mila", null);
  assert.equal(first.text, memoryBrief(list, "mila"));
  assert.equal(memoryNews(list, "mila", first.known).text, "");
  const [a, b] = list;
  let next = addMemory([{ ...a, text: "Anders" }], "projekt", "Neu", "du", new Date(), true);
  next = addMemory(next, "finn", "Nur Finn", "du");
  const news = memoryNews(next, "mila", first.known);
  assert.match(news.text, /gilt ab jetzt:\n- Neu/);
  assert.match(news.text, /Statt «Alt» gilt: Anders/);
  assert.match(news.text, /gilt nicht mehr:\n- Falsch/);
  assert.doesNotMatch(news.text, /Nur Finn/);
  assert.ok(!(b.id in news.known));
  assert.deepEqual(news.known, knownOf(next, "mila"));
  assert.equal(memoryNews(next, "mila", news.known).text, "");
});

test("Nur aus dem Fenster gerutschte Notizen gelten nicht als gelöscht", () => {
  let list = addMemory([], "projekt", "Erste", "Mila");
  const { known } = memoryNews(list, "mila", null);
  for (let i = 0; i < 45; i++) list = addMemory(list, "projekt", `Notiz ${i}`, "Mila");
  const news = memoryNews(list, "mila", known);
  assert.doesNotMatch(news.text, /gelöscht/);
  assert.ok(list[0].id in news.known);
});
