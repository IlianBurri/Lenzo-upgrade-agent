// Schutz im Kern: Schlüssel werden geschwärzt, bevor sie in Verlauf, Skills oder zu anderen Agenten gelangen,
// und ein fast voller Kontext wird gemeldet und lässt sich aufräumen. Mit test/fake-claude.mjs, ohne echtes Konto.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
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

test("nach einem Absturz macht die nächste Nachricht in derselben Sitzung weiter", async () => {
  const { hub } = hubFor();
  hub.send("agent", "Hallo zuerst");
  await until(hub, "agent", done);
  hub.send("agent", "absturz bitte");
  const a = await until(hub, "agent", (x) => x.status === "fehler");
  assert.match(all(a), /unerwartet beendet\. Deine nächste Nachricht setzt dort fort/);
  hub.send("agent", "weiter");
  const b = await until(hub, "agent", (x) => /Echo: weiter \[fortgesetzt sess-fake\]/.test(all(x)) && x.status === "fertig");
  assert.equal(b.status, "fertig");
  hub.stopAll();
});

test("ein Agent, der lange schweigt, wird einmal gemeldet", async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "lenzo-stall-"));
  mkdirSync(path.join(dir, "p"), { recursive: true });
  const hub = new Hub({ cwd: path.join(dir, "p"), home: dir, commands: { claude: FAKE }, worktrees: false, stallMs: 300 });
  hub.send("agent", "denk lange nach");
  const a = await until(hub, "agent", (x) => /nichts von sich hören lassen/.test(all(x)), 4000);
  await new Promise((r) => setTimeout(r, 900));
  assert.equal(hub.snapshot().find((x) => x.id === "agent")!.entries.filter((e) => /nichts von sich hören/.test(e.text)).length, 1, "nur einmal melden");
  assert.equal(a.status, "arbeitet");
  hub.stopAll();
});

test("Kostenlimit: gewarnt, dann nimmt der Agent nichts mehr an", async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "lenzo-budget-"));
  const cwd = path.join(dir, "p");
  mkdirSync(path.join(cwd, ".lenzo", "agents"), { recursive: true });
  writeFileSync(path.join(cwd, ".lenzo", "agents", "spar.json"), JSON.stringify({ id: "spar", name: "Spar", budget: 0.05 }));
  const hub = new Hub({ cwd, home: dir, commands: { claude: FAKE }, worktrees: false });
  assert.equal(hub.snapshot().find((x) => x.id === "spar")!.budget, 0.05);
  // Jede Antwort des Fake-Agenten kostet einen Cent
  for (let i = 1; i <= 4; i++) {
    hub.send("spar", `auftrag ${i}`);
    await until(hub, "spar", (x) => x.entries.filter((e) => e.kind === "du").length === i && done(x));
  }
  assert.match(all(hub.snapshot().find((x) => x.id === "spar")!), /Von \$0\.05 Limit sind \$0\.04 verbraucht/, "bei 80 % kam eine Vorwarnung");
  hub.send("spar", "auftrag 5");
  const a = await until(hub, "spar", (x) => /Limit von \$0\.05 für diese Sitzung ist erreicht \(\$0\.05\)\. Spar nimmt keine weiteren/.test(all(x)));
  assert.match(all(a), /Echo: auftrag 5/, "der letzte Auftrag im Limit lief noch");
  hub.send("spar", "auftrag 6");
  const b = await until(hub, "spar", (x) => /nimmt nichts mehr an/.test(all(x)));
  assert.doesNotMatch(all(b), /Echo: auftrag 6/, "der sechste Auftrag darf nicht laufen");
  hub.stopAll();
});

function projectWith(testScript: string) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "lenzo-check-"));
  const cwd = path.join(dir, "p");
  mkdirSync(cwd, { recursive: true });
  writeFileSync(path.join(cwd, "package.json"), JSON.stringify({ name: "x", scripts: { test: testScript } }));
  return { hub: new Hub({ cwd, home: dir, commands: { claude: FAKE }, worktrees: false }), cwd };
}

test("Tests laufen erst nach deinem Ja und das Ergebnis steht im Verlauf", async () => {
  const { hub } = projectWith('node -e "process.exit(0)"');
  assert.equal(hub.verify("agent").ok, true);
  const a = await until(hub, "agent", (x) => x.approvals.length > 0);
  assert.match(a.approvals[0].title, /npm test/);
  assert.match(a.approvals[0].detail, /Startet: node -e/, "die Freigabe zeigt, was wirklich startet");
  assert.equal(a.approvals[0].once, true, "kein «immer erlauben» für Testläufe");
  assert.doesNotMatch(all(a), /Geprüft/, "vor dem Ja läuft nichts");
  hub.approve("agent", a.approvals[0].id, true);
  const b = await until(hub, "agent", (x) => /Geprüft: npm test bestanden/.test(all(x)));
  assert.equal(b.status, "fertig");
  hub.stopAll();
});

test("fehlgeschlagene Tests werden gemeldet, abgelehnte laufen nie", async () => {
  const { hub, cwd } = projectWith('node -e "console.log(\'kaputt: erwartet 1\'); process.exit(3)"');
  hub.verify("agent");
  const a = await until(hub, "agent", (x) => x.approvals.length > 0);
  hub.approve("agent", a.approvals[0].id, true);
  const b = await until(hub, "agent", (x) => /fehlgeschlagen/.test(all(x)));
  assert.match(all(b), /Exit 3/);
  assert.match(all(b), /kaputt: erwartet 1/, "die letzten Zeilen der Ausgabe stehen dabei");
  assert.equal(b.status, "fehler");

  writeFileSync(path.join(cwd, "package.json"), JSON.stringify({ scripts: { test: 'node -e "require(\'fs\').writeFileSync(\'lief.txt\',\'x\')"' } }));
  hub.verify("agent");
  const c = await until(hub, "agent", (x) => x.approvals.length > 0);
  hub.approve("agent", c.approvals[0].id, false);
  await until(hub, "agent", (x) => /Testlauf abgelehnt/.test(all(x)));
  assert.equal(existsSync(path.join(cwd, "lief.txt")), false, "abgelehnt heisst: der Befehl startet nicht");
  hub.stopAll();
});

test("ohne Testbefehl sagt Lenzo das, statt etwas zu starten", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "lenzo-nocheck-"));
  mkdirSync(path.join(dir, "p"), { recursive: true });
  writeFileSync(path.join(dir, "p", "package.json"), JSON.stringify({ scripts: { test: 'echo "Error: no test specified" && exit 1' } }));
  const hub = new Hub({ cwd: path.join(dir, "p"), home: dir, commands: { claude: FAKE }, worktrees: false });
  const r = hub.verify("agent");
  assert.equal(r.ok, false);
  assert.match(r.text, /Kein Testbefehl/);
  hub.stopAll();
});
