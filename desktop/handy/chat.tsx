// Chats: alle Agenten, und einer davon Schritt für Schritt
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ChatSettings, LiveRow, StandAgent } from "../src/phoneLine";
import { client, useCtx, useSight, type Where } from "./app";
import { CardBox, rank } from "./cards";
import { Composer } from "./composer";
import { Counts, Empty, Head, Icon, Lines, Logo, Prose, Sheet, when } from "./parts";
import { NoProject } from "./open";
import { fill, type Texts } from "./texts";

const plain = (t: string) => t.replace(/```[\s\S]*?(```|$)/g, " ").replace(/[*`#]/g, "").replace(/\s+/g, " ").trim();
export function AgentRow({ a, note, end }: { a: StandAgent; note: string; end?: React.ReactNode }) {
  const { go } = useCtx();
  return <button type="button" className="r" onClick={() => go({ v: "chat", root: a.root, id: a.id })}><Head face={a.face} name={a.name} size={46} mood={a.since ? "arbeitet" : "ruhig"} /><div><b>{a.name}</b><small>{note}</small></div>{end}</button>;
}

export function Chats() {
  const { x, s, lang, here } = useCtx(), st = s.stand, cards = st?.cards ?? [];
  const list = (st?.agents ?? []).filter((a) => a.root === here), today = new Date().setHours(0, 0, 0, 0);
  const asks = (a: StandAgent) => cards.filter((c) => c.root === a.root && c.agent === a.id).map((c) => c.view?.k);
  const urgent = (a: StandAgent) => { const k = asks(a); return k.includes("freigabe") || k.includes("frage") ? 3 : a.since ? 2 : k.includes("fertig") ? 1 : 0; };
  const sorted = [...list].sort((a, b) => urgent(b) - urgent(a) || (b.last?.at ?? 0) - (a.last?.at ?? 0) || a.name.localeCompare(b.name));
  const row = (a: StandAgent) => {
    const k = asks(a), ask = cards.find((c) => c.root === a.root && c.agent === a.id && c.view?.k === "frage")?.view;
    return <AgentRow key={a.id} a={a} note={ask?.k === "frage" ? plain(ask.text) : a.since ? a.step || x.working : a.last ? plain(a.last.text) : x.notYet}
      end={k.includes("freigabe") ? <span className="pill w">{x.approval}</span> : k.includes("frage") ? <span className="pill w">{x.question}</span> : a.since ? s.laptop && <Logo size={30} think /> : k.includes("fertig") ? <span className="pill g">{x.finished}</span> : <time>{when(a.last?.at ?? 0, lang, x)}</time>} />;
  };
  const now = sorted.filter((a) => urgent(a) || (a.last?.at ?? 0) >= today), old = sorted.filter((a) => !now.includes(a));
  if (!list.length) return st && here ? <main><Empty>{x.noAgents}</Empty></main> : <NoProject />;
  return <main>{now.length > 0 && <div className="grp">{now.map(row)}</div>}{old.length > 0 && <>{now.length > 0 && <h2>{x.earlier}</h2>}<div className="grp">{old.map(row)}</div></>}</main>;
}

export const Thinking = ({ text }: { text: string }) => <div className="thinking" role="status"><Logo size={54} think /><b>{text}</b></div>;

type Row = LiveRow | (Omit<LiveRow, "type"> & { type: "me" });
export function Chat({ at, a, name, away }: { at: Extract<Where, { v: "chat" }>; a?: StandAgent; name: string; away: boolean }) {
  const ctx = useCtx(), { x, s, can } = ctx, [back, setBack] = useState(30), [set, setSet] = useState<"" | "wer" | "modell" | "staerke" | "weise" | "rechte">("");
  const { v: old } = useSight(can ? { k: "chat", root: at.root, agent: at.id, back } : null, "chat");
  // Beim Nachladen bleibt stehen, was schon da ist
  const kept = useRef(old); if (old) kept.current = old;
  const past = kept.current?.rows ?? [], rows = s.live?.rows ?? [], busy = !!a?.since, cards = (s.stand?.cards ?? []).filter((c) => c.root === at.root && c.agent === at.id);
  const mine = s.outbox.filter((w) => w.cmd.k === "agent" && w.cmd.root === at.root && w.cmd.agent === at.id);
  useEffect(() => { client.look({ root: at.root, agent: at.id }); return () => client.look(null); }, [at.root, at.id]);
  const box = useRef<HTMLElement>(null), stick = useRef(true), tall = useRef(0), first = useRef("");
  useLayoutEffect(() => {
    const el = box.current!, top = past[0]?.key ?? "";
    // Kamen oben ältere dazu, soll die Stelle nicht springen, an der du gerade liest
    if (stick.current) el.scrollTop = el.scrollHeight; else if (first.current && top !== first.current) el.scrollTop += el.scrollHeight - tall.current;
    tall.current = el.scrollHeight; first.current = top;
  });
  const waits = cards.some((c) => c.view?.k === "freigabe" || c.view?.k === "frage");
  return <>
    <main ref={box} onScroll={() => { const el = box.current!; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 90; }}>
      {kept.current?.more && back < 400 && <button type="button" className="quiet" onClick={() => { stick.current = false; setBack((n) => n + 60); }}>{x.older}</button>}
      {past.map((r) => <Row key={`p${r.key}`} r={r} />)}
      {rows.map((r) => <Row key={r.key} r={r} />)}
            {!past.length && !rows.length && !mine.length && <Empty busy={!away && !s.live}>{away ? x.offSteps : !s.live ? x.loadSteps : fill(x.noSteps, { name })}</Empty>}
      {mine.map((w) => <div key={w.id} className="me">{(w.cmd as { text: string }).text}<small>{s.laptop ? x.sending : x.waiting}</small></div>)}
      {busy && !waits && s.laptop && (past.length > 0 || rows.length > 0) && <Thinking text={rows.some((r) => r.state === "laeuft") ? x.worksOn : x.thinks} />}
      {cards.map((c) => (rank(c) < 2 || !c.view ? <CardBox key={c.id} c={c} /> : <div key={c.id} className="grp"><CardBox c={c} /></div>))}
    </main>
    {kept.current?.set && <div className="opt"><Chips v={kept.current.set} x={x} open={setSet} /></div>}
    <footer className="cmp"><Composer hint={fill(x.writeTo, { name })} onSend={(text, photos) => { stick.current = true; return ctx.say(text, { k: "agent", root: at.root, agent: at.id, text, photos }); }} /></footer>
    {set && kept.current?.set && <Settings which={set} v={kept.current.set} at={at} onClose={() => setSet("")} />}
  </>;
}
function Chips({ v, x, open }: { v: ChatSettings; x: Texts; open: (w: "wer" | "modell" | "staerke" | "weise" | "rechte") => void }) {
  // Auf dem Knopf nur der Wert. Steht dort «Standard» oder «Automatisch», braucht es das Wort davor.
  const model = v.models.find((m) => m.id === v.model)?.label ?? v.model, effort = v.efforts.find((e) => e.id === v.effort)?.label ?? x.effortAuto;
  const who = v.whos?.find((w) => w.id === v.who);
  return <>{who && v.whos!.length > 1 && <button type="button" aria-label={`${x.whoNow}: ${who.label}`} onClick={() => open("wer")}>{who.label}</button>}<button type="button" aria-label={`${x.model}: ${model}`} onClick={() => open("modell")}>{v.model ? model : `${x.model}: ${model}`}</button>
    {v.efforts.length > 0 && <button type="button" aria-label={`${x.effort}: ${effort}`} onClick={() => open("staerke")}>{x.effort}: {effort}</button>}
    <button type="button" onClick={() => open("weise")}>{v.plan ? x.modePlan : x.modeWork}</button><button type="button" onClick={() => open("rechte")}>{x.perms}</button></>;
}
function Settings({ which, v, at, onClose }: { which: string; v: ChatSettings; at: { root: string; id: string }; onClose: () => void }) {
  const { x, act } = useCtx();
  if (which === "rechte") return <Sheet label={x.perms} onClose={onClose}><h3>{x.perms}</h3>{v.perms.map((p) => <div key={p.label} className="ln"><span>{p.label}</span><em>{p.level}</em></div>)}<p className="muted">{x.permsNote}</p><button type="button" className="btn" onClick={onClose}>{x.close}</button></Sheet>;
  const list = which === "wer" ? (v.whos ?? []).map((w) => ({ ...w, on: w.id === v.who, set: { who: w.id } })) : which === "modell" ? v.models.map((m) => ({ ...m, on: m.id === v.model, set: { model: m.id } })) : which === "staerke" ? [{ id: "", label: x.effortAuto, note: "", on: !v.effort, set: { effort: "" } }, ...v.efforts.map((e) => ({ ...e, on: e.id === v.effort, set: { effort: e.id } }))]
    : [{ id: "a", label: x.modeWork, note: x.modeWorkNote, on: !v.plan, set: { plan: false } }, { id: "p", label: x.modePlan, note: x.modePlanNote, on: v.plan, set: { plan: true } }];
  const title = which === "wer" ? x.whoNext : which === "modell" ? x.model : which === "staerke" ? x.effort : x.mode;
  return <Sheet label={title} onClose={onClose}><h3>{title}</h3><div className="pick" role="radiogroup" aria-label={title}>{list.map((o) => <button type="button" key={o.id} role="radio" aria-checked={o.on} onClick={() => { onClose(); if (!o.on) act({ k: "einstellen", root: at.root, agent: at.id, ...o.set }); }}><span>{o.label}{o.note && <small>{o.note}</small>}</span>{o.on && <Icon n="ok" />}</button>)}</div>{which === "wer" && <p className="muted">{x.whoNote}</p>}</Sheet>;
}

function Row({ r }: { r: Row }) {
  if (r.type === "me") return <div className="me">{r.title}</div>;
  if (r.type === "text") return <div className="said"><Prose text={r.title} /></div>;
  const more = !!(r.lines || r.out || r.command || r.why), now = r.state === "laeuft" || r.state === "wartet", bad = ["fehler", "abgelehnt", "gesperrt"].includes(r.state);
  const head = <>{now ? <i className="k"><i className="now" /></i> : <i className={`k ${bad ? "del" : r.state === "unterbrochen" ? "" : "add"}`} aria-hidden="true">{bad ? "✕" : r.state === "unterbrochen" ? "‖" : "✓"}</i>}<span>{r.title}{r.peek && <small>{r.peek}</small>}</span>{r.meta ? <em>{r.meta}</em> : (r.added > 0 || r.removed > 0) && <Counts added={r.added} removed={r.removed} />}</>;
  if (!more) return <div className="st">{head}</div>;
  return <details className="stw"><summary className="st">{head}</summary>{r.why && <div className="said"><Prose text={r.why} /></div>}{r.command && <pre className="code">{r.command}</pre>}{r.lines && <Lines text={r.lines} />}{r.out && <pre className="code out">{r.out}</pre>}</details>;
}
