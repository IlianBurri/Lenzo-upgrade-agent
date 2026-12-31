// Die eigene Seite fürs Handy, von Lenzo aus gesehen: Handys verbinden und trennen, ihren Stand laufend hinschicken,
// ihre Aufträge genau einmal ausführen. Was die Aufträge bedeuten, steht in phone.ts, die Leitung in phoneLine.ts.
// Ohne Fenster und ohne Tauri, damit es sich prüfen lässt.
import {
  askKey, boxOf, CODE_TTL, LATER, linkOf, markSeen, meeting, newCode, newHalf, openLine, readCode, relayOf, sign, signed,
  type Ask, type Box, type Card, type Cmd, type Connect, type DiffView, type Face, type Frame, type Hey, type Line, type Link, type Live, type LiveRow, type Numbered, type Seen, type Stand,
} from "./phoneLine";
import type { Out, Phone, PhoneProject } from "./phone";
import type { Views } from "./phoneViews";
import { planDone } from "./start";
import { newVapid, pushFor, type Push, type Sub, type Vapid } from "./webPush";
import { t } from "./i18n";

export interface HubDeps {
  store: Pick<Storage, "getItem" | "setItem" | "removeItem">;
  /** Schlüsselbund */
  secret: { get(room: string): Promise<string | null>; save(room: string, value: string): Promise<void>; drop(room: string): Promise<void> };
  phone: Phone;
  /** Knöpfe einer Freigabe (ok:… oder no:…). null: nicht für mich. */
  approve(data: string): string | null;
  projects(): PhoneProject[];
  /** Zuletzt offene Projekte, die gerade zu sind */
  known(): { path: string; name: string; at?: number }[];
  /** Eines davon öffnen. Gibt den Ordner zurück, unter dem es läuft, oder wirft. */
  open(path: string): Promise<string>;
  recent(root: string, agent: string): Promise<string[]>;
  live(root: string, agent: string): Promise<LiveRow[]>;
  /** Letzte Nachricht im Chat eines Agenten */
  last(root: string, agent: string): Promise<{ text: string; at: number } | null>;
  /** Alles ausser Karten und Live-Schritten (phoneViews.ts) */
  views: Views;
  battery(): { percent: number; discharging: boolean } | null;
  face(name: string): Face;
  lang(): string;
  /** Mitteilung abschicken, gibt den Status des Dienstes zurück */
  post(p: Push): Promise<number>;
  /** Du hast gerade am Handy etwas getan */
  saw(): void;
  /** Geheimes schwärzen, in jedem Text */
  clean(text: string): string;
  /** Adresse, die ohne Einrichten gilt (homePage.ts). "": keine. */
  home?: string;
  connect?: Connect;
}
export interface PhoneMeta { room: string; name: string; since: number; relay: string }
interface Secret { key: string; vapid: Vapid; sub: Sub | null }
interface Handy { meta: PhoneMeta; secret: Secret; box: Box; line: Line; open: boolean; online: boolean; greeted: boolean; done: [string, string][]; running: Set<string>; look: { root: string; agent: string; until: number } | null; ask: { a: Ask; until: number } | null; asking: boolean; last: Record<string, string>; slots: Map<string, string>; n: number; jobs: Promise<unknown> }
export interface Pairing { code: string; url: string; until: number; state: "wartet" | "verbunden" | "vorbei"; name: string; /** Seit wann der Vermittler nicht antwortet. 0: Verbindung steht. */ lost: number }

const LIST = "lenzo.handys", CARDS = "lenzo.handyCards", PAGE = "lenzo.handyPage", RELAY = "lenzo.handyRelay";
const seenKey = (room: string) => `lenzo.handySeen:${room}`;
const MAX_CARDS = 30, MAX_LOG = 15, MAX_PICTURES = 3, MAX_DIFF = 120_000, MAX_CARDS_BYTES = 90_000, MAX_SLOT = 250_000, LOOK = 45_000;
export const WORKS = ["denkt", "schreibt", "arbeitet", "wartet", "freigabe"];

/** Adresse der Handy-Seite. Nur https, ausser auf diesem Rechner: sonst verschlüsselt der Browser am Handy nicht. */
export function readPage(text: string): string | null {
  try {
    const u = new URL(/^https?:\/\//i.test(text.trim()) ? text.trim() : `https://${text.trim()}`);
    if (u.protocol !== "https:" && !isLocal(u.href)) return null;
    return u.username || u.search || u.hash || !u.hostname ? null : (u.origin + u.pathname).replace(/\/+$/, "");
  } catch { return null; }
}
export const isLocal = (page: string) => { try { return ["localhost", "127.0.0.1"].includes(new URL(page).hostname); } catch { return false; } };

const weigh = (s: string) => new TextEncoder().encode(s).length;
/** Text auf eine Grösse kürzen, in Bytes gerechnet (ein chinesisches Zeichen hat drei) und an einer Zeile */
export function fit(text: string, max: number): { text: string; cut: boolean } {
  if (weigh(text) <= max) return { text, cut: false };
  const part = new TextDecoder().decode(new TextEncoder().encode(text).slice(0, max)), nl = part.lastIndexOf("\n");
  return { text: part.slice(0, nl > part.length / 2 ? nl : part.length - 1), cut: true };
}
/** Die neusten Karten, die zusammen in eine Nachricht passen */
function newest(cards: Card[]): Card[] {
  let left = MAX_CARDS_BYTES;
  const out: Card[] = [];
  for (const c of [...cards].reverse()) { left -= weigh(JSON.stringify(c)); if (left < 0 && out.length) break; out.unshift(c); }
  return out;
}

export function createHub(d: HubDeps) {
  const handys = new Map<string, Handy>();
  let cards: Card[] = [], log: Stand["log"] = [];
  let pairing: Pairing | null = null, meet: Line | null = null, expire: ReturnType<typeof setTimeout> | undefined;
  let stopped = false, soon: ReturnType<typeof setTimeout> | undefined, error = "";
  const busySince = new Map<string, number>(), listeners = new Set<() => void>();
  let version = 0;
  const changed = () => { version++; for (const l of listeners) l(); };
  const read = <T>(key: string, or: T): T => { try { return JSON.parse(d.store.getItem(key) ?? "") ?? or; } catch { return or; } };
  const write = (key: string, v: unknown) => { try { d.store.setItem(key, JSON.stringify(v)); return true; } catch { return false; } };
  const metas = () => [...handys.values()].map((h) => h.meta);
  const clean = <T>(v: T): T => (typeof v === "string" ? d.clean(v) : Array.isArray(v) ? v.map(clean) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clean(x)])) : v) as T;

  // ---------- Karten ----------
  const keep = () => write(CARDS, cards.filter((c) => c.view?.k !== "freigabe"));
  const take = (o: Out) => {
    const key = o.key ?? "";
    // «Stand» und die Rückfrage beim Verwerfen hat die Seite selbst
    if (!handys.size || /^(stand|weg):/.test(key)) return;
    if (o.view || o.rows?.length) {
      const card: Card = clean({ id: crypto.randomUUID().slice(0, 12), at: Date.now(), key, to: o.to ?? "", root: o.root ?? "", agent: o.agent ?? "", text: o.text, rows: o.rows ?? [], view: o.view ?? null });
      // Kennungen gehören unverändert auf die Knöpfe
      card.key = key; card.to = o.to ?? ""; card.rows = (o.rows ?? []).map((r) => r.map(([l, x]) => [d.clean(l), x]));
      card.root = o.root ?? ""; card.agent = o.agent ?? "";
      cards = [...cards.filter((c) => !key || c.key !== key), card].slice(-MAX_CARDS);
      keep();
    } else if (o.reply) return;
    else log = [...log, { id: crypto.randomUUID().slice(0, 12), at: Date.now(), text: d.clean(o.text).slice(0, 3000) }].slice(-MAX_LOG);
    refresh();
    if (!o.quiet) for (const h of handys.values()) if (!h.online) void ring(h, o);
  };
  const withdraw = (key: string) => { if (!cards.some((c) => c.key === key)) return; cards = cards.filter((c) => c.key !== key); keep(); refresh(); };
  const picture = async (act: string, data: string) => {
    for (const h of handys.values()) {
      const old = [...h.slots.keys()].filter((s) => s.startsWith("bild:") && s !== `bild:${act}`);
      for (const s of old.slice(0, Math.max(0, old.length - MAX_PICTURES + 1))) drop(h, s);
      await put(h, `bild:${act}`, data);
    }
  };

  // ---------- Mitteilungen ----------
  const ring = async (h: Handy, o: Out) => {
    if (!h.secret.sub) return;
    const v = o.view, text = !v ? o.text.split("\n")[0].slice(0, 160)
      : v.k === "frage" ? t("{name} hat eine Frage an dich.", { name: v.name }) : v.k === "freigabe" ? t("{name} braucht deine Erlaubnis.", { name: v.name })
      : v.k === "plan" ? t("Dein Plan ist bereit.") : v.ok ? t("{name} ist fertig.", { name: v.name }) : t("Bei {name} hat etwas nicht geklappt.", { name: v.name });
    try {
      const status = await d.post(await pushFor(h.secret.sub, h.secret.vapid, JSON.stringify({ text: d.clean(text), tag: o.key?.slice(0, 60) ?? "" })));
      // Abgemeldet: nicht weiter versuchen
      if (status === 404 || status === 410) { h.secret.sub = null; await save(h); refresh(); }
    } catch (e) { console.warn("Mitteilung:", e); }
  };

  // ---------- Hinschicken ----------
  const put = async (h: Handy, slot: string, v: unknown) => {
    const job = h.jobs.then(async () => {
      h.n = Math.max(h.n + 1, Date.now());
      const sealed = await h.box.seal("laptop", slot, { n: h.n, v } satisfies Numbered<unknown>);
      // Der Vermittler nimmt nicht mehr an und würde die Verbindung schliessen
      if (sealed.length > MAX_SLOT) { console.warn("Handy-Seite: zu gross", slot, sealed.length); return; }
      h.slots.set(slot, sealed);
      h.line.send({ t: "slot", s: slot, d: sealed });
    });
    h.jobs = job.catch(() => {});
    await job;
  };
  /** Der Vermittler hat keinen Platz: das älteste Bild muss weichen, dann nochmals */
  const makeRoom = (h: Handy, slot: string) => {
    const pic = [...h.slots.keys()].find((s) => s.startsWith("bild:") && s !== slot), sealed = h.slots.get(slot);
    if (!sealed) return;
    if (!pic) { h.slots.delete(slot); delete h.last[slot]; console.warn("Handy-Seite: kein Platz für", slot); return; }
    drop(h, pic); h.line.send({ t: "slot", s: slot, d: sealed });
  };
  const drop = (h: Handy, slot: string) => { h.slots.delete(slot); delete h.last[slot]; h.line.send({ t: "drop", s: slot }); };

  const base = async () => {
    const list = d.projects(), agents: Stand["agents"] = [], plans: Stand["plans"] = [];
    for (const p of list) {
      const plan = p.handle.plan(), name = (id: string) => p.agents.find((a) => a.id === id)?.name ?? id;
      if (plan?.started && !planDone(plan)) plans.push({ root: p.root, id: plan.id, started: true, steps: plan.steps.map((s) => ({ name: name(s.agent), title: s.title, after: s.after, state: s.state, red: !!s.red })) });
      for (const a of p.agents) {
        const key = `${p.root}\n${a.id}`, works = WORKS.includes(a.status);
        if (works) { if (!busySince.has(key)) busySince.set(key, Date.now()); } else busySince.delete(key);
        if (!a.id && !works) continue;
        agents.push({ root: p.root, id: a.id, name: a.name || t("Der allgemeine Chat"), face: d.face(a.name || "Lenzo"), status: a.status, since: busySince.get(key) ?? 0, step: works ? (await d.recent(p.root, a.id)).slice(-1)[0] ?? "" : "", last: await d.last(p.root, a.id).then((l) => l && { text: l.text.replace(/\s+/g, " ").trim().slice(0, 140), at: l.at }, () => null) });
      }
    }
    const b = d.battery();
    return { ...clean({ agents, plans }), lang: d.lang(), here: d.phone.here(), battery: b && { percent: b.percent, discharging: b.discharging }, projects: list.map((p) => ({ root: p.root, name: p.name, locked: p.locked })), cards: newest(cards), log, recent: d.known().slice(0, 8).map((p) => ({ ...p, name: d.clean(p.name) })) };
  };
  let busy = false, again = false;
  /** Stand neu rechnen und schicken, was sich geändert hat */
  const publish = async () => {
    if (stopped || !handys.size) return;
    if (busy) { again = true; return; }
    busy = true;
    try {
      const b = await base();
      for (const h of handys.values()) {
        const stand = { ...b, done: h.done, push: h.secret.vapid.pub, pushOn: !!h.secret.sub, can: 3 }, text = JSON.stringify(stand);
        if (h.last.stand !== text) { h.last.stand = text; await put(h, "stand", { ...stand, at: Date.now() } satisfies Stand); }
        if (h.look && h.online && Date.now() < h.look.until) {
          const { root, agent } = h.look, live = { root, agent, rows: clean(await d.live(root, agent)) }, s = JSON.stringify(live);
          if (h.last.live !== s) { h.last.live = s; await put(h, "live", { ...live, at: Date.now() } satisfies Live); }
        }
        if (h.ask && h.online && Date.now() < h.ask.until && !h.asking) {
          // Neben dem Stand her: eine langsame Ansicht hält die Karten nicht auf
          const { a } = h.ask, key = askKey(a);
          h.asking = true;
          void d.views.view(a).then(async (v) => {
            if (!h.ask || askKey(h.ask.a) !== key) return;
            const sight = { key, v: clean(v) }, s = JSON.stringify(sight);
            if (h.last.sicht !== s) { h.last.sicht = s; await put(h, "sicht", sight); }
          }).catch((e) => console.warn("Handy-Seite:", e)).finally(() => { h.asking = false; if (h.ask && askKey(h.ask.a) !== key) refresh(); });
        }
      }
    } catch (e) { console.warn("Handy-Seite:", e); }
    busy = false;
    if (again) { again = false; refresh(); }
  };
  const refresh = () => { if (stopped || soon) return; soon = setTimeout(() => { soon = undefined; void publish(); }, 150); };
  const tick = setInterval(() => { if ([...handys.values()].some((h) => h.online)) void publish(); }, 1500);
  // Ist kein Handy da, reicht ab und zu: der Vermittler hebt den letzten Stand auf
  const slow = setInterval(() => void publish(), 30_000);

  // ---------- Ausführen ----------
  const run = async (h: Handy, c: Cmd): Promise<string> => {
    switch (c.k) {
      case "hallo": return "";
      case "auftrag": await d.phone.order(c.root, await d.views.withPhotos(c.root, c.text.slice(0, 8000), c.photos)); return "";
      case "agent": await d.phone.write(c.root, c.agent, await d.views.withPhotos(c.root, c.text.slice(0, 8000), c.photos)); return "";
      case "antwort": await d.phone.text(await d.views.withPhotos(c.root ?? "", c.text.slice(0, 8000), c.photos), c.to); return "";
      case "knopf": return d.approve(c.data) ?? await d.phone.button(c.data) ?? t("Schon entschieden oder abgelaufen.");
      case "stopp": d.phone.stop(c.root, c.agent); return "";
      case "projekt": d.phone.use(c.root); return "";
      case "oeffnen": {
        // Nur was Lenzo selbst schon kennt, nie ein beliebiger Ordner vom Handy
        if (!d.known().some((p) => p.path === c.path)) return t("Dieses Projekt kennt Lenzo nicht mehr. Öffne es am Laptop.");
        let root: string;
        try { root = await d.open(c.path); } catch { return t("Dieses Projekt liess sich nicht öffnen. Vielleicht wurde der Ordner verschoben."); }
        // Bis das Fenster das Projekt aufgebaut hat, kennt es die Liste noch nicht
        for (let i = 0; i < 100 && !stopped && !d.projects().some((p) => p.root === root); i++) await new Promise((r) => setTimeout(r, 50));
        d.phone.use(root);
        return "";
      }
      case "gesehen": cards = cards.filter((x) => x.id !== c.card); keep(); return "";
      case "diff": {
        const slot = `diff:${c.act}`;
        let v: DiffView;
        try { const text = await d.phone.changes(c.act); v = text === null ? { text: "", cut: false, error: t("Hier ist nichts mehr offen.") } : fit(d.clean(text), MAX_DIFF); }
        catch (e) { v = { text: "", cut: false, error: String(e).slice(0, 500) }; }
        for (const s of [...h.slots.keys()]) if (s.startsWith("diff:") && s !== slot) drop(h, s);
        await put(h, slot, v);
        return "";
      }
      case "push": {
        if (c.sub && !(typeof c.sub.endpoint === "string" && /^https?:\/\//.test(c.sub.endpoint) && typeof c.sub.p256dh === "string" && typeof c.sub.auth === "string")) return "";
        h.secret.sub = c.sub && { endpoint: c.sub.endpoint.slice(0, 1000), p256dh: c.sub.p256dh, auth: c.sub.auth };
        await save(h);
        return "";
      }
      case "weg": setTimeout(() => void unlink(h.meta.room), 0); return "";
      default: return (await d.views.act(c)) ?? "";
    }
  };
  /** Diese kannte schon die erste Handy-Seite: sie zeigt jede Antwort, die nicht leer ist */
  const OLD = ["auftrag", "agent", "antwort", "knopf", "stopp", "projekt", "gesehen", "diff", "push", "weg", "hallo"];
  const onCmd = async (h: Handy, id: string, sealed: string) => {
    const m = await h.box.open<Numbered<Cmd>>("handy", id, sealed);
    if (!m || !handys.has(h.meta.room)) { h.line.send({ t: "ack", id }); return; }
    if (h.running.has(id)) return;
    const next = markSeen(read<Seen>(seenKey(h.meta.room), { floor: 0, list: [] }), m.n, id);
    const finish = (text: string) => { h.done = [...h.done.filter((x) => x[0] !== id), [id, d.clean(text)] as [string, string]].slice(-40); refresh(); };
    if (!next) { h.line.send({ t: "ack", id }); if (!h.done.some((x) => x[0] === id)) finish(""); return; }
    // Zuerst merken, dann ausführen: bricht dazwischen etwas ab, läuft es lieber gar nicht als zweimal
    if (!write(seenKey(h.meta.room), next)) return;
    h.running.add(id);
    h.line.send({ t: "ack", id });
    if (m.v.k !== "push" && m.v.k !== "hallo") d.saw();
    if (m.v.k === "hallo") greet(h);
    let answer = "";
    // Ein Bild oder eine Prüfung dauert: das Handy soll trotzdem gleich wissen, dass es angekommen ist
    const slowly = setTimeout(() => finish(OLD.includes(m.v.k) ? "" : LATER), 1500);
    try { answer = await run(h, m.v); } catch (e) { answer = `${t("Das hat nicht geklappt.")} ${String(e).slice(0, 300)}`; }
    clearTimeout(slowly);
    h.running.delete(id);
    finish(answer);
  };
  const greet = (h: Handy) => {
    if (h.greeted) return;
    h.greeted = true;
    if (pairing?.state === "wartet") { pairing = { ...pairing, state: "verbunden", name: h.meta.name }; endMeeting(); }
    changed();
  };

  // ---------- Verbinden ----------
  const save = (h: Handy) => d.secret.save(h.meta.room, JSON.stringify(h.secret));
  const attach = async (meta: PhoneMeta, secret: Secret): Promise<Handy> => {
    const box = await boxOf({ room: meta.room, key: secret.key });
    const h: Handy = { meta, secret, box, line: null!, open: false, online: false, greeted: false, done: [], running: new Set(), look: null, ask: null, asking: false, last: {}, slots: new Map(), n: 0, jobs: Promise.resolve() };
    const frame = (f: Frame) => {
      if (f.t === "cmd" && f.id && f.d) void onCmd(h, f.id, f.d);
      else if (f.t === "peer") { h.online = !!f.on; if (h.online) refresh(); else { h.look = null; h.ask = null; } changed(); }
      else if (f.t === "hey" && f.d) void h.box.open<Hey>("handy", "hey", f.d).then((v) => { if (!v) return; const until = Date.now() + LOOK; h.look = v.look && { ...v.look, until }; delete h.last.live;
        // Neu gefragt: auch dann schicken, wenn sich nichts geändert hat
        if (!v.ask || !h.ask || askKey(v.ask) !== askKey(h.ask.a)) delete h.last.sicht;
        h.ask = v.ask ? { a: v.ask, until } : null; refresh(); });
      else if (f.t === "full" && f.s) makeRoom(h, f.s);
      // Nach einem Neustart weiss der Vermittler nichts mehr, nach einem von Lenzo zu viel
      else if (f.t === "have" && Array.isArray((f as unknown as { list: string[] }).list)) {
        const list = (f as unknown as { list: string[] }).list;
        for (const s of list) if (!h.slots.has(s) && s !== "stand") h.line.send({ t: "drop", s });
        for (const [s, sealed] of h.slots) if (!list.includes(s)) h.line.send({ t: "slot", s, d: sealed });
        delete h.last.stand; refresh();
      }
    };
    handys.set(meta.room, h);
    h.line = openLine(`${meta.relay}/h/${meta.room}/l`, { frame, state: (on) => { h.open = on; if (!on) { h.online = false; h.look = null; h.ask = null; } changed(); } }, d.connect);
    return h;
  };
  const endMeeting = () => {
    clearTimeout(expire);
    const m = meet; meet = null;
    if (!m) return;
    // Wer den Code nochmals scannt, soll sehen, dass er verbraucht ist
    m.send({ t: "end", d: "vorbei" });
    setTimeout(() => m.close(), 300);
  };
  const cancel = () => { endMeeting(); pairing = null; changed(); };
  const page = () => { try { return d.store.getItem(PAGE) || d.home || ""; } catch { return d.home || ""; } };
  /** Eigene Adresse eingetragen? */
  const own = () => { try { return !!d.store.getItem(PAGE); } catch { return false; } };
  const relay = () => { try { return d.store.getItem(RELAY) || relayOf(page()); } catch { return relayOf(page()); } };

  const pair = async () => {
    cancel(); error = "";
    const code = newCode(), away = d.store.getItem(RELAY);
    pairing = { code, url: `${page()}/#${code}${away ? `~${encodeURIComponent(away)}` : ""}`, until: Date.now() + CODE_TTL, state: "wartet", name: "", lost: Date.now() };
    changed();
    const { room, secret } = await meeting(code), half = await newHalf(), at = relay();
    if (stopped || pairing?.code !== code) return;
    let used = false, wrong = 0;
    const over = () => { if (pairing?.code === code && pairing.state === "wartet") { pairing = { ...pairing, state: "vorbei" }; endMeeting(); for (const h of [...handys.values()]) if (!h.greeted) void unlink(h.meta.room); changed(); } };
    expire = setTimeout(over, CODE_TTL);
    const line = openLine(`${at}/h/${room}/l`, {
      state: (on) => { if (pairing?.code === code) pairing = { ...pairing, lost: on ? 0 : pairing.lost || Date.now() }; changed(); },
      frame: (f) => void (async () => {
        if (f.t !== "cmd" || !f.id || !f.d) return;
        line.send({ t: "ack", id: f.id });
        let m: { pub?: unknown; name?: unknown; mac?: unknown } | null = null;
        try { m = JSON.parse(f.d); } catch { /* Unsinn */ }
        if (!m || typeof m.pub !== "string" || typeof m.name !== "string") return;
        if (used || pairing?.code !== code || Date.now() > pairing.until) return;
        if (!(await signed(secret, m.mac, "handy", m.pub, m.name))) { if (++wrong >= 5) over(); return; }
        // Genau ein Handy pro Code
        if (used) return;
        used = true;
        try {
          const link: Link = await linkOf(half, m.pub, secret, m.pub, half.pub);
          const meta: PhoneMeta = { room: link.room, name: m.name.replace(/[^\p{L}\p{N} .-]/gu, "").slice(0, 40) || t("Handy"), since: Date.now(), relay: at };
          const keys: Secret = { key: link.key, vapid: await newVapid(), sub: null };
          // Erst sicher ablegen, dann verbinden: sonst wäre das Handy nach dem nächsten Start weg
          await d.secret.save(meta.room, JSON.stringify(keys));
          await attach(meta, keys);
          write(LIST, metas());
          await d.phone.fill((key) => cards.some((c) => c.key === key));
          line.send({ t: "slot", s: "ja", d: JSON.stringify({ pub: half.pub, mac: await sign(secret, "laptop", half.pub, m.pub) }) });
          await publish();
        } catch (e) { error = String(e); over(); }
        changed();
      })(),
    }, d.connect);
    meet = line;
  };
  /** Trennen: das Handy erfährt es, sobald es wieder verbunden ist. Der Schlüssel ist hier sofort weg. */
  const unlink = async (room: string) => {
    const h = handys.get(room);
    if (!h) return;
    const bye = await h.box.seal("laptop", "ende", { n: Date.now(), v: 1 });
    handys.delete(room);
    write(LIST, metas());
    try { d.store.removeItem(seenKey(room)); } catch { /* egal */ }
    if (!handys.size) { cards = []; log = []; keep(); }
    h.line.send({ t: "end", d: bye });
    setTimeout(() => h.line.close(), 500);
    changed();
    await d.secret.drop(room).catch((e) => { error = String(e); changed(); });
  };

  return {
    /** Beim Start: gespeicherte Handys wieder verbinden */
    async start() {
      cards = read<Card[]>(CARDS, []).filter((c) => c && typeof c.id === "string" && Array.isArray(c.rows));
      for (const meta of read<PhoneMeta[]>(LIST, [])) {
        try {
          const v = await d.secret.get(meta.room);
          if (stopped) return;
          if (v) { const h = await attach(meta, JSON.parse(v)); h.greeted = true; }
        } catch (e) { error = String(e); }
      }
      changed();
    },
    /** Projekte und Chats sind geladen: fehlende Karten ergänzen, überholte wegnehmen */
    async fill() {
      if (!handys.size) return;
      for (const c of [...cards]) if (c.key.startsWith("fertig:") && (await d.phone.current(c.to)) === false) withdraw(c.key);
      await d.phone.fill((key) => cards.some((c) => c.key === key));
    },
    take, withdraw, picture, pair, cancel, unlink, refresh,
    linked: () => handys.size > 0,
    nudge: () => { for (const h of handys.values()) h.line.nudge(); },
    /** Adresse der Seite. "": noch nicht eingerichtet. */
    page, own, relay,
    setPage: (v: string) => { try { if (v) d.store.setItem(PAGE, v); else d.store.removeItem(PAGE); } catch { /* egal */ } cancel(); },
    pairing: () => pairing, error: () => error,
    list: () => [...handys.values()].map((h) => ({ ...h.meta, online: h.online, open: h.open })),
    version: () => version,
    subscribe: (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; },
    stop() { stopped = true; clearInterval(tick); clearInterval(slow); clearTimeout(soon); endMeeting(); for (const h of handys.values()) h.line.close(); },
  };
}
export type Hub = ReturnType<typeof createHub>;
export { readCode };
