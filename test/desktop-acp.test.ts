import test from "node:test";
import assert from "node:assert/strict";
import { createAcpReader, harmless, smallDiff } from "../desktop/src/acpEvents.ts";
import { agentOf, AGENT_KINDS, isAcp, isApi, providerOf } from "../desktop/src/agentProfiles.ts";
import { decide, OWN_PERMS } from "../desktop/src/permissions.ts";

const up = (update: any, files?: any[]) => ({ method: "session/update", params: { sessionId: "s", update, ...(files ? { files } : {}) } });
const ask = (toolCall: any, files?: any[]) => ({ id: 1, method: "session/request_permission", params: { sessionId: "s", toolCall, ...(files ? { files } : {}) } });
const file = (rel: string, outside = false) => ({ path: `/p/${rel}`, rel, outside, kind: { type: "update" } });

test("ACP: Text und Schritte kommen in der Form von Codex an", () => {
  const r = createAcpReader("OpenCode");
  assert.equal(r.update(up({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: "Hallo" } })).text, "Hallo");
  assert.deepEqual(r.update(up({ sessionUpdate: "tool_call", toolCallId: "a", kind: "read", title: "x", status: "pending" })).events, []);
  const now = r.update(up({ sessionUpdate: "tool_call_update", toolCallId: "a", status: "in_progress", rawInput: { filePath: "a.ts" } }, [file("a.ts")]));
  assert.deepEqual(now.events, [{ type: "item.started", item: { type: "acp_tool", id: "a", tool: "Read", input: { file_path: "a.ts" } } }]);
  const end = r.update(up({ sessionUpdate: "tool_call_update", toolCallId: "a", status: "completed", content: [{ type: "content", content: { type: "text", text: "inhalt" } }] }));
  assert.equal(end.events.length, 1);
  assert.equal(end.events[0].item.aggregated_output, "inhalt");
  assert.equal(end.rogue, undefined);
  // Nochmals fertig: kein zweiter Schritt
  assert.deepEqual(r.update(up({ sessionUpdate: "tool_call_update", toolCallId: "a", status: "completed" })).events, []);
});

test("ACP: wer ohne Frage ändert oder ausführt, fällt auf", () => {
  const edit = (id: string, status: string) => up({ sessionUpdate: "tool_call_update", toolCallId: id, kind: "edit", status }, [file("a.ts")]);
  const r = createAcpReader("OpenCode");
  assert.equal(r.update(edit("a", "completed")).rogue, "a.ts");
  // Gefragt: in Ordnung
  r.reset();
  r.update(edit("b", "pending")); r.ask(ask({ toolCallId: "b", kind: "edit" }, [file("a.ts")]));
  assert.equal(r.update(edit("b", "completed")).rogue, undefined);
  // Gefragt, bevor der Schritt gemeldet war: deckt genau diesen
  r.ask(ask({ toolCallId: "c", kind: "edit" }, [file("a.ts")]));
  assert.equal(r.update(edit("c", "completed")).rogue, undefined);
  assert.equal(r.update(edit("d", "completed")).rogue, "a.ts");
  // Eigene Kennung für die Frage: deckt einen Schritt gleicher Art, ein Nein deckt keinen
  r.ask(ask({ toolCallId: "frage", kind: "edit" }, [file("a.ts")]));
  assert.equal(r.update(up({ sessionUpdate: "tool_call", toolCallId: "e", kind: "execute", status: "completed", rawInput: { command: "npm i" } })).rogue, "npm i");
  assert.equal(r.update(edit("f", "completed")).rogue, undefined);
  r.ask(ask({ toolCallId: "nein", kind: "edit" }, [file("a.ts")])); r.denied("nein");
  assert.equal(r.update(edit("g", "completed")).rogue, "a.ts");
  // Abgelehnt meldet der Agent als fehlgeschlagen
  assert.equal(r.update(edit("h", "failed")).rogue, undefined);
});

test("ACP: nur lesende Befehle gehen ohne Frage", () => {
  for (const c of ["git status", "git log --oneline -5", "cat a.ts", "ls -la"]) assert.ok(harmless(c), c);
  for (const c of ["git push", "git diff --output=x", "git log; rm a", "git status && touch x", "git diff $(x)", "npm test", "git status\nrm a", "git diff --ext-diff"]) assert.ok(!harmless(c), c);
});

test("ACP: Freigaben folgen deinen Rechten, Unklares geht immer an dich", () => {
  const r = createAcpReader("GitHub Copilot");
  const cmd = r.ask(ask({ toolCallId: "a", kind: "execute", rawInput: { command: "git push origin main" } }));
  assert.equal(cmd.tool, "Bash");
  assert.equal(decide({ ...OWN_PERMS, befehle: "frei" }, cmd.tool, cmd.input), "ask");
  assert.ok(!cmd.force && !cmd.read);
  assert.ok(r.ask(ask({ toolCallId: "b", kind: "execute", rawInput: { command: "cat a" } })).read);
  // Ohne Befehl im Klartext oder in einem anderen Ordner
  assert.ok(r.ask(ask({ toolCallId: "c", kind: "execute", title: "cat a" })).force);
  assert.ok(r.ask(ask({ toolCallId: "d", kind: "execute", rawInput: { command: "cat a", cwd: "/etc" } })).force);
  // Ausserhalb des Projekts oder ohne Datei
  assert.equal(r.ask(ask({ toolCallId: "e", kind: "edit" }, [file("a.ts")])).force, false);
  assert.ok(r.ask(ask({ toolCallId: "f", kind: "edit" }, [file("/etc/hosts", true)])).force);
  assert.ok(r.ask(ask({ toolCallId: "g", kind: "edit" })).force);
  const odd = r.ask(ask({ toolCallId: "h", kind: "other", title: "external_directory" }));
  assert.ok(odd.force && !odd.read);
});

test("ACP: kleiner Vergleich zeigt nur, was sich ändert", () => {
  assert.equal(smallDiff("a\nb\nc", "a\nB\nc"), "@@ -2 +2 @@\n-b\n+B");
  assert.equal(smallDiff("", "neu"), "@@ -1 +1 @@\n+neu");
});

test("Anbieter: hin und zurück, nur echte API-Anbieter brauchen einen Schlüssel", () => {
  for (const [k] of AGENT_KINDS) assert.equal(agentOf(providerOf(k)), k);
  assert.deepEqual(AGENT_KINDS.map(([k]) => k).filter(isAcp), ["copilot", "opencode"]);
  assert.ok(!isApi("copilot") && !isApi("opencode") && !isApi("codex") && isApi("openai") && isApi("ollama"));
});
