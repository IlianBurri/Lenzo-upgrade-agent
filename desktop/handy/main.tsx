// Lenzo fürs Handy: eine Seite, die man auf den Startbildschirm legt. Die Logik steht in client.ts, hier der Rahmen und der Start.
import "@fontsource-variable/geist/wght.css";
import "./style.css";
import { StrictMode, useEffect, useRef, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { unb64, b64 } from "../src/liveTeam";
import { askKey, LATER as SOON, type Card, type Cmd } from "../src/phoneLine";
import { client, ios, Shared, standalone, useClient, useCtx, type Ctx, type Question, type Tab, type Where } from "./app";
import { CardBox, CardDiff, Plan, rank, Result, sinceOf, titleOf } from "./cards";
import { AgentRow, Chat, Chats, Thinking } from "./chat";
import type { Paired } from "./client";
import { Composer } from "./composer";
import { Loading, NoProject } from "./open";
import { clock, countFiles, Head, Icon, Idle, Line, Logo, Prose, Sheet, span } from "./parts";
import { Docs, File, Folder, Git, Log, MemoryList, Page, Project } from "./project";
import { Pull, PullDiff, Pulls } from "./pull";
import { NewJob, Task, Tasks, useTasks } from "./tasks";
import { fill, langOf, textsOf, type Texts } from "./texts";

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
/**
 * Vom Startbildschirm aus zählt das iPhone die Statusleiste nicht zur Höhe, obwohl die Seite darunter beginnt. Unten bliebe
 * so ein leerer Streifen. Dann gilt die Höhe des Bildschirms. 0: die Höhe stimmt schon, oder Lenzo hat nicht den ganzen Bildschirm.
 */
function fullHeight(): number {
  if (!ios || !standalone) return 0;
  const long = Math.max(screen.width, screen.height), short = Math.min(screen.width, screen.height), upright = matchMedia("(orientation: portrait)").matches;
  const tall = upright ? long : short, gap = tall - innerHeight;
  return innerWidth === (upright ? short : long) && gap > 0 && gap <= 70 ? tall : 0;
}
function App() {
  const s = useClient();
  const lang = langOf(s.stand?.lang ?? navigator.language), x = textsOf(lang);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  // Die Höhe ohne Tastatur: auf dem iPhone schiebt sie sich sonst über die Eingabe
  useEffect(() => {
    const vv = window.visualViewport, root = document.documentElement;
    if (!vv) return;
    const fit = () => {
      const keys = innerHeight - vv.height > 120, full = keys ? 0 : fullHeight();
      root.style.setProperty("--vh", keys ? `${vv.height}px` : full ? `${full}px` : "100dvh");
      root.classList.toggle("keys", keys); root.classList.toggle("full", full > 0);
      if (keys) scrollTo(0, 0);
    };
    fit(); vv.addEventListener("resize", fit); addEventListener("resize", fit); addEventListener("pageshow", fit);
    return () => { vv.removeEventListener("resize", fit); removeEventListener("resize", fit); removeEventListener("pageshow", fit); };
  }, []);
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
      <button type="button" className="typed" onClick={() => void navigator.clipboard.writeText(linked!.code).then(() => setCopied(true))}><code>{linked!.code}</code><small>{copied ? x.copied : x.copy}</small></button>
      <button type="button" className="quiet" onClick={() => { setHome(false); void go(linked!.code); }}>{x.homeSkip}</button></div>
  );
  return (
    <form className="page mid" onSubmit={(e) => { e.preventDefault(); void go(code); }}>
      <img src="/icon.svg" alt="" width="56" height="56" /><h1>{gone ? x.gone : x.connect}</h1><p>{gone ? x.goneHelp : x.codeHelp}</p>
      <input className="codein" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="ABCD-EFGH-JKLM" aria-label={x.code} autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false} disabled={busy} />
      {wrong && wrong !== "ok" && <p className="bad" role="alert">{x[wrong]}</p>}
      <button className="btn p" disabled={busy || !code.trim()}>{busy ? <><i className="spin" /> {x.connecting}</> : x.go}</button>
    </form>
  );
}

// ---------- Verbunden ----------
/** Wie viele Ansichten schon offen sind, steht im Verlauf des Browsers: so führt die Zurück-Geste immer eine Ansicht zurück */
const depth = () => Number((history.state as { d?: number } | null)?.d ?? 0);
if (depth()) history.replaceState(null, "", location.pathname + location.hash);

function Lenzo({ x, lang }: { x: Texts; lang: string }) {
  const s = useClient(), st = s.stand, can = !!st?.can, here = st?.here ?? "";
  const [tab, setTab] = useState<Tab>("start"), [stack, setStack] = useState<Where[]>([]), [sent, setSent] = useState<Mine[]>(loadSent), [toast, setToast] = useState(""), [ask, setAsk] = useState<Question | null>(null);
  const [, tick] = useState(0), [late, setLate] = useState(false), at = stack[stack.length - 1];
  const follow = useRef<Record<string, true>>({}), fresh = useRef<{ until: number; had: string[] } | null>(null);
  useEffect(() => { const i = setInterval(() => tick((n) => n + 1), 20_000); return () => clearInterval(i); }, []);
  // Beim Öffnen kurz warten, bevor «nicht erreichbar» erscheint
  useEffect(() => { if (s.laptop) { setLate(false); return; } const i = setTimeout(() => setLate(true), st ? 2500 : 6000); return () => clearTimeout(i); }, [s.laptop, !st]);
  useEffect(() => { const pop = () => { setAsk(null); setStack((l) => l.slice(0, depth())); }; addEventListener("popstate", pop); return () => removeEventListener("popstate", pop); }, []);
  const go = (w: Where) => { setToast(""); history.pushState({ d: stack.length + 1 }, ""); setStack((l) => [...l, w]); };
  const back = (n = 1) => { if (depth() >= n) history.go(-n); else setStack((l) => l.slice(0, -n)); };
  // Lenzos kurze Antwort auf einen Knopf
  useEffect(() => { for (const id of Object.keys(follow.current)) { const a = s.answers[id]; if (a === undefined || a === SOON) continue; delete follow.current[id]; if (a) setToast(a); } }, [s.answers]);
  useEffect(() => { if (!toast) return; const i = setTimeout(() => setToast(""), 4500); return () => clearTimeout(i); }, [toast]);
  const cards = st?.cards ?? [];
  // Der Plan zu einem Auftrag, den du eben geschrieben hast, geht gleich auf. Verglichen wird die Kennung, nicht die Uhrzeit:
  // die Uhren von Handy und Laptop können verschieden gehen.
  const plansNow = () => { fresh.current = { until: Date.now() + 120_000, had: cards.map((c) => c.id) }; };
  const plan = [...cards].reverse().find((c) => c.view?.k === "plan"), key = at && "key" in at ? at.key : "", open = key ? cards.find((c) => c.key === key) : undefined;
  useEffect(() => {
    const lost = !!key && !open, f = fresh.current;
    if (plan && f && f.until > Date.now() && !f.had.includes(plan.id) && (!at || lost)) { fresh.current = null; if (lost) setStack((l) => [...l.slice(0, -1), { v: "card", key: plan.key }]); else go({ v: "card", key: plan.key }); }
    // Erledigt: zurück, auch aus den Unterschieden heraus
    else if (lost) back(at.v === "diff" && stack[stack.length - 2]?.v === "card" ? 2 : 1);
  }, [plan?.id, !open, key]);

  const ctx: Ctx = {
    x, lang, here, s, can, go, back: () => back(), setAsk, plansNow, toast: setToast,
    say(text, cmd) {
      const id = client.send(cmd);
      if (!id) return false;
      const photos = "photos" in cmd ? cmd.photos?.length ?? 0 : 0;
      setSent((l) => { const n = [...l, { id, at: Date.now(), text: text || x.photo, ...(photos ? { photos } : {}) }].slice(-20); try { localStorage.setItem(SENT, JSON.stringify(n)); } catch { /* egal */ } return n; });
      return true;
    },
    act(cmd: Cmd) { const id = client.send(cmd); if (id) { follow.current[id] = true; if (!s.laptop) setToast(x.wait); } return id; },
    press: (data) => { ctx.act({ k: "knopf", data }); },
    pressed: (c: Card) => s.outbox.some((w) => w.cmd.k === "knopf" && c.rows.flat().some((b) => b[1].split(":")[1] === (w.cmd as { data: string }).data.split(":")[1])),
    agentOf: (c) => st?.agents.find((a) => a.root === c.root && a.id === c.agent),
  };

  const project = st?.projects.find((p) => p.root === here), away = !s.laptop && late;
  const line = !navigator.onLine ? x.noNet : s.laptop ? [x.on, st?.battery && fill(x.battery, { n: st.battery.percent })].filter(Boolean).join(", ") : away ? (s.open ? x.off : x.noLine) : x.connecting;
  const offline = away || !navigator.onLine, sub = (text: string) => (offline ? line : text);
  const asks = cards.filter((c) => c.view?.k === "frage" || c.view?.k === "freigabe" || c.view?.k === "plan").length;
  const detail = (title: string, note: string, body: ReactNode, more: { head?: ReactNode; end?: ReactNode } = {}) => <>
    <header className="top s"><button type="button" className="ic back" aria-label={x.back} onClick={() => back()}><Icon n="back" /></button>{more.head}<div><h1>{title}</h1>{(offline || note) && <small className="sub">{offline && <i className="dot off" />}{sub(note)}</small>}</div>{more.end}</header>{body}</>;

  let view: ReactNode;
  if (at?.v === "chat") {
    const a = st?.agents.find((q) => q.root === at.root && q.id === at.id), name = a?.name || x.general, busy = !!a?.since;
    view = detail(name, a ? (busy ? (a.status === "freigabe" || a.status === "wartet" ? x.waitsYou : young(a.since) ? x.busyNow : fill(x.since, { time: span(Date.now() - a.since, x) })) : x.idle) : "", <Chat key={`${at.root}\n${at.id}`} at={at} a={a} name={name} away={away} />, {
      head: <Head face={a?.face} name={name} size={40} mood={busy ? "arbeitet" : "ruhig"} />,
      end: busy && <button type="button" className="ic" aria-label={x.stop} onClick={() => setAsk({ text: fill(x.stopAsk, { name }), yes: x.yesStop, do: () => ctx.act({ k: "stopp", root: at.root, agent: at.id }) })}><Icon n="stop" /></button>,
    });
  } else if (at && "key" in at) {
    const v = open?.view;
    view = !open || !v ? detail("Lenzo", "", <main />) : at.v === "diff" ? detail(x.changes, v.k === "fertig" ? countFiles(v.files.length, x) : "", <CardDiff c={open} />)
      : v.k === "plan" ? detail(x.planTitle, v.project, <Plan key={open.id} c={open} v={v} />)
      : v.k === "fertig" ? detail(v.ok ? titleOf(v) || fill(x.done, { name: v.name }) : fill(x.failed, { name: v.name }), titleOf(v) ? sinceOf(open, v.name, x, lang) : "", <Result key={open.id} c={open} v={v} />) : detail("Lenzo", "", <main><CardBox c={open} /></main>);
  } else if (at?.v === "aufgabe") view = detail(x.tasksTab, "", <Task root={at.root} name={at.name} />);
  else if (at?.v === "zeitplan") view = detail(x.newJob, "", <NewJob root={at.root} />);
  else if (at?.v === "seite") view = detail(x.seePage, project?.name ?? "", <Page root={at.root} />);
  else if (at?.v === "git") view = <GitTop detail={detail} root={at.root} />;
  else if (at?.v === "ordner") view = detail(at.path.split("/").pop() || x.filesTab, at.path.split("/").slice(0, -1).join("/") || (at.path ? project?.name ?? "" : ""), <Folder key={at.path} root={at.root} path={at.path} />);
  else if (at?.v === "datei") view = detail(at.path.split("/").pop()!, at.path.split("/").slice(0, -1).join("/"), <File key={at.path} root={at.root} path={at.path} />);
  else if (at?.v === "plan") view = detail(x.docs, "", <Docs root={at.root} />);
  else if (at?.v === "gedaechtnis") view = detail(x.memory, "", <MemoryList root={at.root} />);
  else if (at?.v === "verlauf") view = detail(x.history, "", <Log root={at.root} />);
  else if (at?.v === "prs") view = detail(x.prs, project?.name ?? "", <Pulls root={at.root} />);
  else if (at?.v === "pr") view = detail(`Pull Request ${at.n}`, project?.name ?? "", <Pull key={at.n} root={at.root} n={at.n} />);
  else if (at?.v === "prdiff") view = detail(x.changes, `Pull Request ${at.n}`, <PullDiff root={at.root} n={at.n} />);
  else if (at?.v === "mehr") view = detail(x.settings, "", <More />);
  else {
    const works = (st?.agents ?? []).filter((a) => a.root === here && a.since).length, all = (st?.agents ?? []).filter((a) => a.root === here && a.id).length;
    const title = tab === "chats" ? x.chats : tab === "aufgaben" ? x.tasksTab : tab === "projekt" ? x.project : st && st.projects.length > 0
      ? <label className="proj"><span className="sr">{x.project}</span><select value={here} onChange={(e) => client.send({ k: "projekt", root: e.target.value })}>{st.projects.map((p) => <option key={p.root} value={p.root}>{p.name}</option>)}</select><span aria-hidden="true"><span>{project?.name}</span>{st.projects.length > 1 && <Icon n="down" />}</span></label> : "Lenzo";
    const agents = [all === 1 ? x.agents1 : fill(x.agentsN, { n: all }), works === 1 ? x.working1 : works ? fill(x.workingN, { n: works }) : ""].filter(Boolean).join(", ");
    const tabs: [Tab, string, "home" | "chat" | "task" | "folder", number][] = [["start", x.start0, "home", asks], ["chats", x.chats, "chat", 0], ...(can ? [["aufgaben", x.tasksTab, "task", 0], ["projekt", x.project, "folder", 0]] as [Tab, string, "task" | "folder", number][] : [])];
    const order = here && <footer className="cmp"><Composer hint={x.what2} onSend={(text, photos) => { plansNow(); return ctx.say(text, { k: "auftrag", root: here, text, photos }); }} /></footer>;
    view = <>
      <header className="top"><Logo size={38} /><div><h1>{title}</h1><small className="sub" role="status">{(tab === "start" || offline) && <i className={`dot ${s.laptop ? "ok" : away ? "off" : ""}`} />}{offline || tab === "start" ? line : tab === "chats" ? agents : tab === "projekt" ? project?.name : <TaskCount />}</small></div><button type="button" className="ic" aria-label={x.settings} onClick={() => go({ v: "mehr" })}><Icon n="set" /></button></header>
      {tab === "chats" ? <><Chats />{order}</> : tab === "aufgaben" && can ? <Tasks /> : tab === "projekt" && can ? <Project /> : <><Start sent={sent} away={away} line={line} />{order}</>}
      <nav className="tab">{tabs.map(([id, label, icon, n]) => <button type="button" key={id} className={tab === id ? "on" : ""} aria-current={tab === id ? "page" : undefined} onClick={() => setTab(id)}><Icon n={icon} />{label}{n > 0 && <em aria-label={`${n} ${x.needs}`}>{n}</em>}</button>)}</nav>
    </>;
  }
  return (
    <Shared.Provider value={ctx}><div className="ph">
      {view}
      {toast && <button type="button" className="toast" role="status" onClick={() => setToast("")}>{toast}</button>}
      {ask && <Sheet alert label={ask.text} onClose={() => setAsk(null)}><p>{ask.text}</p>{ask.note && <pre className="code">{ask.note}</pre>}<button type="button" className={`btn ${ask.calm ? "p" : "danger"}`} onClick={() => { setAsk(null); ask.do(); }}>{ask.yes}</button><button type="button" className="btn" autoFocus onClick={() => setAsk(null)}>{x.no}</button></Sheet>}
    </div></Shared.Provider>
  );
}
const young = (since: number) => Date.now() - since < 60_000;
function TaskCount() {
  const { x, here } = useCtx(), { v } = useTasks(here);
  return <>{v ? `${fill(x.openN, { n: v.cards.filter((c) => c.status !== "erledigt").length })}, ${fill(x.doneN, { n: v.cards.filter((c) => c.status === "erledigt").length })}` : "\u00a0"}</>;
}
function GitTop({ root, detail }: { root: string; detail: (title: string, note: string, body: ReactNode) => ReactNode }) {
  const { x, s } = useCtx(), v = s.sights[askKey({ k: "git", root })];
  return detail(x.changes, v?.k === "git" && v.repo ? (v.files.length ? fill(x.onBranch, { files: countFiles(v.files.length, x), branch: v.branch }) : v.branch) : "", <Git root={root} />);
}

function Start({ sent, away, line }: { sent: Mine[]; away: boolean; line: string }) {
  const { x, s, lang, here } = useCtx(), st = s.stand, cards = st?.cards ?? [], project = st?.projects.find((p) => p.root === here);
  const works = (st?.agents ?? []).filter((a) => a.since), waiting = s.outbox.filter((w) => ["auftrag", "agent", "antwort"].includes(w.cmd.k));
  const feed = [...sent.map((m) => ({ ...m, me: true })), ...(st?.log ?? []).map((l) => ({ ...l, me: false }))].sort((a, b) => a.at - b.at).slice(-8);
  // Geschickt und angekommen, aber noch nichts zurück
  const last = feed[feed.length - 1], thinks = s.laptop && !!last?.me && !waiting.length && Date.now() - last.at < 90_000 && !works.length && !cards.some((c) => c.at > last.at);
  const names = works.map((a) => a.name), who = names.length > 1 ? `${names.slice(0, -1).join(", ")} ${x.and} ${names[names.length - 1]}` : names[0];
  const end = useRef<HTMLDivElement>(null), mine = sent[sent.length - 1]?.id, first = useRef(mine);
  // Eben Geschriebenes soll man sehen
  useEffect(() => { if (mine !== first.current) { first.current = mine; end.current?.scrollIntoView({ block: "end" }); } }, [mine]);
  const sorted = [...cards].sort((a, b) => rank(a) - rank(b) || b.at - a.at), plans = sorted.filter((c) => c.view?.k === "plan"), done = sorted.filter((c) => c.view?.k === "fertig"), asks = sorted.filter((c) => !plans.includes(c) && !done.includes(c));
  const calm = !cards.length && !works.length && !st?.plans.length && !thinks && !waiting.length;
  if (!st) return away ? <main className="calm"><Idle title={line} text={x.offIdle} /></main> : <Loading error="" />;
  if (!st.projects.length) return <NoProject />;
  return <main className={calm && !feed.length ? "calm" : ""}>
    {away && <div className="note"><b>{s.seen ? fill(x.lastSeen, { time: clock(s.seen, lang) }) : line}</b><small>{who ? fill(x.offBusy, { names: who }) : x.offIdle}</small></div>}
    <PushCard />
    {project?.locked && <div className="note"><b>{project.name}</b><small>{x.locked}</small></div>}
    {asks.map((c) => <CardBox key={c.id} c={c} />)}
    {plans.length > 0 && <div className="grp">{plans.map((c) => <CardBox key={c.id} c={c} />)}</div>}
    {calm && <Next root={here} locked={!!project?.locked} />}
    {works.length > 0 && <><h2>{x.works}</h2><div className="grp">{works.map((a) => <AgentRow key={`${a.root}${a.id}`} a={a} note={[!young(a.since) && fill(x.sinceShort, { time: span(Date.now() - a.since, x) }), a.step].filter(Boolean).join(", ") || x.working} end={s.laptop && <Logo size={30} think />} />)}</div></>}
    {done.length > 0 && <><h2>{x.finished}</h2><div className="grp">{done.map((c) => <CardBox key={c.id} c={c} />)}</div></>}
    {st?.plans.map((p) => <section key={p.id}><h2>{x.plan}{p.root !== here && `, ${st.projects.find((q) => q.root === p.root)?.name}`}</h2><ol className="tasks">{p.steps.map((t, i) => <li key={i}><i className={`mark ${t.state}${t.red ? " red" : ""}`} aria-hidden="true">{t.state === "fertig" ? "✓" : t.state === "laeuft" ? "" : i + 1}</i><div><b>{t.title}</b><small>{t.name}, {t.red ? x.red : x[t.state as "offen"] ?? ""}</small></div></li>)}</ol></section>)}
    {feed.length > 0 && <><h2>{x.recent}</h2>{feed.map((m) => (m.me ? <div key={m.id} className="me">{m.text}{waiting.some((w) => w.id === m.id) && <small>{s.laptop ? x.sending : x.waiting}</small>}</div> : <div key={m.id} className="said soft"><Prose text={m.text} /></div>))}{thinks && <Thinking text={x.thinks} />}</>}
    <div ref={end} />
  </main>;
}

/** Nichts offen: drei Dinge zum Antippen, damit niemand vor einem leeren Feld sitzt */
function Next({ root, locked }: { root: string; locked: boolean }) {
  const { x, can, go, say, plansNow } = useCtx();
  return <Idle title={x.nextTitle} text={locked ? undefined : x.nextText}>{can && !locked && <div className="lst">
    <Line icon="clock" title={x.sugToday} end={<Icon n="right" />} onClick={() => go({ v: "verlauf", root })} />
    <Line icon="home" title={x.sugPage} end={<Icon n="right" />} onClick={() => go({ v: "seite", root })} />
    <Line icon="ok" title={x.sugTest} end={<Icon n="up" />} onClick={() => { plansNow(); say(x.sugTestOrder, { k: "auftrag", root, text: x.sugTestOrder }); }} /></div>}</Idle>;
}

function More() {
  const { x, setAsk, s, can } = useCtx();
  return <main><PushCard />
    <div className="lst"><div className="ln"><span>{x.notes}</span><em>{s.stand?.pushOn ? x.notesOn : x.notesOff}</em></div>
      <button type="button" className="ln" onClick={() => setAsk({ text: x.leaveAsk, yes: x.yesLeave, do: () => client.leave() })}><span className="del">{x.leave}</span></button></div>
    <p className="muted">{can ? x.onlyLaptop : x.oldLenzo}</p></main>;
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
function PushCard() {
  const { x } = useCtx(), st = useClient().stand, [hide, setHide] = useState(() => { try { return !!localStorage.getItem(LATER); } catch { return false; } }), [bad, setBad] = useState(false), tried = useRef(false);
  const can = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  // Schon erlaubt, aber Lenzo weiss nichts davon (neu verbunden): still nachholen
  useEffect(() => { if (can && st?.push && !st.pushOn && Notification.permission === "granted" && !tried.current) { tried.current = true; subscribe(st.push).catch(() => {}); } }, [st?.push, st?.pushOn]);
  if (!can || !st || st.pushOn || hide || Notification.permission === "granted" || (Notification.permission === "denied" && !bad)) return null;
  const later = () => { setHide(true); try { localStorage.setItem(LATER, "1"); } catch { /* egal */ } };
  return <section className="box"><h3>{x.pushTitle}</h3><p>{bad ? x.pushNo : x.pushText}</p><div className="two">{!bad && <button type="button" className="btn p" onClick={() => void Notification.requestPermission().then((p) => (p === "granted" ? subscribe(st.push) : false)).then((ok) => { if (!ok) setBad(true); }, () => setBad(true))}>{x.pushOn}</button>}<button type="button" className="btn" onClick={later}>{bad ? x.ok : x.later}</button></div></section>;
}

if ("serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js").catch(() => {});
createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
