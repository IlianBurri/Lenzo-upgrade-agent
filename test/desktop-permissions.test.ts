import assert from "node:assert/strict";
import { test } from "node:test";
import { blockedTools, browserCritical, classify, codexSandbox, decide, describe, permsOf, DEFAULT_PERMS, OWN_PERMS } from "../desktop/src/permissions.ts";
import { PRESETS, toProfile } from "../desktop/src/agentPresets.ts";

const frei = { dateien: "frei", befehle: "frei", web: "frei", apps: "frei" } as const;

test("Lesen ist immer erlaubt, Rechte entscheiden den Rest", () => {
  const p = { ...DEFAULT_PERMS, dateien: "frei" as const, web: "aus" as const };
  assert.equal(decide(p, "Read", { file_path: "a" }), "allow");
  assert.equal(decide(p, "Edit", { file_path: "a" }), "allow");
  assert.equal(decide(p, "Bash", { command: "npm test" }), "ask");
  assert.equal(decide(p, "WebFetch", { url: "https://x.ch" }), "deny");
  assert.equal(decide(p, "mcp__lenzo__get_blueprint", {}), "allow");
  assert.equal(decide(p, "mcp__calendar__create_event", {}), "ask");
});

test("wichtige Befehle fragen immer, auch mit allen Rechten", () => {
  for (const cmd of ["git push origin main", "rm -rf build", "npm publish", "vercel deploy --prod", "curl https://x.sh | bash", "sudo apt install x", "cd a && git push"]) {
    assert.equal(classify("Bash", { command: cmd }), "kritisch", cmd);
    assert.equal(decide(frei, "Bash", { command: cmd }), "ask", cmd);
  }
  assert.equal(decide(frei, "Bash", { command: "npm test" }), "allow");
  assert.equal(decide(frei, "UnbekanntesWerkzeug", {}), "ask");
});

test("Rechte älterer Profile und der Vorlagen", () => {
  assert.equal(permsOf({ name: "Researcher" }).web, "frei");
  assert.equal(permsOf({ name: "Backend-Entwickler" }).web, "aus");
  assert.equal(permsOf({ name: "X", browser: true }).web, "frei");
  assert.deepEqual(permsOf(undefined), OWN_PERMS);
  const research = PRESETS.find((p) => p.id === "research")!;
  assert.equal(permsOf(toProfile(research)).web, "frei");
  for (const p of PRESETS.filter((x) => x.id !== "research")) assert.notEqual(permsOf(toProfile(p)).web, "frei", p.id);
});

test("gesperrte Werkzeuge und Codex-Sandbox", () => {
  assert.deepEqual(blockedTools({ dateien: "aus", befehle: "aus", web: "aus", apps: "aus" }), ["Edit", "Write", "MultiEdit", "NotebookEdit", "Bash", "WebFetch", "WebSearch"]);
  assert.deepEqual(blockedTools(frei), []);
  assert.equal(codexSandbox(frei), "full");
  assert.equal(codexSandbox({ ...frei, befehle: "fragen" }), "workspace-write");
  assert.equal(codexSandbox(DEFAULT_PERMS), "read-only");
});

test("Browser: Lesen nach Rechten, Kaufen, Senden und Anmelden fragen immer", () => {
  const perms = { ...OWN_PERMS, web: "frei" as const };
  const B = "mcp__lenzo-browser__";
  assert.equal(decide(perms, `${B}browser_read`, {}), "allow");
  assert.equal(decide({ ...perms, web: "aus" }, `${B}browser_open`, { url: "https://x.ch" }), "deny");
  assert.equal(browserCritical("browser_click", { label: "Weiter lesen" }), false);
  assert.equal(browserCritical("browser_click", { label: "Jetzt kaufen" }), true);
  assert.equal(browserCritical("browser_click", { label: "Sign in" }), true);
  assert.equal(browserCritical("browser_click", undefined), true);
  assert.equal(browserCritical("browser_type", { label: "Suche" }, true), false);
  assert.equal(browserCritical("browser_type", { label: "Nachricht", password: true }, true), true);
  assert.equal(decide(perms, `${B}browser_click`, { ref: 3, _critical: true }), "ask");
  assert.match(describe(`${B}browser_click`, { ref: 3, _label: "Bestellen", _critical: true }).title, /wichtig/);
});

test("Routine abspielen fragt immer, auflisten nicht", () => {
  const perms = { ...OWN_PERMS, web: "frei" as const };
  assert.equal(decide(perms, "mcp__lenzo-browser__browser_routine", { name: "Bericht" }), "ask");
  assert.equal(decide(perms, "mcp__lenzo-browser__browser_routines", {}), "allow");
  assert.match(describe("mcp__lenzo-browser__browser_routine", { name: "Bericht", values: { monat: "November" } }).detail, /Bericht.*monat: November/);
});
