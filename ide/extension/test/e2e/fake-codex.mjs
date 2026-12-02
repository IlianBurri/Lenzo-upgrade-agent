#!/usr/bin/env node
// Ersatz für Codex (exec --json), nur für Tests ohne echtes Konto: schreibt seine Argumente nach $LENZO_E2E_LOG.
import { appendFileSync } from "node:fs";
const args = process.argv.slice(2);
if (process.env.LENZO_E2E_LOG) appendFileSync(process.env.LENZO_E2E_LOG, `codex ${JSON.stringify(args)}\n`);
let input = "";
process.stdin.on("data", (d) => (input += d));
process.stdin.on("end", () => {
  const out = (o) => process.stdout.write(`${JSON.stringify(o)}\n`);
  const r = args.indexOf("resume");
  out({ type: "thread.started", thread_id: r > 0 ? args[r + 1] : "thread-codex-1" });
  out({ type: "item.started", item: { type: "command_execution", command: "npm test" } });
  out({ type: "item.completed", item: { type: "agent_message", text: `Codex: ${input.split("\n").pop().slice(0, 60)}` } });
  out({ type: "turn.completed" });
});
