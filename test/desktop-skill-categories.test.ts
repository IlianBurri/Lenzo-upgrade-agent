import assert from "node:assert/strict";
import { test } from "node:test";
import { SKILLS, categoryOf } from "../desktop/src/skills.ts";
import { CONNECTOR_LOGOS, CONNECTOR_TILES, ink } from "../desktop/src/connectorLogos.ts";
import { CONNECTORS } from "../desktop/src/connectors.ts";

test("Skills: jeder mitgelieferte hat eine feste Kategorie, importierte werden erraten", () => {
  for (const s of SKILLS) assert.notEqual(categoryOf(s), "weitere", s.id);
  const c = (id: string, title: string, description = "") => categoryOf({ id, title, description });
  assert.equal(c("playwright-tests", "Playwright tests"), "pruefen");
  assert.equal(c("deploy-vercel", "Deploy to Vercel"), "ausliefern");
  assert.equal(c("ui-polish", "UI polish"), "gestalten");
  assert.equal(c("spec-writer", "Specs", "Requirements and plans"), "planen");
  assert.equal(c("kochen", "Rezepte"), "weitere");
  assert.equal(categoryOf({ id: "x", title: "Test", description: "", category: "planen" }), "planen", "gesetzte Kategorie gewinnt");
});

test("Verbindungen: jede hat ein Logo oder eine Kachel", () => {
  for (const c of CONNECTORS) assert.ok(CONNECTOR_LOGOS[c.id] || CONNECTOR_TILES[c.id], c.id);
  assert.equal(ink("#E4F222"), "#111");
  assert.equal(ink("#1E61F0"), "#fff");
});
