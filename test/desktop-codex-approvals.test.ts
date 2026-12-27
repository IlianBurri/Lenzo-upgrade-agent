import test from "node:test";
import assert from "node:assert/strict";
import { changedFiles, plainRead, readAsk, ruleSummary, toExecEvent, unwrapShell } from "../desktop/src/codexApprovals.ts";
import { classify, codexFull, decide, describe, DEFAULT_PERMS, OWN_PERMS } from "../desktop/src/permissions.ts";
import { eligible } from "../desktop/src/autoReview.ts";

const cmd = (command: string, more = {}) => ({ id: 1, method: "item/commandExecution/requestApproval", params: { kind: "command", itemId: "i", command, ...more } });
const none = () => undefined;

test("Codex: der Befehl kommt ohne die Hülle der Shell auf die Karte", () => {
  assert.deepEqual(unwrapShell("/usr/bin/bash -lc 'npm install zod'"), { cmd: "npm install zod", shell: "bash" });
  assert.deepEqual(unwrapShell("/usr/bin/bash -lc bash"), { cmd: "bash", shell: "bash" });
  assert.deepEqual(unwrapShell(`/bin/zsh -c 'echo '\\''hi'\\'''`), { cmd: "echo 'hi'", shell: "zsh" });
  assert.deepEqual(unwrapShell(`/bin/bash -lc "git commit -m 'a \\"b\\"'"`), { cmd: `git commit -m 'a "b"'`, shell: "bash" });
  assert.equal(unwrapShell(`"C:\\\\Windows\\\\System32\\\\powershell.exe" -NoProfile -Command 'npm test'`).cmd, "npm test");
  for (const odd of ["npm test", "/bin/bash -lc 'a' b", "/bin/bash -lc 'offen", "cmd.exe /c 'dir'"]) assert.deepEqual(unwrapShell(odd), { cmd: odd, shell: "" });
});

test("Codex: nur sicheres Lesen geht ohne Frage", () => {
  for (const c of ["cat a.txt", "sed -n '1,200p' src/App.tsx", "sed -n '5,$p' a", "rg 'foo(bar|baz)$' src | head -20", "rg --files", "ls -la && cat package.json", "find . -name '*.ts'", "pwd", `grep -rn "a;b" .`])
    assert.ok(plainRead(c, "bash"), c);
  assert.ok(plainRead("Get-Content src\\App.tsx", "powershell"));
  assert.ok(!plainRead("gc a", "bash"));
  for (const c of ["cat a | tee b", "cat a > b", "cat a >> b", "cat $(touch x)", "cat `touch x`", `cat "$(touch x)"`, `cat "\${x:=y}"`, "cat a; touch b", "cat a & touch b", "cat a\ntouch b", "cat a || rm b", "find . -delete", "find . -exec rm {} +", "find . '-ex'ec rm x", "rg --pre ./x a", "rg --p''re=./x a",
    "sed -i s/a/b/ x", "sed -n 'w b' a", "sed -n '1e touch x' a", "sed -n 1p a -i", "sort a -o b", "git status", "X=1 cat a", "/bin/cat a", "cat a |", "", "cat 'offen", `cat "a\\"; touch b; \\""`, "cat ‘a’; x", "cat a\\;touch b", "find . -\\delete", "find . -ex\\ec rm x +", "rg \\--pre ./x a", "sed -n 1p a \\-i", "rg foo *", "sed -n 1p *", "find *", "cat [ab]", "cat a?", "(cat a)", "Get-Content (Remove-Item a)"])
    assert.ok(!plainRead(c, "bash"), c);
  // Unbekannte Shell (cmd.exe): dort sind '…' keine Anführungszeichen
  assert.ok(!plainRead("cat a", ""));
});

test("Codex: Befehle bekommen dieselbe Entscheidung wie bei Claude", () => {
  const push = readAsk(cmd("/usr/bin/bash -lc 'git push origin main'", { reason: " Damit es online ist " }), none);
  assert.equal(push.reason, "Damit es online ist");
  assert.equal(describe(push.tool, push.input).title, "Wichtiger Befehl");
  assert.equal(decide({ ...OWN_PERMS, befehle: "frei" }, push.tool, push.input), "ask");
  const inst = readAsk(cmd("/usr/bin/bash -lc 'npm install zod'"), none);
  assert.deepEqual(describe(inst.tool, inst.input), { title: "Befehl ausführen", detail: "npm install zod" });
  assert.ok(!inst.read && !inst.force && !inst.retry);
  assert.equal(readAsk(cmd("/usr/bin/bash -lc 'cat a.txt'"), none).read, true);
});

test("Codex: was Lenzo nicht ganz versteht, fragt immer dich", () => {
  assert.ok(readAsk(cmd("/usr/bin/bash -lc 'cat a'", { kind: "writeStdin" }), none).force);
  assert.ok(!readAsk(cmd("/usr/bin/bash -lc 'cat a'", { kind: "writeStdin" }), none).read);
  assert.ok(readAsk(cmd(""), none).force);
  assert.ok(readAsk(cmd("/usr/bin/bash -lc 'curl x'", { networkApprovalContext: { host: "x" } }), none).force);
  const away = readAsk(cmd("/usr/bin/bash -lc 'npm test'", { cwd: "/etc" }), none, "/p");
  assert.ok(away.force);
  assert.equal(describe(away.tool, away.input).detail, "npm test\n(im Ordner /etc)");
  assert.ok(readAsk(cmd("/usr/bin/bash -lc 'npm test'", { cwd: "/p/../etc" }), none, "/p").force);
  assert.ok(!readAsk(cmd("/usr/bin/bash -lc 'npm test'", { cwd: "/p/src" }), none, "/p").force);
  assert.ok(readAsk(cmd("/usr/bin/bash -lc 'touch a'", { approvalId: "sandbox-retry:1" }), none).retry);
});

test("Codex: Dateien stehen auf der Karte, ausserhalb des Projekts fragt es immer", () => {
  const files = [{ path: "/p/src/a.ts", rel: "src/a.ts", outside: false, kind: { type: "update" } }, { path: "/p/b.ts", rel: "b.ts", outside: false, kind: { type: "add" } }];
  const ask = (changes: unknown, more = {}) => readAsk({ id: 2, method: "item/fileChange/requestApproval", params: { itemId: "x", ...more } }, (id) => (id === "x" ? changes : undefined));
  const a = ask(files);
  assert.deepEqual(describe(a.tool, a.input), { title: "2 Dateien ändern", detail: "src/a.ts\nb.ts (neu)" });
  assert.equal(classify(a.tool, a.input), "dateien");
  assert.equal(a.force, false);
  assert.equal(describe("Edit", ask([files[1]]).input).title, "Datei schreiben");
  assert.ok(ask([{ ...files[0], outside: true }]).force);
  assert.ok(ask([{ path: "/p/a", kind: { type: "update" } }]).force);
  assert.ok(ask(undefined).force);
  assert.ok(ask(files, { grantRoot: "/" }).force);
  // Der Prüfer sieht den Inhalt nicht, also entscheidet er nicht
  assert.equal(eligible(a.tool, a.input, "/p"), false);
});

test("Codex: ein MCP-Server kann sich nicht als Lenzo ausgeben", () => {
  const mcp = (serverName: string) => readAsk({ id: 3, method: "mcpServer/elicitation/request", params: { serverName, _meta: { tool_name: "senden", tool_params: { text: "hallo" } } } }, none);
  assert.equal(classify(mcp("slack").tool, {}), "apps");
  for (const n of ["lenzo", "lenzo-wissen", "lenzo-browser", "LENZO"]) assert.equal(classify(mcp(n).tool, {}), "apps", n);
  assert.deepEqual(mcp("slack").input, { text: "hallo" });
});

test("Codex: Meldungen des app-server werden zu den bekannten", () => {
  const m = (method: string, item: any, threadId = "t") => ({ method, params: { threadId, item } });
  assert.deepEqual(toExecEvent(m("item/completed", { type: "agentMessage", text: "Fertig" }), "t"), { type: "item.completed", item: { type: "agent_message", text: "Fertig" } });
  assert.equal(toExecEvent(m("item/completed", { type: "agentMessage", text: "Hilfsagent" }, "u"), "t"), null);
  assert.equal(toExecEvent(m("item/started", { type: "commandExecution", command: "/usr/bin/bash -lc 'npm test'" }), "t").item.command, "npm test");
  assert.equal(toExecEvent(m("item/completed", { type: "commandExecution", command: "x", status: "completed" }), "t").type, "item.completed");
  assert.equal(toExecEvent(m("item/completed", { type: "webSearch", query: "vite" }), "t").item.query, "vite");
  assert.equal(toExecEvent({ method: "turn/started", params: {} }, "t"), null);
  assert.deepEqual(changedFiles([{ path: "a", rel: "a", outside: false, kind: { type: "delete" } }]).files, [{ path: "a", weg: true }]);
});

test("Codex: voller Zugriff nur, wenn Lenzo jeden Schritt entscheidet", () => {
  assert.equal(codexFull(DEFAULT_PERMS, false), true);
  assert.equal(codexFull(DEFAULT_PERMS, true), false);
  assert.equal(codexFull({ ...DEFAULT_PERMS, dateien: "aus" }, false), false);
  assert.equal(codexFull({ ...DEFAULT_PERMS, befehle: "aus" }, false), false);
  assert.deepEqual(ruleSummary([{ command: "git push", file: "a" }, { command: "git push", file: "a" }]), { commands: ["git push"], files: ["a"] });
});
