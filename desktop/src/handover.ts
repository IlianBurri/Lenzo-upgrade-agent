// Auf einem anderen Computer weiterarbeiten: zwei Lenzo verbinden, dann zieht ein Gespräch mit Verlauf und Änderungen um.
// Leitung, Code und Verschlüsselung sind dieselben wie beim Handy (phoneLine.ts), das Packen macht handover.rs.
// Ohne Fenster und ohne Tauri, damit es sich prüfen lässt.
//
// Jedes Paar hat zwei Räume beim Vermittler, einen pro Richtung. Im eigenen Raum legt der Absender Fächer hin, der Empfänger
// holt sie Stück um Stück und sagt laufend, wo er steht. Geht unterwegs etwas verloren, fragt er einfach nochmals.
// Ein verbundener Computer kann nur eines: einen neuen Ordner neben einem Projekt anlegen. Er startet nichts und liest nichts.
import { b64, unb64 } from "./liveTeam";
import { boxOf, CODE_TTL, hkdf, linkOf, meeting, newCode, newHalf, openLine, readCode, sign, signed, type Box, type Connect, type Frame, type Line, type Link, type Numbered } from "./phoneLine";
import { t } from "./i18n";

export interface Power { percent: number; discharging: boolean }
export interface Peer { room: string; name: string; since: number; relay: string; /** Hat den Code gezeigt */ host: boolean }
export interface Points { name: string; branch: string; commits: string[] }
export interface Pack { size: number; pieces: number; head: string; work: string; left: string[] }
export interface Offer { project: string; place: string; title: string; /** Der gespeicherte Chat als Text, schon geschwärzt */ chat: string }
interface Found { path: string; base: string }
type Announce = { id: string; title: string; from: string } & Points;
type Parcel = { id: string; pieces: number; head: string; work: string; branch: string };
/** Was der Empfänger sagt. Alles darf mehrmals kommen. */
type Word = { k: "da"; power: Power | null } | { k: "habe"; id: string; base: string } | { k: "stueck"; id: string; n: number } | { k: "baut"; id: string } | { k: "fertig"; id: string; path: string } | { k: "fehler"; id: string; why: string };

export interface HandoverDeps {
  store: Pick<Storage, "getItem" | "setItem">;
  secret: { get(room: string): Promise<string | null>; save(room: string, value: string): Promise<void>; drop(room: string): Promise<void> };
  /** Adresse des Vermittlers. "": noch keine. */
  relay(): string;
  name(): Promise<string>;
  power(): Power | null;
  points(project: string): Promise<Points>;
  pack(o: { project: string; place: string; base: string; id: string }): Promise<Pack>;
  piece(id: string, n: number): Promise<string>;
  /** Projekte, die Lenzo hier kennt */
  find(commits: string[]): Promise<Found | null>;
  put(id: string, n: number, data: string): Promise<void>;
  unpack(o: { project: string; id: string; head: string; work: string; branch: string; from: string }): Promise<{ path: string }>;
  /** Chat ablegen und das neue Projekt öffnen */
  arrive(path: string, chat: string, from: string): Promise<void>;
  drop(id: string): Promise<void>;
  connect?: Connect;
  /** Für die Prüfung schneller */
  pace?: number;
}
export type Stage = "fragt" | "packt" | "schickt" | "baut" | "fertig" | "fehler";
export interface Job { id: string; room: string; stage: Stage; /** 0 bis 1 */ part: number; error: string; path: string; /** Bleibt hier (.env, Schlüssel) */ left: string[] }
export interface Coupling { mode: "zeigt" | "tippt"; code: string; until: number; state: "wartet" | "verbunden" | "vorbei" | "falsch" | "netz"; name: string }

const LIST = "lenzo.rechner", DONE = "lenzo.umzuege", CHAT_MAX = 150_000;
const okId = (id: unknown): id is string => typeof id === "string" && /^[\w-]{8,64}$/.test(id);
/** Raum und Schlüssel für die Gegenrichtung */
export const back = async (l: Link): Promise<Link> => { const o = new Uint8Array(await hkdf(unb64(l.key), unb64(l.room), "lenzo-rechner|zurueck", 48)); return { room: b64(o.slice(0, 16)), key: b64(o.slice(16)) }; };
/** Der Chat muss in ein Fach passen: alte Einträge fallen zuerst weg, dein erster Auftrag bleibt */
export function fitChat(chat: { items: unknown[] }): string {
  let items = chat.items, text = JSON.stringify(chat);
  // So gross, wie er auf die Reise geht: als Text im Text zählt jedes Anführungszeichen und jeder Umbruch doppelt
  const weigh = (s: string) => new TextEncoder().encode(JSON.stringify(s)).length;
  while (weigh(text) > CHAT_MAX && items.length > 2) { items = [items[0], ...items.slice(1 + Math.max(1, Math.ceil((items.length - 1) / 4)))]; text = JSON.stringify({ ...chat, items }); }
  return weigh(text) > CHAT_MAX ? JSON.stringify({ ...chat, items: [] }) : text;
}

interface Taking { id: string; offer: Announce; found: Found | null; chat: string | null; parcel: Parcel | null; next: number; busy: boolean; word: Word; until: number }
interface Pair { peer: Peer; mine: { box: Box; line: Line; slots: Map<string, string>; n: number; jobs: Promise<void> }; theirs: { box: Box; line: Line; last: Record<string, number>; taking: Taking | null }; online: boolean; open: boolean; power: Power | null }

export function createHandover(d: HandoverDeps) {
  const pace = d.pace ?? 1, pairs = new Map<string, Pair>(), listeners = new Set<() => void>();
  let version = 0, stopped = false, error = "", job: (Job & { offer: Offer; parcel: Pack | null; packing: boolean; heard: number; sent: number; sentAt: number; movedAt: number }) | null = null;
  let coupling: Coupling | null = null, meet: Line | null = null, expire: ReturnType<typeof setTimeout> | undefined;
  const changed = () => { version++; for (const l of listeners) l(); };
  const read = <T,>(key: string, or: T): T => { try { return JSON.parse(d.store.getItem(key) ?? "") ?? or; } catch { return or; } };
  const write = (key: string, v: unknown) => { try { d.store.setItem(key, JSON.stringify(v)); } catch { /* voll */ } };
  const keep = () => write(LIST, [...pairs.values()].map((p) => p.peer));

  // ---------- Absender ----------
  const put = (p: Pair, slot: string, v: unknown) => p.mine.jobs = p.mine.jobs.then(async () => {
    p.mine.n = Math.max(p.mine.n + 1, Date.now());
    const sealed = await p.mine.box.seal("laptop", slot, { n: p.mine.n, v } satisfies Numbered<unknown>);
    p.mine.slots.set(slot, sealed); p.mine.line.send({ t: "slot", s: slot, d: sealed });
  }).catch((e) => console.warn("Umzug:", e));
  const clear = (p: Pair | undefined) => { if (p) p.mine.jobs = p.mine.jobs.then(() => { for (const s of [...p.mine.slots.keys()]) { p.mine.slots.delete(s); p.mine.line.send({ t: "drop", s }); } }); };
  const finish = (stage: "fertig" | "fehler", more: Partial<Job>) => {
    if (!job) return;
    clear(pairs.get(job.room)); void d.drop(job.id).catch(() => {});
    job = { ...job, ...more, stage }; changed();
  };
  const step = (more: Partial<Job>) => { if (job) { job = { ...job, ...more, movedAt: Date.now() }; changed(); } };
  const live = (id: string) => job?.id === id && job.stage !== "fertig" && job.stage !== "fehler";

  const onWord = async (p: Pair, w: Word) => {
    if (w.k === "da") { p.power = w.power && { percent: Number(w.power.percent) || 0, discharging: !!w.power.discharging }; changed(); return; }
    if (!job || job.room !== p.peer.room || !live(w.id)) return;
    const j = job;
    j.heard = Date.now();
    if (w.k === "fehler") finish("fehler", { error: w.why === "projekt" ? t("Dieses Projekt gibt es dort noch nicht. Lade es hier zu GitHub hoch und klone es dort, oder öffne es, wenn du es schon hast.") : String(w.why).slice(0, 400) });
    else if (w.k === "fertig") finish("fertig", { part: 1, path: String(w.path) });
    else if (w.k === "baut") step({ stage: "baut", part: 1 });
    else if (w.k === "habe" && !j.parcel && !j.packing) {
      j.packing = true; step({ stage: "packt" });
      try {
        const k = await d.pack({ project: j.offer.project, place: j.offer.place, base: String(w.base), id: j.id });
        if (!live(j.id)) { void d.drop(j.id).catch(() => {}); return; }
        const branch = (await d.points(j.offer.project)).branch;
        if (!live(j.id)) return;
        Object.assign(job!, { parcel: k, heard: Date.now() }); step({ stage: "schickt", left: k.left });
        void put(p, "chat", { id: j.id, chat: j.offer.chat });
        void put(p, "paket", { id: j.id, pieces: k.pieces, head: k.head, work: k.work, branch } satisfies Parcel);
      } catch (e) { if (live(j.id)) finish("fehler", { error: String(e) }); }
    } else if (w.k === "stueck" && j.parcel && Number.isInteger(w.n) && w.n >= 0 && w.n < j.parcel.pieces && (j.sent !== w.n || Date.now() - j.sentAt > 4000 * pace)) {
      j.sent = w.n; j.sentAt = Date.now();
      try { const data = await d.piece(j.id, w.n); if (live(j.id)) { void put(p, "stueck", { id: j.id, n: w.n, d: data }); step({ part: w.n / j.parcel.pieces }); } }
      catch (e) { if (live(j.id)) finish("fehler", { error: String(e) }); }
    }
  };

  // ---------- Empfänger ----------
  const say = async (p: Pair, w: Word) => { const sealed = await p.theirs.box.seal("handy", "hey", w); p.theirs.line.send({ t: "hey", d: sealed }); };
  const tell = (p: Pair, w: Word) => { if (p.theirs.taking) p.theirs.taking.word = w; void say(p, w); };
  const push = (p: Pair) => void advance(p).catch((e) => { const k = p.theirs.taking; if (k) { k.busy = true; void d.drop(k.id).catch(() => {}); tell(p, { k: "fehler", id: k.id, why: String(e).slice(0, 400) }); } });
  /** Nächster Schritt, sobald alles dafür da ist */
  const advance = async (p: Pair) => {
    const k = p.theirs.taking;
    if (!k || k.busy || !k.found || !k.parcel || k.chat === null) return;
    if (k.next < k.parcel.pieces) { tell(p, { k: "stueck", id: k.id, n: k.next }); return; }
    k.busy = true;
    tell(p, { k: "baut", id: k.id });
    const { path } = await d.unpack({ project: k.found.path, id: k.id, head: k.parcel.head, work: k.parcel.work, branch: k.parcel.branch, from: k.offer.from });
    // Ab hier ist es da: nie ein zweites Mal anlegen
    write(DONE, [...read<[string, string][]>(DONE, []), [k.id, path]].slice(-20));
    await d.arrive(path, k.chat, k.offer.from);
    tell(p, { k: "fertig", id: k.id, path });
  };
  const onSlot = async (p: Pair, name: string, sealed: string) => {
    const m = await p.theirs.box.open<Numbered<any>>("laptop", name, sealed);
    if (!m) return;
    if (name === "ende") { await forget(p.peer.room); return; }
    // Ein alter Stand vom Vermittler ersetzt keinen neueren
    if (!(m.n > (p.theirs.last[name] ?? 0))) return;
    p.theirs.last[name] = m.n;
    const v = m.v;
    if (!okId(v?.id)) return;
    if (name === "angebot") {
      if (p.theirs.taking?.id === v.id) return;
      const offer: Announce = { id: v.id, title: String(v.title ?? ""), from: String(v.from || p.peer.name).slice(0, 60), name: String(v.name ?? ""), branch: String(v.branch ?? ""), commits: Array.isArray(v.commits) ? v.commits.filter((c: unknown) => typeof c === "string").slice(0, 400) : [] };
      const done = read<[string, string][]>(DONE, []).find((x) => x[0] === v.id);
      const k: Taking = p.theirs.taking = { id: v.id, offer, found: null, chat: null, parcel: null, next: 0, busy: !!done, word: done ? { k: "fertig", id: v.id, path: done[1] } : { k: "da", power: d.power() }, until: Date.now() + 30 * 60_000 };
      if (done) { tell(p, k.word); return; }
      const found = await d.find(offer.commits).catch(() => null);
      if (p.theirs.taking !== k) return;
      k.found = found;
      if (!found) { k.busy = true; tell(p, { k: "fehler", id: k.id, why: "projekt" }); return; }
      tell(p, { k: "habe", id: k.id, base: found.base });
      push(p);
      return;
    }
    const k = p.theirs.taking;
    if (!k || k.id !== v.id || k.busy) return;
    if (name === "chat" && typeof v.chat === "string") k.chat = v.chat;
    else if (name === "paket" && Number.isInteger(v.pieces) && v.pieces > 0 && v.pieces < 1000) k.parcel = { id: k.id, pieces: v.pieces, head: String(v.head), work: String(v.work), branch: String(v.branch ?? "") };
    else if (name === "stueck") {
      if (v.n !== k.next || typeof v.d !== "string") return;
      k.busy = true;
      try { await d.put(k.id, v.n, v.d); } finally { k.busy = false; }
      if (p.theirs.taking !== k) return;
      k.next++;
    } else return;
    push(p);
  };
  const beat = setInterval(() => {
    for (const p of pairs.values()) {
      const k = p.theirs.taking;
      // Nochmals sagen, bis der Absender aufräumt
      if (k) { if (Date.now() < k.until) void say(p, k.word); else p.theirs.taking = null; }
    }
    // Geht es nicht vorwärts, ging vielleicht etwas verloren: nochmals hinlegen. Doppeltes erkennt der Empfänger an der Nummer.
    if (job && live(job.id) && Date.now() - job.movedAt > 5000 * pace) { const p = pairs.get(job.room); job.movedAt = Date.now(); if (p) for (const [slot, sealed] of p.mine.slots) p.mine.line.send({ t: "slot", s: slot, d: sealed }); }
    if (job && live(job.id) && !(job.packing && !job.parcel) && Date.now() - job.heard > 45_000 * pace) finish("fehler", { error: t("Der andere Computer antwortet nicht mehr. Hier ist alles noch da, versuch es nochmals.") });
  }, 2500 * pace);
  const hello = setInterval(() => { for (const p of pairs.values()) void say(p, { k: "da", power: d.power() }); }, 30_000 * pace);

  // ---------- Verbinden ----------
  const attach = async (peer: Peer, link: Link) => {
    const other = await back(link), [out, inn] = peer.host ? [link, other] : [other, link];
    const p: Pair = { peer, mine: { box: await boxOf(out), line: null!, slots: new Map(), n: 0, jobs: Promise.resolve() }, theirs: { box: await boxOf(inn), line: null!, last: {}, taking: null }, online: false, open: false, power: null };
    pairs.set(peer.room, p);
    p.mine.line = openLine(`${peer.relay}/h/${out.room}/l`, {
      state: (on) => { p.open = on; if (!on) p.online = false; changed(); },
      frame: (f: Frame) => {
        if (f.t === "peer") { p.online = !!f.on; changed(); }
        else if (f.t === "hey" && f.d) void p.mine.box.open<Word>("handy", "hey", f.d).then((w) => { if (w && typeof w === "object") void onWord(p, w); });
        else if (f.t === "have") {
          const list = (f as unknown as { list?: string[] }).list ?? [];
          for (const s of list) if (!p.mine.slots.has(s)) p.mine.line.send({ t: "drop", s });
          for (const [s, sealed] of p.mine.slots) if (!list.includes(s)) p.mine.line.send({ t: "slot", s, d: sealed });
        } else if (f.t === "full" && job?.room === peer.room && live(job.id)) finish("fehler", { error: t("Der Vermittler hat gerade keinen Platz. Versuch es in ein paar Minuten nochmals.") });
      },
    }, d.connect);
    // Fächer kommen der Reihe nach, auch wenn das Entschlüsseln verschieden lange dauert
    let row = Promise.resolve();
    p.theirs.line = openLine(`${peer.relay}/h/${inn.room}/h`, {
      state: () => {},
      frame: (f: Frame) => {
        if (f.t === "slot" && f.s && f.d) { const { s, d: sealed } = f; row = row.then(() => onSlot(p, s, sealed)).catch((e) => { const k = p.theirs.taking; if (k) tell(p, { k: "fehler", id: k.id, why: String(e).slice(0, 400) }); }); }
        else if (f.t === "drop" && f.s === "angebot") row = row.then(() => { const k = p.theirs.taking; p.theirs.taking = null; if (k && !k.busy) void d.drop(k.id).catch(() => {}); });
        else if (f.t === "peer" && f.on) void say(p, { k: "da", power: d.power() });
      },
    }, d.connect);
    return p;
  };
  const store = async (link: Link, name: unknown, relay: string, host: boolean) => {
    const peer: Peer = { room: link.room, name: String(name).replace(/[^\p{L}\p{N} .-]/gu, "").trim().slice(0, 40) || t("Computer"), since: Date.now(), relay, host };
    await d.secret.save(peer.room, JSON.stringify(link));
    await attach(peer, link); keep();
    return peer;
  };
  const endMeeting = () => { clearTimeout(expire); const m = meet; meet = null; if (m) { m.send({ t: "end", d: "vorbei" }); setTimeout(() => m.close(), 300); } };
  const cancelCode = () => { endMeeting(); coupling = null; changed(); };
  /** Ein Code für Computer taugt nicht für die Handy-Seite und umgekehrt: anderer Treffpunkt */
  const place = async (code: string) => { const m = await meeting(code), o = new Uint8Array(await hkdf(unb64(m.secret), unb64(m.room), "lenzo-rechner|treffpunkt", 48)); return { room: b64(o.slice(0, 16)), secret: b64(o.slice(16)) }; };

  const show = async () => {
    cancelCode(); error = "";
    const code = newCode(), at = d.relay(), mine: Coupling = coupling = { mode: "zeigt", code, until: Date.now() + CODE_TTL, state: "wartet", name: "" };
    changed();
    const [{ room, secret }, half, name] = await Promise.all([place(code), newHalf(), d.name()]);
    if (stopped || coupling !== mine) return;
    let used = false, wrong = 0;
    const over = () => { if (coupling === mine) { mine.state = "vorbei"; endMeeting(); changed(); } };
    expire = setTimeout(over, CODE_TTL);
    const line = meet = openLine(`${at}/h/${room}/l`, { state: () => {}, frame: (f) => void (async () => {
      if (f.t !== "cmd" || !f.id || !f.d) return;
      line.send({ t: "ack", id: f.id });
      let m: { pub?: unknown; name?: unknown; mac?: unknown } = {};
      try { m = JSON.parse(f.d) ?? {}; } catch { return; }
      if (typeof m.pub !== "string" || typeof m.name !== "string" || used || coupling !== mine || Date.now() > mine.until) return;
      if (!(await signed(secret, m.mac, "gast", m.pub, m.name))) { if (++wrong >= 5) over(); return; }
      if (used) return;
      used = true;
      try {
        const peer = await store(await linkOf(half, m.pub, secret, m.pub, half.pub), m.name, at, true);
        line.send({ t: "slot", s: "ja", d: JSON.stringify({ pub: half.pub, name, mac: await sign(secret, "gastgeber", half.pub, m.pub, name) }) });
        mine.state = "verbunden"; mine.name = peer.name;
        // Erst schliessen, wenn die Antwort sicher abgeholt ist
        clearTimeout(expire); setTimeout(() => { if (meet === line) endMeeting(); }, 15_000);
      } catch (e) { error = String(e); over(); }
      changed();
    })() }, d.connect);
  };
  const enter = async (text: string): Promise<Coupling["state"]> => {
    cancelCode(); error = "";
    const code = readCode(text), at = d.relay(), mine: Coupling = coupling = { mode: "tippt", code: "", until: 0, state: "wartet", name: "" };
    const end = (state: Coupling["state"], name = "") => { mine.state = state; mine.name = name; changed(); return state; };
    if (!code) return end("falsch");
    changed();
    const [{ room, secret }, half, name] = await Promise.all([place(code), newHalf(), d.name()]), mac = await sign(secret, "gast", half.pub, name), id = half.pub.replace(/\W/g, "").slice(0, 20);
    let reached = false;
    const got = await new Promise<{ pub: string; name: string } | "vorbei" | "netz">((done) => {
      const timer = setTimeout(() => close(reached ? "vorbei" : "netz"), 15_000 * pace);
      const close = (v: { pub: string; name: string } | "vorbei" | "netz") => { clearTimeout(timer); setTimeout(() => l.close(), 0); done(v); };
      const l = openLine(`${at}/h/${room}/h`, {
        state: (on) => { if (on) { reached = true; l.send({ t: "cmd", id, d: JSON.stringify({ pub: half.pub, name, mac }) }); } },
        frame: (f) => void (async () => {
          if (f.t !== "slot" || !f.d) return;
          if (f.s === "ende") { close("vorbei"); return; }
          if (f.s !== "ja") return;
          let m: { pub?: unknown; name?: unknown; mac?: unknown } = {};
          try { m = JSON.parse(f.d) ?? {}; } catch { return; }
          close(typeof m.pub === "string" && typeof m.name === "string" && await signed(secret, m.mac, "gastgeber", m.pub, half.pub, m.name) ? { pub: m.pub, name: m.name } : "vorbei");
        })(),
      }, d.connect);
    });
    if (typeof got === "string") return end(got);
    try { const peer = await store(await linkOf(half, got.pub, secret, half.pub, got.pub), got.name, at, false); return end("verbunden", peer.name); }
    catch (e) { error = String(e); return end("vorbei"); }
  };
  const forget = async (room: string) => {
    const p = pairs.get(room);
    if (!p) return;
    if (job?.room === room && live(job.id)) finish("fehler", { error: t("Die Verbindung wurde getrennt.") });
    pairs.delete(room); keep();
    setTimeout(() => { p.mine.line.close(); p.theirs.line.close(); }, 500);
    changed();
    await d.secret.drop(room).catch((e) => { error = String(e); changed(); });
  };

  return {
    async start() {
      for (const peer of read<Peer[]>(LIST, [])) try { const v = await d.secret.get(peer.room); if (stopped) return; if (v) await attach(peer, JSON.parse(v)); } catch (e) { error = String(e); }
      changed();
    },
    show, enter, cancelCode,
    async unlink(room: string) { const p = pairs.get(room); if (!p) return; p.mine.line.send({ t: "end", d: await p.mine.box.seal("laptop", "ende", { n: Date.now(), v: 1 }) }); await forget(room); },
    /** Umzug beginnen. Der andere Computer muss gerade verbunden sein. */
    async move(room: string, offer: Offer) {
      const p = pairs.get(room);
      if (!p || (job && live(job.id))) return;
      const id = crypto.randomUUID();
      job = { id, room, stage: "fragt", part: 0, error: "", path: "", left: [], offer, parcel: null, packing: false, heard: Date.now(), sent: -1, sentAt: 0, movedAt: Date.now() };
      changed();
      try {
        const [points, from] = await Promise.all([d.points(offer.project), d.name()]);
        if (live(id)) void put(p, "angebot", { id, title: offer.title, from, ...points } satisfies Announce);
      } catch (e) { if (live(id)) finish("fehler", { error: String(e) }); }
    },
    /** Abbrechen, solange drüben noch nichts gebaut wird */
    cancel() { if (job && live(job.id)) { if (job.stage === "baut") return; clear(pairs.get(job.room)); void d.drop(job.id).catch(() => {}); } job = null; changed(); },
    job: (): Job | null => job, coupling: () => coupling, error: () => error, ready: () => !!d.relay(),
    list: () => [...pairs.values()].map((p) => ({ ...p.peer, online: p.online, open: p.open, power: p.power })),
    nudge() { for (const p of pairs.values()) { p.mine.line.nudge(); p.theirs.line.nudge(); } },
    version: () => version,
    subscribe: (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; },
    stop() { stopped = true; clearInterval(beat); clearInterval(hello); endMeeting(); for (const p of pairs.values()) { p.mine.line.close(); p.theirs.line.close(); } },
  };
}
export type Handover = ReturnType<typeof createHandover>;
