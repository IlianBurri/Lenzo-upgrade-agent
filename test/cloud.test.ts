// Die Cloud-API ohne echte Konten: Sandbox, GitHub und Anmeldung sind ersetzt,
// geprüft wird der Ablauf eines Laufs und wer was darf.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { createApp, type ApiRequest } from "../src/cloud/app.js";
import { verifyOwner } from "../src/cloud/auth.js";
import { memoryDb, type Db } from "../src/cloud/db.js";
import { fullNameFromUrl } from "../src/cloud/github.js";
import { repoDir, type PushInput, type StartInput } from "../src/cloud/sandbox.js";
import type { PullRequestInput } from "../src/cloud/github.js";

const OWNER = "Bearer owner";
let db: Db;
let starts: StartInput[];
let pushes: PushInput[];
let stopped: string[];
let prs: PullRequestInput[];
let failPush: boolean;
let app: ReturnType<typeof createApp>;

const call = (method: string, path: string, body?: unknown, authorization: string | undefined = OWNER) =>
  app({ method, path, query: new URLSearchParams(), authorization, body } as ApiRequest);
const ok = async (method: string, path: string, body?: unknown) => {
  const res = await call(method, path, body);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body as any;
};
const fromSandbox = (id: string, action: string, body: unknown, token: string) =>
  call("POST", `/api/internal/runs/${id}/${action}`, body, `Bearer ${token}`);

const greenResult = {
  status: "green", from: "1.0.0", to: "1.1.0", branch: "upgrade/three-1.1.0", commit: "abc", report: "# Report",
  rounds: 1, costUsd: 0.4, checks: ["npm test"], checkResults: [{ command: "npm test", ok: true }],
};

async function setup() {
  const repo = await ok("POST", "/api/repos", { url: "https://github.com/me/game" });
  const [agent] = await ok("GET", "/api/agents");
  return { repo, agent };
}
const startRun = async (repoId: string, agentId: string, pkg = "three") =>
  ok("POST", "/api/runs", { repoId, agentId, pkg, version: "next" });

beforeEach(() => {
  db = memoryDb();
  starts = []; pushes = []; stopped = []; prs = []; failPush = false;
  app = createApp({
    db,
    github: {
      repos: async () => [],
      facts: async () => ({ packageManager: "npm", branch: "main", detectedChecks: ["npm run test"], packageJsonCount: 1, upgradeBranches: [] }),
      outdated: async () => [{ name: "zod", current: "3.0.0", next: "3.1.0", latest: "4.0.0", diff: "major" }],
      pullRequest: async (_t, pr) => { prs.push(pr); return "https://github.com/me/game/pull/1"; },
    },
    sandbox: {
      start: async (input) => { starts.push(input); },
      push: async (input) => { if (failPush) throw new Error("kaputt"); pushes.push(input); },
      stop: async (name) => { stopped.push(name); },
    },
    verify: async (authorization) => authorization === OWNER ? { userId: "user_1", login: "me" } : null,
    githubToken: async () => "gh-token",
    publicUrl: "https://relvo.example",
    cronSecret: "cron-secret",
    env: { apiKey: true, oauthToken: false, openaiKey: false },
    changelog: async (pkg, from, to, token) => `Notes ${pkg} ${from}..${to} mit ${token}`,
  });
});

test("ohne Anmeldung geht nichts", async () => {
  assert.equal((await call("GET", "/api/repos", undefined, "Bearer fremd")).status, 401);
  assert.equal((await call("POST", "/api/runs", { pkg: "x" }, "Bearer fremd")).status, 401);
});

test("verifyOwner lässt ohne RELVO_OWNER_GITHUB niemanden rein", async () => {
  delete process.env.RELVO_OWNER_GITHUB;
  assert.equal(await verifyOwner("Bearer irgendwas"), null);
});

test("Repos nur als GitHub-Adresse, nicht doppelt", async () => {
  assert.equal(fullNameFromUrl("https://github.com/me/game.git"), "me/game");
  assert.equal(fullNameFromUrl("https://evil.example/me/game"), undefined);
  assert.equal((await call("POST", "/api/repos", { url: "https://evil.example/me/game" })).status, 400);
  await setup();
  assert.equal((await call("POST", "/api/repos", { url: "https://github.com/me/game.git" })).status, 409);
});

test("der Klon liegt im Arbeitsordner unter dem Namen des Repos", () => {
  // So legt die Vercel Sandbox ihn an, nachgeprüft mit einer echten Sandbox (/vercel/is)
  assert.equal(repoDir("/vercel", "https://github.com/me/game.git"), "/vercel/game");
  assert.equal(repoDir("/vercel", "me/game"), "/vercel/game");
  assert.equal(repoDir("/vercel/", "https://github.com/me/my.app"), "/vercel/my.app");
});

test("ein Lauf startet eine Sandbox und endet mit Pull Request", async () => {
  const { repo, agent } = await setup();
  const run = await startRun(repo.id, agent.id);
  assert.equal(run.status, "running");
  assert.equal(run.sandbox, `relvo-${run.id}`);
  assert.equal(starts.length, 1);
  assert.equal(starts[0].cloneUrl, "https://github.com/me/game.git");
  assert.equal(starts[0].callbackUrl, "https://relvo.example");

  const { runToken } = starts[0];
  await fromSandbox(run.id, "log", { lines: [{ t: "x", kind: "info", text: "hallo" }] }, runToken);
  assert.equal((await fromSandbox(run.id, "finish", { result: greenResult }, runToken)).status, 200);

  const full = await ok("GET", `/api/runs/${run.id}`);
  assert.equal(full.run.status, "green");
  assert.equal(full.run.prUrl, "https://github.com/me/game/pull/1");
  assert.equal(full.report, "# Report");
  assert.deepEqual(full.log.map((l: any) => l.text), ["hallo"]);
  assert.deepEqual(pushes, [{ sandbox: run.sandbox, fullName: "me/game", branch: greenResult.branch, githubToken: "gh-token" }]);
  assert.equal(prs[0].draft, false);
  assert.deepEqual(stopped, [run.sandbox]);
});

test("Rückmeldungen brauchen das Token genau dieses Laufs", async () => {
  const { repo, agent } = await setup();
  const run = await startRun(repo.id, agent.id);
  assert.equal((await fromSandbox(run.id, "log", { lines: [] }, "falsch")).status, 401);
  assert.equal((await fromSandbox(run.id, "finish", { result: greenResult }, "falsch")).status, 401);
  assert.equal((await ok("GET", `/api/runs/${run.id}`)).run.status, "running");

  // Nach dem Ende ist das Token wertlos
  await fromSandbox(run.id, "finish", { result: greenResult }, starts[0].runToken);
  assert.equal((await fromSandbox(run.id, "finish", { result: greenResult }, starts[0].runToken)).status, 401);
  assert.equal(pushes.length, 1);
});

test("rote Läufe werden Entwurf, unsaubere Branch-Namen nie gepusht", async () => {
  const { repo, agent } = await setup();
  const red = await startRun(repo.id, agent.id);
  await fromSandbox(red.id, "finish", { result: { ...greenResult, status: "red" } }, starts[0].runToken);
  assert.equal(prs[0].draft, true);

  const evil = await startRun(repo.id, agent.id, "zod");
  await fromSandbox(evil.id, "finish", { result: { ...greenResult, branch: "main --force" } }, starts[1].runToken);
  await fromSandbox(evil.id, "finish", { result: { ...greenResult, branch: "main" } }, starts[1].runToken);
  assert.equal(pushes.length, 1, "nur der rote Lauf mit gültigem Branch");
});

test("grün ohne Checks wird ungeprüft und als Entwurf geöffnet", async () => {
  const { repo, agent } = await setup();
  const run = await startRun(repo.id, agent.id);
  await fromSandbox(run.id, "finish", { result: { ...greenResult, checks: [], checkResults: [] } }, starts[0].runToken);
  const { run: done } = await ok("GET", `/api/runs/${run.id}`);
  assert.equal(done.status, "green");
  assert.equal(done.unchecked, true);
  assert.equal(prs[0].draft, true);
  assert.match(prs[0].title, /^\[ungeprüft\] /);
});

test("mit Checks bleibt grün geprüft und der PR kein Entwurf", async () => {
  const { repo, agent } = await setup();
  const run = await startRun(repo.id, agent.id);
  // Die Sandbox behauptet «geprüft», der Server entscheidet trotzdem selbst anhand der Checks
  await fromSandbox(run.id, "finish", { result: { ...greenResult, unchecked: true } }, starts[0].runToken);
  const { run: done } = await ok("GET", `/api/runs/${run.id}`);
  assert.equal(done.unchecked, false);
  assert.equal(prs[0].draft, false);
  assert.doesNotMatch(prs[0].title, /ungeprüft/);
});

test("Release Notes holt der Server mit dem Token des Kontos, nur fürs Paket des Laufs", async () => {
  const { repo, agent } = await setup();
  const run = await startRun(repo.id, agent.id, "three");
  const res = await fromSandbox(run.id, "changelog", { from: "0.170.0", to: "0.171.0" }, starts[0].runToken);
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { changelog: "Notes three 0.170.0..0.171.0 mit gh-token" });
  assert.equal((await fromSandbox(run.id, "changelog", { from: "0.170.0", to: "0.171.0" }, "falsch")).status, 401);
  assert.equal((await fromSandbox(run.id, "changelog", { from: "../../x", to: "1.0.0" }, starts[0].runToken)).status, 400);
});

test("ein unbekannter Status aus der Sandbox wird nicht übernommen", async () => {
  const { repo, agent } = await setup();
  const run = await startRun(repo.id, agent.id);
  await fromSandbox(run.id, "finish", { result: { status: "queued" } }, starts[0].runToken);
  assert.equal((await ok("GET", `/api/runs/${run.id}`)).run.status, "error");
});

test("schlägt der Push fehl, ist der Lauf ein Fehler", async () => {
  const { repo, agent } = await setup();
  const run = await startRun(repo.id, agent.id);
  failPush = true;
  await fromSandbox(run.id, "finish", { result: greenResult }, starts[0].runToken);
  const { run: done } = await ok("GET", `/api/runs/${run.id}`);
  assert.equal(done.status, "error");
  assert.match(done.error, /kaputt/);
  assert.deepEqual(stopped, [run.sandbox]);
});

test("ein Fehler im Worker beendet den Lauf und stoppt die Sandbox", async () => {
  const { repo, agent } = await setup();
  const run = await startRun(repo.id, agent.id);
  await fromSandbox(run.id, "finish", { error: "npm kaputt" }, starts[0].runToken);
  const { run: done } = await ok("GET", `/api/runs/${run.id}`);
  assert.equal(done.status, "error");
  assert.equal(done.error, "npm kaputt");
  assert.deepEqual(stopped, [run.sandbox]);
});

test("pro Repo ein Lauf, der nächste startet, wenn der erste fertig ist", async () => {
  const { repo, agent } = await setup();
  const first = await startRun(repo.id, agent.id, "three");
  const second = await startRun(repo.id, agent.id, "zod");
  assert.equal(second.status, "queued");
  assert.equal(starts.length, 1);
  await fromSandbox(first.id, "finish", { result: greenResult }, starts[0].runToken);
  assert.equal(starts.length, 2);
  assert.equal(starts[1].config.pkg, "zod");
});

test("Abbrechen stoppt die Sandbox", async () => {
  const { repo, agent } = await setup();
  const run = await startRun(repo.id, agent.id);
  assert.deepEqual(await ok("POST", `/api/runs/${run.id}/cancel`), { ok: true });
  assert.equal((await ok("GET", `/api/runs/${run.id}`)).run.status, "cancelled");
  assert.deepEqual(stopped, [run.sandbox]);
});

test("eine stumme Sandbox gilt nach dem Zeitlimit als tot", async () => {
  const { repo, agent } = await setup();
  const run = await startRun(repo.id, agent.id);
  await db.put("run", run.id, { ...run, startedAt: new Date(Date.now() - 60 * 60_000).toISOString() });
  const [listed] = await ok("GET", "/api/runs");
  assert.equal(listed.id, run.id);
  assert.equal((await ok("GET", `/api/runs/${run.id}`)).run.status, "error");
});

test("Cron nur mit Geheimnis, löst fällige Jobs aus", async () => {
  const { repo, agent } = await setup();
  const job = await ok("POST", "/api/jobs", {
    name: "Woche", repoId: repo.id, agentId: agent.id, packages: [], step: "next", maxPackages: 1,
    schedule: { kind: "daily", time: "06:00" }, enabled: true,
  });
  assert.equal((await call("GET", "/api/cron", undefined, "Bearer falsch")).status, 401);
  assert.deepEqual((await call("GET", "/api/cron", undefined, "Bearer cron-secret")).body, { due: 0 });

  await db.put("job", job.id, { ...job, nextRunAt: new Date(Date.now() - 1000).toISOString() });
  assert.deepEqual((await call("GET", "/api/cron", undefined, "Bearer cron-secret")).body, { due: 1 });
  assert.equal(starts[0].config.pkg, "zod");
  const [saved] = await ok("GET", "/api/jobs");
  assert.ok(new Date(saved.nextRunAt) > new Date());
});

test("ohne CRON_SECRET läuft der Cron gar nicht", async () => {
  const open = createApp({
    db, github: {} as never, sandbox: {} as never, verify: async () => null, githubToken: async () => "",
    publicUrl: "https://x", env: { apiKey: false, oauthToken: false, openaiKey: false },
  });
  assert.equal((await open({ method: "GET", path: "/api/cron", query: new URLSearchParams(), authorization: "Bearer undefined", body: {} })).status, 401);
});
