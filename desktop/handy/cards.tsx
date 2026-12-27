// Karten: Fragen, Freigaben, Pläne und Ergebnisse
import { useState } from "react";
import type { Card } from "../src/phoneLine";
import { client, useCtx } from "./app";
import { Composer } from "./composer";
import { clock, countFiles, Counts, Empty, Head, Icon, Lines, Line, Prose, span, splitDiff, sum } from "./parts";
import { fill } from "./texts";

const verbOf = (data: string) => /^a:[\w-]+:(\w+)$/.exec(data)?.[1] ?? (data.startsWith("ok:") ? "ok" : data.startsWith("no:") ? "nein" : "");
export const rank = (c: Card) => (c.view?.k === "freigabe" ? 0 : c.view?.k === "frage" ? 1 : c.view?.k === "plan" ? 2 : 3);
const plain = (t: string) => t.split("\n")[0].replace(/[*`#]/g, "").replace(/[.\s]+$/, "");

/** Woran man ein Ergebnis erkennt: die Aufgabe, sonst der erste Satz */
export const titleOf = (v: Extract<Card["view"], { k: "fertig" }>) => v.task || plain(v.text);

export function CardBox({ c }: { c: Card }) {
  const ctx = useCtx(), { x, s } = ctx, [own, setOwn] = useState(false), v = c.view, busy = ctx.pressed(c), a = ctx.agentOf(c);
  const where = v && c.root !== ctx.here ? ` · ${v.project}` : "";
  const buttons = <div className="o">{c.rows.flat().map(([l, d]) => <button type="button" key={d} disabled={busy} onClick={() => ctx.press(d)}>{l}</button>)}</div>;
  if (v?.k === "frage") return (
    <section className="need"><button type="button" className="wh" onClick={() => ctx.go({ v: "chat", root: c.root, id: c.agent })}><Head face={a?.face} name={v.name} size={30} mood="wartet" /><span>{fill(x.asks, { name: v.name })}{where}</span></button>
      <div className="q"><Prose text={v.text} /></div>{v.context && <details><summary>{x.more}</summary><Prose text={v.context} /></details>}
      {c.rows.length > 0 && buttons}
      {!busy && (own || !c.rows.length ? <Composer autoFocus={own} hint={x.answer} onSend={(text, photos) => { const ok = ctx.say(text, { k: "antwort", to: c.to, text, root: c.root, photos }); if (ok) { setOwn(false); ctx.toast(s.laptop ? x.sending : x.waiting); } return ok; }} /> : <div className="o"><button type="button" className="fr" onClick={() => setOwn(true)}>{x.otherAnswer}</button></div>)}</section>
  );
  if (v?.k === "freigabe") return (
    <section className="need"><div className="wh"><Head face={a?.face} name={v.name} size={30} mood="wartet" /><span>{v.critical ? x.critical : v.name}{where}</span></div>
      <div className="q">{fill(x.wants, { name: v.name, title: v.title })}</div>
      {v.detail && <pre className="code">{v.detail}</pre>}{buttons}</section>
  );
  if (v?.k === "plan" || v?.k === "fertig") {
    const plan = v.k === "plan", n = plan ? 0 : v.files.length, pic = s.pictures[c.to];
    return (
      <button type="button" className={`r${pic ? " tall" : ""}`} onClick={() => ctx.go({ v: "card", key: c.key })}>
        {pic ? <img className="th" src={pic} alt="" /> : <Head name={plan ? v.steps[0]?.name ?? "Lenzo" : v.name} face={a?.face} />}
        <div><b>{plan ? x.planReady : v.ok ? titleOf(v) || fill(x.done, { name: v.name }) : fill(x.failed, { name: v.name })}</b><small>{plan ? v.order : [titleOf(v) || !v.ok ? v.name : "", n ? countFiles(n, x) : "", v.check?.title].filter(Boolean).join(", ")}{where}</small></div>
        <span className={`pill ${plan || !v.ok || v.check?.red ? "w" : "g"}`}>{x.look}</span></button>
    );
  }
  return <section className="need"><div className="q small"><Prose text={c.text} /></div>{buttons}</section>;
}

export function Plan({ c, v }: { c: Card; v: Extract<Card["view"], { k: "plan" }> }) {
  const ctx = useCtx(), { x, s } = ctx, [wish, setWish] = useState(false), busy = ctx.pressed(c), n = v.steps.length, word = x.tasksWord.split(",")[n - 2] ?? String(n);
  const by = (verb: string) => c.rows.flat().find((b) => verbOf(b[1]) === verb)?.[1] ?? "";
  const list = (after: number[]) => { const l = after.map((i) => i + 1); return l.length > 1 ? `${l.slice(0, -1).join(", ")} ${x.and} ${l[l.length - 1]}` : String(l[0]); };
  return <>
    <main><div className="me">{v.order}</div><h2>{n === 1 ? x.tasks1 : fill(x.tasks, { n: word })}</h2>
      {v.steps.map((t, i) => <div key={i} className="r"><Head name={t.name} face={s.stand?.agents.find((a) => a.name === t.name)?.face} /><div><b className="wrap">{t.title}</b><small>{t.after.length ? fill(x.after, { name: t.name, n: list(t.after) }) : fill(x.now, { name: t.name })}</small></div></div>)}</main>
    {wish ? <footer className="cmp"><Composer autoFocus photos={false} hint={x.planWish} onSend={(text) => { ctx.plansNow(); setWish(false); return ctx.say(text, { k: "antwort", to: c.to, text }); }} /></footer>
      : <footer className="ft"><button type="button" className="btn p" disabled={busy} onClick={() => ctx.press(by("start"))}>{busy ? x.working : x.start}</button><div className="two"><button type="button" className="btn" disabled={busy} onClick={() => setWish(true)}>{x.planChange}</button><button type="button" className="btn" disabled={busy} onClick={() => ctx.press(by("ende"))}>{x.cancel}</button></div></footer>}
  </>;
}

export function Result({ c, v }: { c: Card; v: Extract<Card["view"], { k: "fertig" }> }) {
  const ctx = useCtx(), { x, s } = ctx, [wish, setWish] = useState(false), busy = ctx.pressed(c), all = c.rows.flat();
  // Rückfragen zu genau diesem Ergebnis, etwa «Darf Lenzo die App fürs Bild starten?»
  const asks = (s.stand?.cards ?? []).filter((q) => q.key !== c.key && q.to === c.to);
  const by = (verb: string) => all.find((b) => verbOf(b[1]) === verb), take = by("nimm"), drop = by("weg"), again = by("nochmals"), other = all.filter((b) => ["bild", "pruefen", "angleichen"].includes(verbOf(b[1]))), pic = s.pictures[c.to];
  const seen = () => { client.send({ k: "gesehen", card: c.id }); ctx.back(); };
  // Ist etwas rot, steht auf dem Knopf Lenzos eigene Warnung («Trotzdem übernehmen»)
  const takeText = take && (v.check?.red || v.warn ? take[0] : x.takeIn);
  return <>
    <main>
      {pic && <img className="shot" src={pic} alt={x.seePage} />}
      <div className="said"><Prose text={v.text || (v.files.length ? "" : c.text)} /></div>
      {v.open.length > 0 && <><h2>{x.stillOpen}</h2>{v.open.map((o, i) => <div key={i} className="li">{o}</div>)}</>}
      {v.warn && <div className="note"><small>{v.warn}</small></div>}
      <div className="lst">
        {v.check && <div className="ln"><span className={v.check.red ? "del" : ""}>{v.check.title}</span>{(v.check.red || v.check.good) && <em className={v.check.red ? "del" : "add"} aria-hidden="true">{v.check.red ? "✕" : "✓"}</em>}</div>}
        {v.files.length > 0 && <Line title={v.files.length === 1 ? x.changed1 : fill(x.changed, { n: v.files.length })} end={<><Counts {...sum(v.files)} /><Icon n="right" /></>} onClick={() => { client.send({ k: "diff", act: c.to }); ctx.go({ v: "diff", key: c.key }); }} />}
      </div>
      {v.next && <p className="muted">{v.next}</p>}
      {asks.map((q) => <CardBox key={q.id} c={q} />)}
      {!asks.length && other.filter((b) => !(pic && verbOf(b[1]) === "bild")).map((b) => <button type="button" key={b[1]} className="btn" disabled={busy} onClick={() => ctx.press(b[1])}>{busy ? x.working : b[0]}</button>)}
    </main>
    {wish ? <footer className="cmp"><Composer autoFocus hint={fill(x.adaptWish, { name: v.name })} onSend={(text, photos) => { if (!ctx.say(text, { k: "antwort", to: c.to, text, root: c.root, photos })) return false; setWish(false); ctx.go({ v: "chat", root: c.root, id: c.agent }); }} /></footer> : <footer className="ft">
      {take && <button type="button" className="btn p" disabled={busy} onClick={() => ctx.press(take[1])}>{busy ? x.working : takeText}</button>}
      {again && <button type="button" className="btn p" disabled={busy} onClick={() => ctx.press(again[1])}>{again[0]}</button>}
      {!take && !again && <button type="button" className="btn p" onClick={seen}>{x.ok}</button>}
      <div className="two"><button type="button" className="btn" onClick={() => setWish(true)}>{x.adapt}</button>{drop ? <button type="button" className="btn" disabled={busy} onClick={() => ctx.setAsk({ text: fill(x.discardAsk, { name: v.name }), yes: x.yesDiscard, do: () => ctx.press(`${drop[1]}ja`) })}>{x.discard}</button> : <button type="button" className="btn" onClick={() => ctx.go({ v: "chat", root: c.root, id: c.agent })}>{fill(x.openChat, { name: v.name })}</button>}</div></footer>}
  </>;
}

export function Diffs({ text, files, open = 3 }: { text: string; files: { path: string; added: number | null; removed: number | null }[]; open?: number }) {
  const { x } = useCtx(), list = splitDiff(text);
  return <>{!list.length && <Empty>{x.noText}</Empty>}{list.map((f, i) => { const m = files.find((q) => q.path === f.path); return <details key={f.path} className="file" open={i < open}><summary><span>{f.path}</span>{m && <Counts added={m.added ?? 0} removed={m.removed ?? 0} />}</summary>{f.text ? <Lines text={f.text} /> : <Empty>{x.noText}</Empty>}</details>; })}</>;
}
export function CardDiff({ c }: { c: Card }) {
  const { x, s } = useCtx(), d = s.diffs[c.to];
  if (!d) return <main><Empty busy>{s.laptop ? x.loading : x.needLaptop}</Empty></main>;
  if (d.error) return <main><Empty>{d.error}</Empty></main>;
  return <main><Diffs text={d.text} files={c.view?.k === "fertig" ? c.view.files : []} />{d.cut && <Empty>{x.cut}</Empty>}</main>;
}
export const sinceOf = (c: Card, name: string, x: ReturnType<typeof useCtx>["x"], lang: string) => (Date.now() - c.at < 60_000 ? name : Date.now() - c.at > 86_400_000 ? `${name}, ${clock(c.at, lang)}` : fill(x.ago, { name, time: span(Date.now() - c.at, x) }));
