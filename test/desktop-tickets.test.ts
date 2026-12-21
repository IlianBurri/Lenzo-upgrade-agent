import assert from "node:assert/strict";
import { test } from "node:test";
import { byPriority, joinFront, newTicket, nextId, prefixOf, setField, splitFront, ticketsFrom, toTicket, withBody } from "../desktop/src/tickets.ts";

const T = "---\ntyp: ticket\nid: LEN-3\nstatus: in-arbeit\nprioritaet: hoch\nmeilenstein: Beta 1\nlabels: [ui, \"bug: klein\"]\neigen: bleibt\n---\n\n# Login reparieren\n\nText";

test("Kopf lesen und unverändert zurückschreiben", () => {
  const f = splitFront(T);
  assert.deepEqual(f.fields.find(([k]) => k === "labels")?.[1], ["ui", "bug: klein"]);
  assert.equal(f.body, "\n# Login reparieren\n\nText");
  assert.equal(joinFront(f.fields, f.body), T);
  assert.deepEqual(splitFront("# Nur Text"), { fields: [], body: "# Nur Text" });
});

test("Listen im Obsidian-Stil", () => {
  const f = splitFront("---\ntyp: ticket\nlabels:\n  - ui\n  - web\n---\nx");
  assert.deepEqual(f.fields, [["typ", "ticket"], ["labels", ["ui", "web"]]]);
});

test("Felder setzen, entfernen, Text ersetzen", () => {
  const moved = setField(T, "status", "erledigt");
  assert.equal(toTicket("Lenzo/Tickets/LEN-3 Login reparieren.md", moved)?.status, "erledigt");
  assert.ok(moved.includes("eigen: bleibt"), "fremde Felder bleiben");
  assert.ok(!setField(T, "meilenstein", "").includes("meilenstein"));
  assert.ok(withBody(T, "\nNeu").endsWith("---\n\nNeu"));
  assert.ok(withBody(T, "\nNeu").startsWith("---\ntyp: ticket\n"));
});

test("Ticket aus einer Seite", () => {
  const t = toTicket("Lenzo/Tickets/LEN-3 Login reparieren.md", T);
  assert.deepEqual(t, { path: "Lenzo/Tickets/LEN-3 Login reparieren.md", id: "LEN-3", title: "Login reparieren", status: "in-arbeit", priority: "hoch", project: "Lenzo", milestone: "Beta 1", labels: ["ui", "bug: klein"], created: "", who: "", kind: "ticket", decision: "" });
  assert.equal(toTicket("Start.md", "# Start"), null);
  assert.equal(toTicket("x.md", "---\ntyp: ticket\nstatus: quatsch\n---\n")?.status, "offen");
});

test("Nummern und neue Tickets", () => {
  assert.equal(prefixOf("Lenzo"), "LEN");
  assert.equal(prefixOf("Ödland"), "ODL");
  assert.equal(prefixOf(""), "T");
  const all = ticketsFrom({ "Lenzo/Tickets/LEN-3 a.md": T, "Lenzo/Tickets/LEN-9 b.md": T.replace("LEN-3", "LEN-9"), "Start.md": "x" });
  assert.equal(all.length, 2);
  assert.equal(nextId("Lenzo", all), "LEN-10");
  assert.equal(nextId("Privat", all), "PRI-1");
  const n = newTicket("Board: bauen", "Lenzo", "backlog", all, "2026-11-24");
  assert.equal(n.path, "Lenzo/Tickets/LEN-10 Board- bauen.md");
  const t = toTicket(n.path, n.content);
  assert.equal(t?.status, "backlog");
  assert.equal(t?.title, "Board- bauen");
  assert.equal(t?.created, "2026-11-24");
});

test("Sortierung: Priorität, dann Nummer", () => {
  const mk = (id: string, priority: "hoch" | "mittel" | "niedrig") => ({ path: id, id, title: id, status: "offen" as const, priority, project: "", milestone: "", labels: [], created: "", who: "", kind: "ticket" as const, decision: "" });
  assert.deepEqual([mk("A-2", "mittel"), mk("A-10", "hoch"), mk("A-1", "mittel")].sort(byPriority).map((t) => t.id), ["A-10", "A-1", "A-2"]);
});

test("Meilensteine: Fortschritt, Zuordnung, Zustand", async () => {
  const { milestonesFrom, stateOf, newMilestone, daysUntil, monthsSpan, positionIn } = await import("../desktop/src/tickets.ts");
  const tk = (path: string, ms: string, st: string) => [path, `---\ntyp: ticket\nid: X\nstatus: ${st}\nmeilenstein: ${ms}\n---\n`];
  const beta = newMilestone("Beta", "Lenzo", "2026-12-15");
  assert.equal(beta.path, "Lenzo/Meilensteine/Beta.md");
  const contents = Object.fromEntries([
    [beta.path, beta.content],
    tk("Lenzo/Tickets/A.md", "Beta", "erledigt"), tk("Lenzo/Tickets/B.md", "beta", "offen"),
    tk("Lenzo/Tickets/C.md", "Launch", "erledigt"), tk("Privat/Tickets/D.md", "Beta", "offen"),
  ]);
  const ms = milestonesFrom(contents, ticketsFrom(contents));
  assert.deepEqual(ms.map((m) => [m.name, m.project, m.date, m.done, m.tickets.length]), [["Beta", "Lenzo", "2026-12-15", 1, 2], ["Launch", "Lenzo", "", 1, 1], ["Beta", "Privat", "", 0, 1]]);
  assert.equal(stateOf(ms[0], "2026-11-24"), "geplant");
  assert.equal(stateOf(ms[0], "2026-12-10"), "bald");
  assert.equal(stateOf(ms[0], "2026-12-20"), "verspaetet");
  assert.equal(stateOf(ms[1], "2026-11-24"), "erreicht");
  assert.equal(stateOf(ms[2], "2026-11-24"), "ohne-datum");
  assert.equal(daysUntil("2026-12-15", "2026-11-24"), 21);
  assert.deepEqual(monthsSpan(["2027-02-01"], "2026-11-24"), ["2026-11", "2026-12", "2027-01", "2027-02"]);
  assert.deepEqual(monthsSpan([], "2026-11-24"), ["2026-11", "2026-12", "2027-01"]);
  assert.equal(positionIn(["2026-11", "2026-12"], "2026-12-01"), 30 / 61, "November hat 30 von 61 Tagen");
});
