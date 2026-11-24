import assert from "node:assert/strict";
import { test } from "node:test";
import { addNote, contactsFrom, followUp, initials, newContact, notesOf, toContact } from "../desktop/src/contacts.ts";

test("Kontakt anlegen und lesen", () => {
  const n = newContact("Anna Muster", "Muster AG", "anna@muster.ch");
  assert.equal(n.path, "Kontakte/Anna Muster.md");
  const c = toContact(n.path, n.content);
  assert.equal(c?.company, "Muster AG");
  assert.equal(c?.email, "anna@muster.ch");
  assert.equal(c?.stage, "lead");
  assert.equal(toContact("x.md", "# nichts"), null);
  assert.deepEqual(contactsFrom({ "Kontakte/Zoe.md": newContact("Zoe").content, [n.path]: n.content, "Start.md": "x" }).map((x) => x.name), ["Anna Muster", "Zoe"]);
  assert.equal(initials("Anna Muster"), "AM");
  assert.equal(initials("zoe"), "Z");
});

test("Verlauf: neueste Notiz oben, «zuletzt» wird gesetzt, Text darum bleibt", () => {
  let md = newContact("Anna").content.replace("## Verlauf\n\n", "Mag Kaffee.\n\n## Verlauf\n\n");
  md = addNote(md, "Erstes Telefonat", "2026-11-20");
  md = addNote(md, "Offerte\ngeschickt", "2026-11-24");
  assert.deepEqual(notesOf(md), [{ date: "2026-11-24", text: "Offerte geschickt" }, { date: "2026-11-20", text: "Erstes Telefonat" }]);
  assert.equal(toContact("Kontakte/Anna.md", md)?.last, "2026-11-24");
  assert.ok(md.includes("Mag Kaffee."));
  const without = addNote("---\ntyp: kontakt\n---\n\nNur Text.\n", "Hallo", "2026-11-24");
  assert.deepEqual(notesOf(without), [{ date: "2026-11-24", text: "Hallo" }]);
  assert.ok(without.includes("Nur Text.\n\n## Verlauf"));
});

test("Nächster Schritt: überfällig, heute, bald", () => {
  const c = (next: string) => ({ ...toContact("Kontakte/A.md", newContact("A").content)!, next });
  assert.equal(followUp(c("2026-11-20"), "2026-11-24"), "ueberfaellig");
  assert.equal(followUp(c("2026-11-24"), "2026-11-24"), "heute");
  assert.equal(followUp(c("2026-11-30"), "2026-11-24"), "bald");
  assert.equal(followUp(c("2027-01-30"), "2026-11-24"), "spaeter");
  assert.equal(followUp(c(""), "2026-11-24"), "");
});
