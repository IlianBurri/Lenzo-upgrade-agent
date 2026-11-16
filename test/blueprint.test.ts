import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_ANSWER_CHARS, parseBlueprint, slug, toAgentsMd, toSkillMd } from "../src/cloud/blueprint.js";

test("parseBlueprint behält nur bekannte Schritte und Skills", () => {
  const bp = parseBlueprint({ name: "  Termin: Coiffeur  ", answers: { idea: " Buchung ", hack: "x", stack: "   " }, skills: ["sicherheit", "gibts-nicht", "sicherheit"] });
  assert.equal(bp.name, "Termin: Coiffeur");
  assert.deepEqual(bp.answers, { idea: "Buchung" });
  assert.deepEqual(bp.skills, ["sicherheit"]);
  assert.throws(() => parseBlueprint({ answers: { idea: "x".repeat(MAX_ANSWER_CHARS + 1) } }), /zu lang/);
});

test("SKILL.md hat gültigen Kopf und markiert offene Schritte", () => {
  const md = toSkillMd({ name: "Termin: Coiffeur \"Züri\"", answers: { idea: "Online-Buchung", stack: "Next.js + Postgres" }, skills: [] });
  const [, head] = md.split("---\n");
  assert.match(head, /^name: termin-coiffeur-zuri\n/);
  const desc = head.match(/^description: (.*)$/m)![1];
  assert.ok(JSON.parse(desc).includes("Online-Buchung"));
  assert.match(md, /### Stack\nNext\.js \+ Postgres/);
  assert.match(md, /### Hosting\n_Noch offen/);
  assert.match(md, /ARCHITECTURE\.md/);
  assert.ok(!toAgentsMd({ name: "", answers: {}, skills: [] }).startsWith("---"));
  assert.equal(slug("!!!"), "mein-projekt");
});

test("parseSuggestions liest JSON auch mit Text drumherum", async () => {
  const { parseSuggestions } = await import("../src/ai/service.js");
  const out = parseSuggestions('Hier: [{"title":"Next.js","why":"schnell","tradeoff":"Lock-in"},{"why":"ohne Titel"},{"title":"A"},{"title":"B"}] fertig');
  assert.deepEqual(out.map((o) => o.title), ["Next.js", "A", "B"]);
  assert.deepEqual(parseSuggestions("kein json"), []);
});
