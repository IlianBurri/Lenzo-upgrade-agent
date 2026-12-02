// Tests für den Kern: mehrere Sitzungen, die drei Stufen bei Freigaben, Aufträge vom Buddy ans Team,
// Gedächtnis und Buddies aus Dateien. Alles mit test/fake-claude.mjs, ohne echtes Konto.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { Hub, type AgentView } from "../src/core/hub";
import { loadBuddies } from "../src/core/buddies";
import { memoryPrompt } from "../src/core/memory";

const FAKE = path.join(path.dirname(fileURLToPath(import.meta.url)), "fake-claude.mjs");

function setup() {
  const dir = mkdtempSync(path.join(os.tmpdir(), "lenzo-hub-"));
  const cwd = path.join(dir, "projekt");
  const home = path.join(dir, "home");
  mkdirSync(cwd, { recursive: true });
  mkdirSync(home, { recursive: true });
  return { cwd, home };
}

const hubFor = (cwd: string, home: string) => new Hub({ cwd, home, commands: { claude: FAKE } });

/** Wartet, bis die Bedingung für den Agenten gilt */
function until(hub: Hub, id: string, ok: (a: AgentView) => boolean, ms = 5000): Promise<AgentView> {
  return new Promise((resolve, reject) => {
    const check = () => {
      const a = hub.snapshot().find((x) => x.id === id)!;
      if (ok(a)) { hub.off("change", check); clearTimeout(t); resolve(a); }
    };
    const t = setTimeout(() => { hub.off("change", check); reject(new Error(`Zeit abgelaufen für ${id}: ${JSON.stringify(hub.snapshot().find((x) => x.id === id))}`)); }, ms);
    hub.on("change", check);
    check();
  });
}

const text = (a: AgentView) => a.entries.map((e) => e.text).join("\n");

test("Startteam ohne Dateien, Projekt-Buddies gehen vor eigenen", () => {
  const { cwd, home } = setup();
  assert.deepEqual(loadBuddies(cwd, home).map((b) => b.name), ["Buddy", "Rita", "Tom"]);
  mkdirSync(path.join(cwd, ".lenzo", "agents"), { recursive: true });
  mkdirSync(path.join(home, "agents"), { recursive: true });
  writeFileSync(path.join(cwd, ".lenzo", "agents", "mila.json"), JSON.stringify({ id: "mila", name: "Mila", provider: "codex", perms: { dateien: "frei" } }));
  writeFileSync(path.join(home, "agents", "mila.json"), JSON.stringify({ id: "mila", name: "Andere Mila" }));
  writeFileSync(path.join(home, "agents", "kaputt.json"), "{");
  const list = loadBuddies(cwd, home);
  assert.deepEqual(list.map((b) => `${b.name}/${b.scope}`), ["Mila/project"]);
  assert.equal(list[0].provider, "codex");
  assert.equal(list[0].perms.dateien, "frei");
  assert.equal(list[0].perms.befehle, "fragen");
});

test("Gedächtnis aus beiden Dateien", () => {
  const { cwd, home } = setup();
  assert.equal(memoryPrompt(cwd, home), "");
  writeFileSync(path.join(home, "memory.md"), "Ich mag kurze Antworten.");
  mkdirSync(path.join(cwd, ".lenzo"), { recursive: true });
  writeFileSync(path.join(cwd, ".lenzo", "memory.md"), "Tests mit npm test.");
  const m = memoryPrompt(cwd, home);
  assert.match(m, /kurze Antworten/);
  assert.match(m, /npm test/);
});

test("Zwei Agenten arbeiten gleichzeitig, jeder mit eigenem Verlauf und Kosten", async () => {
  const { cwd, home } = setup();
  const hub = hubFor(cwd, home);
  hub.send("reviewer", "Hallo Rita");
  hub.send("tester", "Hallo Tom");
  const rita = await until(hub, "reviewer", (a) => a.status === "fertig");
  const tom = await until(hub, "tester", (a) => a.status === "fertig");
  assert.match(text(rita), /Echo: Hallo Rita/);
  assert.match(text(tom), /Echo: Hallo Tom/);
  assert.doesNotMatch(text(rita), /Tom/);
  assert.equal(rita.cost, 0.01);
  hub.stopAll();
});

test("Wichtiger Befehl wartet auf Freigabe und lässt sich ablehnen", async () => {
  const { cwd, home } = setup();
  const hub = hubFor(cwd, home);
  hub.send("tester", "bitte push");
  const waiting = await until(hub, "tester", (a) => a.status === "wartet");
  assert.equal(waiting.approvals.length, 1);
  assert.equal(waiting.approvals[0].title, "Wichtiger Befehl");
  assert.equal(waiting.approvals[0].critical, true);
  hub.approve("tester", waiting.approvals[0].id, false);
  const done = await until(hub, "tester", (a) => a.status === "fertig");
  assert.match(text(done), /Abgelehnt: Wichtiger Befehl git push origin main/);
  assert.match(text(done), /Push abgelehnt/);
  hub.stopAll();
});

test("Rechte des Buddys: Rita darf keine Dateien ändern, Tom muss fragen", async () => {
  const { cwd, home } = setup();
  const hub = hubFor(cwd, home);
  hub.send("reviewer", "schreib was");
  const rita = await until(hub, "reviewer", (a) => a.status === "fertig");
  assert.match(text(rita), /Gesperrt: Datei ändern/);
  assert.match(text(rita), /Nicht geändert/);
  hub.send("tester", "schreib was");
  const tom = await until(hub, "tester", (a) => a.status === "wartet");
  hub.approve("tester", tom.approvals[0].id, true, true);
  await until(hub, "tester", (a) => a.status === "fertig");
  // «Immer» gilt jetzt für Edit in dieser Sitzung: keine zweite Frage
  hub.send("tester", "schreib nochmal");
  const again = await until(hub, "tester", (a) => a.status === "fertig" && /Datei geändert[\s\S]*Datei geändert/.test(text(a)));
  assert.equal(again.approvals.length, 0);
  hub.stopAll();
});

test("Buddy verteilt einen Auftrag an Tom, das Ergebnis kommt zurück", async () => {
  const { cwd, home } = setup();
  const hub = hubFor(cwd, home);
  hub.send("buddy", "verteile das bitte");
  const tom = await until(hub, "tester", (a) => a.status === "fertig");
  assert.match(text(tom), /Auftrag von Buddy: Teste den Checkout/);
  const buddy = await until(hub, "buddy", (a) => a.status === "fertig" && /Ergebnis von Tom/.test(text(a)));
  assert.match(text(buddy), /An Tom: Teste den Checkout/);
  assert.doesNotMatch(text(buddy), /lenzo-auftrag/);
  hub.stopAll();
});

test("Nachricht während der Arbeit wartet, Anhalten beendet die Sitzung", async () => {
  const { cwd, home } = setup();
  const hub = hubFor(cwd, home);
  hub.send("tester", "denk lange");
  await until(hub, "tester", (a) => a.status === "arbeitet" && /denke/.test(text(a)));
  hub.send("tester", "noch was");
  assert.match(text(hub.snapshot().find((a) => a.id === "tester")!), /Wartet, bis Tom fertig ist/);
  hub.stop("tester");
  const tom = hub.snapshot().find((a) => a.id === "tester")!;
  assert.equal(tom.status, "bereit");
  assert.match(text(tom), /Angehalten/);
});
