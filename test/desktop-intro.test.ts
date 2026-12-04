import assert from "node:assert/strict";
import { test } from "node:test";
import { PROJECT_MD, introPrompt, projectBrief, shouldOfferIntro, skipIntro } from "../desktop/src/intro.ts";

const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };

test("Projekt kennenlernen: wann fragen, was der Agent bekommt", () => {
  const s = mem();
  const base = { draft: false, isNew: false, hasProjectMd: false, hasMemory: false, root: "/repo" };
  assert.equal(shouldOfferIntro(base, s), true);
  assert.equal(shouldOfferIntro({ ...base, draft: true }, s), false, "Entwürfe nicht");
  assert.equal(shouldOfferIntro({ ...base, isNew: true }, s), false, "neue Projekte starten mit dem Plan");
  assert.equal(shouldOfferIntro({ ...base, hasMemory: true }, s), false);
  skipIntro("/repo", s);
  assert.equal(shouldOfferIntro(base, s), false, "«Nicht jetzt» gilt");
  assert.ok(introPrompt("shop").includes(PROJECT_MD) && introPrompt("shop").includes("Ändere dabei keinen Code"));
  assert.equal(projectBrief("  "), "");
  assert.ok(projectBrief("x".repeat(6000)).includes("gekürzt"));
});
