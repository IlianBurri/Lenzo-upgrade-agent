// Pull Requests am Handy: Liste, Prüfungen, Änderungen und Mergen. Gemergt wird nur mit deinem Tippen, und nur der Stand, den du siehst.
import { useState } from "react";
import { client, useCtx, useRunning, useSight } from "./app";
import { Diffs } from "./cards";
import { Loading } from "./open";
import { Counts, countFiles, Empty, Icon, Line, Prose } from "./parts";
import { fill } from "./texts";

export function Pulls({ root }: { root: string }) {
  const { x, go } = useCtx(), { v, error } = useSight({ k: "prs", root }, "prs");
  if (!v) return <Loading error={error} />;
  return <main>{v.list.length ? <div className="lst">{v.list.map((p) => <Line key={p.n} icon="git" title={p.title} note={`${p.n}, ${p.author}`} end={<Icon n="right" />} onClick={() => go({ v: "pr", root, n: p.n })} />)}</div> : <Empty>{x.prNone}</Empty>}</main>;
}

export function Pull({ root, n }: { root: string; n: number }) {
  const ctx = useCtx(), { x, s } = ctx, { v, error } = useSight({ k: "pr", root, n }, "pr"), [busy, setBusy] = useState(false), [said, setSaid] = useState("");
  const running = useRunning((c) => c.k === "pr" && c.root === root && c.n === n && c.do === "mergen"), watching = useRunning((c) => c.k === "pr" && c.root === root && c.n === n && c.do === "aufpassen");
  if (!v) return <Loading error={error} />;
  const red = v.checks.filter((c) => c.state === "rot").length, runs = v.checks.some((c) => c.state === "laeuft"), word: Record<string, string> = { gut: x.ckGood, rot: x.ckRed, laeuft: x.ckRuns, egal: x.ckSkip };
  const merge = async () => { setBusy(true); setSaid(""); const r = await client.answer(client.send({ k: "pr", root, n, do: "mergen", sha: v.sha })); setBusy(false); setSaid(r ?? x.micLost); };
  const ask = () => ctx.setAsk({ text: [fill(x.mergeAsk, { n: v.n, base: v.base }), red ? fill(x.mergeRed, { n: red }) : runs ? x.mergeRuns : ""].filter(Boolean).join(" "), yes: x.yesMerge, calm: !red, do: () => void merge() });
  const r = v.review;
  return <><main>
    <p className="big">{v.title}</p>
    <p className="muted pr-sum">{countFiles(v.files, x)} <Counts added={v.added} removed={v.removed} /></p>
    {said && <div className="note calm"><small>{said}</small></div>}
    <div className="lst">
      {v.checks.map((c, i) => <div key={i} className="ln"><span className={`ck ${c.state}`}>{c.state === "laeuft" ? <i className="spin" /> : <Icon n={c.state === "rot" ? "x" : c.state === "gut" ? "ok" : "right"} />}</span><span>{c.name}<small>{word[c.state] ?? ""}</small></span></div>)}
      {!v.checks.length && <div className="ln"><span>{x.ckNone}</span></div>}
      {!r || r.state === "fehler" ? <button type="button" className="ln" disabled={!s.laptop} onClick={() => ctx.act({ k: "pr", root, n, do: "pruefen", sha: v.sha })}><Icon n="search" /><span>{x.review}<small>{r ? r.text : x.reviewAsk}</small></span></button>
        : r.state === "laeuft" ? <div className="ln"><span className="ck"><i className="spin" /></span><span>{x.review}<small>{x.reviewRuns}</small></span></div>
        : <details className="ln-more"><summary className="ln"><span className="ck gut"><Icon n="ok" /></span><span>{x.review}<small>{x.reviewDone}</small></span><Icon n="down" /></summary><Prose text={r.text} /></details>}
    </div>
    {v.own && v.state === "offen" && <label className="box sw-row"><div><b>{x.watch}</b><small>{x.watchNote}</small></div><input type="checkbox" role="switch" checked={watching ? !v.watch : v.watch} disabled={watching || !s.laptop} onChange={(e) => ctx.act({ k: "pr", root, n, do: "aufpassen", on: e.target.checked })} /><i aria-hidden="true" /></label>}
    {v.merge && <p className="muted">{v.merge}</p>}
    <p className="muted">{x.mergeOnly} <a href={v.url} target="_blank" rel="noreferrer">GitHub</a></p>
  </main><footer className="ft"><div className="two"><button type="button" className="btn" onClick={() => ctx.go({ v: "prdiff", root, n })}>{x.prLook}</button><button type="button" className="btn p" disabled={busy || running || !v.open || !s.laptop} onClick={ask}>{busy || running ? x.working : x.merge}</button></div></footer></>;
}

export function PullDiff({ root, n }: { root: string; n: number }) {
  const { x } = useCtx(), { v, error } = useSight({ k: "prdiff", root, n }, "prdiff");
  if (!v) return <Loading error={error} />;
  return <main><Diffs text={v.text} files={v.files} />{v.cut && <Empty>{x.cut}</Empty>}</main>;
}
