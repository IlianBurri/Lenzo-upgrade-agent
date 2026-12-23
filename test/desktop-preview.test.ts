import assert from "node:assert/strict";
import { test } from "node:test";
import { findStart, tryText, type RunStatus } from "../desktop/src/preview.ts";
import { alteredSince, loadRule, saveRule, type Clue } from "../desktop/src/proof.ts";

const pkg = (scripts: Record<string, string>): Clue => ({ name: "package.json", hash: "1", text: JSON.stringify({ scripts }) });
const lock = (name: string): Clue => ({ name, hash: "1", text: null });
const run = (r: Partial<RunStatus>): RunStatus => ({ tree: "a", state: "laeuft", url: "http://localhost:5173/", output: "", missing: [], code: null, seconds: 1, ...r });

test("Start-Befehl: dev vor start, passend zum Paketmanager, sonst keiner", () => {
  assert.equal(findStart([pkg({ start: "node s.js", dev: "vite" })])?.command, "npm run dev");
  assert.equal(findStart([pkg({ start: "node s.js" }), lock("pnpm-lock.yaml")])?.command, "pnpm run start");
  assert.equal(findStart([pkg({ test: "x", build: "vite build" })]), null);
  assert.equal(findStart([]), null);
  assert.equal(findStart([pkg({ dev: "vite" })], " npm run web ")?.command, "npm run web");
});

test("Erlaubnis zum Starten: eigene pro Projekt, und ungültig, sobald ein Skript anders ist", () => {
  const m = new Map<string, string>(), s = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  const ck = findStart([pkg({ dev: "vite" })])!;
  saveRule("/p", { own: "", allowed: "tests" }, s);
  assert.equal(loadRule("/p", s, "start").allowed, "", "Tests erlaubt heisst nicht Server erlaubt");
  saveRule("/p", { own: "", allowed: ck.key }, s, "start");
  assert.equal(loadRule("/p", s).allowed, "tests");
  const other = findStart([pkg({ dev: "vite", predev: "node boese.js" })])!;
  assert.notEqual(other.key, loadRule("/p", s, "start").allowed);
  assert.equal(alteredSince(ck.key, other), true);
});

test("Zeile auf der Karte: jeder Zustand sagt, was los ist", () => {
  const free = { state: "bereit" } as const;
  assert.equal(tryText(free, null, "a", "Tom").look, "ruhig");
  assert.deepEqual(tryText(free, run({}), "a", "Tom"), { look: "gut", title: "App läuft", note: "http://localhost:5173/" });
  assert.equal(tryText(free, run({}), "b", "Tom").title, "App läuft mit einem älteren Stand");
  assert.equal(tryText(free, run({ state: "startet", url: null }), "a", "Tom").note, "");
  assert.match(tryText(free, run({ state: "startet", url: null, seconds: 30 }), "a", "Tom").note, /keine Adresse/);
  assert.match(tryText(free, run({ state: "beendet", url: null, missing: [".env"] }), "a", "Tom").note, /fehlt \.env\./);
  assert.equal(tryText({ state: "fehler", text: "kaputt" }, null, "a", "Tom").note, "kaputt");
});
