import assert from "node:assert/strict";
import { test } from "node:test";
import { classify, decide, describe, DEFAULT_PERMS, OWN_PERMS } from "../desktop/src/permissions.ts";
import { permissionView, TOOLS, WISSEN_TOOLS } from "../desktop/src/apiAgent.ts";

test("Wissen: lesen ist frei, Ticket anlegen fragt nach (wie Dateien ändern)", () => {
  const W = "mcp__lenzo-wissen__";
  assert.equal(classify(`${W}wissen_search`, { query: "x" }), "lesen");
  assert.equal(classify(`${W}wissen_tickets`, {}), "lesen");
  assert.equal(classify(`${W}wissen_ticket_create`, { title: "x" }), "dateien");
  assert.equal(decide(DEFAULT_PERMS, `${W}wissen_ticket_create`, { title: "x" }), "ask");
  assert.equal(decide(OWN_PERMS, `${W}wissen_ticket_create`, { title: "x" }), "allow");
  assert.equal(decide({ ...DEFAULT_PERMS, dateien: "aus" }, `${W}wissen_ticket_create`, { title: "x" }), "deny");
  assert.deepEqual(describe(`${W}wissen_ticket_create`, { title: "Logo", project: "Lenzo" }), { title: "Wissen: Ticket anlegen", detail: "«Logo» in Lenzo" });
});

test("API-Agenten bekommen dieselben Wissen-Werkzeuge mit gleichem Namen für die Rechte", () => {
  assert.deepEqual(WISSEN_TOOLS, ["wissen_search", "wissen_read", "wissen_tickets", "wissen_ticket_create"]);
  assert.ok(TOOLS.some((t) => t.name === "wissen_ticket_create"));
  assert.equal(permissionView({ id: "1", name: "wissen_ticket_create", input: { title: "x" } }).tool, "mcp__lenzo-wissen__wissen_ticket_create");
});

test("Obsidian: suchen und lesen frei, schreiben fragt immer, auch mit allen Rechten", () => {
  const O = "mcp__lenzo-obsidian__";
  assert.equal(decide(DEFAULT_PERMS, `${O}obsidian_search`, { query: "x" }), "allow");
  assert.equal(decide(DEFAULT_PERMS, `${O}obsidian_read`, { path: "a.md" }), "allow");
  assert.equal(classify(`${O}obsidian_write`, { path: "a.md", content: "x" }), "kritisch");
  assert.equal(decide(OWN_PERMS, `${O}obsidian_write`, { path: "a.md", content: "x" }), "ask");
  assert.deepEqual(describe(`${O}obsidian_write`, { path: "Startup/Ideen.md", content: "- Kanban", mode: "anhaengen" }), { title: "Obsidian: Notiz ergänzen", detail: "Startup/Ideen.md\n\n- Kanban" });
});
