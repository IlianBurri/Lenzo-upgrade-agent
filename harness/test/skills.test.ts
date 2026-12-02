// Tests für Skills wie bei Hermes: SKILL.md lesen, Vorschläge eines Agenten erst nach Freigabe speichern,
// /skill vor einer Nachricht gibt dem Agenten die Anleitung mit. Mit test/fake-claude.mjs, ohne echtes Konto.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { Hub, type AgentView } from "../src/core/hub";
import { leadingSkills, loadSkills, parseSkill, parseSkillProposals, skillsPrompt } from "../src/core/skills";

const FAKE = path.join(path.dirname(fileURLToPath(import.meta.url)), "fake-claude.mjs");

function setup() {
  const dir = mkdtempSync(path.join(os.tmpdir(), "lenzo-skills-"));
  const cwd = path.join(dir, "projekt");
  const home = path.join(dir, "home");
  mkdirSync(cwd, { recursive: true });
  mkdirSync(home, { recursive: true });
  return { cwd, home };
}

function writeSkill(dir: string, name: string, description: string, body = "Schritt 1") {
  mkdirSync(path.join(dir, name), { recursive: true });
  writeFileSync(path.join(dir, name, "SKILL.md"), `---\nname: ${name}\ndescription: ${description}\n---\n\n${body}\n`);
}

function until(hub: Hub, id: string, ok: (a: AgentView) => boolean, ms = 5000): Promise<AgentView> {
  return new Promise((resolve, reject) => {
    const check = () => {
      const a = hub.snapshot().find((x) => x.id === id)!;
      if (ok(a)) { hub.off("change", check); clearTimeout(t); resolve(a); }
    };
    const t = setTimeout(() => { hub.off("change", check); reject(new Error(`Zeit abgelaufen für ${id}`)); }, ms);
    hub.on("change", check);
    check();
  });
}
const text = (a: AgentView) => a.entries.map((e) => e.text).join("\n");

test("SKILL.md lesen: Frontmatter Pflicht, Projekt vor eigenen", () => {
  assert.equal(parseSkill("kein frontmatter"), null);
  assert.equal(parseSkill("---\nname: Gross Geschrieben\ndescription: x\n---\n"), null);
  assert.deepEqual(parseSkill("---\nname: deploy\ndescription: \"Vor dem Deploy\"\n---\n\nInhalt"), { name: "deploy", description: "Vor dem Deploy", body: "Inhalt" });
  const { cwd, home } = setup();
  writeSkill(path.join(home, "skills"), "deploy", "Meine Fassung");
  writeSkill(path.join(home, "skills"), "notizen", "Notizen schreiben");
  writeSkill(path.join(cwd, ".lenzo", "skills"), "deploy", "Fassung des Teams");
  const list = loadSkills(cwd, home);
  assert.deepEqual(list.map((s) => `${s.name}/${s.scope}/${s.description}`), ["deploy/projekt/Fassung des Teams", "notizen/ich/Notizen schreiben"]);
  assert.match(skillsPrompt(list), /- deploy: Fassung des Teams \(/);
  assert.match(skillsPrompt(list), /lenzo-skill/);
});

test("Vorschläge lesen: nur gültige, Text ohne Block", () => {
  const r = parseSkillProposals('Fertig.\n\n```lenzo-skill\n{"name": "Ungültig Name", "description": "x", "inhalt": "y"}\n```\n```lenzo-skill\n{"name": "tests-zuerst", "description": "Tests vor dem Code", "inhalt": "Erst Test", "ort": "projekt"}\n```');
  assert.equal(r.text, "Fertig.");
  assert.deepEqual(r.proposals, [{ name: "tests-zuerst", description: "Tests vor dem Code", body: "Erst Test", scope: "projekt" }]);
});

test("/skill am Anfang: höchstens fünf, Unbekanntes beendet die Liste", () => {
  const skills = ["a", "b"].map((name) => ({ name, description: "", file: "", scope: "ich" as const }));
  assert.deepEqual(leadingSkills("/a /b mach es", skills).used.map((s) => s.name), ["a", "b"]);
  assert.equal(leadingSkills("/a /x mach es", skills).rest, "/x mach es");
  assert.equal(leadingSkills("mach /a", skills).used.length, 0);
});

test("Agent schlägt einen Skill vor, gespeichert wird erst nach Freigabe", async () => {
  const { cwd, home } = setup();
  const hub = new Hub({ cwd, home, commands: { claude: FAKE } });
  hub.send("tester", "lerne daraus");
  const tom = await until(hub, "tester", (a) => a.status === "wartet");
  assert.equal(tom.approvals[0].title, "Neuen Skill «release-check» speichern");
  assert.doesNotMatch(text(tom), /lenzo-skill/);
  const file = path.join(home, "skills", "release-check", "SKILL.md");
  assert.equal(existsSync(file), false);
  // Eine Nachricht, solange die Freigabe offen ist, wartet
  hub.send("tester", "Danke");
  hub.approve("tester", tom.approvals[0].id, true);
  assert.match(readFileSync(file, "utf8"), /name: release-check\ndescription: Vor einem Release/);
  const after = await until(hub, "tester", (a) => a.status === "fertig" && /Echo: Danke/.test(text(a)));
  assert.match(text(after), /Skill gespeichert/);
  hub.stopAll();
});

test("Abgelehnter Vorschlag wird nicht gespeichert", async () => {
  const { cwd, home } = setup();
  const hub = new Hub({ cwd, home, commands: { claude: FAKE } });
  hub.send("tester", "lerne daraus");
  const tom = await until(hub, "tester", (a) => a.status === "wartet");
  hub.approve("tester", tom.approvals[0].id, false);
  assert.equal(existsSync(path.join(home, "skills", "release-check")), false);
  assert.equal(hub.snapshot().find((a) => a.id === "tester")!.status, "fertig");
  hub.stopAll();
});

test("/skill gibt dem Agenten die Anleitung mit, der Verlauf zeigt deine Nachricht", async () => {
  const { cwd, home } = setup();
  writeSkill(path.join(home, "skills"), "release-check", "Vor dem Release prüfen", "1. npm test");
  const hub = new Hub({ cwd, home, commands: { claude: FAKE } });
  hub.send("tester", "/release-check für 1.2");
  const tom = await until(hub, "tester", (a) => a.status === "fertig");
  assert.equal(tom.entries.find((e) => e.kind === "du")?.text, "/release-check für 1.2");
  assert.match(text(tom), /Echo: Nutze dafür den Skill «release-check»/);
  hub.stopAll();
});
