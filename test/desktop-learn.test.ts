import { test } from "node:test";
import assert from "node:assert/strict";
import { checkPrompt, filled, hideDraft, isFilled, learnBrief, learnNote, learnOff, learnReminder, loadLevel, parseExercise, parseGrade, pieces, saveLevel } from "../desktop/src/learn.ts";

const block = ["Ein Passwort braucht eine Mindestlänge.", "", "```lenzo-uebung", "titel: Passwort prüfen", "datei: src/login.ts", "aufgabe: Gib true zurück, wenn das Passwort", "mindestens 8 Zeichen hat.", "---", "function check(pw: string) {", "  // Länge prüfen", "  ___1___", "}", "const min = ___2___;", "```"].join("\n");

test("Übung lesen: Angaben, Code und Text ohne Block", () => {
  const { text, exercise: e } = parseExercise(block);
  assert.equal(text, "Ein Passwort braucht eine Mindestlänge.");
  assert.deepEqual([e?.title, e?.file, e?.task], ["Passwort prüfen", "src/login.ts", "Gib true zurück, wenn das Passwort\nmindestens 8 Zeichen hat."]);
  assert.equal(parseExercise("```lenzo-uebung\ntitel: x\n---\na\n```").exercise, null, "ohne Aufgabe keine Karte");
  assert.equal(parseExercise("```lenzo-uebung\naufgabe: Schreib es\n---\n```").exercise?.code, "___1___", "ohne Lücke ein freies Feld");
  assert.ok(parseExercise("```lenzo-uebung\naufgabe: a\n---\nx = `\n\\`\\`\\`\n`; ___1___\n```").exercise?.code.includes("___1___"));
});

test("Lücken: allein auf der Zeile mehrzeilig mit Einzug, sonst in der Zeile", () => {
  const e = parseExercise(block).exercise!;
  assert.deepEqual(pieces(e.code).filter((p) => p.gap), [{ gap: true, n: 0, block: true, indent: "  " }, { gap: true, n: 1, block: false, indent: "" }]);
  const answers = ["if (!pw) return false;\nreturn pw.length >= 8;", "8"];
  assert.equal(filled({ ...e, answers }), "function check(pw: string) {\n  // Länge prüfen\n  if (!pw) return false;\n  return pw.length >= 8;\n}\nconst min = 8;");
  assert.ok(!isFilled(e, ["a", " "]) && isFilled(e, answers));
  assert.equal(filled({ code: "a ___1___ b ___2___", answers: ["1", "2"] }), "a 1 b 2");
  assert.equal(filled({ code: "___1___\n___2___", answers: ["1", "2"] }), "1\n2");
});

test("Urteil: nur ein klares Wort zählt", () => {
  assert.deepEqual(parseGrade("```lenzo-bewertung\nrichtig\n```\nGut!"), { text: "Gut!", right: true });
  assert.equal(parseGrade("```lenzo-bewertung\nfalsch\n```").right, false);
  assert.equal(parseGrade("```lenzo-bewertung\nfast richtig\n```").right, null);
  assert.equal(hideDraft("Erklärung\n\n```lenzo-uebung\ntitel: x"), "Erklärung\n\n*Deine Übung entsteht…*");
});

test("Tipps werden beim zweiten Versuch genauer, die Lösung bleibt geheim", () => {
  const e = { ...parseExercise(block).exercise!, answers: ["return 1", "8"] };
  assert.ok(checkPrompt({ ...e, tries: 1 }).includes("kleinen Tipp") && checkPrompt({ ...e, tries: 2 }).includes("genaueren Tipp"));
  assert.ok(checkPrompt(e).includes("Verrate die Lösung nicht") && checkPrompt(e).includes("  return 1"));
});

test("Der Agent erfährt die Regeln einmal, Wechsel und Ausschalten sofort", () => {
  const m = new Map<string, string>(), s = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
  const note = (want: Parameters<typeof learnNote>[2], known = true) => learnNote("/p", "mila", want, known, s);
  assert.equal(note(null), "");
  assert.equal(note("viel"), learnBrief("viel"));
  assert.equal(note("viel"), learnReminder);
  assert.equal(note("wenig"), learnBrief("wenig"));
  assert.equal(note("wenig", false), learnBrief("wenig"), "neue Sitzung: alles nochmals");
  assert.equal(note(null), learnOff);
  assert.equal(note(null), "");
  saveLevel("/p", "mila", "mittel", s);
  assert.equal(loadLevel("/p", "mila", s), "mittel");
  assert.equal(loadLevel("/p", "tom", s), null);
});
