import assert from "node:assert/strict";
import { test } from "node:test";
import { mailboxes } from "../desktop/relay/mailbox.mjs";
import { createHandover, fitChat, type HandoverDeps } from "../desktop/src/handover.ts";
import type { Connect } from "../desktop/src/phoneLine.ts";

const wait = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const until = async (fn: () => unknown, what: string, max = 6000) => { for (const end = Date.now() + max; Date.now() < end; await wait()) if (fn()) return; assert.fail(`kam nicht: ${what}`); };
const memory = () => { const m = new Map<string, string>(); return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };

/** Der echte Briefkasten ohne Netz. `lose`: verschluckt eine Nachricht. */
function relay() {
  let box = mailboxes();
  const socks = new Set<any>(), seen: string[] = [], o = { lose: (_: string) => false, twice: false };
  const connect: Connect = (url) => {
    const c: any = { readyState: 0 };
    let peer: any;
    c.close = () => { if (c.readyState === 3) return; c.readyState = 3; socks.delete(c); peer?.close(); setTimeout(() => c.onclose?.(), 0); };
    c.send = (x: string) => { if (c.readyState !== 1) return; seen.push(x); if (x.length > 256 * 1024) { c.close(); return; } if (o.lose(x)) return; for (let i = 0; i < (o.twice ? 2 : 1); i++) setTimeout(() => { if (c.readyState === 1) peer.message(x); }, 0); };
    setTimeout(() => {
      const at = box.match(new URL(url).pathname);
      if (!at) { c.readyState = 3; c.onclose?.(); return; }
      c.readyState = 1; socks.add(c);
      const queue: string[] = []; let open = false;
      peer = box.join(at, { readyState: 1, send: (x: string) => { if (open) setTimeout(() => c.onmessage?.({ data: x }), 0); else queue.push(x); }, terminate: c.close });
      c.onopen?.(); open = true;
      for (const x of queue) c.onmessage?.({ data: x });
    }, 0);
    return c;
  };
  return { connect, seen, o, restart() { box = mailboxes(); for (const s of [...socks]) s.close(); } };
}
function computer(r: ReturnType<typeof relay>, name: string, more: Partial<HandoverDeps> = {}, store = memory(), keys = new Map<string, string>()) {
  const got: { path: string; chat: string; from: string }[] = [], pieces = new Map<number, string>(), log: string[] = [];
  const deps: HandoverDeps = {
    store, relay: () => "ws://x", name: async () => name, power: () => ({ percent: 80, discharging: name === "Laptop" }), connect: r.connect, pace: 0.05,
    secret: { get: async (k) => keys.get(k) ?? null, save: async (k, v) => void keys.set(k, v), drop: async (k) => void keys.delete(k) },
    points: async () => ({ name: "Kurs", branch: "main", commits: ["c2", "c1"] }),
    pack: async (o) => { log.push(`pack ${o.base}`); return { size: 5, pieces: 5, head: "h", work: "w", left: [".env"] }; },
    piece: async (_, n) => `geheimes-stueck-${n}`,
    find: async (c) => (c.includes("c1") ? { path: "/pc/Kurs", base: "c1" } : null),
    put: async (_, n, x) => { log.push(`put ${n}`); pieces.set(n, x); },
    unpack: async (o) => { log.push(`unpack ${o.project} ${o.from} ${o.branch}`); return { path: "/pc/Kurs-Laptop" }; },
    arrive: async (path, chat, from) => void got.push({ path, chat, from }), drop: async (id) => void log.push(`drop ${id.length}`), ...more,
  };
  return { h: createHandover(deps), got, pieces, log, store, keys };
}
const offer = { project: "/a/Kurs", place: "/a/Kurs", title: "Anmeldung", chat: '{"items":["streng geheim"]}' };
async function pair(r: ReturnType<typeof relay>, a = computer(r, "Laptop"), b = computer(r, "PC zu Hause")) {
  await a.h.show();
  assert.equal(await b.h.enter(a.h.coupling()!.code.toLowerCase()), "verbunden");
  await until(() => a.h.list()[0]?.online && b.h.list()[0]?.online && a.h.list()[0]?.power, "beide da");
  return { a, b, room: a.h.list()[0].room };
}
const over = (...x: { h: { stop(): void } }[]) => { for (const c of x) c.h.stop(); };

test("Umzug: verbinden, alles kommt genau einmal an, der Vermittler liest nichts", async () => {
  const r = relay(), { a, b, room } = await pair(r);
  assert.deepEqual([a.h.list()[0].name, b.h.list()[0].name, a.h.coupling()?.state], ["PC zu Hause", "Laptop", "verbunden"]);
  assert.deepEqual(a.h.list()[0].power, { percent: 80, discharging: false });
  r.o.twice = true;
  await a.h.move(room, offer);
  await until(() => a.h.job()?.stage === "fertig", "fertig");
  assert.deepEqual(b.got, [{ path: "/pc/Kurs-Laptop", chat: offer.chat, from: "Laptop" }]);
  assert.deepEqual([...b.pieces.values()], [0, 1, 2, 3, 4].map((n) => `geheimes-stueck-${n}`));
  assert.deepEqual(b.log.filter((x) => x.startsWith("unpack")), ["unpack /pc/Kurs Laptop main"]);
  assert.deepEqual([a.h.job()?.left, a.h.job()?.path], [[".env"], "/pc/Kurs-Laptop"]);
  assert.ok(!r.seen.some((x) => /geheim|Kurs|Anmeldung/.test(x)));
  // Und zurück
  await b.h.move(b.h.list()[0].room, offer);
  await until(() => b.h.job()?.stage === "fertig", "zurück");
  assert.equal(a.got.length, 1);
  over(a, b);
});

test("Umzug: verlorene Nachrichten und ein Neustart des Vermittlers halten ihn nicht auf", async () => {
  const r = relay(), { a, b, room } = await pair(r);
  let n = 0;
  r.o.lose = (x) => /"t":"(slot|hey)"/.test(x) && ++n % 4 === 0;
  await a.h.move(room, offer);
  await until(() => b.pieces.size >= 2, "die ersten Stücke");
  r.restart();
  await until(() => a.h.job()?.stage === "fertig", "fertig", 15000);
  assert.equal(b.got.length, 1);
  over(a, b);
});

test("Umzug: startet der andere Computer mittendrin neu, entsteht trotzdem nur ein Ordner", async () => {
  const r = relay(), { a, b, room } = await pair(r);
  r.o.lose = (x) => a.h.job()?.stage === "baut" && x.includes('"hey"');
  await a.h.move(room, offer);
  await until(() => b.got.length === 1, "ausgepackt");
  b.h.stop(); r.o.lose = () => false;
  const c = computer(r, "PC zu Hause", {}, b.store, b.keys);
  await c.h.start();
  await until(() => a.h.job()?.stage === "fertig", "fertig");
  assert.equal(c.got.length, 0);
  over(a, c);
});

test("Umzug: ohne Projekt drüben, mit Fehler oder ohne Antwort bleibt hier alles und der Grund steht da", async () => {
  const r = relay();
  let p = await pair(r, undefined, computer(r, "PC", { find: async () => null }));
  await p.a.h.move(p.room, offer);
  await until(() => p.a.h.job()?.stage === "fehler", "fehlt");
  assert.match(p.a.h.job()!.error, /gibt es dort noch nicht/);
  over(p.a, p.b);
  p = await pair(r, computer(r, "Laptop", { pack: async () => { throw "Zugangsdaten"; } }));
  await p.a.h.move(p.room, offer);
  await until(() => p.a.h.job()?.stage === "fehler", "packen");
  assert.equal(p.a.h.job()!.error, "Zugangsdaten"); assert.equal(p.b.got.length, 0);
  over(p.a, p.b);
  p = await pair(r, undefined, computer(r, "PC", { unpack: async () => { throw "Kein Platz"; } }));
  await p.a.h.move(p.room, offer);
  await until(() => p.a.h.job()?.stage === "fehler", "auspacken");
  assert.equal(p.a.h.job()!.error, "Kein Platz");
  p.a.h.cancel();
  p.b.h.stop();
  await p.a.h.move(p.room, offer);
  await until(() => p.a.h.job()?.stage === "fehler", "keine Antwort");
  assert.match(p.a.h.job()!.error, /antwortet nicht/);
  over(p.a);
});

test("Umzug: abbrechen räumt auf beiden Seiten auf, ein neuer Versuch geht", async () => {
  const r = relay(), { a, b, room } = await pair(r);
  r.o.lose = (x) => x.includes('"stueck"');
  await a.h.move(room, offer);
  await until(() => a.h.job()?.stage === "schickt", "schickt");
  a.h.cancel();
  assert.equal(a.h.job(), null);
  await until(() => b.log.some((x) => x.startsWith("drop")), "aufgeräumt");
  r.o.lose = () => false;
  await a.h.move(room, offer);
  await until(() => a.h.job()?.stage === "fertig", "zweiter Versuch");
  assert.equal(b.got.length, 1);
  over(a, b);
});

test("Computer verbinden: ein Code gilt einmal, ein falscher nie, Trennen gilt für beide", async () => {
  const r = relay(), { a, b, room } = await pair(r);
  const used = a.h.coupling()!.code, c = computer(r, "Fremd");
  assert.equal(await c.h.enter("abc"), "falsch");
  assert.equal(await c.h.enter("2222-2222-2222"), "vorbei");
  assert.equal(await c.h.enter(used), "vorbei");
  assert.equal(c.keys.size, 0);
  await a.h.unlink(room);
  await until(() => !b.h.list().length, "drüben getrennt");
  assert.deepEqual([a.keys.size, b.keys.size, b.store.getItem("lenzo.rechner")], [0, 0, "[]"]);
  over(a, b, c);
});

test("Umzug: volle Stücke und ein langer Chat voller Code passen durch den Vermittler", async () => {
  const code = 'if (a === "b") {\n\t"\\n"\n}\n'.repeat(40), chat = fitChat({ items: Array.from({ length: 400 }, () => ({ text: code })) });
  assert.ok(chat.length > 40_000);
  const r = relay(), full = "A".repeat(160 * 1024), { a, b, room } = await pair(r, computer(r, "Laptop", { pace: 0.5, piece: async () => full }), computer(r, "PC", { pace: 0.5 }));
  await a.h.move(room, { ...offer, chat });
  await until(() => a.h.job()?.stage === "fertig", "fertig");
  assert.equal(b.got[0].chat, chat);
  assert.ok([...b.pieces.values()].every((x) => x === full) && b.pieces.size === 5);
  over(a, b);
});

test("Langer Chat: der erste Auftrag und das Neuste bleiben", () => {
  const items = Array.from({ length: 300 }, (_, i) => ({ text: `${i} ${"ä".repeat(900)}` }));
  const c = JSON.parse(fitChat({ items }));
  assert.ok(c.items[0].text.startsWith("0 ") && c.items.at(-1).text.startsWith("299 ") && c.items.length < 120);
  assert.equal(JSON.parse(fitChat({ items: items.slice(0, 3) })).items.length, 3);
});
