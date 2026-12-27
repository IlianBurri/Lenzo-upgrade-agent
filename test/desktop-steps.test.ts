import test from "node:test";
import assert from "node:assert/strict";
import { closeSteps, finishStep, linksOf, packStep, relPath, rowMeta, rowPeek, rowsOf, rowState, rowTitle, stepOf, type RowItem, type StepRow } from "../desktop/src/steps.ts";
import { groupItems } from "../desktop/src/chatGroups.ts";
import { packItems, parseChat } from "../desktop/src/chatStore.ts";
import { toExecEvent } from "../desktop/src/codexApprovals.ts";
import { ran } from "../desktop/src/proof.ts";

const DIR = "/kopie";
const tool = (id: string, name: string, input: unknown): RowItem => ({ kind: "tool", text: name, step: stepOf(id, name, input, [DIR]) });
const say = (text: string): RowItem => ({ kind: "assistant", text });
const rows = (items: RowItem[]) => rowsOf(items, items.map((_, i) => i), linksOf(items));
const steps = (items: RowItem[]) => rows(items).filter((r): r is StepRow => r.type === "step");
const KEY = `sk-ant-${"Zx9Qw3Er5Ty7Ui1Op2As4Df6"}`;

test("Pfade stehen kurz da, auch unter Windows", () => {
  assert.equal(relPath("/kopie/src/a.ts", ["/kopie", "/projekt"]), "src/a.ts");
  assert.equal(relPath("/projekt/src/a.ts", ["/kopie", "/projekt/"]), "src/a.ts");
  assert.equal(relPath("c:\\Kopie\\src\\a.ts", ["C:\\kopie"]), "src/a.ts");
  assert.equal(relPath("/kopie2/a.ts", ["/kopie"]), "/kopie2/a.ts", "ähnlicher Name ist nicht derselbe Ordner");
  assert.equal(relPath("/etc/hosts", [""]), "/etc/hosts");
});

test("Gleiches hintereinander wird eine Zeile, der Satz des Agenten steht als seine Aussage dabei", () => {
  let items = [say("Ich schaue mir das an."), tool("1", "Read", { file_path: "/kopie/a.ts" }), tool("2", "Read", { file_path: "/kopie/b.ts" }), tool("3", "Grep", { pattern: "form" }),
    say("Alles getestet!"), tool("4", "Edit", { file_path: "/kopie/a.ts", old_string: "x\nalt\ny", new_string: "x\nneu\ny" })];
  for (const id of ["3", "1", "2", "4"]) items = finishStep(items, id, true);
  const [read, edit] = steps(items);
  assert.equal(rowTitle(read), "Projekt angeschaut");
  assert.equal(rowMeta(read), "2 Dateien · 1 Suche");
  assert.equal(read.why, "Ich schaue mir das an.");
  assert.equal(rowTitle(edit), "a.ts geändert", "die Überschrift kommt nie vom Agenten");
  assert.equal(edit.why, "Alles getestet!");
  assert.equal(edit.steps[0].lines, "-alt\n+neu");
});

test("Ergebnisse gehören zur Kennung, auch wenn sie durcheinander kommen", () => {
  let items = [tool("a", "Bash", { command: "npm test" }), tool("b", "Bash", { command: "npm run build" })];
  items = finishStep(items, "b", true, "gebaut");
  assert.deepEqual(items.map((x) => x.step!.state), ["laeuft", "ok"]);
  assert.equal(rowState(steps(items)[0]), "laeuft");
  items = finishStep(items, "a", false, "Exit code 1\nrot");
  assert.equal(items[0].step!.code, 1);
  assert.deepEqual(steps(items).map((r) => [rowTitle(r), rowPeek(r), rowMeta(r)]), [["Befehl ausgeführt", "npm test", "Code 1"], ["Befehl ausgeführt", "npm run build", ""]], "jeder Befehl hat seine Zeile, nie «Getestet»: das sagt nur Lenzo");
  assert.equal(finishStep(items, "fremd", true), items);
});

test("Dein Entscheid steht beim Schritt und wird von der Fehlermeldung danach nicht überschrieben", () => {
  let items: RowItem[] = [tool("1", "Bash", { command: "npm test" }), tool("2", "Bash", { command: "npm install x" }),
    { kind: "denied", text: "Abgelehnt: …", link: { id: "2", how: "abgelehnt" }, at: 1 }, tool("3", "Bash", { command: "npm run lint" })];
  items = finishStep(finishStep(finishStep(items, "1", true), "2", false, "Der Nutzer hat das abgelehnt."), "3", true);
  const r = steps(items);
  assert.equal(rows(items).length, 3, "der Entscheid ist keine eigene Zeile und trennt den Schritt von den anderen");
  assert.deepEqual(r.map(rowState), ["ok", "abgelehnt", "ok"]);
  assert.equal(rowTitle(r[1]), "Befehl ausführen");
  assert.match(rowMeta(r[1]), /^von dir abgelehnt/);
  // Bei API-Agenten kommt der Entscheid vor dem Schritt
  const api: RowItem[] = [{ kind: "granted", text: "Erlaubt: …", link: { id: "9", how: "du" }, at: 1 }, tool("9", "Bash", { command: "npm i" })];
  assert.match(rowMeta(steps(finishStep(api, "9", true))[0]), /^von dir erlaubt/);
  // Ohne passenden Schritt bleibt der Entscheid sichtbar
  assert.deepEqual(rows([api[0]]).map((x) => x.type), ["eintrag"]);
});

test("Offene Frage: der Schritt wartet auf dich und läuft noch nicht", () => {
  const items = [tool("1", "Bash", { command: "npm i" })];
  const [r] = rowsOf(items, [0], linksOf(items, ["1", undefined])) as StepRow[];
  assert.deepEqual([rowTitle(r), rowMeta(r)], ["Befehl ausführen", "wartet auf dich"]);
});

test("Wichtige Schritte bleiben einzeln", () => {
  const r = steps([tool("1", "Bash", { command: "npm test" }), tool("2", "Bash", { command: "git push" }), tool("3", "Bash", { command: "npm test" })]);
  assert.deepEqual(r.map(rowPeek), ["npm test", "git push", "npm test"]);
});

test("Ein Fehlversuch zählt nicht als geändert und ein verhinderter Befehl nicht als ausgeführt", () => {
  let items = [tool("1", "Edit", { file_path: "/kopie/a.ts" }), tool("2", "Edit", { file_path: "/kopie/b.ts" }), tool("3", "Bash", { command: "npm i" })];
  items = finishStep(finishStep(finishStep(items, "1", false, "nicht gefunden"), "2", true), "3", false, "Gesperrt");
  const [edit, cmd] = steps(items);
  assert.deepEqual([rowTitle(edit), rowPeek(edit), rowMeta(edit)], ["b.ts geändert", "", "1 davon ohne Erfolg"]);
  assert.deepEqual([rowTitle(cmd), rowMeta(cmd)], ["Befehl ausführen", "hat nicht geklappt"]);
});

test("Gestoppt: nichts läuft weiter und nichts gilt als erledigt", () => {
  const items = closeSteps([tool("1", "Write", { file_path: "/kopie/neu.ts", content: "a" })]);
  assert.equal(items[0].step!.state, "unterbrochen");
  assert.equal(rowTitle(steps(items)[0]), "neu.ts ändern");
  assert.equal(rowMeta(steps(items)[0]), "unterbrochen");
  assert.equal(closeSteps(items), items);
  assert.equal(finishStep(items, "1", true), items, "ein spätes Ergebnis ändert nichts mehr");
});

test("Gestoppt mitten in einer Gruppe: das bleibt sichtbar", () => {
  const items = closeSteps(finishStep([tool("1", "Edit", { file_path: "/kopie/a.ts" }), tool("2", "Edit", { file_path: "/kopie/b.ts" })], "1", true));
  const [r] = steps(items);
  assert.deepEqual([rowTitle(r), rowMeta(r)], ["a.ts geändert", "1 davon ohne Erfolg"]);
});

test("Schlüssel stehen in keinem Feld, auch nicht halb und nicht nach dem Speichern", () => {
  let items = [tool("1", "Bash", { command: `${"x".repeat(3990)} ${KEY}` }), tool("2", "Write", { file_path: "/kopie/.env", content: `A=1\nKEY=${KEY}` }), tool("3", "WebFetch", { url: `https://x.ch/?k=${KEY}` })];
  items = finishStep(items, "1", false, `${KEY}\n${"y".repeat(1490)}`);
  assert.ok(!JSON.stringify(items).includes("Zx9Qw3"));
  assert.equal(items[0].step!.cut, true);
  const raw = { id: "4", tool: "Bash", state: "laeuft" as const, command: `echo ${KEY}`, out: KEY };
  const saved = packItems([{ kind: "tool", text: "x", step: raw }, { kind: "check", text: "x", check: { tree: "t", state: "rot", output: KEY } }]);
  assert.ok(!JSON.stringify(saved).includes("Zx9Qw3"));
  assert.equal(saved[0].step!.state, "unterbrochen", "nach dem Laden läuft nichts");
  assert.equal(packStep(raw).id, "4");
});

test("Was ein Befehl nur liest, wird nicht gespeichert", () => {
  const items = finishStep([tool("1", "Bash", { command: "cat geheim.txt" }), tool("2", "Read", { file_path: "/kopie/a" }), tool("3", "Bash", { command: "npm test" })], "1", true, "Inhalt");
  assert.equal(items[0].step!.out, undefined);
  assert.equal(steps(items)[0].kind, "lesen");
  assert.equal(rowMeta(steps(items)[0]), "1 Datei · 1 Befehl");
  assert.equal(finishStep(items, "2", true, "Inhalt")[1].step!.out, undefined);
  assert.equal(finishStep(items, "3", true, "ok 1")[2].step!.out, "ok 1");
});

test("Codex: Kennung, Ergebnis und Änderungen kommen an", () => {
  const m = (method: string, item: any) => ({ method, params: { threadId: "t", item } });
  const c = toExecEvent(m("item/completed", { type: "commandExecution", id: "i1", command: "bash -lc 'npm test'", status: "failed", exitCode: 2, aggregatedOutput: "rot" }), "t");
  assert.deepEqual(c, { type: "item.completed", item: { type: "command_execution", id: "i1", command: "npm test", status: "failed", exit_code: 2, aggregated_output: "rot" } });
  const f = toExecEvent(m("item/started", { type: "fileChange", id: "i2", changes: [{ path: "/kopie/a.ts", rel: "a.ts", outside: false, kind: { type: "update" }, diff: "@@ -1 +1 @@\n-alt\n+neu\n" }, { path: "/kopie/b.ts", rel: "b.ts", kind: { type: "add" }, diff: "eins\n" }] }), "t");
  assert.equal(f.item.id, "i2");
  const s = stepOf("i2", "Edit", { files: f.item.changes }, [DIR]);
  assert.deepEqual(s.files, [{ path: "a.ts" }, { path: "b.ts", neu: true }]);
  assert.equal(s.lines, "-alt\n+neu\n+eins");
});

test("Hinweise von Lenzo nach der Antwort klappen die Antwort nicht weg", () => {
  const seg = groupItems([{ kind: "user" }, { kind: "tool" }, { kind: "assistant" }, { kind: "tool", aside: true }], false);
  assert.deepEqual(seg.map((s) => (s.type === "item" ? s.index : s.indices)), [0, [1], 2, [3]]);
  const checked = groupItems([{ kind: "user" }, { kind: "tool" }, { kind: "assistant" }, { kind: "check" }], false);
  assert.deepEqual(checked.map((s) => (s.type === "item" ? s.index : s.indices)), [0, [1], 2, 3]);
});

test("Alte Chats ohne Schritte bleiben lesbar", () => {
  const c = parseChat(JSON.stringify({ version: 1, id: "x", items: [{ kind: "user", text: "a" }, { kind: "tool", text: "Read  {}" }] }))!;
  assert.deepEqual(rowsOf(c.items, [1], linksOf(c.items)), [{ type: "eintrag", key: 1 }]);
});

test("«Von Lenzo geprüft» steht nur da, wenn etwas lief", () => {
  assert.equal(ran({ tree: "t", state: "gut", seconds: 1 }), true);
  assert.equal(ran({ tree: "t", state: "unklar", output: "Fehler vor dem Start" }), false);
  for (const state of ["fragen", "laeuft", "keine", "pakete"] as const) assert.equal(ran({ tree: "t", state }), false);
});
