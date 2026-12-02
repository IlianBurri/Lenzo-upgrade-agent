// Tests für eigene Worktrees: Buddies arbeiten auf lenzo/<id> ausserhalb deines Checkouts, der Agent ohne Rolle in
// deinem Checkout. Übernehmen merged in deinen Branch, aber nur mit sauberem Checkout und ohne Konflikt.
// Aufräumen nur, wenn nichts verloren geht. Mit test/fake-claude.mjs und einem frischen Git-Repo.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { Hub, type AgentView } from "../src/core/hub";
import { worktreeDir } from "../src/core/worktree";

const FAKE = path.join(path.dirname(fileURLToPath(import.meta.url)), "fake-claude.mjs");
const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();

function repo() {
  const dir = mkdtempSync(path.join(os.tmpdir(), "lenzo-wt-"));
  const cwd = path.join(dir, "shop");
  const home = path.join(dir, "home");
  mkdirSync(cwd, { recursive: true });
  mkdirSync(home, { recursive: true });
  git(cwd, "init", "-q", "-b", "main");
  git(cwd, "config", "user.name", "Test");
  git(cwd, "config", "user.email", "test@localhost");
  writeFileSync(path.join(cwd, "README.md"), "Shop\n");
  git(cwd, "add", "-A");
  git(cwd, "commit", "-q", "-m", "Start");
  return { cwd, home };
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

/** Tom schreibt src/a.ts in seinem Ordner (Freigabe für das Edit kommt von hier) */
async function tomWrites(hub: Hub) {
  hub.send("tester", "schreib was");
  const t = await until(hub, "tester", (a) => a.status === "wartet");
  hub.approve("tester", t.approvals[0].id, true);
  return until(hub, "tester", (a) => a.status === "fertig");
}

test("Buddy arbeitet in eigenem Worktree, dein Checkout bleibt unberührt", async () => {
  const { cwd, home } = repo();
  const hub = new Hub({ cwd, home, commands: { claude: FAKE } });
  const tom = await tomWrites(hub);
  const dir = worktreeDir(cwd, home, "tester");
  assert.equal(tom.branch, "lenzo/tester");
  assert.match(readFileSync(path.join(dir, "src", "a.ts"), "utf8"), new RegExp(dir.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.equal(existsSync(path.join(cwd, "src", "a.ts")), false);
  assert.match(hub.diff("tester"), /1 offene Datei/);
  hub.stopAll();
});

test("Agent ohne Rolle arbeitet in deinem Checkout", async () => {
  const { cwd, home } = repo();
  const hub = new Hub({ cwd, home, commands: { claude: FAKE } });
  hub.send("agent", "Hallo");
  const a = await until(hub, "agent", (x) => x.status === "fertig");
  assert.equal(a.branch, "");
  hub.stopAll();
});

test("Übernehmen merged in deinen Branch, danach lässt sich aufräumen", async () => {
  const { cwd, home } = repo();
  const hub = new Hub({ cwd, home, commands: { claude: FAKE } });
  await tomWrites(hub);
  // Noch nicht übernommen: Aufräumen verweigert
  assert.equal(hub.cleanup("tester").ok, false);
  const r = hub.takeOver("tester");
  assert.equal(r.ok, true, r.text);
  assert.match(r.text, /1 Commit von Tom in main übernommen/);
  assert.equal(existsSync(path.join(cwd, "src", "a.ts")), true);
  assert.match(git(cwd, "log", "-1", "--format=%s"), /Arbeit von Tom übernommen \(lenzo\/tester\)/);
  const c = hub.cleanup("tester");
  assert.equal(c.ok, true, c.text);
  assert.equal(existsSync(worktreeDir(cwd, home, "tester")), false);
  assert.equal(git(cwd, "branch", "--list", "lenzo/tester"), "");
  hub.stopAll();
});

test("Übernehmen wartet, solange dein Checkout offene Änderungen hat", async () => {
  const { cwd, home } = repo();
  const hub = new Hub({ cwd, home, commands: { claude: FAKE } });
  await tomWrites(hub);
  writeFileSync(path.join(cwd, "README.md"), "Shop, geändert\n");
  const r = hub.takeOver("tester");
  assert.equal(r.ok, false);
  assert.match(r.text, /offene Änderungen/);
  assert.equal(existsSync(path.join(cwd, "src", "a.ts")), false);
  hub.stopAll();
});

test("Bei einem Konflikt bricht Übernehmen ab und dein Stand bleibt", async () => {
  const { cwd, home } = repo();
  const hub = new Hub({ cwd, home, commands: { claude: FAKE } });
  await tomWrites(hub);
  // Du schreibst dieselbe Datei anders und committest
  mkdirSync(path.join(cwd, "src"), { recursive: true });
  writeFileSync(path.join(cwd, "src", "a.ts"), "export const von = \"dir\";\n");
  git(cwd, "add", "-A");
  git(cwd, "commit", "-q", "-m", "Eigene Version");
  const head = git(cwd, "rev-parse", "HEAD");
  const r = hub.takeOver("tester");
  assert.equal(r.ok, false);
  assert.match(r.text, /Konflikt/);
  assert.equal(git(cwd, "rev-parse", "HEAD"), head);
  assert.equal(git(cwd, "status", "--porcelain"), "");
  hub.stopAll();
});

test("Ohne Git arbeiten alle im Ordner, Worktree-Befehle sagen das", async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "lenzo-nogit-"));
  const hub = new Hub({ cwd: dir, home: path.join(dir, ".home"), commands: { claude: FAKE } });
  assert.equal(hub.root, null);
  hub.send("tester", "Hallo");
  const t = await until(hub, "tester", (a) => a.status === "fertig");
  assert.equal(t.branch, "");
  assert.match(hub.diff("tester"), /Kein Git-Repo/);
  hub.stopAll();
});
