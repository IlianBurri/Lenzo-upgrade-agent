import assert from "node:assert/strict";
import { test } from "node:test";
import WebSocket from "ws";
import { BOX, mailboxes } from "./mailbox.mjs";
import { clientIp, start } from "./server.mjs";

const none = "/gibt/es/nicht", wait = (ms = 60) => new Promise((r) => setTimeout(r, ms));
const LIMITS = { maxMessage: 256 * 1024, maxPerRoom: 32, perSecond: 60, rooms: 5000, backlog: 1e7, perIp: 600, joinsPerMinute: 1200 };
const dial = (port, path, ip) => new Promise((resolve, reject) => {
  const ws = new WebSocket(`ws://127.0.0.1:${port}${path}`, { headers: ip ? { "x-forwarded-for": ip } : {} });
  ws.once("open", () => resolve(ws)); ws.once("error", reject);
  ws.once("unexpected-response", (_q, res) => reject(new Error(`HTTP ${res.statusCode}`)));
});
const req = (headers, remoteAddress) => ({ headers, socket: { remoteAddress } });

test("Internetadresse: dem Kopfeintrag nur glauben, wenn es eingestellt ist, und nur dem letzten", () => {
  assert.equal(clientIp(req({ "x-forwarded-for": "1.1.1.1" }, "::ffff:9.9.9.9")), "9.9.9.9");
  assert.equal(clientIp(req({ "x-forwarded-for": "gelogen, 2.2.2.2" }, "9.9.9.9"), "X-Forwarded-For"), "2.2.2.2");
  assert.equal(clientIp(req({}, "9.9.9.9"), "x-forwarded-for"), "9.9.9.9");
  // Derselbe Anschluss, zwei Adressen
  assert.equal(clientIp(req({}, "2001:db8:1:2::5")), clientIp(req({}, "2001:db8:1:2:aaaa:bbbb:cccc:dddd")));
  assert.equal(clientIp(req({}, "2001:db8::1")), "2001:db8:0:0");
});

test("Zu viele Verbindungen von einer Adresse werden abgewiesen, andere kommen durch", async () => {
  const relay = await start(0, "127.0.0.1", none, { header: "x-forwarded-for", limits: { ...LIMITS, perIp: 3 } });
  const room = (i) => `/h/raum-aaaaaaaaaaaaaaaa${i}/l`, mine = [];
  for (let i = 0; i < 3; i++) mine.push(await dial(relay.port, room(i), "1.1.1.1"));
  await assert.rejects(dial(relay.port, room(8), "1.1.1.1"), /429/);
  (await dial(relay.port, room(9), "2.2.2.2")).close();
  mine[0].close(); await wait();
  (await dial(relay.port, room(8), "1.1.1.1")).close();
  await wait();
  assert.equal(relay.open.get("2.2.2.2"), undefined, "nichts bleibt liegen");
  await relay.close();
});

test("Eine Schule hinter einer Adresse: 60 Laptops, je zwei Handys und ein Live-Team", async () => {
  const relay = await start(0, "127.0.0.1", none, { header: "x-forwarded-for" }), all = [];
  for (let i = 0; i < 60; i++) for (const p of [`/h/schule-aaaaaaaaaaaa-${i}a/l`, `/h/schule-aaaaaaaaaaaa-${i}b/l`, `/h/schule-aaaaaaaaaaaa-${i}a/h`, `/h/schule-aaaaaaaaaaaa-${i}b/h`, `/r/team-aaaaaaaaaaaaaaa-${i >> 1}`]) all.push(dial(relay.port, p, "3.3.3.3"));
  assert.equal((await Promise.all(all)).length, 300);
  await relay.close();
});

test("Speicher: eine Adresse kann ihn nicht allein füllen, und Zahlen stimmen nach dem Wegräumen", () => {
  let at = 0;
  const b = mailboxes({ ...BOX, ipRooms: 2, ipBytes: 100, ttl: 10 }, () => at), sock = () => { const got = []; return { readyState: 1, got, send: (x) => got.push(JSON.parse(x)), terminate() {} }; };
  const join = (n, ip) => { const m = b.match(`/h/raum-aaaaaaaaaaaaaaaa${n}/l`, ip), ws = sock(); return m && { ws, ...b.join(m, ws) }; };
  const x = join(1, "a"), y = join(2, "a");
  assert.equal(join(3, "a"), null);
  x.message(JSON.stringify({ t: "slot", s: "s", d: "x".repeat(80) }));
  y.message(JSON.stringify({ t: "slot", s: "s", d: "x".repeat(80) }));
  assert.ok(y.ws.got.some((m) => m.t === "full"));
  const z = join(3, "b");
  z.message(JSON.stringify({ t: "slot", s: "s", d: "x".repeat(80) }));
  assert.equal(b.bytes(), 160);
  x.close(); y.close(); z.close(); at = 100; b.sweep();
  assert.equal(b.bytes(), 0); assert.equal(b.rooms.size, 0);
  assert.ok(join(4, "a") && join(5, "a"), "danach ist wieder Platz");
});

test("Der Anbieter kann nachsehen, ob der Dienst läuft", async () => {
  const relay = await start(0, "127.0.0.1", none), res = await fetch(`http://127.0.0.1:${relay.port}/health`);
  assert.equal(await res.text(), "ok\n");
  await relay.close();
});
