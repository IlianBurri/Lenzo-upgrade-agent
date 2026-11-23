import { test } from "node:test";
import assert from "node:assert/strict";
import { envelope, parseDsn } from "../src/cloud/report.ts";
import { createApp } from "../src/cloud/app.ts";
import { memoryDb } from "../src/cloud/db.ts";

test("Sentry: DSN lesen und Envelope ohne persönliche Daten bauen", () => {
  const d = parseDsn("https://abc123@o42.ingest.de.sentry.io/4507")!;
  assert.equal(d.url, "https://o42.ingest.de.sentry.io/api/4507/envelope/");
  assert.equal(d.key, "abc123");
  for (const bad of [undefined, "", "kein dsn", "http://k@h/1", "https://h/1", "https://k@h/abc"]) assert.equal(parseDsn(bad), null, String(bad));
  const [head, type, body] = envelope(d, new TypeError("kaputt"), { path: "/api/repos" }).split("\n").map((l) => JSON.parse(l));
  assert.equal(head.dsn, d.dsn);
  assert.equal(type.type, "event");
  assert.deepEqual(body.exception.values[0], { type: "TypeError", value: "kaputt" });
  assert.equal(body.tags.path, "/api/repos");
  assert.equal(body.user, undefined);
});

test("Sentry: nur unerwartete Fehler (500) werden gemeldet, nicht 401 oder 404", async () => {
  const seen: unknown[] = [];
  const app = createApp({
    db: memoryDb(), sandbox: {} as never, publicUrl: "https://x", env: { apiKey: false, openaiKey: false },
    verify: async (a) => (a ? { userId: "u1", login: "me" } : null), githubToken: async () => "t",
    github: { repos: async () => { throw new Error("unerwartet"); } } as never,
    reportError: async (err) => { seen.push(err); },
  });
  const call = (path: string, auth?: string) => app({ method: "GET", path, query: new URLSearchParams(), authorization: auth, body: undefined });
  assert.equal((await call("/api/repos")).status, 401);
  assert.equal((await call("/api/gibtsnicht", "Bearer x")).status, 404);
  assert.equal(seen.length, 0);
  assert.equal((await call("/api/github/repos", "Bearer x")).status, 500);
  assert.equal(seen.length, 1);
});
