// Die Cloud-API ohne echte Konten: Sandbox, GitHub und Anmeldung sind ersetzt,
// geprüft wird der Ablauf eines Laufs und wer was darf.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { createApp, friendlyError, type ApiRequest } from "../src/cloud/app.js";
import { verifyOwner } from "../src/cloud/auth.js";
import { memoryDb, type Db } from "../src/cloud/db.js";
import { fullNameFromUrl } from "../src/cloud/github.js";
import { taskSlug, taskTitle } from "../src/task.js";
import { MEMBER_LIMITS } from "../src/cloud/limits.js";

import { repoDir, type PushInput, type StartInput } from "../src/cloud/sandbox.js";
import type { PullRequestInput } from "../src/cloud/github.js";
import { createRequire } from "node:module";
// Das ESM-Paket von libsodium-wrappers 0.7.16 verweist auf eine fehlende Datei, die CommonJS-Fassung geht
const sodium = createRequire(import.meta.url)("libsodium-wrappers") as typeof import("libsodium-wrappers");

const OWNER = "Bearer owner";
const MEMBER = "Bearer anna";
let db: Db;
let starts: StartInput[];
let pushes: PushInput[];
let stopped: string[];
let prs: PullRequestInput[];
let failPush: boolean;
let hasWorkflow: boolean;
let dispatches: { fullName: string; inputs: Record<string, string> }[];
let dispatchTokens: string[] = [];
let cancelled: string[];
let proposed: { fullName: string; content: string }[];
let secrets: Map<string, string>;
let setupPr: { number: number; url: string } | null;
let merged: number[];
let secretsForbidden: boolean;
let proposeFails = false;
let branches: string[] = [];
let forwarded: string[] = [];
let synced: string[] = [];
let restored: string[] = [];
let files = new Map<string, string>();
let created: { name: string; private: boolean; files: Record<string, string> }[] = [];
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
  hasWorkflow = false; dispatches = []; cancelled = []; proposed = [];
  secrets = new Map(); setupPr = null; merged = []; secretsForbidden = false; created = []; proposeFails = false; branches = []; forwarded = []; synced = []; restored = []; files = new Map();
  app = createApp({
    db,
    github: {
      repos: async () => [],
      facts: async () => ({ packageManager: "npm", branch: "main", detectedChecks: ["npm run test"], packageJsonCount: 1, upgradeBranches: [], workflow: hasWorkflow }),
      outdated: async () => [{ name: "zod", current: "3.0.0", next: "3.1.0", latest: "4.0.0", diff: "major" }],
      pullRequest: async (_t, pr) => { prs.push(pr); return "https://github.com/me/game/pull/1"; },
      dispatch: async (token, fullName, inputs) => { dispatches.push({ fullName, inputs }); dispatchTokens.push(token); },
      cancelWorkflowRun: async (_t, _f, id) => { cancelled.push(id); },
      proposeWorkflow: async (_t, fullName, content) => {
        if (proposeFails) throw new Error("workflow-scope");
        proposed.push({ fullName, content }); return "https://github.com/me/game/pull/9";
      },
      setupPullRequest: async () => setupPr,
      mergePullRequest: async (_t, _f, n) => { merged.push(n); hasWorkflow = true; setupPr = null; },
      secretNames: async () => { if (secretsForbidden) throw new Error("GitHub antwortet 403"); return [...secrets.keys(), "ANDERES_SECRET"]; },
      // Ersatz für GitHub: Schlüsselpaar erzeugen, verschlüsseln lassen, gleich wieder entschlüsseln
      hasFile: async (_t, fullName, path) => path === "AGENTS.md" && fullName === "me/vorhanden",
      readFile: async (_t, fullName, branch, path) => files.get(`${fullName}:${branch}:${path}`) ?? null,
      writeFile: async (_t, fullName, branch, path, content) => { files.set(`${fullName}:${branch}:${path}`, content); },
      restoreVersion: async (_t, fullName, branch, sha) => { restored.push(`${fullName}:${branch}:${sha}`); return "wieder1"; },
      mergeBranch: async (_t, fullName, base, head) => { synced.push(`${fullName}:${head}->${base}`); },
      createBranch: async (_t, fullName, branch) => { branches.push(`${fullName}:${branch}`); },
      fastForward: async (_t, fullName, target, source) => { forwarded.push(`${fullName}:${source}->${target}`); return "abc123"; },
      createRepo: async (_t, r) => {
        if (r.name === "vorhanden" || r.name === "fremd" || r.name === "cafe") throw new Error("GitHub antwortet 422 auf /user/repos: name already exists");
        created.push(r); return `me/${r.name}`;
      },
      putSecret: async (_t, _f, name, encrypt) => {
        if (secretsForbidden) throw new Error("GitHub antwortet 403 auf /repos/me/game/actions/secrets");
        await sodium.ready;
        const kp = sodium.crypto_box_keypair();
        const sealed = await encrypt(sodium.to_base64(kp.publicKey, sodium.base64_variants.ORIGINAL));
        secrets.set(name, sodium.to_string(sodium.crypto_box_seal_open(sodium.from_base64(sealed, sodium.base64_variants.ORIGINAL), kp.publicKey, kp.privateKey)));
      },
    },
    sandbox: {
      start: async (input) => { starts.push(input); },
      push: async (input) => { if (failPush) throw new Error("kaputt"); pushes.push(input); },
      stop: async (name) => { stopped.push(name); },
    },
    verify: async (authorization) => authorization === OWNER ? { userId: "user_1", login: "me" } : null,
    githubToken: async (userId) => userId === "user_1" ? "gh-token" : `gh-${userId}`,
    identify: async (a) => a === MEMBER ? { userId: "user_2", email: "anna@example.com" } : null,
    publicUrl: "https://relvo.example",
    cronSecret: "cron-secret",
    env: { apiKey: true, openaiKey: false },
    changelog: async (pkg, from, to, token) => `Notes ${pkg} ${from}..${to} mit ${token}`,
    // Ersatz für die Signaturprüfung von GitHub: ein Nachweis pro Repo
    verifyActions: async (t) => t === "oidc-game" ? { repository: "Me/Game", runId: "777" } : t === "oidc-other" ? { repository: "me/other", runId: "1" } : null,
  });
});

test("ohne Anmeldung geht nichts", async () => {
  assert.equal((await call("GET", "/api/repos", undefined, "Bearer fremd")).status, 401);
  assert.equal((await call("POST", "/api/runs", { pkg: "x" }, "Bearer fremd")).status, 401);
});

test("verifyOwner lässt ohne LENZO_OWNER_GITHUB niemanden rein", async () => {
  delete process.env.LENZO_OWNER_GITHUB; delete process.env.RELVO_OWNER_GITHUB;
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
  assert.match(done.error, /Ergebnis konnte nicht zu GitHub/);
  assert.doesNotMatch(done.error, /kaputt/, "keine Rohmeldung");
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
  assert.deepEqual((await call("GET", "/api/cron", undefined, "Bearer cron-secret")).body, { due: 0, backup: "aus" });

  await db.put("job", job.id, { ...job, nextRunAt: new Date(Date.now() - 1000).toISOString() });
  assert.deepEqual((await call("GET", "/api/cron", undefined, "Bearer cron-secret")).body, { due: 1, backup: "aus" });
  assert.equal(starts[0].config.pkg, "zod");
  const [saved] = await ok("GET", "/api/jobs");
  assert.ok(new Date(saved.nextRunAt) > new Date());
});

test("ohne CRON_SECRET läuft der Cron gar nicht", async () => {
  const open = createApp({
    db, github: {} as never, sandbox: {} as never, verify: async () => null, githubToken: async () => "",
    publicUrl: "https://x", env: { apiKey: false, openaiKey: false },
  });
  assert.equal((await open({ method: "GET", path: "/api/cron", query: new URLSearchParams(), authorization: "Bearer undefined", body: {} })).status, 401);
});

// ------------------------------------------------------------ GitHub Actions

const claimAs = (oidc: string, runId: string) => call("POST", "/api/actions/claim", { runId }, `Bearer ${oidc}`);

test("mit Workflow startet Lenzo GitHub Actions statt einer Sandbox", async () => {
  hasWorkflow = true;
  const { repo, agent } = await setup();
  const run = await startRun(repo.id, agent.id);
  assert.equal(run.status, "running");
  assert.equal(run.runner, "actions");
  assert.equal(run.sandbox, undefined);
  assert.equal(starts.length, 0);
  assert.deepEqual(dispatches, [{ fullName: "me/game", inputs: { run_id: run.id } }]);
});

test("der Workflow bekommt den Lauf nur mit gültigem Nachweis aus seinem Repo, und nur einmal", async () => {
  hasWorkflow = true;
  const { repo, agent } = await setup();
  const run = await startRun(repo.id, agent.id);
  assert.equal((await claimAs("gefaelscht", run.id)).status, 401);
  assert.equal((await claimAs("oidc-other", run.id)).status, 403);
  const ok1 = await claimAs("oidc-game", run.id);
  assert.equal(ok1.status, 200);
  const { runToken, config } = ok1.body as { runToken: string; config: { pkg: string; runId: string } };
  assert.equal(config.pkg, "three");
  assert.equal(config.runId, run.id);
  assert.equal((await claimAs("oidc-game", run.id)).status, 409, "ein zweiter Claim darf kein neues Token bekommen");
  assert.equal((await ok("GET", `/api/runs/${run.id}`)).run.workflowRunId, "777");

  // Der Workflow hat selbst gepusht: Lenzo öffnet nur den PR, ohne Sandbox
  await fromSandbox(run.id, "finish", { result: greenResult }, runToken);
  const { run: done } = await ok("GET", `/api/runs/${run.id}`);
  assert.equal(done.status, "green");
  assert.equal(done.prUrl, "https://github.com/me/game/pull/1");
  assert.equal(pushes.length, 0);
  assert.deepEqual(stopped, []);
});

test("ein Sandbox-Lauf lässt sich nicht per Workflow übernehmen", async () => {
  const { repo, agent } = await setup();
  const run = await startRun(repo.id, agent.id);
  assert.equal(run.runner, "sandbox");
  assert.equal((await claimAs("oidc-game", run.id)).status, 409);
});

test("meldet sich der Workflow nicht, endet der Lauf mit Hinweis auf das Secret", async () => {
  hasWorkflow = true;
  const { repo, agent } = await setup();
  const run = await startRun(repo.id, agent.id);
  await db.put("run", run.id, { ...run, startedAt: new Date(Date.now() - 16 * 60_000).toISOString() });
  await ok("GET", "/api/runs");
  const { run: done } = await ok("GET", `/api/runs/${run.id}`);
  assert.equal(done.status, "error");
  assert.match(done.error, /Secret/);
});

test("Abbrechen bricht auch den Workflow-Lauf auf GitHub ab", async () => {
  hasWorkflow = true;
  const { repo, agent } = await setup();
  const run = await startRun(repo.id, agent.id);
  await claimAs("oidc-game", run.id);
  await ok("POST", `/api/runs/${run.id}/cancel`);
  assert.deepEqual(cancelled, ["777"]);
  assert.equal((await ok("GET", `/api/runs/${run.id}`)).run.status, "cancelled");
});

test("Einrichten schlägt die Workflow-Datei per PR vor", async () => {
  const { repo } = await setup();
  assert.deepEqual(await ok("POST", `/api/repos/${repo.id}/setup`), { prUrl: "https://github.com/me/game/pull/9" });
  assert.equal(proposed[0].fullName, "me/game");
  const yaml = proposed[0].content;
  assert.ok(yaml.includes("uses: IlianBurri/relvo-action@v1"));
  assert.ok(yaml.includes("relvo-url: https://relvo.example"));
  assert.ok(yaml.includes("id-token: write"));
  assert.ok(yaml.includes("persist-credentials: false"));
  // Eingaben nie direkt in ein Shell-Skript (Script-Injection)
  assert.ok(!yaml.split("\n").some((l) => l.trim().startsWith("run:") && l.includes("${{")));
});

// ------------------------------------------------------------ Freie Aufträge

test("ein freier Auftrag läuft wie ein Upgrade und endet als PR mit eigenem Titel", async () => {
  const { repo, agent } = await setup();
  const res = await call("POST", "/api/tasks", { repoId: repo.id, agentId: agent.id, task: "Fix den Login-Bug\nDetails: Passwort-Reset" });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const run = res.body as any;
  assert.equal(run.kind, "task");
  assert.equal(run.pkg, "Fix den Login-Bug");
  assert.equal(starts[0].config.kind, "task");
  assert.equal(starts[0].config.task, "Fix den Login-Bug\nDetails: Passwort-Reset");

  await fromSandbox(run.id, "finish", { result: { ...greenResult, branch: "relvo/fix-den-login-bug", from: "", to: "" } }, starts[0].runToken);
  const { run: done } = await ok("GET", `/api/runs/${run.id}`);
  assert.equal(done.status, "green");
  assert.equal(pushes[0].branch, "relvo/fix-den-login-bug");
  assert.equal(prs[0].title, "Lenzo: Fix den Login-Bug");
});

test("leere und zu lange Aufträge werden abgelehnt", async () => {
  const { repo, agent } = await setup();
  assert.equal((await call("POST", "/api/tasks", { repoId: repo.id, agentId: agent.id, task: "" })).status, 400);
  assert.equal((await call("POST", "/api/tasks", { repoId: repo.id, agentId: agent.id, task: "x".repeat(4001) })).status, 400);
  assert.equal(starts.length, 0);
});

test("Branches ausserhalb von upgrade/ und relvo/ werden nie gepusht", async () => {
  const { repo, agent } = await setup();
  const run = await startRun(repo.id, agent.id);
  await fromSandbox(run.id, "finish", { result: { ...greenResult, branch: "main" } }, starts[0].runToken);
  assert.equal(pushes.length, 0);
});

test("Titel und Branch-Name kommen aus der ersten Zeile des Auftrags", () => {
  assert.equal(taskTitle("  Fix den Login-Bug!\nmehr Text"), "Fix den Login-Bug!");
  assert.equal(taskSlug("Füge Tests für die Größenberechnung hinzu"), "fuege-tests-fuer-die-groessenberechnung");
  assert.equal(taskSlug("!!!"), "auftrag");
  assert.equal(taskTitle("a".repeat(80)).length, 58);
});

// ------------------------------------------------------------ Warteliste

test("ein fremdes Konto kommt samt Auftrag auf die Warteliste, nur der Besitzer sieht sie", async () => {
  const waitApp = createApp({
    db, github: {} as never, sandbox: {} as never, githubToken: async () => "", publicUrl: "https://x",
    env: { apiKey: false, openaiKey: false },
    verify: async (a) => a === OWNER ? { userId: "user_1", login: "me" } : null,
    identify: async (a) => a === "Bearer fremd" ? { userId: "user_2", email: "anna@example.com" } : null,
  });
  const req = (method: string, path: string, authorization?: string, body?: unknown) =>
    waitApp({ method, path, query: new URLSearchParams(), authorization, body });

  assert.equal((await req("POST", "/api/waitlist", undefined, { task: "x" })).status, 401);
  assert.deepEqual((await req("POST", "/api/waitlist", OWNER, { task: "x" })).body, { owner: true });
  assert.deepEqual((await req("POST", "/api/waitlist", "Bearer fremd", { task: "Fix den Login" })).body, { waitlist: true });
  // Ein zweites Mal ohne Auftrag behält den ersten
  await req("POST", "/api/waitlist", "Bearer fremd", { task: "" });

  // 403 statt 401: angemeldet, aber noch nicht freigeschaltet (401 würde die Oberfläche abmelden)
  assert.equal((await req("GET", "/api/waitlist", "Bearer fremd")).status, 403, "Wartende sehen die Liste nicht");
  assert.equal((await req("GET", "/api/repos", "Bearer fremd")).status, 403, "und auch sonst nichts");
  const list = (await req("GET", "/api/waitlist", OWNER)).body as any[];
  assert.equal(list.length, 1);
  assert.equal(list[0].email, "anna@example.com");
  assert.equal(list[0].task, "Fix den Login");

  // Alle auf einmal: nur Einträge mit Konto, Formular-Einträge bleiben stehen
  assert.equal((await req("POST", "/api/admin/members/all", "Bearer fremd")).status, 403);
  await db.put("waitlist", "form:b", { userId: "", email: "b@example.com", at: "2026-11-01T00:00:00Z" });
  assert.deepEqual((await req("POST", "/api/admin/members/all", OWNER)).body, { approved: 1 });
  assert.deepEqual(((await req("GET", "/api/waitlist", OWNER)).body as any[]).map((w) => w.email), ["b@example.com"]);
  assert.deepEqual((await req("POST", "/api/waitlist", "Bearer fremd", {})).body, { member: true });
  await db.del("waitlist", "form:b");
  await db.del("member", "user_2");
});

test("Einrichtung: Stand, Workflow-PR mergen, Schlüssel verschlüsselt als Secret, Lenzo behält ihn nicht", async () => {
  const { repo } = await setup();
  let state = await ok("GET", `/api/repos/${repo.id}/setup`);
  assert.deepEqual([state.workflow, state.setupPr, state.secrets, state.ready, state.canManageSecrets], [false, null, [], false, true]);
  assert.ok(state.options.some((o: { value: string }) => o.value === "ANTHROPIC_API_KEY"));

  // Ohne offenen Einrichtungs-PR gibt es nichts zu mergen
  assert.equal((await call("POST", `/api/repos/${repo.id}/setup/merge`)).status, 404);
  setupPr = { number: 9, url: "https://github.com/me/game/pull/9" };
  await ok("POST", `/api/repos/${repo.id}/setup/merge`, { number: 1234 });
  assert.deepEqual(merged, [9], "nur der eigene PR, nie eine Nummer vom Browser");

  const key = "sk-ant-api03-" + "x".repeat(40);
  assert.equal((await call("PUT", `/api/repos/${repo.id}/secret`, { name: "ANTHROPIC_API_KEY", value: "falsch" })).status, 400);
  assert.equal((await call("PUT", `/api/repos/${repo.id}/secret`, { name: "ANTHROPIC_API_KEY", value: "sk-proj-" + "x".repeat(40) })).status, 400);
  assert.equal((await call("PUT", `/api/repos/${repo.id}/secret`, { name: "GITHUB_TOKEN", value: key })).status, 400);
  await ok("PUT", `/api/repos/${repo.id}/secret`, { name: "ANTHROPIC_API_KEY", value: ` ${key} ` });
  assert.equal(secrets.get("ANTHROPIC_API_KEY"), key, "GitHub kann den Wert entschlüsseln");

  state = await ok("GET", `/api/repos/${repo.id}/setup`);
  assert.deepEqual([state.workflow, state.secrets, state.ready], [true, ["ANTHROPIC_API_KEY"], true]);
  // Der Schlüssel steht nirgends in Lenzos Speicher
  for (const kind of ["repo", "agent", "job", "run", "detail", "settings", "runtoken", "waitlist"] as const) {
    assert.ok(!JSON.stringify(await db.all(kind)).includes(key), kind);
  }
});

test("Einrichtung: ohne Admin-Rechte verständliche Meldung statt Fehler", async () => {
  const { repo } = await setup();
  secretsForbidden = true;
  const state = await ok("GET", `/api/repos/${repo.id}/setup`);
  assert.equal(state.canManageSecrets, false);
  const res = await call("PUT", `/api/repos/${repo.id}/secret`, { name: "OPENAI_API_KEY", value: "sk-proj-" + "x".repeat(40) });
  assert.equal(res.status, 403);
  assert.match((res.body as { error: string }).error, /Admin-Rechte/);
});

test("Mehrere Konten: Admin schaltet frei, jedes Konto sieht nur seine Daten", async () => {
  const as = (who: string) => (method: string, path: string, body?: unknown) => call(method, path, body, who);
  const anna = as(MEMBER);
  const { repo } = await setup();

  // Vor der Freischaltung: Warteliste statt Zugriff
  assert.equal((await anna("GET", "/api/repos")).status, 403);
  assert.deepEqual((await anna("POST", "/api/waitlist", { task: "x" })).body, { waitlist: true });
  assert.equal((await anna("GET", "/api/admin/members")).status, 403);
  await ok("POST", "/api/admin/members", { userId: "user_2" });
  assert.deepEqual((await ok("GET", "/api/waitlist")), [], "aus der Warteliste entfernt");
  assert.deepEqual((await anna("POST", "/api/waitlist", {})).body, { member: true });

  // Anna sieht nichts vom Admin, auch nicht über fremde IDs
  assert.deepEqual((await anna("GET", "/api/repos")).body, []);
  assert.equal((await anna("GET", `/api/repos/${repo.id}/outdated`)).status, 404);
  assert.equal((await anna("PUT", `/api/repos/${repo.id}`, { name: "x", checks: [] })).status, 404);
  assert.equal((await anna("GET", "/api/me")).body && ((await anna("GET", "/api/me")).body as any).admin, false);
  assert.equal(((await ok("GET", "/api/me")) as any).admin, true);

  // Anna legt ein eigenes Repo und einen eigenen Standard-Agent an
  const annaRepo = (await anna("POST", "/api/repos", { url: "https://github.com/anna/shop" })).body as any;
  const [annaAgent] = (await anna("GET", "/api/agents")).body as any[];
  assert.ok(annaAgent.id);
  assert.ok(!(await ok("GET", "/api/repos")).some((r: any) => r.id === annaRepo.id), "der Admin sieht Annas Repo nicht in seiner Liste");
  assert.equal((await anna("POST", "/api/runs", { repoId: repo.id, agentId: annaAgent.id, pkg: "zod" })).status, 404, "fremdes Repo");

  // Ohne Workflow: Anna darf nicht in die Sandbox mit dem Agent-Zugang des Servers
  const noSandbox = (await anna("POST", "/api/runs", { repoId: annaRepo.id, agentId: annaAgent.id, pkg: "zod" })).body as any;
  assert.equal(noSandbox.status, "error");
  assert.match(noSandbox.error, /GitHub Actions/);
  assert.equal(starts.length, 0);

  // Mit Workflow (neues Repo, damit kein zwischengespeicherter Stand greift): Annas Actions, Annas Token
  hasWorkflow = true;
  const annaRepo2 = (await anna("POST", "/api/repos", { url: "https://github.com/anna/blog" })).body as any;
  const run = (await anna("POST", "/api/runs", { repoId: annaRepo2.id, agentId: annaAgent.id, pkg: "zod" })).body as any;
  assert.equal(run.runner, "actions", JSON.stringify(run));
  assert.equal(dispatchTokens.at(-1), "gh-user_2");
  assert.equal((await call("GET", `/api/runs/${run.id}`)).status, 404, "auch der Admin sieht fremde Läufe nicht direkt");
  assert.ok(((await anna("GET", "/api/runs")).body as any[]).every((r) => r.owner === "user_2"));

  // Einstellungen pro Konto
  await anna("PUT", "/api/settings", { theme: "light" });
  assert.notEqual((await ok("GET", "/api/settings")).theme, "light");

  // Zugang entziehen: Daten bleiben, Zugriff nicht
  await ok("DELETE", "/api/admin/members/user_2");
  assert.equal((await anna("GET", "/api/repos")).status, 403);
});

test("Alte Einträge ohne Besitzer gehören nach der ersten Admin-Anmeldung dem Admin", async () => {
  await db.put("repo", "alt1", { id: "alt1", name: "alt", path: "me/alt", url: "https://github.com/me/alt.git", checks: [], createdAt: "2026-01-01" });
  await db.put("settings", "ui", { theme: "light", maxParallel: 2 });
  const repos = await ok("GET", "/api/repos");
  assert.ok(repos.some((r: any) => r.id === "alt1" && r.owner === "user_1"));
  assert.equal((await ok("GET", "/api/settings")).maxParallel, 2, "alte Einstellungen übernommen");
});

test("Limits für eingeladene Konten: Repos, Läufe pro Tag, gleichzeitige Läufe; der Admin hat keine", async () => {
  const anna = (method: string, path: string, body?: unknown) => call(method, path, body, MEMBER);
  await anna("POST", "/api/waitlist", { task: "" });
  await ok("POST", "/api/admin/members", { userId: "user_2" });
  hasWorkflow = true;

  const me = (await anna("GET", "/api/me")).body as any;
  assert.deepEqual(me.limits, MEMBER_LIMITS);
  assert.equal((await ok("GET", "/api/me")).limits, null);

  // Repos
  const repos: any[] = [];
  for (let i = 0; i < MEMBER_LIMITS.repos; i++) repos.push((await anna("POST", "/api/repos", { url: `https://github.com/anna/r${i}` })).body);
  const tooMany = await anna("POST", "/api/repos", { url: "https://github.com/anna/zuviel" });
  assert.equal(tooMany.status, 409);
  assert.match((tooMany.body as any).error, /Höchstens/);

  // Gleichzeitig: Einstellung über dem Limit wird abgelehnt
  assert.equal((await anna("PUT", "/api/settings", { maxParallel: MEMBER_LIMITS.maxParallel + 1 })).status, 400);
  assert.equal((await ok("PUT", "/api/settings", { maxParallel: 6 })).maxParallel, 6, "der Admin darf mehr");

  // Läufe pro Tag
  const [agent] = (await anna("GET", "/api/agents")).body as any[];
  for (let i = 0; i < MEMBER_LIMITS.runsPerDay; i++) {
    const res = await anna("POST", "/api/runs", { repoId: repos[i % repos.length].id, agentId: agent.id, pkg: `p${i}` });
    assert.equal(res.status, 200, JSON.stringify(res.body));
  }
  const over = await anna("POST", "/api/tasks", { repoId: repos[0].id, agentId: agent.id, task: "Noch einer" });
  assert.equal(over.status, 429);
  assert.match((over.body as any).error, /Tageslimit/);
  const running = ((await anna("GET", "/api/runs")).body as any[]).filter((r) => r.status === "running");
  assert.ok(running.length <= MEMBER_LIMITS.maxParallel, `${running.length} laufen gleichzeitig`);

  // Der Admin ist davon nicht betroffen
  const { repo, agent: adminAgent } = await setup();
  assert.equal((await call("POST", "/api/runs", { repoId: repo.id, agentId: adminAgent.id, pkg: "zod" })).status, 200);
});

test("Cron: Jobs eines Kontos, dem der Zugang entzogen wurde, laufen nicht mehr", async () => {
  const anna = (method: string, path: string, body?: unknown) => call(method, path, body, MEMBER);
  await anna("POST", "/api/waitlist", { task: "" });
  await ok("POST", "/api/admin/members", { userId: "user_2" });
  hasWorkflow = true;
  const repo = (await anna("POST", "/api/repos", { url: "https://github.com/anna/app" })).body as any;
  const [agent] = (await anna("GET", "/api/agents")).body as any[];
  const job = (await anna("POST", "/api/jobs", {
    name: "Nachts", repoId: repo.id, agentId: agent.id, packages: ["zod"], step: "next", maxPackages: 1,
    schedule: { kind: "daily", time: "06:00" }, enabled: true,
  })).body as any;
  await db.put("job", job.id, { ...job, nextRunAt: new Date(Date.now() - 1000).toISOString() });

  await ok("DELETE", "/api/admin/members/user_2");
  assert.deepEqual((await call("GET", "/api/cron", undefined, "Bearer cron-secret")).body, { due: 0, backup: "aus" });
});

test("Zeitpläne in der Cloud: keine Intervalle, Uhrzeit fest auf den täglichen Cron", async () => {
  const { repo, agent } = await setup();
  const base = { name: "Plan", repoId: repo.id, agentId: agent.id, packages: [], step: "next", maxPackages: 1, enabled: true };
  assert.equal((await call("POST", "/api/jobs", { ...base, schedule: { kind: "interval", hours: 6 } })).status, 400);
  const job = await ok("POST", "/api/jobs", { ...base, schedule: { kind: "daily", time: "18:00" } });
  assert.equal(job.schedule.time, "06:00");
});

test("Neues Repo aus einer Vorlage: auf GitHub angelegt, eingetragen, Workflow vorgeschlagen", async () => {
  const templates = await ok("GET", "/api/templates");
  assert.ok(templates.some((t: any) => t.id === "node"));
  const repo = await ok("POST", "/api/repos/new", { name: "mein-tool", template: "node", private: true });
  assert.equal(created[0].name, "mein-tool");
  assert.ok(created[0].files["package.json"].includes('"test"'));
  assert.equal(repo.path, "me/mein-tool");
  assert.deepEqual(repo.checks, ["npm test"]);
  assert.equal(repo.setupPr, "https://github.com/me/game/pull/9");
  assert.equal(proposed[0].fullName, "me/mein-tool");
  assert.ok((await ok("GET", "/api/repos")).some((r: any) => r.path === "me/mein-tool"));

  assert.equal((await call("POST", "/api/repos/new", { name: "vorhanden", template: "empty" })).status, 409);
  assert.equal((await call("POST", "/api/repos/new", { name: "../hack", template: "empty" })).status, 400);
  assert.equal((await call("POST", "/api/repos/new", { name: "ok", template: "toString" })).status, 400);
});

test("Folge-Auftrag wie im Chat: gleicher Branch, kein zweiter Pull Request", async () => {
  const { repo, agent } = await setup();
  const first = await ok("POST", "/api/tasks", { repoId: repo.id, agentId: agent.id, task: "Baue eine Login-Seite" });
  await fromSandbox(first.id, "finish", { result: { ...greenResult, branch: "relvo/baue-eine-login-seite", from: "", to: "" } }, starts[0].runToken);
  assert.equal(prs.length, 1);

  const next = await ok("POST", "/api/tasks", { repoId: repo.id, agentId: agent.id, task: "Mach den Knopf blau", continueRunId: first.id });
  assert.equal(next.parentRunId, first.id);
  assert.equal(starts[1].config.branch, "relvo/baue-eine-login-seite");
  await fromSandbox(next.id, "finish", { result: { ...greenResult, branch: "relvo/baue-eine-login-seite", from: "", to: "" } }, starts[1].runToken);
  const { run: done } = await ok("GET", `/api/runs/${next.id}`);
  assert.equal(prs.length, 1, "kein zweiter PR");
  assert.equal(done.prUrl, "https://github.com/me/game/pull/1");
  assert.equal(pushes[1].branch, "relvo/baue-eine-login-seite");

  // Ein Upgrade ist kein Auftrag, darauf lässt sich nicht weitermachen
  const upgrade = await startRun(repo.id, agent.id);
  assert.equal((await call("POST", "/api/tasks", { repoId: repo.id, agentId: agent.id, task: "x", continueRunId: upgrade.id })).status, 409);
});

test("Fehlermeldungen: verständlich für Nutzer, nie die Rohmeldung", async () => {
  assert.match(friendlyError(new Error("GitHub antwortet 404 auf /repos/x/y: {}"))!, /findet das Repo/);
  assert.match(friendlyError(new Error("GitHub antwortet 403 auf /x: API rate limit exceeded"))!, /bremst/);
  assert.match(friendlyError(new Error("fetch failed"))!, /nicht erreichbar/);
  assert.equal(friendlyError(new Error("irgendwas")), undefined);

  // Ein unerwarteter Fehler (hier aus der Datenbank) erreicht den Browser nur als allgemeiner Satz
  db.all = async () => { throw new Error("relation \"relvo_docs\" does not exist at db.pooler.supabase.com:6543"); };
  const res = await call("GET", "/api/jobs");
  assert.equal(res.status, 500);
  assert.doesNotMatch((res.body as any).error, /relvo_docs|supabase/);
  assert.match((res.body as any).error, /schiefgelaufen/);
});

test("Einrichten ohne Berechtigung «workflow»: klare Meldung statt «nicht gefunden»", async () => {
  const { repo } = await setup();
  proposeFails = true;
  const res = await call("POST", `/api/repos/${repo.id}/setup`);
  assert.equal(res.status, 403);
  assert.match((res.body as any).error, /Berechtigung «workflow»/);
});

test("Warteliste ohne Konto: speichert, filtert Bots, bremst Spam, Admin sieht die Einträge", async () => {
  const send = (body: unknown, ip = "1.2.3.4") => app({ method: "POST", path: "/api/public/waitlist", query: new URLSearchParams(), body, ip });
  assert.equal((await send({ email: "Lea@Example.com", name: "Lea", idea: "Website für mein Café", lang: "en" })).status, 200);
  assert.equal((await send({ email: "kaputt" })).status, 400);
  // Verstecktes Feld ausgefüllt: sieht nach Erfolg aus, wird aber nicht gespeichert
  assert.equal((await send({ email: "bot@spam.com", website: "http://spam" })).status, 200);
  const list = await ok("GET", "/api/waitlist");
  assert.equal(list.length, 1);
  assert.equal(list[0].email, "lea@example.com");
  assert.equal(list[0].task, "Website für mein Café");
  assert.equal(list[0].userId, "");
  assert.ok(!JSON.stringify(list).includes("1.2.3.4"), "die IP steht nirgends");

  // Gezählt werden nur gespeicherte Einträge: Lea plus diese vier ergibt fünf
  for (let i = 0; i < 4; i++) await send({ email: `x${i}@example.com` });
  assert.equal((await send({ email: "zuviel@example.com" })).status, 429, "höchstens 5 pro Stunde und IP");
  assert.equal((await send({ email: "andere@example.com" }, "5.6.7.8")).status, 200, "andere IP geht");
});

test("Einrichtung nach der Anmeldung: speichert nur erlaubte Werte, auch auf der Warteliste, Admin sieht die Herkunft", async () => {
  const anna = (method: string, path: string, body?: unknown) => call(method, path, body, MEMBER);
  assert.deepEqual((await anna("GET", "/api/profile")).body, {});
  const saved = (await anna("POST", "/api/profile", { experience: "some", goals: ["website", "hack"], source: "other", sourceOther: "Podcast", language: "en", evil: 1 })).body as any;
  assert.deepEqual(saved.goals, ["website"]);
  assert.equal(saved.source, "other");
  assert.equal(saved.sourceOther, "Podcast");
  assert.equal(saved.evil, undefined);
  assert.ok(saved.onboardedAt);
  assert.equal((await anna("POST", "/api/profile", { experience: "magier" })).body.experience, undefined, "unbekannte Werte fallen weg");
  assert.equal((await call("GET", "/api/profile", undefined, "Bearer niemand")).status, 401);

  await anna("POST", "/api/profile", { source: "instagram" });
  await anna("POST", "/api/waitlist", { task: "" });
  const list = await ok("GET", "/api/waitlist");
  assert.equal(list[0].profile.source, "instagram");
});

test("Bauplan: veralteter Stand überschreibt nicht, was der Agent gespeichert hat", async () => {
  const first = await ok("PUT", "/api/blueprint", { name: "A", answers: { idea: "eins" } });
  await new Promise((r) => setTimeout(r, 5));
  const { key } = await ok("POST", "/api/mcp/key");
  await call("POST", "/api/mcp", { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "update_blueprint", arguments: { step: "problem", answer: "vom Agent" } } }, `Bearer ${key}`);
  const stale = await call("PUT", "/api/blueprint", { ...first, name: "B" });
  assert.equal(stale.status, 409);
  assert.equal((stale.body as any).current.answers.problem, "vom Agent", "aktueller Bauplan kommt gleich mit");
  assert.equal((await ok("GET", "/api/blueprint")).name, "A", "nichts überschrieben");
  const fresh = (stale.body as any).current;
  assert.equal((await call("PUT", "/api/blueprint", { ...fresh, name: "B" })).status, 200);
  assert.equal((await call("PUT", "/api/blueprint", { name: "C" })).status, 200, "ohne updatedAt wie bisher");
  assert.equal((await call("PUT", "/api/blueprint", { name: "C", updatedAt: "kaputt" })).status, 400);
});

test("Desktop-Sync: Einstellungen mit dem Lenzo-Schlüssel ablegen und holen", async () => {
  const { key } = await ok("POST", "/api/mcp/key");
  const auth = `Bearer ${key}`;
  assert.equal((await call("GET", "/api/desktop/sync", undefined, OWNER)).status, 401, "nur mit Lenzo-Schlüssel");
  assert.deepEqual((await call("GET", "/api/desktop/sync", undefined, auth)).body, { data: {}, updatedAt: "" });
  const put = await call("PUT", "/api/desktop/sync", { data: { "lenzo.appearance": "{\"theme\":\"dunkel\"}", "lenzo.agents": "[]" } }, auth);
  assert.equal(put.status, 200);
  const got = (await call("GET", "/api/desktop/sync", undefined, auth)).body as any;
  assert.equal(got.data["lenzo.appearance"], "{\"theme\":\"dunkel\"}");
  assert.equal(got.updatedAt, (put.body as any).updatedAt);
  // Ohne den neuesten Stand als Basis: 409 mit dem aktuellen Stand, nichts überschrieben
  const stale = await call("PUT", "/api/desktop/sync", { data: { "lenzo.agents": "[\"alt\"]" } }, auth);
  assert.equal(stale.status, 409);
  assert.equal((stale.body as any).current.data["lenzo.agents"], "[]");
  assert.equal((await call("PUT", "/api/desktop/sync", { data: { "lenzo.agents": "[1]" }, base: got.updatedAt }, auth)).status, 200);
  assert.equal((await call("PUT", "/api/desktop/sync", { data: {}, base: "" }, auth)).status, 400, "leer nie");
  assert.equal((await call("PUT", "/api/desktop/sync", { data: { "fremd": "x" } }, auth)).status, 400, "nur lenzo.-Schlüssel");
  assert.equal((await call("PUT", "/api/desktop/sync", { data: { "lenzo.x": 5 } }, auth)).status, 400, "nur Text");
  assert.equal((await call("PUT", "/api/desktop/sync", { data: { "lenzo.x": "a".repeat(600_000) } }, auth)).status, 413);
});

test("Desktop holt den Bauplan aus dem Web, nur mit Lenzo-Schlüssel", async () => {
  await ok("PUT", "/api/blueprint", { name: "Coiffeur", answers: { idea: "Online-Termine" } });
  const { key } = await ok("POST", "/api/mcp/key");
  assert.equal((await call("GET", "/api/desktop/blueprint", undefined, OWNER)).status, 401);
  const got = await call("GET", "/api/desktop/blueprint", undefined, `Bearer ${key}`);
  assert.equal((got.body as any).answers.idea, "Online-Termine");
});

test("Geräte: die App meldet sich beim Abgleich, im Web sichtbar und entfernbar", async () => {
  const { key } = await ok("POST", "/api/mcp/key");
  const start = (q: string) => app({ method: "GET", path: "/api/desktop/sync", query: new URLSearchParams(q), authorization: `Bearer ${key}`, body: undefined });
  const id = "a".repeat(32);
  await start(`device=${id}&name=LAPTOP-ILIAN&version=0.2.4`);
  await start(`device=${id}&name=LAPTOP-ILIAN&version=0.2.5`);
  await start(`device=kurz&name=X&version=0.2.4`);
  await start(`device=${"b".repeat(32)}&name=<script>&version=1`);
  const list = await ok("GET", "/api/devices");
  assert.equal(list.length, 1, "ungültige Angaben zählen nicht, dasselbe Gerät nur einmal");
  assert.equal(list[0].version, "0.2.5");
  assert.equal(list[0].name, "LAPTOP-ILIAN");
  assert.equal(list[0].owner, undefined);
  await ok("DELETE", `/api/devices/${id}`);
  assert.deepEqual(await ok("GET", "/api/devices"), []);
});

test("Bauplan über MCP: Schlüssel anlegen, Bauplan holen, widerrufen", async () => {
  await ok("PUT", "/api/blueprint", { name: "Coiffeur", answers: { idea: "Online-Termine" } });
  const { key } = await ok("POST", "/api/mcp/key");
  const rpc = (body: unknown, auth = `Bearer ${key}`) => call("POST", "/api/mcp", body, auth);

  assert.equal((await rpc({ jsonrpc: "2.0", id: 1, method: "tools/list" }, "Bearer relvo_mcp_falschfalschfalschfalsch")).status, 401);
  assert.equal((await rpc({ jsonrpc: "2.0", id: 1, method: "tools/list" }, OWNER)).status, 401);
  const init = (await rpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } })).body as any;
  assert.equal(init.result.protocolVersion, "2025-06-18");
  assert.equal((await rpc({ jsonrpc: "2.0", method: "notifications/initialized" })).status, 202);
  const got = (await rpc({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "get_blueprint", arguments: { format: "skill" } } })).body as any;
  assert.match(got.result.content[0].text, /^---\nname: coiffeur/);
  assert.match(got.result.content[0].text, /Noch offen im Bauplan: Problem/);

  // Der eigene Agent trägt Entscheide ein, geprüft wie im Browser
  const upd = (args: unknown) => rpc({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "update_blueprint", arguments: args } });
  const saved = (await upd({ step: "problem", choices: ["Wer hat es: Vereine"], answer: "Mitglieder verwalten" })).body as any;
  assert.match(saved.result.content[0].text, /«Problem» gespeichert/);
  const bp = await ok("GET", "/api/blueprint");
  assert.deepEqual(bp.choices.problem, ["Wer hat es: Vereine"]);
  assert.equal(bp.answers.problem, "Mitglieder verwalten");
  assert.equal(bp.answers.idea, "Online-Termine", "andere Schritte bleiben");
  assert.equal(((await upd({ step: "gibts-nicht" })).body as any).result.isError, true);
  assert.equal(((await upd({ step: "idea", answer: "x".repeat(2001) })).body as any).result.isError, true);

  // Ein neuer Schlüssel ersetzt den alten, Widerrufen sperrt den Zugang
  const { key: second } = await ok("POST", "/api/mcp/key");
  assert.equal((await rpc({ jsonrpc: "2.0", id: 3, method: "ping" })).status, 401);
  assert.equal((await rpc({ jsonrpc: "2.0", id: 3, method: "ping" }, `Bearer ${second}`)).status, 200);
  await ok("DELETE", "/api/mcp/key");
  assert.equal((await rpc({ jsonrpc: "2.0", id: 3, method: "ping" }, `Bearer ${second}`)).status, 401);
});

test("Desktop-GitHub: Client-ID ohne Konto, Code nur vom lokalen Empfänger, Secret bleibt beim Server", async () => {
  const seen: Record<string, string>[] = [];
  const make = (desktopGithub?: any) => createApp({
    db, github: {} as never, sandbox: {} as never, verify: async () => null, githubToken: async () => "",
    publicUrl: "https://x", env: { apiKey: false, openaiKey: false }, desktopGithub,
  });
  const req = (a: ReturnType<typeof createApp>, method: string, path: string, body: unknown = {}) => a({ method, path, query: new URLSearchParams(), body } as ApiRequest);
  assert.equal((await req(make(), "GET", "/api/desktop/github/config")).status, 503);

  const a = make({ clientId: "Ov23liTest", exchange: async (f: Record<string, string>) => { seen.push(f); return f.code === "gutercode1" ? { access_token: "gho_x" } : { error: "bad_verification_code" }; } });
  assert.deepEqual((await req(a, "GET", "/api/desktop/github/config")).body, { clientId: "Ov23liTest" });
  const ok = { code: "gutercode1", redirectUri: "http://127.0.0.1:53111/callback", codeVerifier: "v".repeat(43) };
  assert.deepEqual((await req(a, "POST", "/api/desktop/github/token", ok)).body, { accessToken: "gho_x" });
  assert.deepEqual(seen[0], { code: "gutercode1", redirect_uri: ok.redirectUri, code_verifier: ok.codeVerifier });
  assert.equal((await req(a, "POST", "/api/desktop/github/token", { ...ok, redirectUri: "https://boese.example/callback" })).status, 400);
  assert.equal((await req(a, "POST", "/api/desktop/github/token", { ...ok, codeVerifier: "kurz" })).status, 400);
  assert.equal((await req(a, "POST", "/api/desktop/github/token", { ...ok, code: "falscher1" })).status, 400);
  assert.equal(seen.length, 2, "ungültige Eingaben gehen gar nicht erst an GitHub");
});

test("Desktop-Download: nur freigeschaltete Konten, Link mit dem GitHub-Token des Besitzers", async () => {
  const tokens: string[] = [];
  const rel = { version: "0.2.0", publishedAt: "2026-11-19T12:00:00Z", notes: "Neu: Managen", fileName: "Lenzo Desktop_0.2.0_x64-setup.exe", size: 4_778_726, assetId: 7 };
  const make = (desktopReleases?: any) => createApp({
    db, github: {} as never, sandbox: {} as never, publicUrl: "https://x", env: { apiKey: false, openaiKey: false },
    verify: async (a) => a === OWNER ? { userId: "user_1", login: "me" } : null,
    identify: async (a) => a === MEMBER ? { userId: "user_2", email: "anna@example.com" } : null,
    githubToken: async (id) => `gh-${id}`, desktopReleases,
  });
  const req = (a: ReturnType<typeof createApp>, path: string, auth: string) => a({ method: "GET", path, query: new URLSearchParams(), authorization: auth, body: {} } as ApiRequest);
  const a = make({
    latest: async (t: string) => { tokens.push(t); return rel; },
    downloadUrl: async (t: string, id: number) => `https://objects.example/exe?id=${id}&t=${t}`,
  });
  assert.equal((await req(a, "/api/desktop/release", OWNER)).status, 200);
  assert.equal((await req(a, "/api/desktop/release", MEMBER)).status, 403, "Warteliste lädt nichts");
  await db.put("member", "user_2", { userId: "user_2", email: "anna@example.com", addedAt: "2026-11-19" });
  const info = (await req(a, "/api/desktop/release", MEMBER)).body as any;
  assert.equal(info.version, "0.2.0");
  assert.equal(info.assetId, undefined, "interne ID bleibt auf dem Server");
  assert.deepEqual((await req(a, "/api/desktop/download", MEMBER)).body, { url: "https://objects.example/exe?id=7&t=gh-user_1", fileName: rel.fileName });
  assert.ok(tokens.every((t) => t === "gh-user_1"), "immer das Token des Besitzers, nie das des Mitglieds");

  assert.equal((await req(make({ latest: async () => null, downloadUrl: async () => "" }), "/api/desktop/release", OWNER)).status, 404);
  assert.equal((await req(make(), "/api/desktop/release", OWNER)).status, 503);

  // Updater der App: mit dem Lenzo-Schlüssel, Signatur aus dem Release
  const sigs: number[] = [];
  const u = make({
    latest: async () => ({ ...rel, sigAssetId: 8 }),
    downloadUrl: async (_t: string, id: number) => `https://objects.example/exe?id=${id}`,
    assetText: async (_t: string, id: number) => { sigs.push(id); return "SIGNATUR"; },
  });
  const { key } = (await u({ method: "POST", path: "/api/mcp/key", query: new URLSearchParams(), authorization: OWNER, body: {} } as ApiRequest)).body as any;
  assert.equal((await req(u, "/api/desktop/update", OWNER)).status, 401, "nur mit Lenzo-Schlüssel");
  assert.equal((await req(u, "/api/desktop/update", "Bearer relvo_mcp_falschfalschfalschfalsch")).status, 401);
  const upd = (await req(u, "/api/desktop/update", `Bearer ${key}`)).body as any;
  assert.deepEqual(upd.platforms["windows-x86_64"], { signature: "SIGNATUR", url: "https://objects.example/exe?id=7" });
  assert.equal(upd.version, "0.2.0");
  assert.deepEqual(sigs, [8]);
  const unsigned = make({ latest: async () => rel, downloadUrl: async () => "", assetText: async () => "" });
  const { key: k2 } = (await unsigned({ method: "POST", path: "/api/mcp/key", query: new URLSearchParams(), authorization: OWNER, body: {} } as ApiRequest)).body as any;
  assert.equal((await req(unsigned, "/api/desktop/update", `Bearer ${k2}`)).status, 204, "ohne Signatur kein Update");
});

test("Login: Clerk-Token nur von eigenen Seiten, localhost nur ausserhalb der Produktion", async () => {
  const { authorizedParties } = await import("../src/cloud/auth.ts");
  const prod = authorizedParties({ VERCEL_ENV: "production", VERCEL_PROJECT_PRODUCTION_URL: "lenzo-ai.vercel.app", RELVO_PUBLIC_URL: "https://lenzo.fun/" });
  assert.deepEqual(prod, ["https://lenzo.fun", "https://www.lenzo.fun", "https://lenzo-ai.vercel.app"]);
  assert.ok(authorizedParties({ VERCEL_ENV: "preview", VERCEL_URL: "x-1.vercel.app" }).includes("http://localhost:5173"));
});

test("Lenzo IDE: Anmeldung über den Browser, Code einmal tauschen, Schlüssel gilt und lässt sich widerrufen", async () => {
  const { createHash, randomBytes } = await import("node:crypto");
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const state = randomBytes(16).toString("base64url");
  // Nur angemeldet und mit gültigen Angaben
  assert.equal((await call("POST", "/api/ide/authorize", { challenge, port: 43210, state }, "")).status, 401);
  assert.equal((await call("POST", "/api/ide/authorize", { challenge: "kurz", port: 43210, state })).status, 400);
  assert.equal((await call("POST", "/api/ide/authorize", { challenge, port: 80, state })).status, 400, "kein Systemport");
  const { redirect } = await ok("POST", "/api/ide/authorize", { challenge, port: 43210, state, device: "Laptop <b>" });
  const url = new URL(redirect);
  assert.equal(url.origin, "http://127.0.0.1:43210", "zurück nur an den eigenen Rechner");
  assert.equal(url.searchParams.get("state"), state);
  const code = url.searchParams.get("code")!;
  // Falscher Prüfwert: abgelehnt, und der Code ist danach verbraucht
  const wrong = await call("POST", "/api/ide/token", { code, verifier: randomBytes(32).toString("base64url") }, undefined);
  assert.equal(wrong.status, 400);
  assert.equal((await call("POST", "/api/ide/token", { code, verifier }, undefined)).status, 400, "Code gilt nur einmal");
  // Neuer Durchgang, diesmal richtig
  const again = new URL((await ok("POST", "/api/ide/authorize", { challenge, port: 43210, state, device: "Laptop <b>" })).redirect);
  const token = await call("POST", "/api/ide/token", { code: again.searchParams.get("code"), verifier }, undefined);
  assert.equal(token.status, 200);
  const { key } = token.body as { key: string };
  assert.match(key, /^relvo_mcp_/);
  assert.equal((await call("GET", "/api/ide/me", undefined, `Bearer ${key}`)).status, 200);
  assert.equal((await call("GET", "/api/desktop/blueprint", undefined, `Bearer ${key}`)).status, 200, "gilt wie der persönliche Schlüssel");
  const keys = await ok("GET", "/api/ide/keys");
  assert.equal(keys.length, 1);
  assert.equal(keys[0].device, "Laptop b", "Gerätename ohne Sonderzeichen");
  // Abmelden in der IDE macht genau diesen Schlüssel ungültig
  assert.equal((await call("POST", "/api/ide/revoke", undefined, `Bearer ${key}`)).status, 200);
  assert.equal((await call("GET", "/api/ide/me", undefined, `Bearer ${key}`)).status, 401);
  assert.equal((await ok("GET", "/api/ide/keys")).length, 0);
});
