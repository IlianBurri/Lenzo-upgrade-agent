// Die Cloud-API ohne echte Konten: Sandbox, GitHub und Anmeldung sind ersetzt,
// geprüft wird der Ablauf eines Laufs und wer was darf.
import { workflowYaml } from "../src/cloud/actions.js";
import type { HostingApi, HostingAccounts } from "../src/cloud/hosting.js";
import { appDatabaseUrl, appRole } from "../src/cloud/appdb.js";
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { createApp, friendlyError, type ApiRequest } from "../src/cloud/app.js";
import { verifyOwner } from "../src/cloud/auth.js";
import { memoryDb, type Db } from "../src/cloud/db.js";
import { fullNameFromUrl } from "../src/cloud/github.js";
import { taskSlug, taskTitle } from "../src/task.js";
import { MEMBER_LIMITS } from "../src/cloud/limits.js";

/** Ein Konto, das für alle dieselbe Vercel-Anbindung hat */
const accounts = (hosting: HostingApi): HostingAccounts => ({
  get: async () => hosting,
  status: async () => ({ vercel: { login: "me", connectedAt: "2026-11-10T00:00:00Z" } }),
  connectVercel: async () => ({ login: "me" }),
  disconnectVercel: async () => undefined,
});
import { repoDir, type PushInput, type StartInput } from "../src/cloud/sandbox.js";
import type { PullRequestInput } from "../src/cloud/github.js";
import { memoryCreditStore } from "../src/ai/credits.js";
import { aiService } from "../src/ai/service.js";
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
let frameworks: (string | null)[] = [];
let removed: string[] = [];
let restored: string[] = [];
let probeStatus = 200;
let openrouterKey: string | undefined;
let files = new Map<string, string>();
let pushed: { endpoint: string; message: any }[] = [];
let envs: Record<string, Record<string, string>> = {};
let sites: string[] = [];
let deployed: string[] = [];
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
  secrets = new Map(); setupPr = null; merged = []; secretsForbidden = false; created = []; proposeFails = false; branches = []; forwarded = []; sites = []; deployed = []; synced = []; envs = {}; frameworks = []; removed = []; pushed = []; restored = []; probeStatus = 200; files = new Map(); openrouterKey = undefined;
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
    ai: aiService({ store: memoryCreditStore(), providers: [{ name: "fake", model: "m", generate: async () => ({ text: "Klarer Auftrag", provider: "fake", model: "m", tokensIn: 1, tokensOut: 1 }) }] }),
    hostings: accounts({
      deploy: async (_id, fullName, ref, sha, production) => { deployed.push(`${fullName}:${ref}:${sha ?? ""}:${production ? "live" : "vorschau"}`); },
      setEnv: async (id, vars) => { envs[id] = vars; },
      removeProject: async (id) => { removed.push(id); },
      createProject: async (name, fullName, fw) => { sites.push(fullName); frameworks.push(fw); return { id: `prj_${name}`, productionUrl: `https://${name}.vercel.app` }; },
      deploys: async () => [
        { url: "https://vorschau.vercel.app", state: "ready", branch: "relvo/vorschau", createdAt: "2026-11-08T12:00:00Z" },
        { url: "https://live.vercel.app", state: "ready", branch: "main", createdAt: "2026-11-08T11:00:00Z", sha: "neu" },
        { url: "https://alt.vercel.app", state: "ready", branch: "main", createdAt: "2026-11-07T11:00:00Z", sha: "alt" },
      ],
    }),
    push: { publicKey: "pub", send: async (s, payload) => { pushed.push({ endpoint: s.endpoint, message: JSON.parse(payload) }); return s.endpoint.includes("alt") ? "gone" : "ok"; } },
    get openrouterKey() { return openrouterKey; },
    probe: async () => probeStatus,
    appDb: { create: async (name) => ({ DATABASE_URL: `postgres://${name}`, NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co", NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon" }) },
    builderDailyUsd: 1,
    projectMonthlyUsd: 3,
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
});

test("KI: nur angemeldet, Credits abrufen, Auftrag verbessern, 402 ohne Credits", async () => {
  assert.equal((await call("GET", "/api/ai/credits", undefined, "")).status, 401);
  assert.equal((await call("POST", "/api/ai/improve", { task: "x" }, "Bearer fremd")).status, 401);
  const before = await ok("GET", "/api/ai/credits");
  assert.equal(before.plan, "free");
  const improved = await ok("POST", "/api/ai/improve", { task: "login kaputt" });
  assert.equal(improved.task, "Klarer Auftrag");
  assert.equal(improved.credits.creditsLeft, before.creditsLeft - 1);
  assert.equal((await call("POST", "/api/ai/improve", { task: "" })).status, 400);
  // Rest aufbrauchen; das Rate Limit greift nach 5 pro Minute, deshalb hier höchstens 4 weitere
  for (let i = 1; i < before.creditsLeft; i++) await ok("POST", "/api/ai/improve", { task: "x" });
  const empty = await call("POST", "/api/ai/improve", { task: "x" });
  assert.ok([402, 429].includes(empty.status), JSON.stringify(empty.body));
  assert.equal((await ok("GET", "/api/ai/credits")).creditsLeft, 0);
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

test("Plan & Credits: Verlauf ohne Inhalte, Plan setzt nur der Admin, nur für eigene Konten", async () => {
  const anna = (method: string, path: string, body?: unknown) => call(method, path, body, MEMBER);
  await anna("POST", "/api/waitlist", { task: "" });
  await ok("POST", "/api/admin/members", { userId: "user_2" });

  await anna("POST", "/api/ai/improve", { task: "geheimer Inhalt" });
  const usage = (await anna("GET", "/api/ai/usage")).body as any;
  assert.equal(usage.credits.plan, "free");
  assert.deepEqual(usage.plans.map((p: any) => p.id), ["free", "pro", "max"]);
  assert.equal(usage.history.length, 1);
  assert.equal(usage.history[0].status, "ok");
  assert.ok(!JSON.stringify(usage.history).includes("geheim"), "der Verlauf enthält keine Inhalte");

  // Eingeladene dürfen ihren Plan nicht selbst ändern
  assert.equal((await anna("PUT", "/api/admin/plan/user_2", { plan: "max" })).status, 403);
  // Der Admin setzt ihn, die Credits werden aufgefüllt
  const set = await ok("PUT", "/api/admin/plan/user_2", { plan: "pro" });
  assert.equal(set.plan, "pro");
  assert.equal(set.creditsLeft, 40);
  assert.equal(((await anna("GET", "/api/ai/credits")).body as any).planLabel, "Pro");
  const members = await ok("GET", "/api/admin/members");
  assert.equal(members[0].credits.plan, "pro");

  assert.equal((await call("PUT", "/api/admin/plan/user_2", { plan: "gold" })).status, 400);
  assert.equal((await call("PUT", "/api/admin/plan/unbekannt", { plan: "pro" })).status, 404);
  const me = (await ok("GET", "/api/me")).userId;
  assert.equal((await ok("PUT", `/api/admin/plan/${me}`, { plan: "max" })).creditsLeft, 150);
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
  assert.deepEqual((await call("GET", "/api/cron", undefined, "Bearer cron-secret")).body, { due: 0 });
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

test("Interesse am Lenzo-Modell: jedes Konto meldet sich einmal, nur der Admin sieht die Zahl", async () => {
  const anna = (method: string, path: string, body?: unknown) => call(method, path, body, MEMBER);
  await anna("POST", "/api/waitlist", { task: "" });
  await ok("POST", "/api/admin/members", { userId: "user_2" });
  assert.equal(((await anna("GET", "/api/interest")).body as any).interested, false);
  await anna("POST", "/api/interest");
  await anna("POST", "/api/interest");
  const mine = (await anna("GET", "/api/interest")).body as any;
  assert.equal(mine.interested, true);
  assert.equal(mine.count, undefined, "nur der Admin sieht die Zahl");
  assert.deepEqual(await ok("GET", "/api/interest"), { interested: false, count: 1 });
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

test("Builder: Projekt anlegen, im Chat bauen ohne Pull Request, veröffentlichen, Kostenbremse, nur für den Admin", async () => {
  const project = await ok("POST", "/api/builder/projects", { name: "Café Sonne" });
  assert.equal(project.name, "cafe-sonne");
  assert.ok(created[0].files["app/page.jsx"] && created[0].files["package.json"].includes("next"));
  assert.equal(created[0].private, true);
  assert.equal(proposed[0].fullName, "me/cafe-sonne");
  assert.deepEqual(branches, ["me/cafe-sonne:relvo/vorschau"]);
  assert.equal(secrets.get("CLAUDE_CODE_OAUTH_TOKEN"), undefined, "kein Abo-Token mehr in Kundenprojekten");
  assert.deepEqual(sites, ["me/cafe-sonne"]);
  assert.equal(project.builder.productionUrl, "https://cafe-sonne.vercel.app");
  assert.deepEqual(deployed, ["me/cafe-sonne:main::live"], "der erste Deploy gehört dem Standard-Branch, nie dem Entwurf");
  deployed = [];

  const run = await ok("POST", `/api/builder/projects/${project.id}/chat`, { message: "Mach mir eine Landingpage für ein Café mit Öffnungszeiten" });
  assert.equal(run.builder, true);
  assert.equal(starts[0].config.branch, "relvo/vorschau");
  assert.match(starts[0].config.instructions, /programmiert nicht/);
  // Solange er läuft, wartet eine zweite Nachricht (hier gleich wieder zurückgenommen)
  const waiting = await ok("POST", `/api/builder/projects/${project.id}/chat`, { message: "Noch was" });
  assert.equal(waiting.status, "queued");
  await ok("POST", `/api/runs/${waiting.id}/cancel`);

  await fromSandbox(run.id, "finish", { result: { ...greenResult, branch: "relvo/vorschau", from: "", to: "", costUsd: 1.5 } }, starts[0].runToken);
  assert.equal(prs.length, 0, "im Builder kein Pull Request");
  assert.equal(pushes[0].branch, "relvo/vorschau");
  assert.deepEqual(deployed, ["me/cafe-sonne:relvo/vorschau:abc:vorschau"], "Lenzo löst die Vorschau selbst aus");

  const view = await ok("GET", `/api/builder/projects/${project.id}`);
  assert.equal(view.preview.url, "https://vorschau.vercel.app");
  assert.equal(view.published.url, "https://live.vercel.app");
  assert.equal(view.runs.length, 1);
  assert.equal(view.costUsd, 1.5);

  // Tageslimit 1 $ ist mit 1.5 $ überschritten
  assert.equal((await call("POST", `/api/builder/projects/${project.id}/chat`, { message: "Mehr" })).status, 429);

  const published = await ok("POST", `/api/builder/projects/${project.id}/publish`);
  assert.deepEqual(forwarded, ["me/cafe-sonne:relvo/vorschau->main"]);
  assert.equal(deployed.at(-1), "me/cafe-sonne:main:abc123:live");
  assert.ok(published.builder.publishedAt);

  // Andere Konten: Warteliste
  await call("POST", "/api/waitlist", { task: "" }, MEMBER);
  await ok("POST", "/api/admin/members", { userId: "user_2" });
  const denied = await call("GET", "/api/builder/projects", undefined, MEMBER);
  assert.equal(denied.status, 403);
  assert.match((denied.body as any).error, /Warteliste/);
});

test("Builder: abgebrochenes Anlegen lässt sich wiederholen, Vercel-Fehler verständlich", async () => {
  // Das Repo gibt es auf GitHub schon (früherer Versuch): Lenzo richtet es fertig ein
  const project = await ok("POST", "/api/builder/projects", { name: "vorhanden" });
  assert.equal(project.path, "me/vorhanden");
  assert.deepEqual(sites, ["me/vorhanden"]);
  // Ist es schon eingetragen, gibt es eine klare Absage
  assert.equal((await call("POST", "/api/builder/projects", { name: "vorhanden" })).status, 409);
  assert.match(friendlyError(new Error('Vercel antwortet 403 auf /v11/projects: {"error":{"code":"forbidden"}}'))!, /Vercel-Token/);
});

test("Builder: Nachrichten warten in der Reihe, «Jetzt» bricht ab und nimmt beide Aufträge mit", async () => {
  const project = await ok("POST", "/api/builder/projects", { name: "reihe" });
  const chat = (message: string, force = false) => ok("POST", `/api/builder/projects/${project.id}/chat`, { message, force });
  const first = await chat("Baue die Startseite");
  const second = await chat("Füge ein Kontaktformular hinzu");
  const third = await chat("Mach den Knopf blau");
  assert.equal(first.status, "running");
  assert.equal(second.status, "queued");
  assert.equal(starts.length, 1, "pro Projekt nur ein Lauf gleichzeitig");

  // «Jetzt» bei der dritten: die erste wird abgebrochen, die dritte startet vor der zweiten, mit beiden Aufträgen
  const now = await ok("POST", `/api/builder/projects/${project.id}/runs/${third.id}/now`);
  assert.equal(now.status, "running");
  assert.equal(starts.length, 2);
  assert.match(starts[1].config.task, /Baue die Startseite[\s\S]*Nachtrag: Mach den Knopf blau/);
  const { run: cancelled } = await ok("GET", `/api/runs/${first.id}`);
  assert.equal(cancelled.status, "cancelled");
  assert.equal((await ok("GET", `/api/runs/${second.id}`)).run.status, "queued", "die zweite wartet weiter");

  // Wenn die dritte fertig ist, kommt die zweite dran
  await fromSandbox(third.id, "finish", { result: { ...greenResult, branch: "relvo/vorschau", from: "", to: "" } }, starts[1].runToken);
  assert.equal(starts.length, 3);
  assert.equal(starts[2].config.task, "Füge ein Kontaktformular hinzu");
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

test("Skills: Standard für alle Projekte, Einstellung pro Projekt geht vor, aktive Skills landen beim Agent", async () => {
  const project = await ok("POST", "/api/builder/projects", { name: "skills-test" });
  const view = await ok("GET", "/api/skills");
  assert.ok(view.skills.some((s: any) => s.id === "ui-design"));
  assert.deepEqual(view.defaults, []);

  // Standard an: der Lauf bekommt den Skill
  assert.deepEqual((await ok("PUT", "/api/skills", { defaults: ["ui-design", "gibts-nicht"] })).defaults, ["ui-design"]);
  const first = await ok("POST", `/api/builder/projects/${project.id}/chat`, { message: "Startseite" });
  assert.deepEqual(first.skills, ["ui-design"]);
  assert.match(starts[0].config.instructions, /Skill UI-Design/);
  await fromSandbox(first.id, "finish", { result: { ...greenResult, branch: "relvo/vorschau", from: "", to: "" } }, starts[0].runToken);

  // Im Projekt aus: geht vor dem Standard
  await ok("PUT", `/api/builder/projects/${project.id}/skills`, { skill: "ui-design", mode: "off" });
  const second = await ok("POST", `/api/builder/projects/${project.id}/chat`, { message: "Kontakt" });
  assert.deepEqual(second.skills, []);
  assert.doesNotMatch(starts[1].config.instructions, /Skill UI-Design/);

  // Zurück auf «Wie Standard»
  assert.deepEqual((await ok("PUT", `/api/builder/projects/${project.id}/skills`, { skill: "ui-design", mode: "default" })).skills, {});
  assert.equal((await call("PUT", `/api/builder/projects/${project.id}/skills`, { skill: "nope", mode: "on" })).status, 400);
  assert.equal((await call("GET", "/api/skills", undefined, MEMBER)).status, 403, "andere Konten: kein Zugriff");
});

test("Startseite: Projekt aus einem Satz, Name aus dem Satz, erste Nachricht startet sofort; fremde Repos werden nie übernommen", async () => {
  // «cafe» gibt es auf GitHub schon (fremd, ohne AGENTS.md): automatisch cafe-2
  const project = await ok("POST", "/api/builder/projects", { message: "Mach mir eine Website für mein Café" });
  assert.equal(project.name, "cafe-2");
  assert.equal(project.firstRun.task, "Mach mir eine Website für mein Café");
  assert.equal(project.firstRun.status, "running");
  assert.equal(starts[0].config.branch, "relvo/vorschau");

  // Selbst gewählter Name, der schon einem fremden Repo gehört: klare Absage statt Übernahme
  const taken = await call("POST", "/api/builder/projects", { name: "fremd" });
  assert.equal(taken.status, 409);
  assert.ok(!sites.includes("me/fremd"), "fremdes Repo nicht übernommen");
});

test("Builder: bestehendes Repo mit Vorschau, Änderungen als Pull Request statt live", async () => {
  const { repo } = await setup();
  // Ohne Workflow geht es nicht: zuerst einrichten
  assert.equal((await call("POST", "/api/builder/projects/import", { repoId: repo.id })).status, 409);
  hasWorkflow = true;
  const project = await ok("POST", "/api/builder/projects/import", { repoId: repo.id });
  assert.equal(project.builder.kind, "existing");
  assert.deepEqual(branches, ["me/game:relvo/vorschau"]);
  assert.deepEqual(sites, ["me/game"]);
  assert.deepEqual(deployed, ["me/game:main::live"]);
  deployed = [];
  assert.equal((await call("POST", "/api/builder/projects/import", { repoId: repo.id })).status, 409, "nicht doppelt");

  const run = await ok("POST", `/api/builder/projects/${project.id}/chat`, { message: "Mach den Startbildschirm dunkel" });
  assert.match(starts[0].config.instructions, /bestehendes Projekt/);
  await fromSandbox(run.id, "finish", { result: { ...greenResult, branch: "relvo/vorschau", from: "", to: "" } }, starts[0].runToken);
  assert.equal(prs.length, 0, "pro Nachricht kein Pull Request");
  assert.deepEqual(deployed, ["me/game:relvo/vorschau:abc:vorschau"]);
  assert.equal((await ok("GET", `/api/builder/projects/${project.id}`)).published, null);

  const published = await ok("POST", `/api/builder/projects/${project.id}/publish`);
  assert.equal(published.builder.prUrl, "https://github.com/me/game/pull/1");
  assert.equal(prs[0].head, "relvo/vorschau");
  assert.equal(forwarded.length, 0, "nie direkt auf main");
  await ok("POST", `/api/builder/projects/${project.id}/publish`);
  assert.equal(prs.length, 1, "ein Pull Request, der mitwächst");
});

test("Builder-Upgrades: wöchentlicher Job, Patch geht von selbst live, grössere als Karte, Zurück auf die vorherige Version", async () => {
  const project = await ok("POST", "/api/builder/projects", { name: "Café Sonne" });
  const [job] = await ok("GET", "/api/jobs");
  assert.equal(job.repoId, project.id);
  assert.deepEqual(job.schedule, { kind: "weekly", day: 1, time: "06:00" });
  await ok("POST", `/api/builder/projects/${project.id}/publish`);
  deployed = [];

  const finishUpgrade = async (pkg: string, from: string, to: string) => {
    const [agent] = await ok("GET", "/api/agents");
    const run = await ok("POST", "/api/runs", { repoId: project.id, agentId: agent.id, pkg, version: "next" });
    await fromSandbox(run.id, "finish", { result: { ...greenResult, from, to, branch: `upgrade/${pkg}-${to}` } }, starts.at(-1).runToken);
    return run;
  };

  // Patch, alles grün: gemergt, Vorschau nachgezogen, Live-Seite neu
  const patch = await finishUpgrade("zod", "3.0.0", "3.0.1");
  assert.deepEqual(merged, [1]);
  assert.deepEqual(synced, ["me/cafe-sonne:main->relvo/vorschau"]);
  assert.deepEqual(deployed, ["me/cafe-sonne:main::live"]);
  let view = await ok("GET", `/api/builder/projects/${project.id}`);
  assert.equal(view.applied[0].id, patch.id);
  assert.equal(view.applied[0].applied, "auto");
  assert.equal(view.upgrades.length, 0);

  // Grösseres Update: Karte, nichts passiert von selbst
  const minor = await finishUpgrade("next", "15.0.0", "15.1.0");
  assert.equal(merged.length, 1);
  view = await ok("GET", `/api/builder/projects/${project.id}`);
  assert.equal(view.upgrades[0].id, minor.id);

  // Später: eine Woche weg
  await ok("POST", `/api/builder/projects/${project.id}/upgrades/${minor.id}/later`);
  assert.equal((await ok("GET", `/api/builder/projects/${project.id}`)).upgrades.length, 0);

  // Übernehmen
  await ok("POST", `/api/builder/projects/${project.id}/upgrades/${minor.id}/apply`);
  assert.equal(merged.length, 2);
  assert.equal((await call("POST", `/api/builder/projects/${project.id}/upgrades/${minor.id}/apply`)).status, 409, "nicht doppelt");

  // Schalter aus: auch Patches werden zur Karte
  await ok("PUT", `/api/builder/projects/${project.id}/auto-patches`, { on: false });
  await finishUpgrade("react", "19.0.0", "19.0.1");
  assert.equal(merged.length, 2);

  // Zurück: der vorherige Live-Stand wird neu gebaut
  view = await ok("GET", `/api/builder/projects/${project.id}`);
  assert.equal(view.canRollback, true);
  await ok("POST", `/api/builder/projects/${project.id}/rollback`);
  assert.equal(deployed.at(-1), "me/cafe-sonne:main:alt:live");
});

test("Builder: App mit Login bekommt Vorlage, eigene Datenbank-Zugangsdaten und bleibt wie eine Website veröffentlichbar", async () => {
  const project = await ok("POST", "/api/builder/projects", { name: "Kundenportal", kind: "app" });
  assert.equal(project.builder.kind, "app");
  const files = created[0].files;
  assert.ok(files["lib/db.js"] && files["middleware.js"] && files["app/login/page.jsx"]);
  assert.match(files["package.json"], /@supabase\/ssr/);
  assert.match(files["AGENTS.md"], /user_id/);
  assert.equal(envs[project.builder.hostingId].DATABASE_URL, "postgres://kundenportal");
  // Ohne Angabe bleibt es eine Website, ohne Datenbank
  const site = await ok("POST", "/api/builder/projects", { name: "Nur Website" });
  assert.equal(site.builder.kind, "website");
  assert.equal(envs[site.builder.hostingId], undefined);
  assert.ok(!created[1].files["lib/db.js"]);
  await ok("POST", `/api/builder/projects/${project.id}/publish`);
  assert.equal(deployed.at(-1), "me/kundenportal:main:abc123:live");
});

test("App-Datenbank: Rollenname ist sicher für SQL, Adresse passt zum Supabase-Pooler", () => {
  assert.equal(appRole("cafe-sonne-2"), "app_cafe_sonne_2");
  assert.throws(() => appRole("x'; drop role postgres; --"));
  const url = new URL(appDatabaseUrl("postgres://postgres.abc:geheim@pooler.supabase.com:6543/postgres", "app_x", "pw"));
  assert.equal(url.username, "app_x.abc");
  assert.equal(url.password, "pw");
  assert.equal(url.port, "6543");
});

test("Builder: Handy-App mit Expo, Web-Export als Vorschau, eigene Regeln für den Agent", async () => {
  const project = await ok("POST", "/api/builder/projects", { message: "Eine Trainings-App für mein Handy", kind: "mobile" });
  assert.equal(project.builder.kind, "mobile");
  assert.deepEqual(frameworks, [null], "Vercel baut nach vercel.json, nicht als Next.js");
  const files = created[0].files;
  assert.ok(files["App.js"] && files["app.json"] && !files["app/page.jsx"]);
  assert.equal(JSON.parse(files["vercel.json"]).outputDirectory, "dist");
  assert.deepEqual(project.checks, ["npx expo export -p web"]);
  assert.match(starts[0].config.instructions, /Handy-App mit Expo/);
  assert.doesNotMatch(starts[0].config.instructions, /Next\.js/);
});

test("Builder: Projekt löschen entfernt Job und Vercel-Projekt, ein bestehendes Repo bleibt in den Upgrades", async () => {
  const site = await ok("POST", "/api/builder/projects", { name: "Weg damit" });
  const run = await ok("POST", `/api/builder/projects/${site.id}/chat`, { message: "Hallo" });
  assert.equal((await call("DELETE", `/api/builder/projects/${site.id}`)).status, 409, "nicht, solange Lenzo arbeitet");
  await ok("POST", `/api/runs/${run.id}/cancel`);
  await ok("DELETE", `/api/builder/projects/${site.id}`);
  assert.deepEqual(removed, [site.builder.hostingId]);
  assert.equal((await ok("GET", "/api/jobs")).length, 0);
  assert.equal((await ok("GET", "/api/builder/projects")).length, 0);

  const { repo } = await setup();
  hasWorkflow = true;
  const existing = await ok("POST", "/api/builder/projects/import", { repoId: repo.id });
  await ok("DELETE", `/api/builder/projects/${existing.id}`);
  const still = (await ok("GET", "/api/repos")).find((r: any) => r.id === repo.id);
  assert.ok(still && !still.builder, "bleibt als normales Repo");
});

test("Dev-Modus: Einstellung pro Konto, Nachricht mit anderem Agent, fremder Agent wird abgelehnt", async () => {
  assert.equal((await ok("PUT", "/api/settings", { devMode: true })).devMode, true);
  const project = await ok("POST", "/api/builder/projects", { name: "Dev" });
  const other = await ok("POST", "/api/agents", { name: "Zweiter", model: "claude-x", budgetUsd: 1, rounds: 1, maxTurns: 5, allowedTools: ["Read"], instructions: "" });
  const run = await ok("POST", `/api/builder/projects/${project.id}/chat`, { message: "Test", agentId: other.id });
  assert.equal(run.agentId, other.id);
  assert.equal(starts[0].config.model, "claude-x");
  assert.equal((await call("POST", `/api/builder/projects/${project.id}/chat`, { message: "Test", agentId: "gibt-es-nicht" })).status, 404);
});

test("Handy-Nachrichten: nur bekannte Push-Dienste, Meldung bei fertigem Lauf, abgemeldete Geräte verschwinden", async () => {
  const keys = { p256dh: "a", auth: "b" };
  assert.equal((await call("POST", "/api/push/subscribe", { subscription: { endpoint: "https://169.254.169.254/x", keys } })).status, 400, "keine beliebigen Adressen");
  assert.equal((await call("POST", "/api/push/subscribe", { subscription: { endpoint: "http://fcm.googleapis.com/x", keys } })).status, 400);
  await ok("POST", "/api/push/subscribe", { subscription: { endpoint: "https://fcm.googleapis.com/neu", keys } });
  await ok("POST", "/api/push/subscribe", { subscription: { endpoint: "https://fcm.googleapis.com/alt", keys } });
  assert.equal((await ok("GET", "/api/push/key")).key, "pub");

  const project = await ok("POST", "/api/builder/projects", { name: "Meldung" });
  const run = await ok("POST", `/api/builder/projects/${project.id}/chat`, { message: "Los" });
  await fromSandbox(run.id, "finish", { result: { ...greenResult, branch: "relvo/vorschau", from: "", to: "" } }, starts[0].runToken);
  assert.equal(pushed.length, 2);
  assert.match(pushed[0].message.body, /Fertig/);
  assert.equal(pushed[0].message.url, `/app#/builder/${project.id}`);

  // Das abgemeldete Gerät bekommt nichts mehr
  pushed = [];
  const second = await ok("POST", `/api/builder/projects/${project.id}/chat`, { message: "Noch mal" });
  await fromSandbox(second.id, "finish", { result: { ...greenResult, branch: "relvo/vorschau", from: "", to: "" } }, starts[1].runToken);
  assert.deepEqual(pushed.map((p) => p.endpoint), ["https://fcm.googleapis.com/neu"]);
});

test("Kostenschutz: Pause nach Fehlversuchen, Monatslimit pro Projekt auch für Updates, Spanne aus bisherigen Nachrichten", async () => {
  const project = await ok("POST", "/api/builder/projects", { name: "Budget" });
  const failed = (id: string, cost = 0) => db.put("run", id, { id, owner: "user_1", repoId: project.id, agentId: "a", builder: true, status: "error", checks: [], checkResults: [], rounds: 1, costUsd: cost, createdAt: new Date().toISOString(), finishedAt: new Date().toISOString(), pkg: "x", version: "auftrag", trigger: "manual" });
  for (const id of ["f1", "f2", "f3"]) await failed(id, 0.1);
  const stopped = await call("POST", `/api/builder/projects/${project.id}/chat`, { message: "Nochmal" });
  assert.equal(stopped.status, 409);
  assert.match((stopped.body as any).error, /gescheitert/);
  const view = await ok("GET", `/api/builder/projects/${project.id}`);
  assert.equal(view.limits.failStreak, 3);
  assert.deepEqual(view.limits.estimate, { low: 0.1, high: 0.1 });
  assert.equal(view.limits.perMessageUsd, 2);

  const retried = await ok("POST", `/api/builder/projects/${project.id}/chat`, { message: "Nochmal", retry: true });
  await ok("POST", `/api/runs/${retried.id}/cancel`);

  // Upgrade-Kosten zählen mit: das Monatslimit (3 $) ist erreicht
  await db.put("run", "teuer", { id: "teuer", owner: "user_1", repoId: project.id, agentId: "a", status: "green", checks: [], checkResults: [], rounds: 1, costUsd: 3, createdAt: new Date().toISOString(), pkg: "next", version: "next", trigger: "schedule" });
  const capped = await call("POST", `/api/builder/projects/${project.id}/chat`, { message: "Mehr", retry: true });
  assert.equal(capped.status, 429);
  assert.match((capped.body as any).error, /Monatslimit/);
  const [job] = await ok("GET", "/api/jobs");
  assert.deepEqual(await ok("POST", `/api/jobs/${job.id}/run`), [], "auch der Update-Job pausiert");
});

test("Versionen und Schutz: alte Version als neuer Commit, geschützte Pfade gehen an den Agent, unsichere Pfade nicht", async () => {
  const project = await ok("POST", "/api/builder/projects", { name: "Schutz" });
  assert.equal((await call("PUT", `/api/builder/projects/${project.id}/protected`, { paths: ["../geheim"] })).status, 400);
  assert.equal((await call("PUT", `/api/builder/projects/${project.id}/protected`, { paths: ["/etc/passwd"] })).status, 400);
  await ok("PUT", `/api/builder/projects/${project.id}/protected`, { paths: ["lib/auth.js", "app/impressum/*"] });
  const run = await ok("POST", `/api/builder/projects/${project.id}/chat`, { message: "Los" });
  assert.deepEqual(starts[0].config.protectedPaths, ["lib/auth.js", "app/impressum/*"]);
  assert.equal(starts[0].config.guardDeletions, true);
  assert.equal((await call("POST", `/api/builder/projects/${project.id}/restore/${run.id}`)).status, 409, "nicht während Lenzo arbeitet");
  await fromSandbox(run.id, "finish", { result: { ...greenResult, branch: "relvo/vorschau", from: "", to: "" } }, starts[0].runToken);
  deployed = [];
  await ok("POST", `/api/builder/projects/${project.id}/restore/${run.id}`);
  assert.deepEqual(restored, ["me/schutz:relvo/vorschau:abc"]);
  assert.deepEqual(deployed, ["me/schutz:relvo/vorschau:wieder1:vorschau"]);
});

test("Funktioniert-Beweis: Modus je Projektart, Screenshots werden geprüft, alte werden aufgeräumt", async () => {
  const site = await ok("POST", "/api/builder/projects", { name: "Beweis" });
  const shot = { label: "desktop", jpeg: "QUJD" };
  const finish = async (i: number, proof: unknown) => {
    await new Promise((r) => setTimeout(r, 3)); // eindeutige Reihenfolge nach Zeit
    const run = await ok("POST", `/api/builder/projects/${site.id}/chat`, { message: `Nachricht ${i}`, retry: true });
    await fromSandbox(run.id, "finish", { result: { ...greenResult, costUsd: 0, branch: "relvo/vorschau", from: "", to: "", proof } }, starts.at(-1).runToken);
    return run;
  };
  const first = await finish(0, { shots: [shot], pages: 3, problems: ["Link ohne Ziel: «Kaufen»"] });
  assert.equal(starts[0].config.proof, "next");
  const detail = await ok("GET", `/api/runs/${first.id}`);
  assert.equal(detail.proof.pages, 3);
  assert.equal(detail.proof.shots[0].jpeg, "QUJD");

  // Fremder Inhalt wird nicht gespeichert
  const bad = await finish(1, { shots: [{ label: "desktop", jpeg: "<script>" }, { label: "x", jpeg: "QUJD" }], pages: 1, problems: [] });
  assert.equal((await ok("GET", `/api/runs/${bad.id}`)).proof.shots.length, 0);

  for (let i = 2; i < 7; i++) await finish(i, { shots: [shot], pages: 1, problems: [] });
  assert.equal((await ok("GET", `/api/runs/${first.id}`)).proof, undefined, "ältere Screenshots sind weg");

  const app = await ok("POST", "/api/builder/projects", { name: "Mit Login", kind: "app" });
  await ok("POST", `/api/builder/projects/${app.id}/chat`, { message: "Los", retry: true });
  assert.equal(starts.at(-1).config.proof, undefined, "App mit Login läuft erst in der Vorschau");
});

test("Wächter: Ausfall startet genau eine Reparatur in der Vorschau, live geht nichts von selbst, Erholung räumt auf", async () => {
  const project = await ok("POST", "/api/builder/projects", { name: "Wache" });
  const cron = () => call("GET", "/api/cron", undefined, "Bearer cron-secret");
  // Nicht veröffentlicht: wird nicht überwacht
  probeStatus = 500;
  await cron();
  assert.equal(starts.length, 0);

  await ok("POST", `/api/builder/projects/${project.id}/publish`);
  await ok("POST", "/api/push/subscribe", { subscription: { endpoint: "https://fcm.googleapis.com/neu", keys: { p256dh: "a", auth: "b" } } });
  deployed = []; forwarded = [];
  await cron();
  assert.equal(starts.length, 1);
  assert.match(starts[0].config.task, /antwortet nicht richtig/);
  assert.equal(starts[0].config.branch, "relvo/vorschau");
  assert.match(pushed[0].message.body, /antwortet nicht/);

  await cron();
  assert.equal(starts.length, 1, "pro Ausfall nur ein Versuch");

  const runId = (await ok("GET", `/api/builder/projects/${project.id}`)).project.builder.outage.runId;
  pushed = [];
  await fromSandbox(runId, "finish", { result: { ...greenResult, branch: "relvo/vorschau", from: "", to: "" } }, starts[0].runToken);
  assert.match(pushed[0].message.body, /Korrektur ist bereit/);
  assert.deepEqual(forwarded, [], "nichts geht von selbst live");
  assert.ok(!deployed.some((d) => d.endsWith(":live")));

  probeStatus = 200;
  await cron();
  assert.equal((await ok("GET", `/api/builder/projects/${project.id}`)).project.builder.outage, undefined);
});

test("Sicherheits-Check: Geheimnisse stoppen das Veröffentlichen, Warnungen brauchen eine Bestätigung", async () => {
  const project = await ok("POST", "/api/builder/projects", { name: "Check" });
  const finish = async (i: number, security: unknown) => {
    const run = await ok("POST", `/api/builder/projects/${project.id}/chat`, { message: "Los" });
    await fromSandbox(run.id, "finish", { result: { ...greenResult, costUsd: 0, branch: "relvo/vorschau", from: "", to: "", security } }, starts[i].runToken);
    await new Promise((r) => setTimeout(r, 3));
  };
  await finish(0, [{ level: "blocker", file: ".env", text: "Datei mit Zugangsdaten liegt im Repo" }]);
  let res = await ok("POST", `/api/builder/projects/${project.id}/publish`, { ack: true });
  assert.equal(res.review.blockers.length, 1, "auch mit Bestätigung nicht");
  assert.equal(forwarded.length, 0);

  await finish(1, [{ level: "warning", file: "a.js", text: "HTML wird ungeprüft eingefügt" }]);
  res = await ok("POST", `/api/builder/projects/${project.id}/publish`, {});
  assert.equal(res.review.warnings.length, 1);
  assert.equal(forwarded.length, 0);
  res = await ok("POST", `/api/builder/projects/${project.id}/publish`, { ack: true });
  assert.ok(res.builder.publishedAt);
  assert.equal(forwarded.length, 1);
});

test("Projektgedächtnis: liegt als Datei auf dem Vorschau-Branch, der Agent bekommt die Regel", async () => {
  const project = await ok("POST", "/api/builder/projects", { name: "Merken" });
  assert.equal((await ok("GET", `/api/builder/projects/${project.id}/memory`)).text, "");
  await ok("PUT", `/api/builder/projects/${project.id}/memory`, { text: "Die Preise nie ändern" });
  assert.equal(files.get("me/merken:relvo/vorschau:PROJEKT.md"), "Die Preise nie ändern");
  assert.equal((await ok("GET", `/api/builder/projects/${project.id}/memory`)).text, "Die Preise nie ändern");
  await ok("POST", `/api/builder/projects/${project.id}/chat`, { message: "Los" });
  assert.match(starts[0].config.instructions, /PROJEKT\.md/);
  assert.equal((await call("PUT", `/api/builder/projects/${project.id}/memory`, { text: "x" })).status, 409, "nicht während Lenzo arbeitet");
});

test("Live mitschauen: nur Website, nur echte Tunnel-Adressen, Link verschwindet am Ende", async () => {
  const project = await ok("POST", "/api/builder/projects", { name: "Live" });
  assert.match(created[0].files["next.config.mjs"], /LENZO_LIVE/);
  assert.match(created[0].files[".gitignore"], /\.next-live/);
  const run = await ok("POST", `/api/builder/projects/${project.id}/chat`, { message: "Los" });
  assert.equal(starts[0].config.live, true);
  const token = starts[0].runToken;
  assert.equal((await call("POST", `/api/internal/runs/${run.id}/live`, { url: "https://boese.example.com" }, `Bearer ${token}`)).status, 400);
  assert.equal((await call("POST", `/api/internal/runs/${run.id}/live`, { url: "https://a-b.trycloudflare.com" }, "Bearer falsch")).status, 401);
  assert.equal((await fromSandbox(run.id, "live", { url: "https://a-b.trycloudflare.com" }, token)).status, 200);
  assert.equal((await ok("GET", `/api/builder/projects/${project.id}`)).runs[0].liveUrl, "https://a-b.trycloudflare.com");
  assert.equal((await ok("GET", `/api/builder/projects/${project.id}`)).runs[0].status, "running", "der Link beendet den Lauf nicht");

  await fromSandbox(run.id, "finish", { result: { ...greenResult, branch: "relvo/vorschau", from: "", to: "" } }, token);
  assert.equal((await ok("GET", `/api/builder/projects/${project.id}`)).runs[0].liveUrl, undefined);

  const app = await ok("POST", "/api/builder/projects", { name: "Login", kind: "app" });
  await ok("POST", `/api/builder/projects/${app.id}/chat`, { message: "Los" });
  assert.equal(starts.at(-1).config.live, undefined);
});

test("OpenRouter: neue Projekte laufen mit dem Lenzo-Agent, alte und gewählte bleiben, was sie sind", async () => {
  const before = await ok("POST", "/api/builder/projects", { name: "Vorher" });
  openrouterKey = "sk-or-test";
  const after = await ok("POST", "/api/builder/projects", { name: "Nachher" });
  assert.equal(secrets.get("OPENROUTER_API_KEY"), "sk-or-test");
  assert.equal(before.builder.openrouter, undefined);
  assert.equal(after.builder.openrouter, true);
  assert.match(workflowYaml("https://x").toString(), /OPENROUTER_API_KEY: \$\{\{ secrets\.OPENROUTER_API_KEY \}\}/);

  const first = await ok("POST", `/api/builder/projects/${after.id}/chat`, { message: "Los" });
  assert.equal(starts[0].config.provider, "opencode");
  assert.match(starts[0].config.model, /^openrouter\/deepseek\//);
  await ok("POST", `/api/runs/${first.id}/cancel`);
  const agentsNow = await ok("GET", "/api/agents");
  assert.equal(agentsNow.filter((a: any) => a.name === "Lenzo").length, 1);

  // Projekt von vorher hat Schlüssel und Workflow nicht: bleibt beim bisherigen Agent
  const old = await ok("POST", `/api/builder/projects/${before.id}/chat`, { message: "Los" });
  assert.equal(starts[1].config.provider, "claude");
  await ok("POST", `/api/runs/${old.id}/cancel`);

  // Eine Wahl in den Einstellungen geht vor
  const claude = agentsNow.find((a: any) => a.name !== "Lenzo");
  await ok("PUT", "/api/settings", { defaultAgentId: claude.id });
  await ok("POST", `/api/builder/projects/${after.id}/chat`, { message: "Los" });
  assert.equal(starts[2].config.provider, "claude");
  assert.equal((await ok("GET", "/api/agents")).filter((a: any) => a.name === "Lenzo").length, 1, "nicht doppelt angelegt");
});
