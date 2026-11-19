import { test } from "node:test";
import assert from "node:assert/strict";
import { parseLimits, resetText, usedNow } from "../desktop/src/limits.ts";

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
