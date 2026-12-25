import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeLimits, nextPause, parseLimits, parseUsage, resetText, usedNow } from "../desktop/src/limits.ts";

test("Abo-Verbrauch: liest das rate_limit_event von Claude Code", () => {
  const e = { type: "rate_limit_event", rate_limit_info: { status: "allowed", unifiedWindows: { five_hour: { utilization: 0.61, resetsAt: 1795117200 }, seven_day: { utilization: 0.64, resetsAt: 1795176000 } } } };
  const l = parseLimits(e, 1)!;
  assert.deepEqual(l, { fiveHour: { used: 0.61, resetsAt: 1795117200000 }, week: { used: 0.64, resetsAt: 1795176000000 }, status: "allowed", seenAt: 1 });
  assert.equal(parseLimits({ type: "assistant" }), null);
  assert.equal(parseLimits({ type: "rate_limit_event", rate_limit_info: {} })!.week, undefined, "fehlendes Fenster bleibt leer");
  assert.equal(parseLimits({ type: "rate_limit_event", rate_limit_info: { unifiedWindows: { seven_day: { utilization: 1.7, resetsAt: 5 } } } })!.week!.used, 1);
});

test("Abo-Verbrauch: abgelaufenes Fenster zählt als leer, Reset als Text", () => {
  assert.equal(usedNow({ used: 0.8, resetsAt: 1000 }, 2000), 0);
  assert.equal(usedNow({ used: 0.8, resetsAt: 3000 }, 2000), 0.8);
  assert.equal(resetText(0 + 130 * 60_000, 0), "in 2 Std. 10 Min.");
  assert.equal(resetText(0 + 5 * 60_000, 0), "in 5 Min.");
  assert.equal(resetText(0, 10), "jetzt");
});

const USAGE = `You are currently using your subscription to power your Claude Code usage

Current session: 26% used · 4h 32m of 5h · resets Dec 23, 8:10pm (UTC)
Current week (all models): 68% used · day 6 of 7 · resets Dec 25, 12pm (UTC)

Last 24h · 271 requests
  95%  Start fresh when you switch tasks`;

test("Abo-Verbrauch: liest die Antwort von /usage", () => {
  const now = Date.UTC(2026, 11, 23, 15, 40);
  assert.deepEqual(parseUsage(USAGE, now), {
    fiveHour: { used: 0.26, resetsAt: Date.UTC(2026, 11, 23, 20, 10) }, week: { used: 0.68, resetsAt: Date.UTC(2026, 11, 25, 12) }, status: "", seenAt: now,
  });
  assert.equal(parseUsage("You are using an API key", now), null);
  const at = (s: string, n: number) => parseUsage(`Current session: 5% used · resets ${s} (UTC)`, n)?.fiveHour?.resetsAt;
  assert.equal(at("Jan 2, 1am", Date.UTC(2026, 11, 30)), Date.UTC(2027, 0, 2, 1), "über den Jahreswechsel");
  assert.equal(at("12:30am", Date.UTC(2026, 11, 23, 22)), Date.UTC(2026, 11, 24, 0, 30), "nur Uhrzeit, nach Mitternacht");
  assert.equal(at("irgendwann", now), undefined, "unlesbare Zeit: kein halber Wert");
  assert.equal(parseUsage("Current session: 0% used", now)!.fiveHour!.used, 0);
});

test("Abo-Verbrauch: fehlt ein Fenster, bleibt der alte Stand; nach Fehlern wird die Pause länger", () => {
  const week = { used: 0.5, resetsAt: 9 }, fiveHour = { used: 0.1, resetsAt: 8 };
  assert.deepEqual(mergeLimits({ week, status: "", seenAt: 1 }, { fiveHour, status: "", seenAt: 2 }), { fiveHour, week, status: "", seenAt: 2 });
  assert.deepEqual([0, 1, 2, 10].map(nextPause), [60_000, 120_000, 240_000, 900_000]);
});
