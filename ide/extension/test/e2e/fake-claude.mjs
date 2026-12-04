#!/usr/bin/env node
// Ersatz für Claude Code (stream-json), nur für Tests ohne echtes Konto: meldet eine Sitzung, antwortet kurz
// und schreibt seine Argumente nach $LENZO_E2E_LOG (ohne den Systemprompt).
import { appendFileSync } from "node:fs";
const args = process.argv.slice(2);
if (process.env.LENZO_E2E_LOG) appendFileSync(process.env.LENZO_E2E_LOG, `claude ${JSON.stringify(args.filter((_, i) => args[i - 1] !== "--append-system-prompt"))}\n`);
const out = (o) => process.stdout.write(`${JSON.stringify(o)}\n`);
let buf = "";
process.stdin.on("data", (d) => {
  buf += d;
  let i;
  while ((i = buf.indexOf("\n")) >= 0) {
    const line = buf.slice(0, i);
    buf = buf.slice(i + 1);
    if (!line.trim()) continue;
    const m = JSON.parse(line);
    if (m.type !== "user") continue;
    out({ type: "system", subtype: "init", session_id: "sess-claude-1" });
    for (const w of `Claude: ${String(m.message.content).slice(0, 60)}`.split(/(?<= )/)) out({ type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text: w } } });
    out({ type: "result", is_error: false, result: "", total_cost_usd: 0.001, session_id: "sess-claude-1" });
  }
});
