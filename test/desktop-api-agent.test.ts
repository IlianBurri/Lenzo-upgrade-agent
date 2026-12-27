import assert from "node:assert/strict";
import { test } from "node:test";
import { applyEdit, buildBody, parseResponse, textToolCall, permissionView, resolvePath, runTurn, type Msg } from "../desktop/src/apiAgent.ts";
import { decide, DEFAULT_PERMS } from "../desktop/src/permissions.ts";

const history: Msg[] = [
  { role: "user", content: "Lies die README" },
  { role: "assistant", content: "Mach ich.", calls: [{ id: "t1", name: "read_file", input: { path: "README.md" } }, { id: "t2", name: "search", input: { query: "TODO" } }] },
  { role: "tool", id: "t1", name: "read_file", content: "# Hallo" },
  { role: "tool", id: "t2", name: "search", content: "nichts", isError: true },
];

test("Anthropic-Format: Werkzeug-Ergebnisse in einer Nachricht, System getrennt", () => {
  const b = buildBody("anthropic", "claude-sonnet-5-5", "SYS", history, 0.4) as any;
  assert.equal(b.system, "SYS");
  assert.equal(b.temperature, 0.4);
  assert.equal(b.messages.length, 3);
  assert.deepEqual(b.messages[1].content.map((x: any) => x.type), ["text", "tool_use", "tool_use"]);
  assert.deepEqual(b.messages[2].content.map((x: any) => x.tool_use_id), ["t1", "t2"]);
  assert.equal(b.messages[2].content[1].is_error, true);
  assert.equal(b.tools.length, 19, "15 Grundwerkzeuge und 4 für das Wissen");
});

test("OpenAI-Format (auch OpenRouter, Gemini, Ollama)", () => {
  const b = buildBody("openrouter", "google/gemini-2.5-pro", "SYS", history, 0.7) as any;
  assert.equal(b.messages[0].role, "system");
  assert.equal(b.messages[2].tool_calls[0].function.arguments, JSON.stringify({ path: "README.md" }));
  assert.equal(b.messages[3].role, "tool");
  assert.match(b.messages[4].content, /^FEHLER/);
  assert.equal(b.temperature, 0.7);
  assert.equal((buildBody("openai", "gpt-5", "S", [], 0.7) as any).temperature, undefined);
});

test("Antworten lesen", () => {
  const a = parseResponse("anthropic", { content: [{ type: "text", text: "Ok" }, { type: "tool_use", id: "x", name: "run_command", input: { command: "npm test" } }], usage: { input_tokens: 10, output_tokens: 5 } });
  assert.deepEqual(a, { text: "Ok", calls: [{ id: "x", name: "run_command", input: { command: "npm test" } }], usage: { input: 10, output: 5 } });
  const o = parseResponse("ollama", { choices: [{ message: { content: null, tool_calls: [{ id: "c", function: { name: "read_file", arguments: "{\"path\":\"a.ts\"}" } }, { function: { name: "x", arguments: "kaputt{" } }] } }] });
  assert.equal(o.calls[0].input.path, "a.ts");
  assert.equal(o.calls[1].id, "call_1");
  assert.ok("_kaputt" in o.calls[1].input);
});

test("Rechte greifen wie bei Claude Code", () => {
  const perms = { ...DEFAULT_PERMS, dateien: "frei" as const };
  const v = (name: string, input: Record<string, unknown>) => permissionView({ id: "1", name, input });
  assert.equal(decide(perms, v("read_file", { path: "a" }).tool, {}), "allow");
  assert.equal(decide(perms, v("edit_file", { path: "a" }).tool, {}), "allow");
  const bash = v("run_command", { command: "git push" });
  assert.equal(decide(perms, bash.tool, bash.input), "ask");
  assert.equal(decide({ ...perms, web: "aus" }, v("fetch_url", { url: "x" }).tool, {}), "deny");
});

test("Schleife: Werkzeug, Freigabe abgelehnt, Ende", async () => {
  const answers = [
    { content: [{ type: "tool_use", id: "a", name: "read_file", input: { path: "x" } }, { type: "tool_use", id: "b", name: "run_command", input: { command: "rm -rf /" } }] },
    { content: [{ type: "text", text: "Fertig." }] },
  ];
  const ran: string[] = [], asked: unknown[] = [], ended: unknown[] = [];
  const r = await runTurn({
    provider: "anthropic", model: "m", system: "s", history: [{ role: "user", content: "los" }],
    llm: async () => answers.shift(),
    exec: async (c) => { ran.push(c.name); return "Inhalt"; },
    decide: (v, call) => { asked.push(call); return v.tool === "Read" ? "allow" : "ask"; },
    ask: async () => false,
    onTool: (call) => { ended.push(call); },
  });
  assert.deepEqual(ran, ["read_file"]);
  // Der Chat verbindet Entscheid und Schritt über genau dieses Objekt
  assert.ok(ended.length === 2 && ended.every((c, i) => c === asked[i]));
  assert.equal(r.text, "Fertig.");
  assert.equal(r.steps, 2);
  const results = r.history.filter((m) => m.role === "tool");
  assert.deepEqual(results.map((m) => (m as any).isError ?? false), [false, true]);
});

test("Edit und Pfade", () => {
  assert.equal(applyEdit("a b c", "b", "X"), "a X c");
  assert.throws(() => applyEdit("a b b", "b", "X"), /mehrmals/);
  assert.throws(() => applyEdit("a", "z", "X"), /nicht gefunden/);
  assert.equal(resolvePath("/p/proj", "./src/a.ts"), "/p/proj/src/a.ts");
  assert.equal(resolvePath("/p/proj/", ""), "/p/proj/");
  assert.equal(resolvePath("/p/proj", "/etc/passwd"), "/etc/passwd");
});

test("Aufruf als Text (kleine lokale Modelle)", () => {
  const r = parseResponse("ollama", { choices: [{ message: { content: '```json\n{"name": "read_file", "arguments": {"path": "a.txt"}}\n```' } }] });
  assert.equal(r.calls[0].name, "read_file");
  assert.equal(r.calls[0].input.path, "a.txt");
  assert.equal(r.text, "");
  assert.equal(textToolCall('Hier: {"name": "read_file"}'), null);
  assert.equal(textToolCall('{"name": "rm_everything", "arguments": {}}'), null);
});
