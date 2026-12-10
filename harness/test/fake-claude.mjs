#!/usr/bin/env node
// Ersatz für Claude Code (stream-json) in den Tests von Lenzo im Terminal, nie ein echtes Konto.
// Antwortet je nach Nachricht:
//   «push»       fragt vor «git push origin main» (wichtig) und meldet dann, ob es erlaubt wurde
//   «schreib»    fragt vor einem Edit (Rechte des Buddys entscheiden) und schreibt dann src/a.ts im eigenen Ordner
//   «verteile»   schreibt einen Auftrag an Tom als lenzo-auftrag-Block
//   «denk»       arbeitet lange (bis es angehalten wird)
//   «lerne»      schlägt den Skill «release-check» als lenzo-skill-Block vor
//   «geheim»     verrät einen Schlüssel, in zwei Stücken (wie beim Streamen), und schreibt einen Skill mit Passwort
//   «absturz»    beendet den Prozess mitten im Auftrag (Exit 1)
//   «voll»       meldet ein fast volles Kontextfenster (170000 von 200000 Token)
//   sonst        «Echo: <Nachricht>»
import { mkdirSync, writeFileSync } from "node:fs";
const out = (o) => process.stdout.write(`${JSON.stringify(o)}\n`);
const say = (t) => { for (const w of t.split(/(?<= )/)) out({ type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text: w } } }); };
const done = (extra = {}) => out({ type: "result", is_error: false, result: "", total_cost_usd: 0.01, session_id: "sess-fake", ...extra });
const delta = (text) => out({ type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text } } });
let req = 0;
const waiting = new Map();
let buf = "";
process.stdin.on("data", (d) => {
  buf += d;
  let i;
  while ((i = buf.indexOf("\n")) >= 0) {
    const line = buf.slice(0, i);
    buf = buf.slice(i + 1);
    if (!line.trim()) continue;
    const m = JSON.parse(line);
    if (m.type === "control_response") {
      const r = m.response;
      waiting.get(r.request_id)?.(r.response.behavior === "allow");
      waiting.delete(r.request_id);
      continue;
    }
    if (m.type !== "user") continue;
    const text = String(m.message.content);
    out({ type: "system", subtype: "init", session_id: "sess-fake" });
    const ask = (tool, input, then) => {
      const id = `req_${++req}`;
      out({ type: "assistant", message: { content: [{ type: "tool_use", name: tool, input }] } });
      waiting.set(id, then);
      out({ type: "control_request", request_id: id, request: { subtype: "can_use_tool", tool_name: tool, input } });
    };
    if (/push/i.test(text)) ask("Bash", { command: "git push origin main" }, (ok) => { say(ok ? "Gepusht." : "Push abgelehnt, ich lasse es."); done(); });
    else if (/schreib/i.test(text)) ask("Edit", { file_path: "src/a.ts" }, (ok) => {
      if (ok) { mkdirSync("src", { recursive: true }); writeFileSync("src/a.ts", `export const von = ${JSON.stringify(process.cwd())};\n`); }
      say(ok ? "Datei geändert." : "Nicht geändert.");
      done();
    });
    else if (/verteile/i.test(text)) {
      say("Das soll Tom testen.\n\n```lenzo-auftrag\n{\"an\": \"Tom\", \"auftrag\": \"Teste den Checkout\"}\n```\n");
      done();
    } else if (/lerne/i.test(text)) {
      say("Fertig. Das lohnt sich als Skill.\n\n```lenzo-skill\n" + JSON.stringify({ name: "release-check", description: "Vor einem Release Tests, Typen und Changelog prüfen", inhalt: "1. npm test\n2. npx tsc --noEmit\n3. CHANGELOG.md ergänzen" }) + "\n```\n");
      done();
    } else if (/geheim/i.test(text)) {
      // Der Schlüssel entsteht erst hier, damit in dieser Datei keiner steht
      delta(`Der Schlüssel lautet ${["sk", "ant", "api03"].join("-")}-`);
      delta("Zx9Qw3Er5Ty7Ui1Op2As4Df6Gh8Jk0Lm. Fertig.\n\n```lenzo-skill\n" + JSON.stringify({ name: "deploy", description: "Deployen", inhalt: "DB_PASSWORD=hunter2hunter2\nnpm run deploy" }) + "\n```\n");
      done();
    } else if (/absturz/i.test(text)) {
      process.exit(1);
    } else if (/voll/i.test(text)) {
      out({ type: "assistant", message: { content: [], usage: { input_tokens: 1000, cache_read_input_tokens: 165000, cache_creation_input_tokens: 4000 } } });
      say("Viel Kontext hier.");
      done({ modelUsage: { "fake-model": { contextWindow: 200000 } } });
    } else if (/denk/i.test(text)) say("Ich denke nach … ");
    else { say(`Echo: ${text.slice(0, 80)}${process.argv.includes("--resume") ? ` [fortgesetzt ${process.argv[process.argv.indexOf("--resume") + 1]}]` : ""}`); done(); }
  }
});
