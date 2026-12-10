// Schutz im Kern: Schlüssel werden geschwärzt, bevor sie in Verlauf, Skills oder zu anderen Agenten gelangen,
// und ein fast voller Kontext wird gemeldet und lässt sich aufräumen. Mit test/fake-claude.mjs, ohne echtes Konto.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { describe } from "../../desktop/src/permissions";
import { entry } from "../../desktop/src/log";
import { Hub, type AgentView } from "../src/core/hub";

const FAKE = path.join(path.dirname(fileURLToPath(import.meta.url)), "fake-claude.mjs");

function hubFor() {
  const dir = mkdtempSync(path.join(os.tmpdir(), "lenzo-safe-"));
  const cwd = path.join(dir, "projekt");
  const home = path.join(dir, "home");
  mkdirSync(cwd, { recursive: true });
  mkdirSync(home, { recursive: true });
  return { hub: new Hub({ cwd, home, commands: { claude: FAKE }, worktrees: false }), cwd, home };
}

function until(hub: Hub, id: string, ok: (a: AgentView) => boolean, ms = 5000): Promise<AgentView> {
  return new Promise((resolve, reject) => {
    const check = () => {
      const a = hub.snapshot().find((x) => x.id === id)!;
      if (ok(a)) { hub.off("change", check); clearTimeout(t); resolve(a); }
    };
    const t = setTimeout(() => { hub.off("change", check); reject(new Error(`Zeit abgelaufen: ${JSON.stringify(hub.snapshot().find((x) => x.id === id))}`)); }, ms);
    hub.on("change", check);
    check();
  });
}

const all = (a: AgentView) => a.entries.map((e) => e.text).join("\n");
const done = (a: AgentView) => a.status === "fertig";

test("ein Schlüssel, der in Stücken ankommt, steht nie im Verlauf", async () => {
  const { hub } = hubFor();
  hub.send("agent", "verrate das geheim");
  const a = await until(hub, "agent", (x) => x.status === "wartet");
  assert.doesNotMatch(all(a), /Zx9Qw3Er5/, "der Schlüssel blieb im Verlauf");
  assert.doesNotMatch(all(a), /sk-ant/);
  assert.match(all(a), /\[verborgen: Anthropic-Schlüssel\]/);
  assert.match(all(a), /Lenzo hat in dieser Antwort verborgen: Anthropic-Schlüssel/);
  hub.stopAll();
});

test("ein vorgeschlagener Skill landet ohne Passwort auf der Platte", async () => {
  const { hub } = hubFor();
  hub.send("agent", "verrate das geheim");
  const a = await until(hub, "agent", (x) => x.status === "wartet" && x.approvals.length > 0);
  assert.doesNotMatch(JSON.stringify(a.approvals), /hunter2/);
  hub.approve("agent", a.approvals[0].id, true);
  const saved = (await until(hub, "agent", (x) => /Skill gespeichert/.test(all(x)))).entries.find((e) => /Skill gespeichert/.test(e.text))!.text;
  const file = saved.replace(/^.*Skill gespeichert: /, "").trim();
  const body = readFileSync(file, "utf8");
  assert.doesNotMatch(body, /hunter2/);
  assert.match(body, /DB_PASSWORD=\[verborgen: Passwort oder Schlüssel\]/);
  assert.match(body, /npm run deploy/, "der Rest des Skills bleibt");
  hub.stopAll();
});

test("Freigaben und Protokoll zeigen keine Schlüssel, die Eingabe an das Werkzeug bleibt unverändert", () => {
  const key = ["sk", "ant", "api03"].join("-") + "-Zx9Qw3Er5Ty7Ui1Op2As4Df6Gh8Jk0Lm";
  const input = { command: `curl -H "x-api-key: ${key}" https://api.example.com` };
  const d = describe("Bash", input);
  assert.doesNotMatch(d.detail, /Zx9Qw3/);
  assert.match(d.detail, /curl -H/);
  assert.match(input.command, /Zx9Qw3/, "describe darf die Eingabe nicht verändern");
  assert.doesNotMatch(entry("a", "Agent", "werkzeug", `Bash ${input.command}`).text, /Zx9Qw3/);
});

test("ein fast voller Kontext wird einmal gemeldet", async () => {
  const { hub } = hubFor();
  hub.send("agent", "Hallo");
  assert.equal((await until(hub, "agent", done)).context, null, "ohne Angaben vom Anbieter keine Anzeige");
  hub.send("agent", "bitte voll");
  const a = await until(hub, "agent", (x) => /% voll/.test(all(x)));
  assert.equal(a.context, 85);
  assert.match(all(a), /zu 85 % voll/);
  hub.send("agent", "nochmal voll");
  const b = await until(hub, "agent", (x) => x.entries.filter((e) => e.kind === "du").length === 3 && done(x));
  assert.equal(b.entries.filter((e) => /% voll/.test(e.text)).length, 1, "die Warnung kommt nur einmal");
  hub.stopAll();
});

test("Kontext aufräumen: Zusammenfassung, frische Sitzung, Zusammenfassung geht mit", async () => {
  const { hub } = hubFor();
  hub.send("agent", "bitte voll");
  await until(hub, "agent", (x) => x.context !== null && done(x));
  const r = hub.compact("agent");
  assert.equal(r.ok, true);
  const a = await until(hub, "agent", (x) => /Kontext aufgeräumt/.test(all(x)));
  assert.equal(a.context, null, "danach ist der Füllstand zurückgesetzt");
  hub.send("agent", "weiter geht es");
  const b = await until(hub, "agent", (x) => /Echo: Stand aus der bisherigen Sitzung/.test(all(x)));
  assert.ok(b.entries.some((e) => e.kind === "du" && e.text === "weiter geht es"), "im Verlauf steht, was du geschrieben hast");
  hub.stopAll();
});

test("aufräumen geht nicht, solange der Agent arbeitet oder nichts da ist", async () => {
  const { hub } = hubFor();
  assert.equal(hub.compact("agent").ok, false);
  hub.send("agent", "denk nach");
  await until(hub, "agent", (x) => x.status === "arbeitet");
  assert.match(hub.compact("agent").text, /arbeitet noch/);
  hub.stopAll();
});
