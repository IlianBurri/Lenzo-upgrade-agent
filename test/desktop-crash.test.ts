import assert from "node:assert/strict";
import { test } from "node:test";
import { crashedAgain, places, report, safeMessage, systemOf } from "../desktop/src/crash.ts";

const err = (name: string, message: string) => Object.assign(new Error(message), { name });

test("Fehlertexte: nur bekannte Sätze der Engine, nie Inhalte", () => {
  const same = (name: string, m: string) => assert.equal(safeMessage(err(name, m)), `${name}: ${m}`);
  same("TypeError", "Cannot read properties of undefined (reading 'length')");
  same("TypeError", "undefined is not an object (evaluating 'item.text.split')");
  same("ReferenceError", "qq is not defined");
  same("RangeError", "Maximum call stack size exceeded");
  assert.equal(safeMessage(err("Error", "Minified React error #185; visit https://react.dev/errors/185")), "Error: Minified React error #185");
  const only = (e: unknown, want: string) => assert.equal(safeMessage(e), want);
  only(err("SyntaxError", 'Unexpected token h, "hallo Mama" is not valid JSON'), "SyntaxError");
  only(err("Error", "Datei /home/lea/geheim.txt fehlt"), "Error");
  only(err("TypeError", "Invalid URL: https://x.ch/?token=abc123"), "TypeError");
  only("mein Passwort", "Unbekannter Fehler");
  only(err("TypeError", "geheim123 is not a function"), "TypeError: … is not a function");
  only(err("TypeError", "Cannot read properties of undefined (reading 'lea.muster@x.ch')"), "TypeError: Cannot read properties of undefined");
  // Echte Fehler dieser Engine: der Wert steht ohne Anführungszeichen darin
  const real = (f: () => unknown) => { try { f(); } catch (e) { return safeMessage(e); } return ""; };
  for (const text of ["Lea ist krank", "Lea's Mutter ist krank"]) assert.equal(real(() => "a" in (text as unknown as object)), "TypeError");
});

test("Stellen im Programm ohne Pfade, für WebKit und Chromium", () => {
  assert.deepEqual(places("\nCopyCard@tauri://localhost/assets/index-a1.js:12:345\ndiv\nChat@tauri://localhost/assets/index-a1.js:9:1", "f@tauri://localhost/assets/index-a1.js:12:345"), ["CopyCard, Chat", "index-a1.js:12:345"]);
  assert.deepEqual(places("\n    at CopyCard (http://localhost:1420/src/CopyCard.tsx?t=17:30:5)\n    at div\n    at Chat (x)", "TypeError: x\n    at CopyCard (http://localhost:1420/src/CopyCard.tsx?t=17:30:5)"), ["CopyCard, Chat", "CopyCard.tsx:30:5"]);
});

test("Die Angaben nennen Version, System und Bereich", () => {
  assert.equal(systemOf("Mozilla/5.0 (Windows NT 10.0; Win64; x64)"), "Windows");
  assert.match(report("0.3.1", "X11; Linux x86_64", "Chat", err("ReferenceError", "x is not defined"), "\nChat@a.js:1:2"), /^Lenzo 0\.3\.1, Linux\nChat\nReferenceError: x is not defined\nChat/);
});

test("Zweimal in einer Minute gilt als «gleich wieder», jeder Bereich für sich", () => {
  assert.equal(crashedAgain("Chat:Max", 1_000), false);
  assert.equal(crashedAgain("Chat:Rita", 2_000), false);
  assert.equal(crashedAgain("Chat:Max", 30_000), true);
  assert.equal(crashedAgain("Chat:Max", 200_000), false);
});
