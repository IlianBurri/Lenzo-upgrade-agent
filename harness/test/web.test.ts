// Tests für «lenzo web»: nur mit Schlüssel und nur unter der eigenen Adresse, nur JSON von der eigenen Seite,
// und die Befehle kommen beim Hub an. Mit test/fake-claude.mjs, ohne echtes Konto.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { Hub } from "../src/core/hub";
import { startWeb } from "../src/web/server";

const FAKE = path.join(path.dirname(fileURLToPath(import.meta.url)), "fake-claude.mjs");
const TOKEN = "test-schluessel-1234567890";
let hub: Hub;
let base = "";
let close = () => {};

before(async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "lenzo-web-"));
  const cwd = path.join(dir, "projekt");
  const home = path.join(dir, "home");
  mkdirSync(cwd, { recursive: true });
  mkdirSync(home, { recursive: true });
  hub = new Hub({ cwd, home, commands: { claude: FAKE }, worktrees: false });
  const { server, url } = await startWeb({ hub, cwd, port: 0, token: TOKEN });
  base = new URL(url).origin;
  close = () => { hub.stopAll(); server.close(); };
});
after(() => close());

const auth = { cookie: `lenzo_web=${TOKEN}` };
const api = (cmd: string, body: unknown, headers: Record<string, string> = {}) =>
  fetch(`${base}/api/${cmd}`, { method: "POST", headers: { ...auth, "content-type": "application/json", ...headers }, body: JSON.stringify(body) });

test("ohne Schlüssel kommt niemand herein", async () => {
  assert.equal((await fetch(`${base}/api/state`)).status, 401);
  assert.equal((await fetch(`${base}/?t=falsch`, { redirect: "manual" })).status, 401);
  assert.equal((await fetch(`${base}/app.js`)).status, 401);
});

test("der Link aus dem Terminal setzt den Schlüssel als Cookie", async () => {
  const r = await fetch(`${base}/?t=${TOKEN}`, { redirect: "manual" });
  assert.equal(r.status, 302);
  assert.match(r.headers.get("set-cookie") ?? "", /lenzo_web=.+HttpOnly; SameSite=Strict/);
  const page = await fetch(`${base}/`, { headers: auth });
  assert.equal(page.status, 200);
  assert.match(await page.text(), /<script src="\/app.js">/);
});

test("nur Anfragen der eigenen Seite und nur JSON", async () => {
  assert.equal((await api("send", { id: "agent", text: "x" }, { origin: "http://evil.example" })).status, 403);
  const form = await fetch(`${base}/api/send`, { method: "POST", headers: { ...auth, "content-type": "application/x-www-form-urlencoded" }, body: "id=agent&text=x" });
  assert.equal(form.status, 415);
  assert.equal((await api("send", { id: "niemand", text: "x" })).status, 404);
  assert.equal((await api("send", { id: "agent", text: "  " })).status, 400);
});

test("Nachricht, Antwort und neue Sitzung laufen über den Hub", async () => {
  assert.equal((await api("send", { id: "agent", text: "hallo" })).status, 200);
  for (let i = 0; i < 50; i++) {
    const a = hub.snapshot().find((x) => x.id === "agent")!;
    if (a.status === "fertig") break;
    await new Promise((r) => setTimeout(r, 100));
  }
  const state = await (await fetch(`${base}/api/state`, { headers: auth })).json();
  const agent = state.agents.find((a: { id: string }) => a.id === "agent");
  assert.equal(agent.status, "fertig");
  assert.ok(agent.entries.some((e: { text: string }) => e.text.includes("Echo: hallo")));
  assert.equal((await api("reset", { id: "agent" })).status, 200);
  assert.equal(hub.snapshot().find((x) => x.id === "agent")!.entries.length, 0);
});
