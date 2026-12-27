import assert from "node:assert/strict";
import { createDecipheriv, createPublicKey, diffieHellman, generateKeyPairSync, hkdfSync, randomBytes, verify } from "node:crypto";
import { test } from "node:test";
import { mailboxes } from "../desktop/relay/mailbox.mjs";
import { createHub, fit, isLocal, readPage, type HubDeps } from "../desktop/src/phoneHub.ts";
import { boxOf, markSeen, newCode, readCode, type Cmd, type Connect, type Stand } from "../desktop/src/phoneLine.ts";
import { createPhone, type PhoneDeps, type PhoneHandle, type PhoneProject } from "../desktop/src/phone.ts";
import { pushFor } from "../desktop/src/webPush.ts";
import { qr } from "../desktop/src/qr.ts";
import { redact } from "../desktop/src/redact.ts";
import { newPlan, setStep, type Plan } from "../desktop/src/start.ts";
import { createClient, type Client } from "../desktop/handy/client.ts";
import type { InboxItem } from "../desktop/src/inbox.ts";

const wait = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const until = async (fn: () => unknown, what = "", max = 4000) => { for (const end = Date.now() + max; Date.now() < end; await wait(15)) if (fn()) return; assert.fail(`kam nicht: ${what || fn}`); };
const memory = () => { const m = new Map<string, string>(); return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }; };

/** Der echte Briefkasten, nur ohne Netz dazwischen. `seen`: alles, was der Vermittler zu sehen bekommt. */
function relay() {
  let box = mailboxes(), down = false;
  const socks = new Set<any>(), seen: string[] = [];
  const connect: Connect = (url) => {
    const c: any = { readyState: 0, onopen: null, onclose: null, onmessage: null, onerror: null };
    let peer: any;
    const end = () => { if (c.readyState === 3) return; c.readyState = 3; socks.delete(c); peer?.close(); setTimeout(() => c.onclose?.(), 0); };
    c.close = end; c.kill = end;
    c.send = (x: string) => { if (c.readyState !== 1) return; seen.push(x); setTimeout(() => { if (c.readyState === 1) peer.message(x); }, 0); };
    setTimeout(() => {
      const at = down ? null : box.match(new URL(url).pathname);
      if (!at) { c.readyState = 3; c.onclose?.(); return; }
      c.readyState = 1; socks.add(c);
      const queue: string[] = []; let open = false;
      const server = { readyState: 1, send: (x: string) => { if (open) setTimeout(() => c.onmessage?.({ data: x }), 0); else queue.push(x); }, terminate: end };
      peer = box.join(at, server);
      c.onopen?.(); open = true;
      for (const x of queue) c.onmessage?.({ data: x });
    }, 0);
    return c;
  };
  return { connect, seen, get box() { return box; }, off() { down = true; for (const c of [...socks]) c.kill(); }, on() { down = false; }, restart() { for (const c of [...socks]) c.kill(); box = mailboxes(); } };
}

const plan = () => newPlan("Reservationen", [{ agent: "mia", title: "Formular", task: "a", after: [] }, { agent: "ben", title: "Speichern", task: "b", after: [0] }], []);
function laptop(r: ReturnType<typeof relay>, store = memory(), secrets = new Map<string, string>()) {
  const asked: string[] = [], orders: string[] = [], taken: string[] = [], approved: string[] = [], pushed: { endpoint: string }[] = [];
  const st = { plan: null as Plan | null, tree: "t1" as string | null, inbox: [] as InboxItem[], status: "bereit", open: new Set<string>(), pushStatus: 201, slow: 0 };
  const handle: PhoneHandle = {
    ask: (a, x) => void asked.push(`${a}|${x}`), stop: (id) => void asked.push(`stopp ${id}`), wake: () => {},
    order: async (x) => { orders.push(x); if (st.slow) await wait(st.slow); return st.plan ? { kind: "plan", plan: st.plan } : { kind: "agent", id: "mia", name: "Mia", by: "lenzo", behind: false }; },
    give: (id) => ({ kind: "agent", id, name: id, by: "du", behind: false }), plan: () => st.plan,
    planAct: (id, what) => { if (st.plan?.id !== id) return false; st.plan = what === "ende" ? null : setStep({ ...st.plan, started: true }, 0, { state: "laeuft" }); return true; },
    planChange: async () => (st.plan = plan()),
  };
  const projects = (): PhoneProject[] => [{ root: "/p", name: "restaurant", active: true, locked: false, handle, agents: [{ id: "", name: "", status: "bereit" }, { id: "mia", name: "Mia", status: st.status as "bereit" }, { id: "ben", name: "Ben", status: "bereit" }] }];
  const files = [{ path: "formular.html", status: "neu", added: 38, removed: 0 }];
  const link = { changes: async () => (st.tree ? { tree: st.tree, files } as never : null), take: async (tree: string) => { if (tree !== st.tree) return { state: "alt" as const }; taken.push(tree); st.tree = null; hub.withdraw("fertig:mia:/p"); return { state: "ok" as const, files: 1 }; }, discard: async () => ({ state: "ok" as const, files: 1 }), catchUp: async () => true, checkAsks: () => null, allowCheck: async () => null, recent: () => ["Projekt angeschaut", "formular.html geändert"], live: () => [{ key: "1", type: "step" as const, title: "formular.html geändert", meta: "", state: "ok", why: "", peek: "", lines: "+<b onclick=x>", out: "", command: "", added: 1, removed: 0 }] };
  const deps: PhoneDeps = {
    send: (o) => hub.take(o), withdraw: (k) => hub.withdraw(k), projects, inbox: () => st.inbox, link: async (_r, a) => (a === "mia" ? link : null),
    diff: async () => "diff --git a/formular.html b/formular.html\n+<label>Datum</label>\n", shot: async (_a, _c, to) => { await hub.picture(to, "data:image/jpeg;base64,AAAA"); return "geschickt"; }, canShoot: async () => "ja", store, page: () => hub.linked(),
  };
  const phone = createPhone(deps);
  const hd: HubDeps = {
    store, phone, projects, connect: r.connect, clean: redact, saw: () => {}, lang: () => "de", face: (n) => ({ seed: n, color: "#fff" }), battery: () => ({ percent: 82, discharging: true }),
    secret: { get: async (k) => secrets.get(k) ?? null, save: async (k, v) => void secrets.set(k, v), drop: async (k) => void secrets.delete(k) },
    approve: (data) => { const m = /^(ok|no):(.+)$/.exec(data); if (!m) return null; if (!st.open.delete(m[2])) return "Schon entschieden oder abgelaufen."; approved.push(data); hub.withdraw(m[2]); return "Erlaubt"; },
    recent: async () => link.recent(), live: async () => link.live(), post: async (p) => { pushed.push(p); return st.pushStatus; },
  };
  const hub = createHub(hd);
  hub.setPage("https://handy.example");
  return { hub, phone, st, asked, orders, taken, approved, pushed, store, secrets };
}
const phoneOf = (r: ReturnType<typeof relay>, store = memory()) => createClient({ store, relay: "wss://handy.example", connect: r.connect, device: "iPhone" });
async function paired() {
  const r = relay(), l = laptop(r);
  void l.hub.pair();
  const c = phoneOf(r);
  await until(() => l.hub.pairing()?.code, "Code");
  assert.equal(await c.pair(l.hub.pairing()!.code), "ok");
  await until(() => l.hub.pairing()?.state === "verbunden" && c.state().stand, "verbunden");
  return { r, l, c };
}
const end = (...x: ({ stop(): void } | Client)[]) => { for (const y of x) if ("close" in y) y.close(); else y.stop(); };
const card = (c: Client, k: string) => c.state().stand?.cards.find((x) => x.view?.k === k);

test("Verbinden, Auftrag, Plan freigeben, Übernehmen: alles über die Seite, der Vermittler liest nichts mit", async () => {
  const { r, l, c } = await paired();
  assert.equal(l.hub.list()[0].name, "iPhone");
  assert.equal(c.state().stand!.battery!.percent, 82);
  // Was schon bereitlag, steht nach dem Verbinden da
  assert.equal((card(c, "fertig")!.view as { name: string }).name, "Mia");
  l.st.plan = plan();
  c.send({ k: "auftrag", root: "/p", text: "Bau ein Reservationssystem" });
  await until(() => card(c, "plan"), "Plan");
  assert.deepEqual(l.orders, ["Bau ein Reservationssystem"]);
  const start = card(c, "plan")!.rows[0][0];
  assert.equal(start[0], "Loslegen");
  c.send({ k: "knopf", data: start[1] });
  await until(() => c.state().stand!.plans.length === 1 && !card(c, "plan"), "Plan läuft");
  const done = card(c, "fertig")!;
  c.send({ k: "diff", act: done.to });
  await until(() => c.state().diffs[done.to], "Unterschied");
  assert.match(c.state().diffs[done.to].text, /<label>Datum/);
  c.send({ k: "knopf", data: done.rows.flat().find((b) => b[0] === "Bild zeigen")![1] });
  await until(() => c.state().pictures[done.to], "Bild");
  c.send({ k: "knopf", data: done.rows[0][0][1] });
  await until(() => l.taken.length === 1 && !card(c, "fertig"), "übernommen");
  await until(() => c.state().outbox.length === 0, "alles bestätigt");
  for (const word of ["Reservation", "restaurant", "formular", "Loslegen", "AAAA=="]) assert.ok(!r.seen.some((x) => x.includes(word)), word);
  end(c, l.hub);
});

test("Live-Schritte kommen nur, solange jemand hinschaut", async () => {
  const { l, c } = await paired();
  l.st.status = "arbeitet"; l.hub.refresh();
  await until(() => c.state().stand!.agents.find((a) => a.id === "mia")?.step === "formular.html geändert", "letzter Schritt");
  assert.equal(c.state().live, null);
  c.look({ root: "/p", agent: "mia" });
  await until(() => c.state().live?.rows[0].lines === "+<b onclick=x>", "live");
  c.look(null);
  assert.equal(c.state().live, null);
  end(c, l.hub);
});

test("Ein Code gilt einmal: das zweite Handy, ein falscher und ein alter Code kommen nicht hinein", async () => {
  const { r, l, c } = await paired();
  const code = l.hub.pairing()!.code, second = phoneOf(r);
  assert.equal(await second.pair(code), "vorbei");
  assert.equal(l.hub.list().length, 1);
  assert.equal(await second.pair("ABCD"), "falsch");
  void l.hub.pair();
  await until(() => l.hub.pairing()?.state === "wartet");
  const other = createClient({ store: memory(), relay: "wss://handy.example", connect: r.connect, device: "x", patience: 150 });
  assert.equal(await other.pair(newCode()), "niemand");
  const old = l.hub.pairing()!.code;
  l.hub.cancel(); await wait(400);
  assert.equal(await other.pair(old), "vorbei");
  assert.equal(l.hub.list().length, 1);
  end(c, second, other, l.hub);
});

test("Laptop weg, Seite zu: der Auftrag kommt genau einmal an, auch wenn der Vermittler neu startet", async () => {
  for (const restart of [false, true]) {
    const r = relay(), l = laptop(r), store = memory();
    void l.hub.pair();
    let c = phoneOf(r, store);
    await until(() => l.hub.pairing()?.code); await c.pair(l.hub.pairing()!.code); await until(() => c.state().stand && !c.state().outbox.length);
    l.hub.stop(); await until(() => !c.state().laptop, "Laptop weg");
    assert.ok(c.state().seen > 0);
    c.send({ k: "auftrag", root: "/p", text: "Mach den Knopf grün" });
    await wait(); assert.equal(c.state().outbox.length, 1);
    c.close();
    if (restart) r.restart();
    // Lenzo startet neu, mit dem, was gespeichert ist
    const l2 = laptop(r, l.store, l.secrets);
    await l2.hub.start();
    if (!restart) await until(() => l2.orders.length === 1, "nachgeholt, obwohl die Seite zu ist");
    c = phoneOf(r, store); c.start();
    await until(() => l2.orders.length === 1 && c.state().outbox.length === 0, "bestätigt");
    r.off(); await wait(); r.on(); c.nudge(); l2.hub.nudge();
    await until(() => c.state().laptop, "wieder da"); await wait(100);
    assert.equal(l2.orders.length, 1);
    end(c, l2.hub);
  }
});

test("Wiederholt, verändert oder in ein anderes Fach gelegt: nichts davon tut etwas", async () => {
  const { r, l, c } = await paired();
  l.st.open.add("f1");
  await l.phone.event({ type: "approval", approval: { id: "f1", agent: "Mia", agentId: "mia", root: "/p", project: "restaurant", title: "npm install", detail: "npm install x", critical: false } }, false, (a, id) => `${a ? "ok" : "no"}:${id}`);
  await until(() => card(c, "freigabe"), "Freigabe");
  const from = r.seen.length;
  c.send({ k: "knopf", data: "ok:f1" });
  await until(() => l.approved.length === 1 && !card(c, "freigabe"), "erlaubt");
  const frame = JSON.parse(r.seen.slice(from).find((x) => x.includes('"cmd"'))!), room = [...r.box.rooms.keys()].find((k) => l.secrets.has(k))!;
  l.st.open.add("f1");
  const evil = r.connect(`wss://handy.example/h/${room}/h`) as any;
  await until(() => evil.readyState === 1);
  evil.send(JSON.stringify(frame));
  evil.send(JSON.stringify({ ...frame, id: "andere-nummer" }));
  evil.send(JSON.stringify({ ...frame, id: "neu", d: `${frame.d.slice(0, -4)}AAAA` }));
  await wait(150);
  assert.equal(l.approved.length, 1);
  // Ein Knopf zu etwas, das am Laptop schon entschieden ist
  l.st.open.clear();
  const id = c.send({ k: "knopf", data: "ok:f1" });
  await until(() => c.state().answers[id], "Antwort");
  assert.match(c.state().answers[id], /Schon entschieden/);
  assert.equal(l.approved.length, 1);
  evil.close(); end(c, l.hub);
});

test("Trennen: das Handy vergisst alles, und seine Schlüssel öffnen nichts mehr", async () => {
  const { l, c } = await paired(), room = l.hub.list()[0].room;
  await l.hub.unlink(room);
  await until(() => c.state().phase === "getrennt", "getrennt");
  assert.equal(l.secrets.size, 0);
  assert.equal(c.state().stand, null);
  c.send({ k: "auftrag", root: "/p", text: "geht das noch?" });
  await wait(100);
  assert.equal(l.orders.length, 0);
  end(c, l.hub);
});

test("Vom Handy getrennt: auch Lenzo vergisst es", async () => {
  const { l, c } = await paired();
  c.leave();
  await until(() => l.hub.list().length === 0 && l.secrets.size === 0, "vergessen");
  assert.equal(c.state().phase, "neu");
  end(c, l.hub);
});

test("Sitzt du davor, steht es auf der Seite, aber nichts klingelt. Geheimes wird überall geschwärzt.", async () => {
  const { l, c } = await paired();
  const kp = generateKeyPairSync("ec", { namedCurve: "P-256" }).publicKey.export({ format: "jwk" }), raw = Buffer.concat([Buffer.from([4]), Buffer.from(kp.x!, "base64url"), Buffer.from(kp.y!, "base64url")]);
  c.send({ k: "push", sub: { endpoint: "https://web.push.apple.com/x", p256dh: raw.toString("base64url"), auth: randomBytes(16).toString("base64url") } });
  await until(() => c.state().stand!.pushOn, "Mitteilungen an");
  c.stop(); await wait(50);
  const secret = `sk-ant-api03-${"a1B2".repeat(24)}`, done = (text: string) => ({ type: "done" as const, done: { agent: "Ben", agentId: "ben", root: "/p", project: "restaurant", ok: true, visible: true, text } });
  await l.phone.event(done(`Schlüssel ${secret}`), true, () => "");
  await wait(50); assert.equal(l.pushed.length, 0);
  await l.phone.event(done("fertig"), false, () => "");
  await until(() => l.pushed.length === 1, "klingelt");
  // Der Dienst sagt, dass es das Handy nicht mehr gibt
  l.st.pushStatus = 410;
  await l.phone.event(done(`Noch einer ${secret}`), false, () => "");
  await until(() => l.pushed.length === 2); await wait(50);
  await l.phone.event(done(`Noch einer ${secret}`), false, () => "");
  await wait(100); assert.equal(l.pushed.length, 2);
  c.start();
  await until(() => /Noch einer/.test(JSON.stringify(c.state().stand!.cards)), "Karte");
  assert.ok(!JSON.stringify(c.state().stand).includes("a1B2a1B2"));
  end(c, l.hub);
});

test("Mitteilung ist nach RFC 8291 verschlüsselt und nach RFC 8292 unterschrieben", async () => {
  const kp = generateKeyPairSync("ec", { namedCurve: "P-256" }), j = kp.publicKey.export({ format: "jwk" }), auth = randomBytes(16);
  const raw = (x: { x?: string; y?: string }) => Buffer.concat([Buffer.from([4]), Buffer.from(x.x!, "base64url"), Buffer.from(x.y!, "base64url")]), pub = raw(j);
  const { newVapid } = await import("../desktop/src/webPush.ts"), vapid = await newVapid();
  const p = await pushFor({ endpoint: "https://fcm.googleapis.com/fcm/send/abc", p256dh: pub.toString("base64url"), auth: auth.toString("base64url") }, vapid, "Hallo Grüezi");
  // Mit der Verschlüsselung von Node wieder öffnen, also nicht mit unserem eigenen Code
  const b = Buffer.from(p.body, "base64url"), salt = b.subarray(0, 16), len = b[20], theirs = b.subarray(21, 21 + len), data = b.subarray(21 + len);
  const key = createPublicKey({ format: "jwk", key: { kty: "EC", crv: "P-256", x: theirs.subarray(1, 33).toString("base64url"), y: theirs.subarray(33).toString("base64url") } });
  const ikm = Buffer.from(hkdfSync("sha256", diffieHellman({ privateKey: kp.privateKey, publicKey: key }), auth, Buffer.concat([Buffer.from("WebPush: info\0"), pub, theirs]), 32));
  const d = createDecipheriv("aes-128-gcm", Buffer.from(hkdfSync("sha256", ikm, salt, "Content-Encoding: aes128gcm\0", 16)), Buffer.from(hkdfSync("sha256", ikm, salt, "Content-Encoding: nonce\0", 12)));
  d.setAuthTag(data.subarray(-16));
  const text = Buffer.concat([d.update(data.subarray(0, -16)), d.final()]);
  assert.equal(text.subarray(0, -1).toString(), "Hallo Grüezi"); assert.equal(text.at(-1), 2);
  const [, jwt, k] = /^vapid t=(.+), k=(.+)$/.exec(p.auth)!, [h, c, s] = jwt.split("."), v = Buffer.from(k, "base64url");
  assert.ok(verify("sha256", Buffer.from(`${h}.${c}`), { key: createPublicKey({ format: "jwk", key: { kty: "EC", crv: "P-256", x: v.subarray(1, 33).toString("base64url"), y: v.subarray(33).toString("base64url") } }), dsaEncoding: "ieee-p1363" }, Buffer.from(s, "base64url")));
  assert.equal(JSON.parse(Buffer.from(c, "base64url").toString()).aud, "https://fcm.googleapis.com");
});

test("Kleine Helfer: Code, Adresse, Gedächtnis, Kürzen, QR-Grösse", async () => {
  assert.equal(readCode(" abcd-efgh 2345 "), "ABCDEFGH2345");
  assert.equal(readCode("ABCD-EFGH-1234"), null);
  assert.equal(readCode(newCode())!.length, 12);
  assert.equal(readPage("handy.example/"), "https://handy.example");
  assert.equal(readPage("http://handy.example"), null);
  assert.equal(readPage("http://localhost:8787"), "http://localhost:8787");
  assert.equal(readPage("https://a@b.c"), null);
  assert.ok(isLocal("http://localhost:8787") && !isLocal("https://localhost.boese.example"));
  let s = { floor: 0, list: [] as [number, string][] };
  for (let i = 1; i <= 1005; i++) s = markSeen(s, i, `a${i}`)!;
  assert.equal(s.list.length, 1000); assert.equal(s.floor, 5);
  assert.equal(markSeen(s, 3, "a3"), null); assert.equal(markSeen(s, 2000, "a900"), null); assert.ok(markSeen(s, 7.5, "spät"));
  const f = fit("中文\n".repeat(100), 200); assert.ok(f.cut && Buffer.byteLength(f.text) <= 200 && !f.text.includes("�"));
  assert.equal(qr("https://handy.example/#ABCD-EFGH-JKLM").length, 29);
  // Jede Richtung und jedes Fach hat einen eigenen Umschlag
  const link = { room: "raum", key: Buffer.alloc(32, 1).toString("base64url") }, box = await boxOf(link), x = await box.seal("laptop", "stand", { a: 1 });
  assert.deepEqual(await box.open("laptop", "stand", x), { a: 1 });
  assert.equal(await box.open("handy", "stand", x), null); assert.equal(await box.open("laptop", "live", x), null);
});
void (null as unknown as Cmd | Stand);
