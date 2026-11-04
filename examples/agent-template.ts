// Vorlage für einen eigenen "Fix-Loop"-Agent.
// Kopieren, die drei markierten Stellen anpassen, fertig.
//
//   npx tsx examples/agent-template.ts /pfad/zum/projekt
//
import { query } from "@anthropic-ai/claude-agent-sdk";
import { spawnSync } from "node:child_process";

const cwd = process.argv[2] ?? process.cwd();

// ① WAS soll der Agent erreichen?
const GOAL = "Behebe alle ESLint-Fehler im Projekt, ohne Regeln zu deaktivieren.";

// ② WIE prüfst du, ob er fertig ist? (Exit-Code 0 = erfolgreich)
const CHECK = "npm run lint";

// ③ WAS darf er?
const TOOLS = ["Read", "Edit", "Glob", "Grep", "Bash"];

const MAX_ROUNDS = 3;

function check() {
  const r = spawnSync(CHECK, { cwd, shell: true, encoding: "utf8" });
  const output = `${r.stdout}\n${r.stderr}`.slice(-10_000);
  return { ok: r.status === 0, output };
}

let state = check();
let cost = 0;

for (let round = 1; round <= MAX_ROUNDS && !state.ok; round++) {
  console.log(`\n🤖 Runde ${round}`);
  const prompt = `${GOAL}

Regeln:
- Nur nötige Änderungen, kein Refactoring.
- Prüfe dich selbst mit: ${CHECK}
- Am Ende: eine Zeile pro geänderte Datei, was und warum.

Aktuelle Fehler:
\`\`\`
${state.output}
\`\`\``;

  for await (const msg of query({ prompt, options: { cwd, allowedTools: TOOLS, permissionMode: "acceptEdits", maxTurns: 40 } })) {
    if (msg.type === "assistant") {
      for (const b of msg.message.content) if (b.type === "tool_use") console.log(`  🔧 ${b.name}`);
    }
    if (msg.type === "result") {
      cost += msg.total_cost_usd ?? 0;
      if (msg.subtype === "success") console.log(msg.result);
    }
  }
  state = check(); // selbst prüfen – nicht dem Agent glauben
}

console.log(state.ok ? "\n✅ Geschafft" : "\n⚠️ Nicht geschafft", `– Kosten ca. $${cost.toFixed(2)}`);
