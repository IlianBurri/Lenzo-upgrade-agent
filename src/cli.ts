#!/usr/bin/env node
// lenzo-upgrade <paket> [version] [--repo pfad] [--check "befehl"] [--dry-run]
// lenzo-upgrade serve [--port 4317]
import { parseArgs } from "node:util";
import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { runUpgrade } from "./upgrade.js";
import { env } from "./env.js";

const HELP = `
Lenzo – baut Library-Updates inklusive Breaking Changes selbst ein

Verwendung:
  lenzo-upgrade <paket> [version] [optionen]
  lenzo-upgrade serve [--port 4317]     Weboberfläche (Repos, Agents, Zeitplan, Reports)

Beispiele:
  lenzo-upgrade three --repo ../emberfall --check "node scripts/smoke.mjs" --dry-run
  lenzo-upgrade three next --repo ../emberfall       # nur bis zur nächsten Version
  lenzo-upgrade zod 4.7.0 --repo ../Hoverwing-Agent-First-IDE --worktree

Optionen:
  --repo <pfad>       Projektordner (Standard: aktueller Ordner)
  --check <befehl>    Eigener Check, mehrfach möglich (Standard: typecheck/lint/test/build aus package.json)
  --rounds <n>        Wie oft der Agent maximal nachbessern darf (Standard: 3)
  --model <name>      Modell (Standard: Voreinstellung des Anbieters)
  --provider <name>   claude (Standard) oder codex
  --budget <usd>      Maximale Kosten für den ganzen Lauf in Dollar (Standard: 2)
  --worktree          In eigenem Git-Worktree arbeiten (dein Checkout bleibt unberührt)
  --dry-run           Nur anzeigen, was passieren würde (holt Changelog, ändert nichts)
  --no-commit         Änderungen nicht committen
  --port <n>          Nur für serve (Standard: 4317 oder LENZO_PORT)
  --host <adresse>    Nur für serve: 0.0.0.0 für Server/Docker (braucht LENZO_PASSWORD)
  -h, --help          Diese Hilfe
`;

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      repo: { type: "string", default: "." },
      check: { type: "string", multiple: true },
      rounds: { type: "string", default: "3" },
      model: { type: "string" },
      provider: { type: "string", default: "claude" },
      budget: { type: "string", default: "2" },
      worktree: { type: "boolean", default: false },
      "dry-run": { type: "boolean", default: false },
      "no-commit": { type: "boolean", default: false },
      port: { type: "string", default: env("PORT") ?? "4317" },
      host: { type: "string" },
      help: { type: "boolean", short: "h", default: false },
    },
  });

  const [pkg, wanted = "latest"] = positionals;
  if (values.help || !pkg) return console.log(HELP);

  if (pkg === "serve") {
    const { startServer } = await import("./server/index.js");
    return startServer({ port: Number(values.port), host: values.host });
  }

  const budget = Number(values.budget);
  if (!(budget > 0)) throw new Error(`--budget muss eine Zahl grösser 0 sein, nicht "${values.budget}".`);
  if (values.worktree && values["no-commit"]) {
    throw new Error("--worktree und --no-commit zusammen geht nicht: Der Worktree wird am Ende entfernt.");
  }

  const result = await runUpgrade({
    repo: values.repo!,
    pkg,
    version: wanted,
    checks: values.check,
    rounds: Number(values.rounds),
    budgetUsd: budget,
    model: values.model,
    provider: values.provider === "codex" ? "codex" : "claude",
    dryRun: values["dry-run"],
    commit: !values["no-commit"],
    worktreeDir: values.worktree ? path.join(mkdtempSync(path.join(os.tmpdir(), "lenzo-")), "wt") : undefined,
  });

  if (result.status === "dry-run") {
    console.log("\n--- Dry Run: Auszug Release Notes ---\n" + (result.changelog ?? "").slice(0, 2000) + "\n…");
    return console.log("\nNichts geändert. Ohne --dry-run starten, um das Upgrade durchzuführen.");
  }
  if (result.diffStat) console.log("\n" + result.diffStat);
  if (result.branch) {
    console.log(`Report: .lenzo/${result.branch.replace(/\//g, "_")}.md (im Branch ${result.branch})`);
    console.log(values.worktree
      ? `Rückgängig: git branch -D ${result.branch}`
      : `Rückgängig: git checkout - && git branch -D ${result.branch}`);
  }
  if (result.status === "red") process.exitCode = 2;
}

main().catch((err) => {
  console.error(`\nFehler: ${err instanceof Error ? err.message : err}`);
  process.exit(1);
});
