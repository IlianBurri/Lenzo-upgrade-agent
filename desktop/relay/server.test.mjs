import assert from "node:assert/strict";
import { test } from "node:test";
import WebSocket from "ws";
import { start } from "./server.mjs";

const open = (url) => new Promise((resolve, reject) => {
  const ws = new WebSocket(url);
  ws.once("open", () => resolve(ws));
  ws.once("error", reject);
  ws.once("unexpected-response", (_req, res) => reject(new Error(`HTTP ${res.statusCode}`)));
});
const next = (ws) => new Promise((resolve) => ws.once("message", (d) => resolve(d.toString())));

test("leitet nur innerhalb eines Raums weiter, nicht an sich selbst", async () => {
  const relay = await start(0, "127.0.0.1");
  const base = `ws://127.0.0.1:${relay.port}/r/`;
  const a = await open(`${base}raum-aaaaaaaaaaaaaa`);
  const b = await open(`${base}raum-aaaaaaaaaaaaaa`);
  const c = await open(`${base}raum-bbbbbbbbbbbbbb`);
  let cGot = false, aGot = false;
  c.on("message", () => { cGot = true; });
  a.on("message", () => { aGot = true; });
  const got = next(b);
  a.send("verschluesselt-123");
  assert.equal(await got, "verschluesselt-123");
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(cGot, false);
  assert.equal(aGot, false);
  assert.equal(relay.rooms.size, 2);
  a.close(); b.close(); c.close();
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(relay.rooms.size, 0, "leere Räume verschwinden");
  await relay.close();
});

test("lehnt ungültige Räume ab", async () => {
  const relay = await start(0, "127.0.0.1");
  await assert.rejects(open(`ws://127.0.0.1:${relay.port}/r/kurz`), /400/);
  await assert.rejects(open(`ws://127.0.0.1:${relay.port}/r/../../etc/passwd-xxxxxxxx`));
  await relay.close();
});
