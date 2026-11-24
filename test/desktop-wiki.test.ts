import assert from "node:assert/strict";
import { test } from "node:test";
import { assetPath, backlinks, freePage, fromEditor, linksIn, relativeTo, resolveLink, titleOf, toEditor } from "../desktop/src/wiki.ts";

test("[[Links]] hin und zurück, auch mit Alias und Leerzeichen", () => {
  const md = "Siehe [[Plan]] und [[Lenzo/Roadmap Q1|die Roadmap]].";
  const ed = toEditor(md);
  assert.equal(ed, "Siehe [Plan](#wiki=Plan) und [die Roadmap](#wiki=Lenzo%2FRoadmap%20Q1).");
  assert.equal(fromEditor(ed), md);
  assert.equal(fromEditor("Neu: \\[\\[Ideen\\]\\] und \\[\\[Kunden]]"), "Neu: [[Ideen]] und [[Kunden]]");
});

test("Links finden und auflösen", () => {
  const pages = ["Start.md", "Lenzo/Plan.md", "Lenzo/Roadmap Q1.md", "Privat/Plan.md"];
  assert.deepEqual(linksIn("[[Plan]] [Roadmap](Roadmap%20Q1.md) [Web](https://x.ch/a.md)"), ["Plan", "Roadmap Q1"]);
  assert.deepEqual(resolveLink("Plan", "Lenzo/Ideen.md", pages), { path: "Lenzo/Plan.md", exists: true }, "gleicher Ordner zuerst");
  assert.deepEqual(resolveLink("plan", "Privat/x.md", pages), { path: "Privat/Plan.md", exists: true });
  assert.deepEqual(resolveLink("Lenzo/Roadmap Q1", "Start.md", pages), { path: "Lenzo/Roadmap Q1.md", exists: true });
  assert.deepEqual(resolveLink("Kunden", "Lenzo/Plan.md", pages), { path: "Lenzo/Kunden.md", exists: false });
  assert.equal(titleOf("Lenzo/Roadmap Q1.md"), "Roadmap Q1");
});

test("Rückverweise", () => {
  const contents = { "Start.md": "[[Plan]]", "Lenzo/Plan.md": "# Plan", "Lenzo/Ideen.md": "Zum [[Plan]] und [[Start]]", "Privat/Notiz.md": "nichts" };
  assert.deepEqual(backlinks("Lenzo/Plan.md", contents), ["Lenzo/Ideen.md", "Start.md"]);
  assert.deepEqual(backlinks("Start.md", contents), ["Lenzo/Ideen.md"]);
});

test("Bilder: relative Pfade, nicht aus dem Wissen heraus", () => {
  assert.equal(assetPath("../_anhaenge/bild%201.png", "Lenzo/Plan.md"), "_anhaenge/bild 1.png");
  assert.equal(assetPath("_anhaenge/a.png", "Start.md"), "_anhaenge/a.png");
  assert.equal(assetPath("../../etc/passwd", "Start.md"), null);
  assert.equal(assetPath("https://x.ch/a.png", "Start.md"), null);
  assert.equal(relativeTo("Lenzo/Plan.md", "_anhaenge/bild 1.png"), "../_anhaenge/bild%201.png");
  assert.equal(freePage("Lenzo", ["Lenzo/Neue Seite.md"]), "Lenzo/Neue Seite 2.md");
});

test("Listen bleiben wie in Obsidian mit «-»", () => {
  assert.equal(fromEditor("* eins\n  * zwei\n* [ ] offen"), "- eins\n  - zwei\n- [ ] offen");
  assert.equal(fromEditor("Text mit *Betonung* bleibt"), "Text mit *Betonung* bleibt");
});
