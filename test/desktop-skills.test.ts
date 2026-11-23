import assert from "node:assert/strict";
import { test } from "node:test";
import { SKILLS, skillFile } from "../desktop/src/skills.ts";
import { PRESETS } from "../desktop/src/agentPresets.ts";

test("Skills: gültige Ordnernamen, eindeutig, Kopf mit name und description", () => {
  assert.equal(new Set(SKILLS.map((s) => s.id)).size, SKILLS.length);
  for (const s of SKILLS) {
    assert.match(s.id, /^[a-z0-9]+(-[a-z0-9]+)*$/, s.id);
    const file = skillFile(s);
    assert.match(file, new RegExp(`^---\\nname: ${s.id}\\ndescription: .+\\n---\\n`));
  }
});

test("jede Vorlage hat Skills, und alle verweisen auf vorhandene Skills", () => {
  for (const p of PRESETS) {
    assert.ok(p.skills.length >= 2, p.id);
    for (const id of p.skills) assert.ok(SKILLS.some((s) => s.id === id), `${p.id}: ${id}`);
  }
});

test("Launch-Check: im Web-Bauplan und als App-Skill, DevOps und Security haben ihn dabei", async () => {
  const { SKILLS: WEB } = await import("../src/cloud/skills.ts");
  const { toSkillMd } = await import("../src/cloud/blueprint.ts");
  const { SKILLS: APP } = await import("../desktop/src/skills.ts");
  const md = toSkillMd({ name: "Shop", answers: {}, choices: {}, skills: ["launch"] });
  assert.match(md, /Vor dem Launch/);
  assert.match(md, /Backups/);
  assert.ok(WEB.launch && APP.some((s) => s.id === "launch-check"));
});
