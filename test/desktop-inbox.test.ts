import assert from "node:assert/strict";
import { test } from "node:test";
import { applyEvent, countByRoot, dropProject, type InboxItem } from "../desktop/src/inbox.ts";
import { parseQuestions, questionBrief, senderLine } from "../desktop/src/question.ts";
import { announceApproval, announceQuestion, closeQuestion, onRemote, resolveRemote, withdrawApproval, type RemoteEvent } from "../desktop/src/remote.ts";

test("Fragen aus der Antwort lesen", () => {
  const r = parseQuestions("Ich habe zwei Wege.\n\n```lenzo-frage\nSoll das Login mit GitHub oder mit E-Mail laufen?\n```\n");
  assert.equal(r.text, "Ich habe zwei Wege.");
  assert.deepEqual(r.questions, ["Soll das Login mit GitHub oder mit E-Mail laufen?"]);
  assert.deepEqual(parseQuestions("```lenzo-frage\n   \n```").questions, [], "leerer Block zählt nicht");
  assert.equal(parseQuestions("ohne Frage").questions.length, 0);
  assert.ok(questionBrief().includes("```lenzo-frage"));
  assert.equal(senderLine("shop", "Mila"), "shop · Mila");
  assert.equal(senderLine("shop", null), "shop");
});

test("Posteingang: Fragen und Freigaben kommen und gehen", () => {
  let list: InboxItem[] = [];
  const seen: RemoteEvent[] = [];
  const off = onRemote((e) => { seen.push(e); list = applyEvent(list, e, 1); });
  announceQuestion({ id: "q1", agent: "Mila", agentId: "mila", project: "shop", root: "/shop", text: "GitHub oder E-Mail?" });
  announceQuestion({ id: "q1", agent: "Mila", agentId: "mila", project: "shop", root: "/shop", text: "doppelt" });
  announceApproval({ id: "a1", agent: "Finn", project: "blog", title: "git push", detail: "", critical: true, root: "/blog", agentId: "finn" }, () => {});
  announceApproval({ id: "a0", agent: "Alt", project: "x", title: "ohne Projekt", detail: "", critical: false }, () => {});
  assert.deepEqual(list.map((x) => x.id), ["a1", "q1"], "neueste oben, ohne Doppelte, Freigaben ohne Projekt nicht");
  assert.deepEqual(countByRoot(list), { "/blog": 1, "/shop": 1 });
  assert.equal(resolveRemote("a1", true), true);
  assert.deepEqual(list.map((x) => x.id), ["q1"], "entschieden: weg");
  closeQuestion("q1");
  assert.equal(list.length, 0);
  withdrawApproval("a0");
  withdrawApproval("a0");
  assert.equal(seen.filter((e) => e.type === "closed").length, 3, "zweites Zurückziehen meldet nichts mehr");
  list = applyEvent([], { type: "question", question: { id: "q2", agent: "A", agentId: "", project: "p", root: "/p", text: "?" } });
  assert.deepEqual(dropProject(list, "/p"), []);
  off();
});

test("Benachrichtigung: Projekt · Manager als Titel", async () => {
  const { notificationFor } = await import("../desktop/src/notify.ts");
  const mgr = (root: string) => (root === "/shop" ? "Mila" : null);
  assert.deepEqual(notificationFor({ type: "question", question: { id: "q", agent: "Finn", agentId: "finn", project: "shop", root: "/shop", text: "Welche Farbe?" } }, mgr),
    { title: "shop · Mila", body: "Finn fragt: Welche Farbe?", root: "/shop" });
  assert.equal(notificationFor({ type: "approval", approval: { id: "a", agent: "Finn", project: "blog", title: "git push", detail: "", critical: true, root: "/blog" } }, mgr)?.title, "blog");
  assert.equal(notificationFor({ type: "closed", id: "a" }, mgr), null);
  assert.equal(notificationFor({ type: "approval", approval: { id: "b", agent: "x", project: "p", title: "t", detail: "", critical: false } }, mgr), null, "ohne Projekt keine Meldung");
});
