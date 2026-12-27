// Lenzo fürs Handy: eine Seite, die man auf den Startbildschirm legt. Die Logik steht in client.ts, hier nur, was man sieht.
import "@fontsource-variable/geist/wght.css";
import "./style.css";
import { StrictMode, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { unb64, b64 } from "../src/liveTeam";
import { relayOf, type Card, type LiveRow, type StandAgent } from "../src/phoneLine";
import { createClient, type Paired } from "./client";
import { clock, Composer, Counts, Head, Lines, Prose, Sheet, span, splitDiff, sum } from "./parts";
import { fill, langOf, textsOf, type Texts } from "./texts";

const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
const standalone = matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
const device = /iPad/.test(ua) || (ios && /Macintosh/.test(ua)) ? "iPad" : ios ? "iPhone" : /Android/.test(ua) ? (/Mobile/.test(ua) ? "Android-Handy" : "Android-Tablet") : "Browser";
const client = createClient({ store: localStorage, relay: relayOf((import.meta.env.VITE_LENZO_RELAY as string | undefined) || location.origin), device });

/** Aus dem Code hinter dem # in der Adresse. Ein anderer Vermittler zählt nur verschlüsselt. */
function fromLink(): { code: string; relay?: string } | null {
  const [code, at] = location.hash.slice(1).split("~");
  if (!code) return null;
  try { const u = at && new URL(decodeURIComponent(at)); return { code, ...(u && (u.protocol === "wss:" || ["localhost", "127.0.0.1"].includes(u.hostname)) ? { relay: u.href.replace(/\/+$/, "") } : {}) }; } catch { return { code }; }
}
const USED = "lenzo.used";
/** Ein Code gilt einmal. Steht er noch in der Adresse (Startbildschirm, neu geladen), soll er nach dem Trennen nicht nochmals probiert werden. */
let linked = fromLink();
try { if (linked && localStorage.getItem(USED) === linked.code) linked = null; } catch { /* egal */ }
/** Auf dem iPhone hat die Seite auf dem Startbildschirm einen eigenen Speicher. Verbände sie sich schon in Safari, wäre der Code weg. */
const installFirst = ios && !standalone && client.state().phase !== "da";
if (linked && !installFirst) history.replaceState(null, "", location.pathname);

const SENT = "lenzo.sent";
interface Mine { id: string; at: number; text: string }
const loadSent = (): Mine[] => { try { const v = JSON.parse(localStorage.getItem(SENT) ?? "[]"); return Array.isArray(v) ? v : []; } catch { return []; } };
type Where = { v: "start" } | { v: "agent"; root: string; id: string } | { v: "card"; key: string } | { v: "diff"; key: string };
const verbOf = (data: string) => /^a:[\w-]+:(\w+)$/.exec(data)?.[1] ?? (data.startsWith("ok:") ? "ok" : data.startsWith("no:") ? "nein" : "");

function App() {
  const s = useSyncExternalStore(client.subscribe, client.state);
  const lang = langOf(s.stand?.lang ?? navigator.language), x = textsOf(lang);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  // Im Hintergrund zu: dann weiss Lenzo, dass es eine Mitteilung braucht
  useEffect(() => {
    const see = () => { if (document.visibilityState === "visible") { client.start(); client.nudge(); } else client.stop(); };
    const net = () => client.nudge();
    see();
    document.addEventListener("visibilitychange", see); addEventListener("online", net); addEventListener("pageshow", see);
    return () => { document.removeEventListener("visibilitychange", see); removeEventListener("online", net); removeEventListener("pageshow", see); };
  }, []);
  return s.phase === "da" ? <Lenzo x={x} lang={lang} /> : <Connect x={x} gone={s.phase === "getrennt"} />;
}

// ---------- Verbinden ----------
function Connect({ x, gone }: { x: Texts; gone: boolean }) {
  const [code, setCode] = useState(linked?.code ?? ""), [busy, setBusy] = useState(false), [wrong, setWrong] = useState<Paired | "">(""), [home, setHome] = useState(installFirst && !!linked && !gone), [copied, setCopied] = useState(false);
  const go = async (c: string) => { setBusy(true); setWrong(""); const r = await client.pair(c, linked?.relay).catch((): Paired => "netz"); setBusy(false); if (r !== "ok") setWrong(r); else { linked = null; try { localStorage.removeItem(SENT); localStorage.setItem(USED, c); } catch { /* egal */ } history.replaceState(null, "", location.pathname); } };
  const once = useRef(false);
  useEffect(() => { if (linked && !installFirst && !gone && !once.current) { once.current = true; void go(linked.code); } }, []);
  if (home) return (
    <div className="page mid"><img src="/icon.svg" alt="" width="56" height="56" /><h1>{x.homeTitle}</h1><p>{x.homeWhy}</p>
      <ol className="steps-list"><li>{x.home1}</li><li>{x.home2}</li><li>{x.home3}</li></ol>
      <button className="typed" onClick={() => void navigator.clipboard.writeText(linked!.code).then(() => setCopied(true))}><code>{linked!.code}</code><small>{copied ? x.copied : x.copy}</small></button>
      <button className="quiet" onClick={() => { setHome(false); void go(linked!.code); }}>{x.homeSkip}</button></div>
  );
  return (
    <form className="page mid" onSubmit={(e) => { e.preventDefault(); void go(code); }}>
      <img src="/icon.svg" alt="" width="56" height="56" /><h1>{gone ? x.gone : x.connect}</h1><p>{gone ? x.goneHelp : x.codeHelp}</p>
      <input className="codein" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="ABCD-EFGH-JKLM" aria-label={x.code} autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false} disabled={busy} />
      {wrong && wrong !== "ok" && <p className="bad" role="alert">{x[wrong]}</p>}
      <button className="btn big" disabled={busy || !code.trim()}>{busy ? <><i className="spin" /> {x.connecting}</> : x.go}</button>
    </form>
  );
}

// ---------- Verbunden ----------
function Lenzo({ x, lang }: { x: Texts; lang: string }) {
  const s = useSyncExternalStore(client.subscribe, client.state), st = s.stand;
  const [at, setAt] = useState<Where>({ v: "start" }), [sent, setSent] = useState<Mine[]>(loadSent), [toast, setToast] = useState(""), [ask, setAsk] = useState<{ text: string; yes: string; do: () => void } | null>(null);
  const [, tick] = useState(0), [late, setLate] = useState(false);
  const follow = useRef<Record<string, true>>({}), fresh = useRef<{ until: number; had: string[] } | null>(null);
  useEffect(() => { const i = setInterval(() => tick((n) => n + 1), 20_000); return () => clearInterval(i); }, []);
  // Beim Öffnen kurz warten, bevor «nicht erreichbar» erscheint
  useEffect(() => { if (s.laptop) { setLate(false); return; } const i = setTimeout(() => setLate(true), st ? 2500 : 6000); return () => clearTimeout(i); }, [s.laptop, !st]);
  const go = (w: Where) => { if (w.v !== "start" && at.v === "start") history.pushState({ in: 1 }, ""); setAt(w); };
  // Die Zurück-Geste des Handys führt zum Start, nicht aus der Seite hinaus
  useEffect(() => { const pop = () => setAt({ v: "start" }); addEventListener("popstate", pop); return () => removeEventListener("popstate", pop); }, []);
  const home = () => { if (history.state?.in) history.back(); else setAt({ v: "start" }); };
  useEffect(() => { client.look(at.v === "agent" ? { root: at.root, agent: at.id } : null); scrollTo(0, 0); }, [at.v === "agent" ? `${at.root}\n${at.id}` : ""]);
  // Lenzos kurze Antwort auf einen Knopf
  useEffect(() => { for (const id of Object.keys(follow.current)) if (id in s.answers) { delete follow.current[id]; if (s.answers[id]) setToast(s.answers[id]); } }, [s.answers]);
  useEffect(() => { if (!toast) return; const i = setTimeout(() => setToast(""), 4000); return () => clearTimeout(i); }, [toast]);
  const cards = st?.cards ?? [];
  // Der Plan zu einem Auftrag, den du eben geschrieben hast, geht gleich auf. Verglichen wird die Kennung, nicht die Uhrzeit:
  // die Uhren von Handy und Laptop können verschieden gehen.
  const plansNow = () => { fresh.current = { until: Date.now() + 120_000, had: cards.map((c) => c.id) }; };
  const plan = [...cards].reverse().find((c) => c.view?.k === "plan");
  const open = at.v === "card" || at.v === "diff" ? cards.find((c) => c.key === at.key) : undefined;
  useEffect(() => {
    const lost = (at.v === "card" || at.v === "diff") && !open, f = fresh.current;
    if (plan && f && f.until > Date.now() && !f.had.includes(plan.id) && (at.v === "start" || lost)) { fresh.current = null; go({ v: "card", key: plan.key }); }
    else if (lost) home();
  }, [plan?.id, !open, at.v]);

  const say = (text: string, cmd: (t: string) => Parameters<typeof client.send>[0]) => { const m = { id: client.send(cmd(text)), at: Date.now(), text }; setSent((l) => { const n = [...l, m].slice(-20); try { localStorage.setItem(SENT, JSON.stringify(n)); } catch { /* egal */ } return n; }); };
  const press = (data: string) => { follow.current[client.send({ k: "knopf", data })] = true; };
  const pressed = (c: Card) => s.outbox.some((w) => w.cmd.k === "knopf" && c.rows.flat().some((b) => b[1].split(":")[1] === (w.cmd as { data: string }).data.split(":")[1]));
  const agentOf = (c: Card) => st?.agents.find((a) => a.root === c.root && a.id === c.agent);
  const ctx: Ctx = { x, lang, say, press, pressed, go, home, setAsk, agentOf, here: st?.here ?? "", plansNow };

  const here = st?.projects.find((p) => p.root === st.here), away = !s.laptop && late;
  const line = !navigator.onLine ? x.noNet : s.laptop ? [x.on, st?.battery && fill(x.battery, { n: st.battery.percent })].filter(Boolean).join(", ") : away ? (s.open ? x.off : x.noLine) : x.connecting;
  const dot = s.laptop ? "ok" : away ? "off" : "";
  let title: ReactNode = null, sub = line, body: ReactNode = null, foot: ReactNode = null;

  if (at.v === "agent") {
    const a = st?.agents.find((q) => q.root === at.root && q.id === at.id), name = a?.name || x.general, busy = !!a?.since;
    title = name; sub = a && s.laptop ? (busy ? (a.status === "freigabe" || a.status === "wartet" ? x.waitsYou : fill(x.since, { time: span(Date.now() - a.since, x) })) : x.idle) : line;
    body = <Agent ctx={ctx} a={a} name={name} at={at} cards={cards.filter((c) => c.root === at.root && c.agent === at.id)} busy={busy} away={away} />;
    foot = <Composer key={at.id} hint={fill(x.writeTo, { name })} label={x.send} onSend={(t) => { say(t, (text) => ({ k: "agent", root: at.root, agent: at.id, text })); setToast(s.laptop ? x.sending : x.waiting); }} />;
  } else if (open && at.v === "card") {
    const v = open.view;
    title = v?.k === "plan" ? x.planTitle : v?.k === "fertig" ? fill(v.ok ? x.done : x.failed, { name: v.name }) : "Lenzo";
    sub = v?.k === "plan" ? v.project : v?.k === "fertig" ? v.task || v.project : line;
    body = v?.k === "plan" ? <Plan key={open.id} ctx={ctx} c={open} v={v} /> : v?.k === "fertig" ? <Result key={open.id} ctx={ctx} c={open} v={v} /> : <CardBox ctx={ctx} c={open} />;
  } else if (open && at.v === "diff") {
    title = x.changes; sub = open.view?.k === "fertig" ? open.view.name : line; body = <Diff ctx={ctx} c={open} />;
  } else {
    const works = (st?.agents ?? []).filter((a) => a.since), waiting = s.outbox.filter((w) => ["auftrag", "agent", "antwort"].includes(w.cmd.k));
    const feed = [...sent.map((m) => ({ ...m, me: true })), ...(st?.log ?? []).map((l) => ({ ...l, me: false }))].sort((a, b) => a.at - b.at).slice(-12);
    // Geschickt und angekommen, aber noch nichts zurück
    const last = feed[feed.length - 1], thinks = s.laptop && !!last?.me && !waiting.length && Date.now() - last.at < 90_000 && !works.length && !cards.some((c) => c.at > last.at);
    title = st && st.projects.length > 0 ? <label className="proj"><span className="sr">{x.project}</span><select value={st.here} onChange={(e) => client.send({ k: "projekt", root: e.target.value })}>{st.projects.map((p) => <option key={p.root} value={p.root}>{p.name}</option>)}</select><span aria-hidden="true">{here?.name}<svg width="12" height="12" viewBox="0 0 12 12"><path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg></span></label> : "Lenzo";
    const names = works.map((a) => a.name), who = names.length > 1 ? `${names.slice(0, -1).join(", ")} ${x.and} ${names[names.length - 1]}` : names[0];
    body = <>
      {away && <div className="note"><b>{s.seen ? fill(x.lastSeen, { time: clock(s.seen, lang) }) : line}</b><small>{who ? fill(x.offBusy, { names: who }) : x.offIdle}</small></div>}
      <PushCard ctx={ctx} />
      {here?.locked && <div className="note"><b>{here.name}</b><small>{x.locked}</small></div>}
      {cards.length > 0 && <><h2>{x.needs}</h2>{[...cards].sort((a, b) => rank(a) - rank(b) || b.at - a.at).map((c) => <CardBox key={c.id} ctx={ctx} c={c} />)}</>}
      {st?.plans.map((p) => <section key={p.id}><h2>{x.plan}{p.root !== st.here && `, ${st.projects.find((q) => q.root === p.root)?.name}`}</h2><div className="card"><ol className="tasks">{p.steps.map((t, i) => <li key={i}><i className={`mark ${t.state}${t.red ? " red" : ""}`} aria-hidden="true">{t.state === "fertig" ? "✓" : t.state === "laeuft" ? "" : i + 1}</i><div><b>{t.title}</b><small>{t.name}, {t.red ? x.red : x[t.state as "offen"] ?? ""}</small></div></li>)}</ol></div></section>)}
      {works.length > 0 && <><h2>{x.works}</h2>{works.map((a) => <button key={`${a.root}${a.id}`} className="card tap who" onClick={() => go({ v: "agent", root: a.root, id: a.id })}><Head face={a.face} name={a.name} mood="arbeitet" /><div><b>{a.name}</b><small>{a.step || span(Date.now() - a.since, x)}</small></div>{s.laptop && <i className="spin" />}</button>)}</>}
      {st && !cards.length && !works.length && !feed.length && <p className="empty">{st.projects.length ? x.nothing : x.noProject}</p>}
      {!st && <p className="empty">{away ? x.offIdle : x.connecting}</p>}
      {feed.length > 0 && <><h2>{x.feed}</h2>{feed.map((m) => (m.me ? <div key={m.id} className="me">{m.text}{waiting.some((w) => w.id === m.id) && <small>{s.laptop ? x.sending : x.waiting}</small>}</div> : <div key={m.id} className="lz"><Prose text={m.text} /></div>))}{thinks && <div className="lz"><i className="spin" /> {x.working}</div>}</>}
      {st && st.agents.length > 0 && <details className="team"><summary>{x.team}</summary>{st.agents.filter((a) => a.root === st.here && a.id).map((a) => <button key={a.id} className="card tap who" onClick={() => go({ v: "agent", root: a.root, id: a.id })}><Head face={a.face} name={a.name} size={28} /><div><b>{a.name}</b></div><span className="arrow" aria-hidden="true">›</span></button>)}
        <button className="quiet" onClick={() => setAsk({ text: x.leaveAsk, yes: x.yesLeave, do: () => client.leave() })}>{x.leave}</button></details>}
    </>;
    foot = <Composer hint={x.what} label={x.send} onSend={(t) => { plansNow(); say(t, (text) => ({ k: "auftrag", root: st?.here ?? "", text })); }} />;
  }
  return (
    <div className="page">
      <header>{at.v !== "start" && <button className="back" aria-label={x.back} onClick={() => (at.v === "diff" ? setAt({ v: "card", key: at.key }) : home())}><svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg></button>}
        <div><h1>{title}</h1><small role="status"><i className={`dot ${dot}`} />{away ? line : sub}</small></div>{toast && <div className="toast" role="status">{toast}</div>}</header>
      <main>{body}</main>
      {foot && <footer>{foot}</footer>}
      {ask && <Sheet text={ask.text} yes={ask.yes} no={x.no} onNo={() => setAsk(null)} onYes={() => { setAsk(null); ask.do(); }} />}
    </div>
  );
}
const rank = (c: Card) => (c.view?.k === "freigabe" ? 0 : c.view?.k === "frage" ? 1 : c.view?.k === "plan" ? 2 : 3);

interface Ctx {
  x: Texts; lang: string; here: string;
  say(text: string, cmd: (t: string) => Parameters<typeof client.send>[0]): void; press(data: string): void; pressed(c: Card): boolean;
  /** Gleich kommt ein Plan: er geht von selbst auf */
  plansNow(): void; go(w: Where): void; home(): void; setAsk(a: { text: string; yes: string; do: () => void }): void; agentOf(c: Card): StandAgent | undefined;
}

// ---------- Karten ----------
function CardBox({ ctx, c }: { ctx: Ctx; c: Card }) {
  const { x } = ctx, v = c.view, busy = ctx.pressed(c), a = ctx.agentOf(c);
  const where = v && c.root !== ctx.here ? ` · ${v.project}` : "";
  const row = (list: Card["rows"][number], strong = false) => <div className="btns">{list.map(([l, d], i) => <button key={d} className={`btn ${strong && i === 0 ? "main" : ""}`} disabled={busy} onClick={() => ctx.press(d)}>{l}</button>)}</div>;
  if (v?.k === "frage") return (
    <div className="card hot"><button className="who plain" onClick={() => ctx.go({ v: "agent", root: c.root, id: c.agent })}><Head face={a?.face} name={v.name} mood="wartet" /><div><b>{fill(x.asks, { name: v.name })}{where}</b></div></button>
      <Prose text={v.text} />{v.context && <details><summary>{x.more}</summary><Prose text={v.context} /></details>}
      {c.rows.length > 0 && row(c.rows.flat())}
      {!busy && <Composer hint={x.answer} label={x.send} onSend={(t) => ctx.say(t, (text) => ({ k: "antwort", to: c.to, text }))} />}</div>
  );
  if (v?.k === "freigabe") return (
    <div className="card hot"><div className="who"><Head face={a?.face} name={v.name} mood="wartet" /><div><b>{fill(x.wants, { name: v.name, title: v.title })}</b>{(v.critical || where) && <small className={v.critical ? "warn" : ""}>{[v.critical && x.critical, where.slice(3)].filter(Boolean).join(" · ")}</small>}</div></div>
      {v.detail && <pre className="code">{v.detail}</pre>}{c.rows.map((r, i) => <div key={i}>{row(r, true)}</div>)}</div>
  );
  if (v?.k === "plan" || v?.k === "fertig") {
    const plan = v.k === "plan", n = plan ? 0 : v.files.length;
    return (
      <div className="card who">{plan ? <Head name={v.steps[0]?.name ?? "Lenzo"} /> : <Head face={a?.face} name={v.name} />}
        <div><b>{plan ? x.planReady : fill(v.ok ? x.done : x.failed, { name: v.name })}{where}</b><small className="one">{plan ? v.order : [v.task || v.text.split("\n")[0].replace(/[*`#]/g, "").replace(/[.\s]+$/, ""), n ? (n === 1 ? x.file1 : fill(x.files, { n })) : ""].filter(Boolean).join(", ")}</small></div>
        <button className="btn small" onClick={() => ctx.go({ v: "card", key: c.key })}>{x.look}</button></div>
    );
  }
  return <div className="card hot"><Prose text={c.text} />{c.rows.map((r, i) => <div key={i}>{row(r)}</div>)}</div>;
}

function Plan({ ctx, c, v }: { ctx: Ctx; c: Card; v: Extract<Card["view"], { k: "plan" }> }) {
  const { x } = ctx, [wish, setWish] = useState(false), busy = ctx.pressed(c), n = v.steps.length, word = x.tasksWord.split(",")[n - 2] ?? String(n);
  const by = (verb: string) => c.rows.flat().find((b) => verbOf(b[1]) === verb)?.[1] ?? "";
  const list = (after: number[]) => { const l = after.map((i) => i + 1); return l.length > 1 ? `${l.slice(0, -1).join(", ")} ${x.and} ${l[l.length - 1]}` : String(l[0]); };
  return <>
    <div className="me">{v.order}</div>
    <div className="card"><h3>{n === 1 ? x.tasks1 : fill(x.tasks, { n: word })}</h3><ol className="tasks">{v.steps.map((t, i) => <li key={i}><Head name={t.name} size={28} face={client.state().stand?.agents.find((a) => a.name === t.name)?.face} /><div><b>{t.title}</b><small>{t.after.length ? fill(x.after, { name: t.name, n: list(t.after) }) : fill(x.now, { name: t.name })}</small></div></li>)}</ol></div>
    <div className="fill" />
    {wish ? <Composer autoFocus hint={x.planWish} label={x.send} onSend={(t) => { setWish(false); ctx.plansNow(); ctx.say(t, (text) => ({ k: "antwort", to: c.to, text })); }} />
      : <><button className="btn big main" disabled={busy} onClick={() => ctx.press(by("start"))}>{busy ? x.working : x.start}</button><div className="btns"><button className="btn" disabled={busy} onClick={() => setWish(true)}>{x.planChange}</button><button className="btn" disabled={busy} onClick={() => ctx.press(by("ende"))}>{x.cancel}</button></div></>}
  </>;
}

function Result({ ctx, c, v }: { ctx: Ctx; c: Card; v: Extract<Card["view"], { k: "fertig" }> }) {
  const { x } = ctx, s = useSyncExternalStore(client.subscribe, client.state), [wish, setWish] = useState(false), busy = ctx.pressed(c), all = c.rows.flat();
  // Rückfragen zu genau diesem Ergebnis, etwa «Darf Lenzo die App fürs Bild starten?»
  const asks = (s.stand?.cards ?? []).filter((q) => q.key !== c.key && q.to === c.to);
  const by = (verb: string) => all.find((b) => verbOf(b[1]) === verb), take = by("nimm"), drop = by("weg"), again = by("nochmals"), other = all.filter((b) => ["bild", "pruefen", "angleichen"].includes(verbOf(b[1]))), pic = s.pictures[c.to];
  const seen = () => { client.send({ k: "gesehen", card: c.id }); ctx.home(); };
  return <>
    {pic && <img className="shot" src={pic} alt={x.picture} />}
    <Prose text={v.text || (v.files.length ? "" : c.text)} />
    {v.open.length > 0 && <div className="card"><h3>{x.stillOpen}</h3>{v.open.map((o, i) => <div key={i} className="li">{o}</div>)}</div>}
    {v.warn && <div className="note"><small>{v.warn}</small></div>}
    {v.check && <div className={`row ${v.check.red ? "bad" : ""}`}><span>{v.check.title}</span>{(v.check.red || v.check.good) && <em className={v.check.red ? "del" : "add"} aria-hidden="true">{v.check.red ? "✕" : "✓"}</em>}</div>}
    {v.files.length > 0 && <button className="row" onClick={() => { client.send({ k: "diff", act: c.to }); ctx.go({ v: "diff", key: c.key }); }}><span>{v.files.length === 1 ? x.changed1 : fill(x.changed, { n: v.files.length })}</span><Counts {...sum(v.files)} /><span className="arrow" aria-hidden="true">›</span></button>}
    {v.next && <p className="next">{v.next}</p>}
    {asks.map((q) => <CardBox key={q.id} ctx={ctx} c={q} />)}
    {!asks.length && other.filter((b) => !(pic && verbOf(b[1]) === "bild")).map((b) => <button key={b[1]} className="btn" disabled={busy} onClick={() => ctx.press(b[1])}>{busy ? x.working : b[0]}</button>)}
    <div className="fill" />
    {wish ? <Composer autoFocus hint={fill(x.adaptWish, { name: v.name })} label={x.send} onSend={(t) => { ctx.say(t, (text) => ({ k: "antwort", to: c.to, text })); setWish(false); ctx.go({ v: "agent", root: c.root, id: c.agent }); }} /> : <>
      {take && <button className="btn big main" disabled={busy} onClick={() => ctx.press(take[1])}>{busy ? x.working : take[0]}</button>}
      {again && <button className="btn big main" disabled={busy} onClick={() => ctx.press(again[1])}>{again[0]}</button>}
      {!take && !again && <button className="btn big main" onClick={seen}>{x.ok}</button>}
      <div className="btns"><button className="btn" onClick={() => setWish(true)}>{x.adapt}</button>{drop ? <button className="btn" disabled={busy} onClick={() => ctx.setAsk({ text: fill(x.discardAsk, { name: v.name }), yes: x.yesDiscard, do: () => ctx.press(`${drop[1]}ja`) })}>{x.discard}</button> : take || again ? null : <button className="btn" onClick={() => ctx.go({ v: "agent", root: c.root, id: c.agent })}>{v.name}</button>}</div></>}
  </>;
}

function Diff({ ctx, c }: { ctx: Ctx; c: Card }) {
  const { x } = ctx, s = useSyncExternalStore(client.subscribe, client.state), d = s.diffs[c.to], files = c.view?.k === "fertig" ? c.view.files : [];
  if (!d) return <p className="empty"><i className="spin" /> {s.laptop ? x.loading : x.offIdle}</p>;
  if (d.error) return <p className="empty">{d.error}</p>;
  const list = splitDiff(d.text);
  return <>{!list.length && <p className="empty">{x.noText}</p>}{list.map((f, i) => { const m = files.find((q) => q.path === f.path); return <details key={f.path} className="file" open={i < 3}><summary><span>{f.path}</span>{m && <Counts added={m.added ?? 0} removed={m.removed ?? 0} />}</summary>{f.text ? <Lines text={f.text} /> : <p className="empty">{x.noText}</p>}</details>; })}{d.cut && <p className="empty">{x.cut}</p>}</>;
}

// ---------- Ein Agent, Schritt für Schritt ----------
function Agent({ ctx, a, name, at, cards, busy, away }: { ctx: Ctx; a?: StandAgent; name: string; at: { root: string; id: string }; cards: Card[]; busy: boolean; away: boolean }) {
  const { x } = ctx, s = useSyncExternalStore(client.subscribe, client.state), rows = s.live?.rows ?? [], end = useRef<HTMLDivElement>(null), stick = useRef(true);
  useEffect(() => { const on = () => { stick.current = innerHeight + scrollY > document.documentElement.scrollHeight - 140; }; addEventListener("scroll", on, { passive: true }); return () => removeEventListener("scroll", on); }, []);
  useEffect(() => { if (stick.current) end.current?.scrollIntoView({ block: "end" }); }, [rows.length, cards.length]);
  const waits = cards.some((c) => c.view?.k === "freigabe");
  return <>
    {rows.length > 0 && <div className="steps">{rows.map((r) => (r.type === "text" ? <div key={r.key} className="said"><Prose text={r.title} /></div> : <Step key={r.key} r={r} />))}{busy && !rows.some((r) => ["laeuft", "wartet"].includes(r.state)) && <div className="st"><i className="spin" /><span>{waits ? x.waitsYou : x.working}</span></div>}</div>}
    {!rows.length && <p className="empty">{away ? x.offSteps : !s.live ? x.loadSteps : busy ? x.working : fill(x.noSteps, { name })}</p>}
    {cards.map((c) => <CardBox key={c.id} ctx={ctx} c={c} />)}
    {busy && a && <button className="quiet" onClick={() => ctx.setAsk({ text: fill(x.stopAsk, { name }), yes: x.yesStop, do: () => client.send({ k: "stopp", root: at.root, agent: at.id }) })}>{x.stop}</button>}
    <div ref={end} />
  </>;
}
function Step({ r }: { r: LiveRow }) {
  const more = !!(r.lines || r.out || r.command || r.why), now = r.state === "laeuft" || r.state === "wartet", bad = ["fehler", "abgelehnt", "gesperrt"].includes(r.state);
  const head = <>{now ? <i className="spin" /> : <i className={bad ? "del" : r.state === "unterbrochen" ? "" : "add"} aria-hidden="true">{bad ? "✕" : r.state === "unterbrochen" ? "‖" : "✓"}</i>}<span>{r.title}{r.peek && <small className="one">{r.peek}</small>}</span>{r.meta ? <em>{r.meta}</em> : (r.added > 0 || r.removed > 0) && <Counts added={r.added} removed={r.removed} />}</>;
  if (!more) return <div className="st">{head}</div>;
  return <details className="stw"><summary className="st">{head}</summary>{r.why && <div className="said"><Prose text={r.why} /></div>}{r.command && <pre className="code">{r.command}</pre>}{r.lines && <Lines text={r.lines} />}{r.out && <pre className="code out">{r.out}</pre>}</details>;
}

// ---------- Mitteilungen ----------
const LATER = "lenzo.pushLater";
async function subscribe(key: string): Promise<boolean> {
  const reg = await navigator.serviceWorker.ready, old = await reg.pushManager.getSubscription();
  // Nach einem neuen Verbinden gilt ein neuer Schlüssel
  if (old && b64(old.options.applicationServerKey ?? new ArrayBuffer(0)) !== key) await old.unsubscribe();
  const sub = (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: unb64(key) })).toJSON();
  if (!sub.endpoint || !sub.keys) return false;
  client.send({ k: "push", sub: { endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth } });
  return true;
}
function PushCard({ ctx }: { ctx: Ctx }) {
  const { x } = ctx, st = useSyncExternalStore(client.subscribe, client.state).stand, [hide, setHide] = useState(() => { try { return !!localStorage.getItem(LATER); } catch { return false; } }), [bad, setBad] = useState(false), tried = useRef(false);
  const can = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  // Schon erlaubt, aber Lenzo weiss nichts davon (neu verbunden): still nachholen
  useEffect(() => { if (can && st?.push && !st.pushOn && Notification.permission === "granted" && !tried.current) { tried.current = true; subscribe(st.push).catch(() => {}); } }, [st?.push, st?.pushOn]);
  if (!can || !st || st.pushOn || hide || Notification.permission === "granted" || (Notification.permission === "denied" && !bad)) return null;
  const later = () => { setHide(true); try { localStorage.setItem(LATER, "1"); } catch { /* egal */ } };
  return <div className="card"><h3>{x.pushTitle}</h3><p>{bad ? x.pushNo : x.pushText}</p><div className="btns">{!bad && <button className="btn main" onClick={() => void Notification.requestPermission().then((p) => (p === "granted" ? subscribe(st.push) : false)).then((ok) => { if (!ok) setBad(true); }, () => setBad(true))}>{x.pushOn}</button>}<button className="btn" onClick={later}>{bad ? x.ok : x.later}</button></div></div>;
}

if ("serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js").catch(() => {});
createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
