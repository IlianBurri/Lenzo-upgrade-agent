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

test("Auswahl: single ersetzt, mehrere bleiben, landet im Skill, offen nur ohne Wahl und Text", async () => {
  const { STEPS, toggleChoice, stepDone } = await import("../src/cloud/blueprint.js");
  const [who, pay] = STEPS.find((s) => s.id === "problem")!.groups;
  let picked = toggleChoice([], who, "Ich selbst");
  picked = toggleChoice(picked, who, "Vereine");
  picked = toggleChoice(picked, pay, "Vielleicht");
  picked = toggleChoice(picked, pay, "Ja, sicher");
  assert.deepEqual(picked, ["Wer hat es: Ich selbst", "Wer hat es: Vereine", "Würden zahlen: Ja, sicher"]);
  assert.deepEqual(toggleChoice(picked, who, "Vereine"), ["Wer hat es: Ich selbst", "Würden zahlen: Ja, sicher"]);

  const bp = parseBlueprint({ choices: { problem: [...picked, " ", 42, "x".repeat(500)], hack: ["a"] } });
  assert.equal(bp.choices!.problem!.length, 4);
  assert.equal(bp.choices!.problem![3].length, 160);
  assert.ok(stepDone(bp, "problem") && !stepDone(bp, "stack"));
  assert.match(toAgentsMd(bp), /### Problem\n- Wer hat es: Ich selbst\n- Wer hat es: Vereine/);
});
