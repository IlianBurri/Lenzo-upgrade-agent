import assert from "node:assert/strict";
import { test } from "node:test";
import { agenda, eventsBetween, parseDate } from "../desktop/src/calendar.ts";

const ics = [
  "BEGIN:VCALENDAR",
  "BEGIN:VEVENT", "SUMMARY:Zahnarzt", "LOCATION:Bern\\, Bahnhof", "DTSTART;TZID=Europe/Zurich:20261118T090000", "DTEND;TZID=Europe/Zurich:20261118T100000", "END:VEVENT",
  "BEGIN:VEVENT", "SUMMARY:Ferien", "DTSTART;VALUE=DATE:20261120", "DTEND;VALUE=DATE:20261122", "END:VEVENT",
  "BEGIN:VEVENT", "SUMMARY:Team-Call mit einem sehr langen", " Titel", "DTSTART:20261116T080000", "DTEND:20261116T083000", "RRULE:FREQ=WEEKLY;BYDAY=MO,TH;COUNT=6", "EXDATE:20261119T080000", "END:VEVENT",
  "BEGIN:VEVENT", "SUMMARY:Alt", "DTSTART:20250101T080000", "END:VEVENT",
  "END:VCALENDAR",
].join("\r\n");

test("Datumsformate", () => {
  assert.deepEqual(parseDate("20261117"), { date: new Date(2026, 10, 17), allDay: true });
  assert.equal(parseDate("20261117T080000Z")!.date.toISOString(), "2026-11-17T08:00:00.000Z");
  assert.equal(parseDate("kaputt"), null);
});

test("Termine einer Woche mit Wiederholung und Ausnahme", () => {
  const list = eventsBetween(ics, new Date(2026, 10, 16), new Date(2026, 10, 23));
  const titles = list.map((e) => `${e.start.getDate()} ${e.title}`);
  // Mo 16 Call, Mi 18 Zahnarzt, (Do 19 Call ausgenommen), Fr 20 Ferien
  assert.deepEqual(titles, ["16 Team-Call mit einem sehr langenTitel", "18 Zahnarzt", "20 Ferien"]);
  assert.equal(list[1].location, "Bern, Bahnhof");
  const next = eventsBetween(ics, new Date(2026, 10, 23), new Date(2026, 10, 30)).map((e) => e.start.getDate());
  assert.deepEqual(next, [23, 26]);
});

test("Terminliste für Agenten", () => {
  const text = agenda(ics, new Date(2026, 10, 17, 12, 0), 7);
  assert.match(text, /- Mi 18\.11\. 09:00–10:00 Zahnarzt \(Bern, Bahnhof\)/);
  assert.match(text, /- Fr 20\.11\. ganztägig Ferien/);
  assert.doesNotMatch(text, /Alt/);
  assert.equal(agenda("BEGIN:VCALENDAR\nEND:VCALENDAR", new Date(), 3), "Keine Termine in den nächsten 3 Tagen.");
});
