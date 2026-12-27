import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import WebSocket from "ws";
import { BOX, mailboxes } from "./mailbox.mjs";
import { start } from "./server.mjs";

const ROOM = "raum-aaaaaaaaaaaaaaaaaa";
/** Verbindung, die alles sammelt */
const open = (port, role, room = ROOM) => new Promise((resolve, reject) => {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/h/${room}/${role}`), got = [];
  ws.on("message", (d) => got.push(JSON.parse(d.toString())));
  ws.once("open", () => resolve({ ws, got, send: (m) => ws.send(JSON.stringify(m)), of: (t) => got.filter((m) => m.t === t) }));
  ws.once("error", reject);
});
const wait = (ms = 60) => new Promise((r) => setTimeout(r, ms));

test("Auftrag bleibt liegen, bis der Laptop ihn bestätigt, auch wenn die Seite zu ist", async () => {
  const relay = await start(0, "127.0.0.1", "/gibt/es/nicht");
  const h = await open(relay.port, "h");
  h.send({ t: "cmd", id: "a1", d: "geheim" });
  await wait();
  assert.equal(h.of("got")[0].id, "a1");
  h.ws.close(); await wait();
  const l = await open(relay.port, "l"); await wait();
  assert.deepEqual(l.of("cmd"), [{ t: "cmd", id: "a1", d: "geheim" }]);
  // Ohne Bestätigung kommt er nochmals, danach nicht mehr
  l.ws.close(); await wait();
  const l2 = await open(relay.port, "l"); await wait();
  assert.equal(l2.of("cmd").length, 1);
  l2.send({ t: "ack", id: "a1" }); await wait();
  l2.ws.close(); await wait();
  assert.equal(relay.boxes.rooms.size, 0);
  await relay.close();
});

test("Das Handy bekommt den letzten Stand und sieht, ob der Laptop da ist", async () => {
  const relay = await start(0, "127.0.0.1", "/gibt/es/nicht");
  const l = await open(relay.port, "l");
  for (const d of ["alt", "neu"]) l.send({ t: "slot", s: "stand", d });
  await wait(); l.ws.close(); await wait();
  const h = await open(relay.port, "h"); await wait();
  assert.deepEqual(h.of("slot"), [{ t: "slot", s: "stand", d: "neu" }]);
  assert.equal(h.of("peer")[0].on, false);
  assert.ok(h.of("peer")[0].at > 0);
  // Eine neue Laptop-Verbindung löst eine hängende ab, ohne dass das Handy «weg» sieht
  const l1 = await open(relay.port, "l"); await wait();
  const l2 = await open(relay.port, "l"); await wait();
  assert.equal(l1.ws.readyState, WebSocket.CLOSED);
  assert.deepEqual(h.of("peer").map((p) => p.on), [false, true, true]);
  // Trennen: alles weg, nur der Abschied bleibt
  l2.send({ t: "end", d: "tschuess" }); await wait();
  l2.ws.close(); h.ws.close(); await wait();
  const h2 = await open(relay.port, "h"); await wait();
  assert.deepEqual(h2.of("slot"), [{ t: "slot", s: "ende", d: "tschuess" }]);
  h2.ws.close();
  await relay.close();
});

test("Handy und Laptop können nicht die Rolle des anderen spielen, und Unsinn stört nicht", async () => {
  const relay = await start(0, "127.0.0.1", "/gibt/es/nicht");
  const l = await open(relay.port, "l"), h = await open(relay.port, "h");
  h.send({ t: "slot", s: "stand", d: "x" }); h.send({ t: "ack", id: "a" }); h.ws.send("kein json"); h.ws.send("null"); h.send({ t: "cmd", id: "../x", d: "x" }); h.send({ t: "cmd", id: "a", d: 5 });
  l.send({ t: "cmd", id: "b", d: "x" }); l.send({ t: "slot", s: "a b", d: "x" });
  await wait();
  assert.equal(h.of("slot").length + l.of("cmd").length, 0);
  assert.equal(relay.boxes.bytes(), 0);
  l.ws.close(); h.ws.close();
  await relay.close();
});

test("Grenzen: Fächer, Aufträge, Grösse, und Vergessenes wird weggeräumt", () => {
  let at = 0;
  const b = mailboxes({ ...BOX, slots: 2, slotBytes: 10, cmds: 2, rooms: 2, phones: 1, ttl: 100 }, () => at);
  const sock = () => { const got = []; return { got, readyState: 1, send: (x) => got.push(JSON.parse(x)), terminate() {} }; };
  const l = sock(), h = sock();
  const lj = b.join(b.match(`/h/${ROOM}/l`), l), hj = b.join(b.match(`/h/${ROOM}/h`), h);
  assert.equal(b.match(`/h/${ROOM}/h`), null);
  for (const s of ["a", "b", "c"]) lj.message(JSON.stringify({ t: "slot", s, d: "1234" }));
  lj.message(JSON.stringify({ t: "slot", s: "a", d: "1234567" }));
  assert.deepEqual(l.got.filter((m) => m.t === "full").map((m) => m.s), ["c", "a"]);
  for (const id of ["1", "2", "3"]) hj.message(JSON.stringify({ t: "cmd", id, d: "xx" }));
  assert.deepEqual(h.got.filter((m) => m.t === "full").map((m) => m.id), ["3"]);
  assert.equal(b.bytes(), 12);
  lj.close(); hj.close(); b.sweep();
  assert.equal(b.rooms.size, 1);
  at = 200; b.sweep();
  assert.equal(b.rooms.size, 0);
  assert.equal(b.bytes(), 0);
});

test("Gibt nur die Dateien der Seite heraus, mit strengen Regeln", async () => {
  const dir = mkdtempSync(join(tmpdir(), "lenzo-handy-"));
  mkdirSync(join(dir, "seite/assets"), { recursive: true });
  writeFileSync(join(dir, "geheim.html"), "x"); writeFileSync(join(dir, "seite/index.html"), "<h1>Lenzo</h1>"); writeFileSync(join(dir, "seite/assets/a.js"), "1"); writeFileSync(join(dir, "seite/.env"), "x");
  const relay = await start(0, "127.0.0.1", join(dir, "seite")), url = `http://127.0.0.1:${relay.port}`;
  const r = await fetch(`${url}/`);
  assert.equal(await r.text(), "<h1>Lenzo</h1>");
  assert.match(r.headers.get("content-security-policy"), /default-src 'none'/);
  assert.match((await fetch(`${url}/assets/a.js`)).headers.get("cache-control"), /immutable/);
  for (const p of ["/..%2fgeheim.html", "/%2e%2e/geheim.html", "/.env", "/r/x"]) assert.equal((await fetch(url + p)).status, 404, p);
  await relay.close();
});
