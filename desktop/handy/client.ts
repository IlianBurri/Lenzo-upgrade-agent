// Die Handy-Seite ohne Oberfläche: verbinden, Stand empfangen, Aufträge aufheben und schicken, bis Lenzo sie bestätigt.
// Gegenstück zu src/phoneHub.ts.
import {
  textIn, askKey, boxOf, LATER, linkOf, MAX_CMD, meeting, newHalf, openLine, readCode, sign, signed,
  type Ask, type Box, type Cmd, type Connect, type DiffView, type Frame, type Hey, type Line, type Link, type Live, type Numbered, type Sight, type Stand,
} from "../src/phoneLine";

export interface Waiting { id: string; n: number; cmd: Cmd; at: number }
export type Phase = "neu" | "da" | "getrennt";
export type Paired = "ok" | "falsch" | "vorbei" | "niemand" | "netz";
export interface State {
  phase: Phase;
  /** Verbindung zum Vermittler, und ob der Laptop dort ist */
  open: boolean; laptop: boolean;
  /** Wann der Laptop zuletzt da war */
  seen: number;
  stand: Stand | null; live: Live | null; diffs: Record<string, DiffView>; pictures: Record<string, string>; /** Wann ein Bild gemacht wurde */ pictureAt: Record<string, number>;
  /** Zuletzt gelesene Ansichten, nach askKey. Nur im Speicher. */ sights: Record<string, Sight>;
  outbox: Waiting[]; answers: Record<string, string>;
}
interface Saved extends Link { relay: string }
const LINK = "lenzo.link", OUT = "lenzo.outbox", STAND = "lenzo.stand", COUNT = "lenzo.n";
const ALL = [LINK, OUT, STAND, COUNT];
const KEEP_LOOK = 20_000, KEEP_SIGHTS = 12;
/** Ab hier einzeln schicken: der Vermittler hält pro Handy nur 256 KB offene Aufträge */
const BIG = 60_000;
/** Ein Stück Ton, durch 4 teilbar: so lässt sich Base64 einfach wieder zusammensetzen */
const PART = 160_000;

export function createClient(o: { store: Pick<Storage, "getItem" | "setItem" | "removeItem">; relay: string; device: string; connect?: Connect; /** So lange auf Lenzo warten beim Verbinden */ patience?: number }) {
  const get = <T>(k: string): T | null => { try { return JSON.parse(o.store.getItem(k) ?? "null"); } catch { return null; } };
  const set = (k: string, v: unknown) => { try { o.store.setItem(k, JSON.stringify(v)); } catch { /* voll oder gesperrt: gilt bis zum Schliessen */ } };
  let link = get<Saved>(LINK), box: Box | null = null, line: Line | null = null, look: Hey["look"] = null, ask: Ask | null = null;
  const sent = new Set<string>();
  const newest: Record<string, number> = {};
  const kept = link && get<Numbered<Stand>>(STAND);
  if (kept) newest.stand = kept.n;
  let st: State = { phase: link ? "da" : "neu", open: false, laptop: false, seen: kept?.v.at ?? 0, stand: kept?.v ?? null, live: null, diffs: {}, pictures: {}, pictureAt: {}, sights: {}, outbox: (link && get<Waiting[]>(OUT)) || [], answers: {} };
  const listeners = new Set<() => void>();
  const change = (p: Partial<State>) => { st = { ...st, ...p }; for (const l of listeners) l(); };

  const post = async (w: Waiting) => { if (box && line) line.send({ t: "cmd", id: w.id, d: await box.seal("handy", w.id, { n: w.n, v: w.cmd } satisfies Numbered<Cmd>) }); };
  // Der Reihe nach: zwei Aufträge sollen sich unterwegs nicht überholen
  const flush = async () => {
    let big = false;
    for (const w of st.outbox) {
      const heavy = JSON.stringify(w.cmd).length > BIG;
      if (heavy && big) continue;
      big ||= heavy;
      if (!sent.has(w.id)) { sent.add(w.id); await post(w); }
    }
  };
  // Gesprochenes bleibt nur im Speicher
  const keep = (outbox: Waiting[]) => set(OUT, outbox.filter((w) => w.cmd.k !== "sprache"));
  const hey = async () => { if (box && line) line.send({ t: "hey", d: await box.seal("handy", "hey", { look, ask } satisfies Hey) }); };
  const forget = (phase: Phase) => {
    line?.close(); line = null; box = null; link = null; look = null; ask = null; sent.clear();
    for (const k of ALL) try { o.store.removeItem(k); } catch { /* egal */ }
    for (const k of Object.keys(newest)) delete newest[k];
    change({ phase, open: false, laptop: false, seen: 0, stand: null, live: null, diffs: {}, pictures: {}, pictureAt: {}, sights: {}, outbox: [], answers: {} });
  };

  const slot = async (s: string, d: string) => {
    const mine = box, m = await mine?.open<Numbered<unknown>>("laptop", s, d);
    // Nicht von Lenzo, oder älter als das, was schon da ist
    if (!m || box !== mine || m.n <= (newest[s] ?? 0)) return;
    newest[s] = m.n;
    if (s === "ende") { forget("getrennt"); return; }
    if (s === "stand") {
      const v = m.v as Stand, done = new Map(v.done), outbox = st.outbox.filter((w) => !done.has(w.id));
      set(STAND, m);
      const less = outbox.length !== st.outbox.length;
      if (less) keep(outbox);
      change({ stand: v, seen: Math.max(st.seen, v.at), outbox, answers: Object.fromEntries(v.done) });
      if (less) void flush();
    } else if (s === "live") { const v = m.v as Live; if (look && v.root === look.root && v.agent === look.agent) change({ live: v }); }
    else if (s === "sicht") {
      const { key, v } = m.v as { key: string; v: Sight }, { [key]: _, ...rest } = st.sights;
      change({ sights: Object.fromEntries([...Object.entries(rest).slice(1 - KEEP_SIGHTS), [key, v]]) });
    } else if (s.startsWith("diff:")) change({ diffs: { [s.slice(5)]: m.v as DiffView } });
    else if (s.startsWith("bild:") && /^data:image\/(png|jpeg);base64,/.test(String(m.v))) change({ pictures: { ...st.pictures, [s.slice(5)]: String(m.v) }, pictureAt: { ...st.pictureAt, [s.slice(5)]: m.n } });
  };
  let order: Promise<unknown> = Promise.resolve();
  const frame = (f: Frame) => {
    if (f.t === "slot" && f.s && f.d) { const { s, d } = f; order = order.then(() => slot(s, d)).catch(() => {}); }
    else if (f.t === "drop" && f.s?.startsWith("bild:")) { const { [f.s.slice(5)]: _, ...pictures } = st.pictures; change({ pictures }); }
    else if (f.t === "peer") {
      change({ laptop: !!f.on, seen: f.on ? Date.now() : f.at || st.seen });
      // Lenzo ist (wieder) da: was noch nicht bestätigt ist, nochmals schicken. Doppeltes erkennt Lenzo an der Nummer.
      if (f.on) { sent.clear(); void flush(); if (look || ask) void hey(); }
    }
    // Gerade kein Platz beim Vermittler: gleich nochmals
    else if (f.t === "full" && f.id) { sent.delete(f.id); setTimeout(() => void flush(), 2000); }
  };
  let starting = 0;
  const start = () => {
    if (!link || line) return;
    const l = link, turn = ++starting;
    void (async () => {
      box = await boxOf(l);
      if (turn !== starting || line || link !== l) return;
      line = openLine(`${l.relay}/h/${l.room}/h`, { frame, state: (open) => { change(open ? { open } : { open, laptop: false, seen: st.laptop ? Date.now() : st.seen }); if (open) { sent.clear(); void flush(); } } }, o.connect);
    })();
  };
  const stop = () => { starting++; line?.close(); line = null; if (st.open || st.laptop) change({ open: false, laptop: false }); };
  let soon: ReturnType<typeof setTimeout> | undefined;
  const beat = setInterval(() => { if (look || ask) void hey(); }, KEEP_LOOK);

  /** Leer: nicht verbunden, oder zu gross für den Vermittler. Zu Grosses darf nie in die Warteschlange, es käme nie an. */
  const send = (cmd: Cmd): string => {
    if (!link || new TextEncoder().encode(JSON.stringify(cmd)).length * 4 / 3 + 300 > MAX_CMD) return "";
    // Immer höher als alles vorher, auch in einem zweiten Fenster und nach dem Umstellen der Uhr
    const n = Math.max((get<number>(COUNT) ?? 0) + 1, Date.now()), id = [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, "0")).join("");
    set(COUNT, n);
    const w: Waiting = { id, n, cmd, at: Date.now() }, outbox = [...st.outbox, w];
    keep(outbox); change({ outbox });
    void flush();
    return id;
  };

  /** Antwort auf einen Auftrag. null: kam nicht rechtzeitig (der Auftrag bleibt trotzdem in der Warteschlange). */
  const answer = (id: string, max = 180_000) => new Promise<string | null>((done) => {
    const look = () => { const a = st.answers[id]; if (a !== undefined && a !== LATER) end(a); };
    const end = (v: string | null) => { listeners.delete(look); clearTimeout(timer); done(v); };
    const timer = setTimeout(() => end(null), id ? max : 0);
    listeners.add(look); look();
  });
  const drop = (id: string) => { const outbox = st.outbox.filter((w) => w.id !== id); if (outbox.length !== st.outbox.length) { keep(outbox); change({ outbox }); } };

  return {
    state: () => st,
    subscribe: (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; },
    start, stop, send,
    nudge: () => { if (line) line.nudge(); else start(); },
    look(at: Hey["look"]) { look = at; delete newest.live; change({ live: null }); void hey(); },
    /** Welche Ansicht offen ist. Lenzo hält sie frisch, bis sich das ändert. */
    ask(a: Ask | null) {
      if ((a && askKey(a)) === (ask && askKey(ask))) return;
      // Beim Wechsel geht die alte Ansicht zu und die neue auf: das ist eine Nachricht, nicht zwei
      ask = a; clearTimeout(soon); soon = setTimeout(() => void hey(), 0);
    },
    answer,
    /** Doch nicht schicken, solange es noch wartet */
    drop,
    /** Gesprochenes am Laptop in Text umwandeln. `audio`: Base64 (sound.ts). Welches Stück zuletzt ankommt, ist egal. */
    async dictate(audio: string, max = 60_000): Promise<{ text: string } | { error: string | null }> {
      const of = Math.max(1, Math.ceil(audio.length / PART)), name = crypto.randomUUID().slice(0, 12);
      const ids = Array.from({ length: of }, (_, i) => send({ k: "sprache", id: name, i, of, data: audio.slice(i * PART, (i + 1) * PART) }));
      const got = await Promise.all(ids.map((id) => answer(id, max)));
      for (const id of ids) drop(id);
      const text = got.map((g) => textIn(g ?? "")).find(Boolean);
      return text ? { text } : { error: got.find((g) => g && textIn(g) === null) ?? null };
    },
    /** Einmal mit dem Code verbinden. `relay`: falls der Vermittler woanders läuft als die Seite. */
    async pair(text: string, relay = o.relay): Promise<Paired> {
      const code = readCode(text);
      if (!code) return "falsch";
      const { room, secret } = await meeting(code), half = await newHalf(), mac = await sign(secret, "handy", half.pub, o.device);
      const id = half.pub.replace(/[^\w]/g, "").slice(0, 20);
      let there = false, reached = false;
      const got = await new Promise<{ pub: string } | Paired>((done) => {
        const timer = setTimeout(() => finish(!reached ? "netz" : there ? "vorbei" : "niemand"), o.patience ?? 15_000);
        const finish = (v: { pub: string } | Paired) => { clearTimeout(timer); setTimeout(() => l.close(), 0); done(v); };
        const l = openLine(`${relay}/h/${room}/h`, {
          state: (open) => { if (open) { reached = true; l.send({ t: "cmd", id, d: JSON.stringify({ pub: half.pub, name: o.device, mac }) }); } },
          frame: (f) => void (async () => {
            if (f.t === "peer" && f.on) there = true;
            if (f.t !== "slot" || !f.d) return;
            if (f.s === "ende") { finish("vorbei"); return; }
            if (f.s !== "ja") return;
            let m: { pub?: unknown; mac?: unknown } = {};
            try { m = JSON.parse(f.d); } catch { return; }
            // Die Antwort gilt nur für dieses Handy. War ein anderes schneller, passt sie nicht.
            if (typeof m.pub === "string" && await signed(secret, m.mac, "laptop", m.pub, half.pub)) finish({ pub: m.pub }); else finish("vorbei");
          })(),
        }, o.connect);
      });
      if (typeof got === "string") return got;
      forget("neu");
      link = { ...await linkOf(half, got.pub, secret, half.pub, got.pub), relay };
      set(LINK, link);
      change({ phase: "da" });
      send({ k: "hallo", name: o.device });
      start();
      return "ok";
    },
    /** Auf dem Handy trennen: Lenzo erfährt es, hier ist sofort alles weg */
    leave() { const l = line, b = box; if (l && b) { const id = send({ k: "weg" }), w = st.outbox.find((x) => x.id === id)!; void b.seal("handy", id, { n: w.n, v: w.cmd }).then((d) => { l.send({ t: "cmd", id, d }); setTimeout(() => l.close(), 200); }); line = null; } forget("neu"); },
    close() { stop(); clearInterval(beat); },
  };
}
export type Client = ReturnType<typeof createClient>;
