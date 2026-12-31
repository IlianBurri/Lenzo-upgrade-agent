import test from "node:test";
import assert from "node:assert/strict";
const store = new Map<string, string>();
(globalThis as any).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
const { choices, leftOf, parseCodexLimits } = await import("../desktop/src/agentSwitch.ts");
const { parseChat } = await import("../desktop/src/chatStore.ts");

test("Auswahl: nur was da ist, der jetzige bleibt immer", () => {
  const found = [{ name: "claude", installed: true, version: "" }, { name: "codex", installed: false, version: "" }, { name: "opencode", installed: true, version: "" }];
  assert.deepEqual(choices("claude", found).map((c) => c.id), ["claude", "opencode"]);
  assert.deepEqual(choices("codex", found).map((c) => c.id), ["claude", "codex", "opencode"]);
  assert.deepEqual(choices("ollama", found).map((c) => c.id), ["claude", "opencode", "ollama"]);
});

test("Abo-Rest: ohne echte Quelle keine Zahl, sonst das knappere Fenster", () => {
  assert.equal(leftOf("copilot"), null);
  assert.equal(leftOf("codex"), null);
  assert.equal(parseCodexLimits(null), null);
  assert.equal(parseCodexLimits({ primary: null }), null);
  const now = 1_000_000, w = parseCodexLimits({ primary: { usedPercent: 12, resetsAt: 2_000 }, secondary: { usedPercent: 40, resetsAt: null } })!;
  store.set("lenzo.codexLimits", JSON.stringify({ w, at: now }));
  assert.equal(leftOf("codex", now), 60);
  // Nach dem Zurücksetzen zählt das Fenster nicht mehr
  assert.equal(leftOf("codex", now + 2 * 86_400_000), 100);
});

test("Der gewechselte Agent bleibt im gespeicherten Gespräch", () => {
  const chat = { version: 1, id: "a", items: [], via: "opencode" };
  assert.equal(parseChat(JSON.stringify(chat))?.via, "opencode");
  assert.ok(!("via" in parseChat(JSON.stringify({ ...chat, via: undefined }))!));
});
