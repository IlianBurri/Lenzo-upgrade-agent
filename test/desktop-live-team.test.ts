import assert from "node:assert/strict";
import { test } from "node:test";
import { LiveTeam, createTeam, inviteLink, isMember, joinState, parseInvite, type TeamEvent, type TeamState } from "../desktop/src/liveTeam.ts";

/** Relay im Speicher: wer sendet, erreicht alle anderen im Raum (wie desktop/relay). Lauscher sehen alles, was durchgeht. */
function bus() {
  const peers: { team: () => LiveTeam }[] = [];
  const wiretap: string[] = [];
  let queue = Promise.resolve();
  const join = (state: TeamState, events: TeamEvent[] = []) => {
    let me!: LiveTeam;
    const peer = { team: () => me };
    me = new LiveTeam(state, (text) => {
      wiretap.push(text);
      for (const p of peers) if (p !== peer) queue = queue.then(() => p.team().receive(text));
    }, () => {}, (e) => events.push(e));
    peers.push(peer);
    return { team: me, events, leave: () => peers.splice(peers.indexOf(peer), 1) };
  };
  return { join, settle: async () => { for (let i = 0; i < 20; i++) { await queue; await new Promise((r) => setTimeout(r, 5)); } }, wiretap };
}

test("Einladungslink: hin und zurück, Unsinn wird abgelehnt", async () => {
  const t = await createTeam("Café-App", "Ilian", "wss://relay.example");
  const inv = parseInvite(`Komm ins Team: ${await inviteLink(t)}`)!;
  assert.equal(inv.room, t.room);
  assert.equal(inv.name, "Café-App");
  assert.equal(inv.relay, "wss://relay.example");
  assert.ok(!(await inviteLink(t)).includes(t.teamKey!), "Team-Schlüssel steht nicht im Link");
  assert.equal(parseInvite("lenzo://team?r=kurz"), null);
  assert.equal(parseInvite("https://boese.example"), null);
});

test("Beitritt: erst nach Bestätigung im Team, Relay sieht keinen Klartext", async () => {
  const b = bus();
  const owner = b.join(await createTeam("Café-App", "Ilian", "ws://x"));
  const inv = parseInvite(await inviteLink(owner.team.state))!;
  const anna = b.join(await joinState(inv, "Anna"));
  await anna.team.connected();
  await b.settle();
  assert.equal(owner.events.filter((e) => e.type === "request").length, 1);
  assert.equal(isMember(anna.team.state), false);

  await owner.team.approve(anna.team.state.me.id);
  await b.settle();
  assert.equal(isMember(anna.team.state), true);
  assert.equal(anna.team.state.teamKey, owner.team.state.teamKey);
  assert.deepEqual(anna.team.state.members.map((m) => m.name), ["Ilian", "Anna"]);
  assert.ok(owner.team.online(anna.team.state.me.id));

  await anna.team.post({ k: "status", from: anna.team.state.me.id, text: "geheimer Plan" });
  await b.settle();
  assert.ok(owner.events.some((e) => e.type === "message" && (e.msg as { text?: string }).text === "geheimer Plan"));
  assert.ok(!b.wiretap.some((w) => w.includes("geheimer Plan")), "kein Klartext auf der Leitung");
  assert.ok(!b.wiretap.some((w) => w.includes(owner.team.state.teamKey!)), "Team-Schlüssel nie im Klartext");
});

test("Ohne gültigen Link keine Anfrage, falscher Gründer kann nicht willkommen heissen", async () => {
  const b = bus();
  const owner = b.join(await createTeam("T", "Ilian", "ws://x"));
  const inv = parseInvite(await inviteLink(owner.team.state))!;
  const fake = b.join(await joinState({ ...inv, secret: "AAAAAAAAAAAAAAAAAAAAAAAA" }, "Fremd"));
  await fake.team.connected();
  await b.settle();
  assert.equal(owner.events.filter((e) => e.type === "request").length, 0);

  // Jemand mit dem Link gibt sich als Gründer aus: der Fingerabdruck passt nicht
  const anna = b.join(await joinState(inv, "Anna"));
  const impostor = b.join(await createTeam("T", "Mallory", "ws://x"));
  impostor.team.requests.set(anna.team.state.me.id, { id: anna.team.state.me.id, name: "Anna", pub: anna.team.state.me.pub });
  impostor.team.state = { ...impostor.team.state, room: inv.room };
  await impostor.team.approve(anna.team.state.me.id);
  await b.settle();
  assert.equal(isMember(anna.team.state), false);
});

test("Ablehnen und Entfernen: wer raus ist, liest nichts Neues mehr", async () => {
  const b = bus();
  const owner = b.join(await createTeam("T", "Ilian", "ws://x"));
  const inv = parseInvite(await inviteLink(owner.team.state))!;
  const anna = b.join(await joinState(inv, "Anna"));
  const finn = b.join(await joinState(inv, "Finn"));
  const max = b.join(await joinState(inv, "Max"));
  await anna.team.connected(); await finn.team.connected(); await max.team.connected();
  await b.settle();
  await owner.team.approve(anna.team.state.me.id);
  await owner.team.approve(finn.team.state.me.id);
  owner.team.reject(max.team.state.me.id);
  await b.settle();
  assert.ok(max.events.some((e) => e.type === "rejected"));

  await owner.team.remove(finn.team.state.me.id);
  await b.settle();
  assert.ok(finn.events.some((e) => e.type === "removed"));
  assert.notEqual(finn.team.state.teamKey, owner.team.state.teamKey);
  assert.equal(anna.team.state.teamKey, owner.team.state.teamKey, "die Übrigen bekommen den neuen Schlüssel");
  assert.deepEqual(anna.team.state.members.map((m) => m.name), ["Ilian", "Anna"]);

  const before = finn.events.length;
  await owner.team.post({ k: "status", from: owner.team.state.me.id, text: "nach dem Entfernen" });
  await b.settle();
  assert.ok(anna.events.some((e) => e.type === "message"));
  assert.equal(finn.events.slice(before).filter((e) => e.type === "message").length, 0);
});
