#!/usr/bin/env node
// upgrade-agent <paket> [version] [--repo pfad] [--check "befehl"] [--dry-run]
import { parseArgs } from "node:util";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { registryInfo, currentVersion, fetchChangelog } from "./changelog.js";
import {
  detectPackageManager, findDependency, bumpDependency, installCommand, detectChecks,
} from "./project.js";
import { run, runChecks, git, type CheckResult } from "./shell.js";
import { runAgent } from "./agent.js";

const HELP = `
upgrade-agent – baut Library-Updates inklusive Breaking Changes selbst ein

Verwendung:
  upgrade-agent <paket> [version] [optionen]

Beispiele:
  upgrade-agent three --repo ../emberfall --check "node scripts/smoke.mjs" --dry-run
  upgrade-agent zod 4.7.0 --repo ../Hoverwing-Agent-First-IDE

Optionen:
  --repo <pfad>       Projektordner (Standard: aktueller Ordner)
  --check <befehl>    Eigener Check, mehrfach möglich (Standard: typecheck/lint/test/build aus package.json)
  --rounds <n>        Wie oft der Agent maximal nachbessern darf (Standard: 3)
  --model <name>      Claude-Modell (Standard: Voreinstellung des SDK)
  --budget <usd>      Maximale Kosten für den ganzen Lauf in Dollar (Standard: 2)
  --dry-run           Nur anzeigen, was passieren würde (holt Changelog, ändert nichts)
  --no-commit         Änderungen nicht committen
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
      budget: { type: "string", default: "2" },
      "dry-run": { type: "boolean", default: false },
      "no-commit": { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
  });

  const [pkg, wanted = "latest"] = positionals;
  if (values.help || !pkg) return console.log(HELP);

  const root = path.resolve(values.repo!);
  const pm = detectPackageManager(root);
  const locations = findDependency(root, pkg);
  if (locations.length === 0) throw new Error(`${pkg} kommt in keiner package.json in ${root} vor.`);

  // 1) Versionen herausfinden
  const info = await registryInfo(pkg);
  const from = currentVersion(locations[0].spec, info.versions);
  const to = wanted === "latest" ? info.latest : wanted;
  if (!from) throw new Error(`Konnte aktuelle Version aus "${locations[0].spec}" nicht lesen.`);
  if (!info.versions.includes(to)) throw new Error(`Version ${to} von ${pkg} gibt es nicht.`);
  if (from === to) return console.log(`✅ ${pkg} ist schon auf ${to}. Nichts zu tun.`);

  const checks = values.check?.length ? values.check : detectChecks(root, pm);

  console.log(`\n📦 ${pkg}: ${from} → ${to}   (${pm}, ${locations.length} package.json)`);
  locations.forEach((l) => console.log(`   • ${path.relative(root, l.file)} (${l.field}: ${l.spec})`));
  console.log(`🧪 Checks: ${checks.length ? checks.join(" · ") : "KEINE – nutze --check, sonst kann der Agent nichts prüfen!"}`);

  // 2) Changelog holen
  console.log("\n📰 Hole Release Notes …");
  const changelog = await fetchChangelog(pkg, from, to, info);
  console.log(`   ${changelog.length} Zeichen Release Notes gefunden.`);

  if (values["dry-run"]) {
    console.log("\n--- Dry Run: Auszug Release Notes ---\n" + changelog.slice(0, 2000) + "\n…");
    return console.log("\nNichts geändert. Ohne --dry-run starten, um das Upgrade durchzuführen.");
  }

  // 3) Sauberer Git-Stand + eigener Branch
  if (git(["status", "--porcelain"], root)) {
    throw new Error("Im Repo gibt es ungespeicherte Änderungen. Bitte zuerst committen oder stashen.");
  }
  const branch = `upgrade/${pkg.replace(/[@/]/g, "-").replace(/^-/, "")}-${to}`;
  git(["checkout", "-b", branch], root);
  console.log(`\n🌿 Branch: ${branch}`);

  // 4) Version anheben + installieren
  locations.forEach((l) => bumpDependency(l, pkg, to));
  console.log(`⬆️  ${installCommand(pm)} …`);
  const install = run(installCommand(pm), root);
  if (!install.ok) throw new Error("Installation fehlgeschlagen:\n" + install.output);

  // 5) Checks → Agent → Checks … bis grün oder Runden aufgebraucht
  console.log("\n🧪 Checks nach dem Update:");
  let results = runChecks(checks, root);
  let failures = results.filter((r) => !r.ok);
  const summaries: string[] = [];
  let totalCost = 0;
  const maxRounds = Number(values.rounds);
  const budget = Number(values.budget);
  if (!(budget > 0)) throw new Error(`--budget muss eine Zahl grösser 0 sein, nicht "${values.budget}".`);

  for (let round = 1; round <= maxRounds; round++) {
    // Runde 1 läuft immer (auch wenn alles grün ist), damit veraltete APIs gefunden werden.
    if (round > 1 && failures.length === 0) break;
    // Das Budget gilt für den ganzen Lauf, jede Runde bekommt nur, was noch übrig ist.
    const remaining = budget - totalCost;
    if (remaining <= 0.01) {
      console.log(`\n💸 Budget von $${budget.toFixed(2)} aufgebraucht – keine weitere Runde.`);
      break;
    }
    console.log(`\n🤖 Agent – Runde ${round}/${maxRounds} (${failures.length} fehlgeschlagene Checks, Restbudget $${remaining.toFixed(2)})`);
    const outcome = await runAgent({
      cwd: root, pkg, from, to, changelog, checks, failures, round,
      maxTurns: 60, maxBudgetUsd: remaining, model: values.model,
    });
    summaries.push(outcome.summary);
    totalCost += outcome.costUsd;

    console.log("\n🧪 Checks nach Runde", round);
    results = runChecks(checks, root); // selbst prüfen, nicht dem Agent glauben
    failures = results.filter((r) => !r.ok);
  }

  // 6) Report + Commit
  const report = buildReport(pkg, from, to, results, summaries, totalCost);
  const reportDir = path.join(root, ".upgrade-agent");
  mkdirSync(reportDir, { recursive: true });
  const reportFile = path.join(reportDir, `${branch.replace(/\//g, "_")}.md`);
  writeFileSync(reportFile, report);

  const ok = failures.length === 0;
  if (!values["no-commit"]) {
    git(["add", "-A"], root);
    git(["commit", "-m", `chore(deps): upgrade ${pkg} ${from} → ${to}${ok ? "" : " (WIP, Checks rot)"}`], root);
  }

  console.log("\n" + git(["diff", "--stat", "HEAD~1"], root));
  console.log(`\n${ok ? "✅ Fertig – alle Checks grün." : "⚠️  Nicht alle Checks grün – bitte Report ansehen."}`);
  console.log(`📄 Report: ${path.relative(process.cwd(), reportFile)}`);
  console.log(`💸 Kosten: ca. $${totalCost.toFixed(2)}`);
  console.log(`↩️  Rückgängig: git checkout - && git branch -D ${branch}`);
}

function buildReport(pkg: string, from: string, to: string, results: CheckResult[], summaries: string[], cost: number) {
  return `# Upgrade ${pkg}: ${from} → ${to}

## Checks
${results.map((r) => `- ${r.ok ? "✅" : "❌"} \`${r.command}\``).join("\n") || "- (keine)"}

## Was der Agent gemacht hat
${summaries.map((s, i) => `### Runde ${i + 1}\n${s}`).join("\n\n")}

---
Kosten: ca. $${cost.toFixed(2)} · erstellt von upgrade-agent
`;
}

main().catch((err) => {
  console.error(`\n❌ ${err instanceof Error ? err.message : err}`);
  process.exit(1);
});
