import assert from "node:assert/strict";
import { test } from "node:test";
import { acceptLive, boardProject, boardTickets, canFinish, changedAt, merge, newAssumption, newBoardTicket, pending, readParts, touch, uidOf, validName, writeParts } from "../desktop/src/board.ts";

const at = (iso: string) => new Date(iso);

test("Neues Ticket: Nummer als Dateiname, Titel und Wer im Kopf", () => {
  const t = newBoardTicket("Login mit Schul-Account", "mensa-app", "offen", [], "Noah", at("2027-02-10T09:00:00Z"), "abc");
  assert.equal(t.name, "MEN-1.md");
  const [ticket] = boardTickets({ [t.name]: t.content });
  assert.equal(ticket.title, "Login mit Schul-Account");
  assert.equal(ticket.who, "Noah");
  assert.equal(ticket.status, "offen");
  assert.equal(uidOf(t.content), "abc");
  assert.equal(changedAt(t.content), "2027-02-10T09:00:00.000Z");
  const next = newBoardTicket("Zweites", "mensa-app", "backlog", [ticket]);
  assert.equal(next.name, "MEN-2.md");
});

test("Ändern setzt den Zeitpunkt neu", () => {
  const t = newBoardTicket("A", "x", "offen", [], "", at("2027-02-10T09:00:00Z"), "u1");
  const moved = touch(t.content, "status", "in-arbeit", at("2027-02-10T10:00:00Z"));
  assert.equal(boardTickets({ [t.name]: moved })[0].status, "in-arbeit");
  assert.equal(changedAt(moved), "2027-02-10T10:00:00.000Z");
});

test("Zusammenführen: pro Ticket gewinnt die neuere Fassung, Neues von beiden Seiten bleibt", () => {
  const base = newBoardTicket("A", "mensa", "offen", [], "", at("2027-02-10T09:00:00Z"), "u1").content;
  const mine = touch(base, "status", "in-arbeit", at("2027-02-10T10:00:00Z"));
  const theirs = touch(base, "wer", "Noah", at("2027-02-10T11:00:00Z"));
  const onlyMine = newBoardTicket("B", "mensa", "offen", [], "", at("2027-02-10T09:00:00Z"), "u2").content;
  const onlyTheirs = newBoardTicket("C", "mensa", "offen", [], "", at("2027-02-10T09:00:00Z"), "u3").content;
  const m = merge({ "MEN-1.md": mine, "MEN-2.md": onlyMine }, { "MEN-1.md": theirs, "MEN-3.md": onlyTheirs }, "mensa");
  assert.equal(m.files["MEN-1.md"], theirs);
  assert.equal(m.files["MEN-2.md"], onlyMine);
  assert.equal(m.files["MEN-3.md"], onlyTheirs);
  assert.deepEqual(Object.keys(m.write).sort(), ["MEN-1.md", "MEN-3.md"]);
  // Umgekehrt: meine Fassung ist neuer, lokal muss nichts geschrieben werden
  const m2 = merge({ "MEN-1.md": theirs }, { "MEN-1.md": mine }, "mensa");
  assert.equal(m2.files["MEN-1.md"], theirs);
  assert.deepEqual(m2.write, {});
});

test("Gleiche Nummer, verschiedene Tickets: meins bekommt die nächste freie Nummer", () => {
  const mine = newBoardTicket("Meins", "mensa", "offen", [], "", at("2027-02-10T09:00:00Z"), "u-mine").content;
  const theirs = newBoardTicket("Ihres", "mensa", "offen", [], "", at("2027-02-10T09:00:00Z"), "u-theirs").content;
  const m = merge({ "MEN-1.md": mine }, { "MEN-1.md": theirs }, "mensa");
  assert.equal(m.files["MEN-1.md"], theirs);
  const moved = boardTickets({ "MEN-2.md": m.files["MEN-2.md"] })[0];
  assert.equal(moved.id, "MEN-2");
  assert.equal(moved.title, "Meins");
  assert.equal(m.write["MEN-1.md"], theirs);
  assert.ok(m.write["MEN-2.md"]);
});

test("Noch nicht geteilt zählen", () => {
  assert.equal(pending({ "A.md": "1", "B.md": "2" }, { "A.md": "1" }), 1);
  assert.equal(pending({ "A.md": "1" }, { "A.md": "x" }), 1);
  assert.equal(pending({}, { "A.md": "1" }), 0);
});

test("Live-Nachrichten: nur gültige, neuere und vom gleichen Ticket", () => {
  const old = newBoardTicket("A", "mensa", "offen", [], "", at("2027-02-10T09:00:00Z"), "u1").content;
  const newer = touch(old, "status", "erledigt", at("2027-02-10T12:00:00Z"));
  const other = newBoardTicket("X", "mensa", "offen", [], "", at("2027-02-10T13:00:00Z"), "u9").content;
  const msg = (name: string, content: string) => ({ k: "board" as const, from: "n", name, content });
  assert.equal(acceptLive(old, msg("MEN-1.md", newer)), true);
  assert.equal(acceptLive(newer, msg("MEN-1.md", old)), false);
  assert.equal(acceptLive(undefined, msg("MEN-1.md", old)), true);
  assert.equal(acceptLive(old, msg("MEN-1.md", other)), false);
  assert.equal(acceptLive(undefined, msg("../x.md", old)), false);
  assert.equal(acceptLive(undefined, msg("MEN-1.md", "kein Ticket")), false);
  assert.equal(validName("MEN-1.md"), true);
  assert.equal(validName(".x.md"), false);
});

test("Kürzel: das häufigste im Board, sonst aus dem Ordner", () => {
  const mk = (id: string) => boardTickets({ [`${id}.md`]: `---\ntyp: ticket\nid: ${id}\n---\n` })[0];
  assert.equal(boardProject([], "mensa-app"), "mensa-app");
  assert.equal(boardProject([mk("MEN-1"), mk("MEN-2"), mk("KOP-3")], "kopie"), "MEN");
  const next = newBoardTicket("X", boardProject([mk("MEN-1"), mk("MEN-2")], "kopie"), "offen", [mk("MEN-1"), mk("MEN-2")]);
  assert.equal(next.name, "MEN-3.md");
});

test("Annahme: Art im Kopf, Abschnitte im Text, Erledigt nur mit Entscheid", () => {
  const a = newAssumption("Schüler zahlen 2.–", "mensa", "offen", [], at("2027-02-10T09:00:00Z"), "u1");
  assert.equal(a.name, "MEN-1.md");
  const [t] = boardTickets({ [a.name]: a.content });
  assert.equal(t.kind, "annahme");
  assert.equal(t.title, "Schüler zahlen 2.–");
  assert.equal(canFinish(a.content), false);
  assert.equal(canFinish(touch(a.content, "entscheid", "weiter")), true);
  assert.equal(canFinish(touch(a.content, "entscheid", "vielleicht")), false);
  // Aufgaben dürfen immer nach Erledigt
  assert.equal(canFinish(newBoardTicket("X", "mensa", "offen", []).content), true);
  assert.equal(boardTickets({ "MEN-9.md": newBoardTicket("X", "mensa", "offen", []).content })[0].kind, "ticket");
});

test("Annahme: Abschnitte lesen und schreiben, fremder Text bleibt", () => {
  const parts = { glaube: "Schüler zahlen 2.– pro Bestellung.", test: "Umfrage in 3 Klassen", kriterium: "", ergebnis: "12 von 20 sagen ja" };
  const body = writeParts(parts, "Notiz vom Coach");
  assert.match(body, /## Wir glauben\n\nSchüler zahlen/);
  assert.doesNotMatch(body, /Bestätigt, wenn/);
  const back = readParts(body);
  assert.deepEqual(back.parts, parts);
  assert.equal(back.rest, "Notiz vom Coach");
  // Von Hand geschrieben, mit Doppelpunkt und anderer Gross-/Kleinschreibung
  assert.equal(readParts("## so prüfen wir:\nInterviews\n").parts.test, "Interviews");
  assert.equal(writeParts({ glaube: "", test: "", kriterium: "", ergebnis: "" }), "\n");
});
