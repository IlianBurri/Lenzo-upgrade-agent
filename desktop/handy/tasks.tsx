// Aufgaben und Zeitpläne
import { useState } from "react";
import type { TaskCard, TaskJob } from "../src/phoneLine";
import { useCtx, useSight } from "./app";
import { Composer } from "./composer";
import { clock, Empty, Head, Icon, Prose, Seg, Sheet, weekday } from "./parts";
import { fill, type Texts } from "./texts";

type Part = "offen" | "in-arbeit" | "erledigt";
// Der gewählte Reiter bleibt, wenn man eine Aufgabe ansieht und zurückgeht
let last: Part = "offen";
const partOf = (c: TaskCard): Part => (c.status === "backlog" ? "offen" : c.status as Part);

export function useTasks(root: string) { return useSight(root ? { k: "aufgaben", root } : null, "aufgaben"); }
const plan = (j: TaskJob, x: Texts, lang: string) => (j.schedule === "täglich" ? fill(x.dailyAt, { time: j.time }) : fill(x.weeklyAt, { day: weekday(j.weekday, lang), time: j.time }));

export function Tasks() {
  const ctx = useCtx(), { x, here, lang, s } = ctx, { v, error } = useTasks(here), [part, setPart] = useState<Part>(last), [job, setJob] = useState("");
  const pick = (p: Part) => { last = p; setPart(p); };
  if (!v) return <main><Empty busy={!error && s.laptop}>{error || (s.laptop ? x.loading : x.needLaptop)}</Empty></main>;
  const list = v.cards.filter((c) => partOf(c) === part), open = v.jobs.find((j) => j.id === job);
  return <>
    <main>
      <Seg value={part} onChange={pick} list={[["offen", x.tOpen], ["in-arbeit", x.tDoing], ["erledigt", x.tDone]]} />
      {list.map((c) => <button type="button" key={c.name} className="tk" onClick={() => ctx.go({ v: "aufgabe", root: here, name: c.name })}><b>{c.title}</b>
        <div>{c.who ? <><Head name={c.who} face={s.stand?.agents.find((a) => a.name === c.who)?.face} size={22} /><span>{c.who}</span></> : <span>{x.nobody}</span>}
          {c.stand === "wartet" || c.stand === "frage" ? <span className="pill w">{x.taskWaits}</span> : c.stand === "arbeitet" ? <i className="spin" /> : c.idea ? <span>{x.idea}</span> : c.priority === "hoch" ? <span className="pill">{x.high}</span> : c.status === "backlog" ? <span>{x.tLater}</span> : null}</div></button>)}
      {!list.length && <Empty>{x.noTasks}</Empty>}
      <h2>{x.selfRun}</h2>
      <div className="lst">{v.jobs.map((j) => <button type="button" key={j.id} className="ln" onClick={() => setJob(j.id)}><Icon n="clock" /><span>{j.title}<small>{plan(j, x, lang)}, {j.agent}</small></span>{j.paused && <span className="pill">{x.paused}</span>}</button>)}
        <button type="button" className="ln" onClick={() => ctx.go({ v: "zeitplan", root: here })}><Icon n="plus" /><span>{x.newJob}</span></button></div>
    </main>
    <footer className="cmp"><Composer photos={false} hint={x.newTask} onSend={(text) => { pick("offen"); return !!ctx.act({ k: "karte", root: here, do: "neu", text, agent: "" }); }} /></footer>
    {open && <Sheet label={open.title} onClose={() => setJob("")}><h3>{open.title}</h3><p className="muted">{plan(open, x, lang)}, {open.agent}{open.next > 0 && <><br />{fill(x.nextRun, { time: `${new Date(open.next).toDateString() === new Date().toDateString() ? "" : `${new Date(open.next).toLocaleDateString(lang === "de" ? "de-CH" : lang, { weekday: "long" })}, `}${clock(open.next, lang)}` })}</>}</p>
      {open.prompt.trim() !== open.title && <div className="long"><Prose text={open.prompt} /></div>}
      <button type="button" className="btn p" onClick={() => { setJob(""); ctx.act({ k: "zeitplan", root: here, do: "start", id: open.id }); }}>{x.runNow}</button>
      <div className="two"><button type="button" className="btn" onClick={() => { setJob(""); ctx.act({ k: "zeitplan", root: here, do: open.paused ? "weiter" : "pause", id: open.id }); }}>{open.paused ? x.resume : x.pause}</button>
        <button type="button" className="btn" onClick={() => { setJob(""); ctx.setAsk({ text: fill(x.removeJobAsk, { name: open.title }), yes: x.yesRemove, do: () => ctx.act({ k: "zeitplan", root: here, do: "weg", id: open.id }) }); }}>{x.remove}</button></div></Sheet>}
  </>;
}

export function Task({ root, name }: { root: string; name: string }) {
  const ctx = useCtx(), { x, s } = ctx, { v, error } = useTasks(root), [give, setGive] = useState(false), c = v?.cards.find((q) => q.name === name);
  if (!c) return <main><Empty busy={!v && !error && s.laptop}>{error || (v ? x.searchNone : s.laptop ? x.loading : x.needLaptop)}</Empty></main>;
  const who = s.stand?.agents.find((a) => a.root === root && a.name === c.who), move = (status: string) => ctx.act({ k: "karte", root, do: "status", name, status });
  return <>
    <main>
      <h1 className="big">{c.title}</h1>
      {c.body && <div className="said"><Prose text={c.body} /></div>}
      {c.who && <button type="button" className="r" disabled={!who} onClick={() => who && ctx.go({ v: "chat", root, id: who.id })}><Head name={c.who} face={who?.face} /><div><b>{c.who}</b><small>{c.stand === "arbeitet" ? fill(x.taskWorks, { name: c.who }) : c.stand ? x.taskWaits : who ? fill(x.openChat, { name: c.who }) : ""}</small></div>{c.stand === "arbeitet" ? <i className="spin" /> : who && <Icon n="right" />}</button>}
      <h2>{x.moveTo}</h2>
      <Seg value={c.status} onChange={(to) => { if (to !== c.status) move(to); }} list={[["backlog", x.tLater], ["offen", x.tOpen], ["in-arbeit", x.tDoing], ["erledigt", x.tDone]]} />
    </main>
    {c.stand !== "arbeitet" && c.status !== "erledigt" && !c.idea && <footer className="ft"><button type="button" className="btn p" onClick={() => setGive(true)}>{x.giveTo}</button></footer>}
    {give && <Sheet label={x.giveTo} onClose={() => setGive(false)}><h3>{x.giveTo}</h3><div className="pick">{v!.agents.map((a) => <button type="button" key={a.id} onClick={() => { setGive(false); ctx.act({ k: "karte", root, do: "geben", name, agent: a.id }); }}><Head name={a.name} face={s.stand?.agents.find((q) => q.id === a.id)?.face} size={30} /><span>{a.name}</span></button>)}</div></Sheet>}
  </>;
}

export function NewJob({ root }: { root: string }) {
  const ctx = useCtx(), { x, lang } = ctx, { v } = useTasks(root), [text, setText] = useState(""), [weekly, setWeekly] = useState<"d" | "w">("d"), [time, setTime] = useState("08:00"), [day, setDay] = useState(1), [agent, setAgent] = useState("");
  return <form className="scr" onSubmit={(e) => { e.preventDefault(); if (!text.trim()) return; ctx.act({ k: "zeitplan", root, do: "neu", text: text.trim(), schedule: weekly === "w" ? "wöchentlich" : "täglich", time, weekday: day, agent }); ctx.back(); }}>
    <main>
      <label className="fld"><span>{x.jobWhat}</span><textarea rows={4} autoFocus value={text} onChange={(e) => setText(e.target.value)} /></label>
      <Seg value={weekly} onChange={setWeekly} list={[["d", x.daily], ["w", x.weekly]]} />
      {weekly === "w" && <label className="fld"><span>{x.day}</span><select value={day} onChange={(e) => setDay(Number(e.target.value))}>{[1, 2, 3, 4, 5, 6, 0].map((n) => <option key={n} value={n}>{weekday(n, lang)}</option>)}</select></label>}
      <label className="fld"><span>{x.time}</span><input type="time" required value={time} onChange={(e) => setTime(e.target.value)} /></label>
      <label className="fld"><span>{x.who}</span><select value={agent} onChange={(e) => setAgent(e.target.value)}><option value="">{x.general}</option>{v?.agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
    </main>
    <footer className="ft"><button className="btn p" disabled={!text.trim() || !time}>{x.create}</button></footer>
  </form>;
}
