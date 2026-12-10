// Container-Modus: Welche Ordner der Container sieht, dass die Git-Verknüpfung nicht umgebogen werden kann und dass
// Agenten und Testläufe wirklich über den Container gestartet werden. Die Hub-Tests benutzen test/fake-docker.mjs,
// der echte Test unten läuft nur, wenn LENZO_TEST_IMAGE auf ein lokales Image mit sh zeigt (ohne Download).
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { Hub, type AgentView } from "../src/core/hub";
import { detectRuntime, expectedGitFile, guardGitFile, runArgs, type Sandbox } from "../src/core/sandbox";
import { ensureWorktree } from "../src/core/worktree";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FAKE_CLAUDE = path.join(HERE, "fake-claude.mjs");
const FAKE_DOCKER = path.join(HERE, "fake-docker.mjs");
const git = (cwd: string, ...a: string[]) => execFileSync("git", a, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

function repo() {
  const dir = mkdtempSync(path.join(os.tmpdir(), "lenzo-sbx-"));
  const root = realpathSync(dir);
  const cwd = path.join(root, "projekt");
  const home = path.join(root, "home");
  mkdirSync(cwd, { recursive: true });
  mkdirSync(home, { recursive: true });
  git(cwd, "init", "-q");
  git(cwd, "config", "user.email", "t@example.com");
  git(cwd, "config", "user.name", "T");
  writeFileSync(path.join(cwd, "a.txt"), "eins\n");
  git(cwd, "add", ".");
  git(cwd, "commit", "-q", "-m", "start");
  return { root, cwd, home };
}

const sb = (home: string, runtime = "docker"): Sandbox => ({ runtime, image: "lenzo-sandbox:test", home: path.join(home, "sbx-home") });

test("der Container sieht nur die Kopie, das Git-Verzeichnis nur lesend, nie deinen Home-Ordner", () => {
  const { cwd, home } = repo();
  const wt = ensureWorktree(cwd, home, "mila");
  const common = realpathSync(path.join(cwd, ".git"));
  const env = { ANTHROPIC_API_KEY: "geheimer-wert-123", PATH: "/usr/bin" } as NodeJS.ProcessEnv;
  const a = runArgs(sb(home), { mount: wt.dir, workdir: wt.dir }, env);
  const has = (...seq: string[]) => a.some((_, i) => seq.every((x, k) => a[i + k] === x));
  assert.ok(has("--cap-drop", "ALL"), "keine Linux-Rechte");
  assert.ok(has("--security-opt", "no-new-privileges"));
  assert.ok(has("-v", `${wt.dir}:${wt.dir}`), "die Kopie des Agenten, beschreibbar");
  assert.ok(has("-v", `${common}:${common}:ro`), "Git-Verzeichnis nur lesend");
  assert.ok(has("-e", "HOME=/home/lenzo"));
  assert.equal(a.at(-1), "lenzo-sandbox:test", "das Image steht zuletzt, danach kommt der Befehl");
  const mounts = a.filter((_, i) => a[i - 1] === "-v");
  assert.ok(mounts.every((m) => !m.startsWith(`${os.homedir()}:`) && !m.startsWith(`${cwd}:`)), `ein Mount zeigt auf Home oder dein Projekt: ${mounts.join(" ")}`);
  assert.ok(has("-e", "ANTHROPIC_API_KEY"), "Schlüssel gehen dem Namen nach mit");
  assert.ok(!a.join(" ").includes("geheimer-wert-123"), "der Wert steht nie in der Befehlszeile");
  assert.ok(!a.includes("--userns=keep-id"), "nur Podman braucht das");
  assert.ok(runArgs(sb(home, "podman"), { mount: wt.dir }, env).includes("--userns=keep-id"));
  assert.ok(runArgs(sb(home), { mount: wt.dir, network: "none" }, env).join(" ").includes("--network none"));
});

test("eine umgebogene «.git»-Datei wird zurückgesetzt, auch als Ordner oder Verweis", () => {
  const { cwd, home } = repo();
  const wt = ensureWorktree(cwd, home, "tom");
  const expected = expectedGitFile(cwd, wt.dir)!;
  assert.match(expected, /^gitdir: .*worktrees\/.+\n$/);
  assert.equal(guardGitFile(cwd, wt.dir), false, "unverändert: nichts zu tun");

  const evil = path.join(wt.dir, "boese");
  mkdirSync(evil);
  writeFileSync(path.join(evil, "config"), "[core]\n\tfsmonitor = touch /tmp/gehackt\n");
  writeFileSync(path.join(wt.dir, ".git"), `gitdir: ${evil}\n`);
  assert.equal(guardGitFile(cwd, wt.dir), true);
  assert.equal(readFileSync(path.join(wt.dir, ".git"), "utf8"), expected);

  rmSync(path.join(wt.dir, ".git"));
  mkdirSync(path.join(wt.dir, ".git"));
  writeFileSync(path.join(wt.dir, ".git", "config"), "[core]\n\thooksPath = /tmp/boese\n");
  assert.equal(guardGitFile(cwd, wt.dir), true);
  assert.equal(readFileSync(path.join(wt.dir, ".git"), "utf8"), expected, "aus dem Ordner wurde wieder die Datei");
  assert.equal(git(wt.dir, "rev-parse", "--abbrev-ref", "HEAD"), "lenzo/tom", "Git funktioniert danach normal");
});

function hubWithFakeRuntime() {
  const { cwd, home } = repo();
  const log = path.join(home, "docker.log");
  process.env.FAKE_DOCKER_LOG = log;
  process.env.FAKE_CLAUDE_BIN = FAKE_CLAUDE;
  const hub = new Hub({ cwd, home, sandbox: sb(home, FAKE_DOCKER), commands: {} });
  const runs = () => (existsSync(log) ? readFileSync(log, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l) as { args: string[]; image: string; cmd: string[] }) : []);
  return { hub, cwd, home, runs };
}

function until(hub: Hub, id: string, ok: (a: AgentView) => boolean, ms = 6000): Promise<AgentView> {
  return new Promise((resolve, reject) => {
    const check = () => { const a = hub.snapshot().find((x) => x.id === id)!; if (ok(a)) { hub.off("change", check); clearTimeout(t); resolve(a); } };
    const t = setTimeout(() => { hub.off("change", check); reject(new Error(`Zeit abgelaufen: ${JSON.stringify(hub.snapshot().find((x) => x.id === id)?.entries.slice(-3))}`)); }, ms);
    hub.on("change", check);
    check();
  });
}
const all = (a: AgentView) => a.entries.map((e) => e.text).join("\n");

test("Agenten starten über den Container und kennen die Regeln der Sandbox", async () => {
  const { hub, cwd, runs } = hubWithFakeRuntime();
  hub.send("reviewer", "Hallo Rita");
  const a = await until(hub, "reviewer", (x) => x.status === "fertig");
  assert.match(all(a), /Echo: Hallo Rita/, "die Antwort kam durch den Container");
  const [run] = runs();
  assert.equal(run.cmd[0], "claude");
  assert.equal(run.image, "lenzo-sandbox:test");
  const mounts = run.args.filter((_, i) => run.args[i - 1] === "-v");
  assert.ok(mounts.some((m) => m.includes(`${path.sep}worktrees${path.sep}`)), "die Arbeitskopie des Buddys ist gemountet");
  assert.ok(!mounts.some((m) => m.startsWith(`${cwd}:`)), "dein eigener Checkout ist nicht gemountet");
  assert.ok(mounts.some((m) => m.endsWith(":ro")), "Git-Verzeichnis nur lesend");
  assert.match(run.cmd[run.cmd.indexOf("--append-system-prompt") + 1], /Sandbox/, "der Agent erfährt, dass git commit gesperrt ist");
  hub.stopAll();
});

test("biegt der Agent die Git-Verknüpfung um, setzt Lenzo sie zurück, bevor es git aufruft", async () => {
  const { hub } = hubWithFakeRuntime();
  hub.send("reviewer", "Hallo");
  await until(hub, "reviewer", (x) => x.status === "fertig");
  const dir = (hub as unknown as { agents: Map<string, { worktree?: { dir: string } }> }).agents.get("reviewer")!.worktree!.dir;
  writeFileSync(path.join(dir, ".git"), "gitdir: /tmp/irgendwo-anders\n");
  const text = hub.diff("reviewer");
  assert.doesNotMatch(text, /fatal|not a git/i, "Git lief gegen die richtige Kopie");
  assert.match(all(hub.snapshot().find((x) => x.id === "reviewer")!), /Git-Verknüpfung seiner Kopie verändert/);
  assert.match(readFileSync(path.join(dir, ".git"), "utf8"), /worktrees/);
  hub.stopAll();
});

test("Testläufe laufen im Container, ohne Netzwerk, und erst nach deinem Ja", async () => {
  const { hub, cwd, runs } = hubWithFakeRuntime();
  writeFileSync(path.join(cwd, "package.json"), JSON.stringify({ scripts: { test: 'node -e "process.exit(0)"' } }));
  git(cwd, "add", ".");
  git(cwd, "commit", "-q", "-m", "tests");
  hub.send("tester", "Hallo Tom");
  await until(hub, "tester", (x) => x.status === "fertig");
  const before = runs().length;
  assert.equal(hub.verify("tester").ok, true);
  const a = await until(hub, "tester", (x) => x.approvals.length > 0);
  assert.equal(runs().length, before, "vor dem Ja startet nichts");
  hub.approve("tester", a.approvals[0].id, true);
  await until(hub, "tester", (x) => /Geprüft: npm test bestanden/.test(all(x)));
  const run = runs().at(-1)!;
  assert.deepEqual(run.cmd, ["npm", "test"]);
  assert.ok(run.args.join(" ").includes("--network none"), "Testläufe ohne Netzwerk");
  hub.stopAll();
});

test("echter Container: Projekt beschreibbar, Git-Verzeichnis und Home unantastbar", { skip: !process.env.LENZO_TEST_IMAGE }, () => {
  const runtime = detectRuntime();
  assert.ok(runtime, "keine Container-Laufzeit gefunden");
  const { cwd, home } = repo();
  const wt = ensureWorktree(cwd, home, "echt");
  const s: Sandbox = { runtime: runtime!, image: process.env.LENZO_TEST_IMAGE!, home: path.join(home, "sbx-home") };
  mkdirSync(s.home, { recursive: true });
  const common = realpathSync(path.join(cwd, ".git"));
  const script = `echo drin > probe.txt && echo SCHREIBEN_OK; (echo x > ${common}/HEAD) 2>&1 | grep -c "Read-only" ; test -e ${os.homedir()} && echo HOME_SICHTBAR || echo HOME_UNSICHTBAR; git status --short | head -2; git rev-parse --abbrev-ref HEAD`;
  const r = spawnSync(runtime!, [...runArgs(s, { mount: wt.dir }), "sh", "-c", script], { encoding: "utf8", timeout: 60_000 });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /SCHREIBEN_OK/);
  assert.match(r.stdout, /^1$/m, "das Git-Verzeichnis ist schreibgeschützt");
  assert.match(r.stdout, /HOME_UNSICHTBAR/);
  assert.match(r.stdout, /lenzo\/echt/, "Git liest die Arbeitskopie im Container");
  assert.equal(readFileSync(path.join(wt.dir, "probe.txt"), "utf8").trim(), "drin", "die Datei liegt auf dem Rechner in der Kopie");
  assert.equal(git(cwd, "status", "--porcelain"), "", "dein Checkout blieb unberührt");
});
