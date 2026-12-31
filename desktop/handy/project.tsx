// Das Projekt: Seite, Änderungen, Dateien, Plan, Gedächtnis und Verlauf
import { useEffect, useRef, useState } from "react";
import { branchSlug } from "../src/git";
import { pageSlot, textIn, type PageState } from "../src/phoneLine";
import { client, useClient, useCtx, useLater, useRunning, useSight } from "./app";
import { Diffs } from "./cards";
import { Composer } from "./composer";
import { Loading, NoProject } from "./open";
import { clock, countFiles, Counts, Empty, Icon, Line, Logo, Prose, Seg, when } from "./parts";
import { fill } from "./texts";

/** Ein Bild der Seite machen. Beim ersten Mal fragt Lenzo, ob es dafür Code aus dem Projekt starten darf. */
function useShoot(root: string) {
  const { x, setAsk } = useCtx(), [bad, setBad] = useState(""), [busy, setBusy] = useState(false);
  const shoot = async (allow?: string) => { setBad(""); setBusy(true); const r = await client.answer(client.send({ k: "seite", root, allow })); setBusy(false); if (r !== "") setBad(r ?? x.micLost); };
  const take = (p: PageState) => { if (p.state === "bereit") void shoot(); else if (p.state === "frage") setAsk({ text: x.pageAsk, note: p.command, yes: x.yesAllow, calm: true, do: () => void shoot(p.key) }); else setBad(x.noPage); };
  return { bad, busy, take };
}

export function Project() {
  const { x, here, go, lang, s, toast } = useCtx(), { v, error } = useSight(here ? { k: "projekt", root: here } : null, "projekt"), slot = pageSlot(here), pic = s.pictures[slot], { bad, busy, take } = useShoot(here);
  useEffect(() => { if (bad) toast(bad); }, [bad]);
  if (!here) return <NoProject />;
  if (!v) return <Loading error={error} />;
  const g = v.git, right = <Icon n="right" />, page = () => go({ v: "seite", root: here }), git = () => go({ v: "git", root: here });
  return <main>
    {pic ? <section className="hero"><button type="button" className="see" aria-label={x.seePage} onClick={page}><img src={pic} alt="" /></button>
      <div className="bar"><div><b>{x.looksSo}</b><small>{busy ? x.shooting : fill(x.pictureFrom, { time: clock(s.pictureAt[slot] ?? 0, lang) })}</small></div><button type="button" className="ic" aria-label={x.newPicture} disabled={busy || !s.laptop} onClick={() => take(v.page)}>{busy ? <Logo size={26} think /> : <Icon n="re" />}</button></div></section>
      : v.page.state !== "nichts" && <button type="button" className="live" onClick={page}><span className="th none"><Icon n="home" /></span><div><b>{x.seePage}</b><small>{x.seePageNote}</small></div>{right}</button>}
    {g && g.files > 0 && <section className="box chg"><div><h3>{fill(x.unsaved, { files: countFiles(g.files, x) })}</h3><Counts added={g.added} removed={g.removed} /></div><button type="button" className="btn p" onClick={git}>{x.lookSave}</button></section>}
    <div className="lst">
      {!(g && g.files > 0) && <Line icon="git" title={g ? x.allSaved : x.noGit} end={right} onClick={git} />}
      {g && (s.stand?.can ?? 0) >= 3 && <Line icon="git" title={x.prs} end={right} onClick={() => go({ v: "prs", root: here })} />}
      <Line icon="file" title={x.filesTab} end={right} onClick={() => go({ v: "ordner", root: here, path: "" })} />
      <Line icon="plan" title={x.docs} end={right} onClick={() => go({ v: "plan", root: here })} />
      <Line icon="book" title={x.memory} end={<>{v.memory > 0 && <em>{v.memory}</em>}{right}</>} onClick={() => go({ v: "gedaechtnis", root: here })} />
      <Line icon="clock" title={x.history} end={<>{v.log > 0 && <em>{when(v.log, lang, x)}</em>}{right}</>} onClick={() => go({ v: "verlauf", root: here })} />
    </div></main>;
}

export function Page({ root }: { root: string }) {
  const { x, lang } = useCtx(), s = useClient(), { v, error } = useSight({ k: "projekt", root }, "projekt"), slot = pageSlot(root), pic = s.pictures[slot], { bad, busy, take } = useShoot(root), asked = useRef(false);
  // Beim ersten Öffnen gleich ein Bild machen, danach nur auf Wunsch
  useEffect(() => { if (v && !pic && !asked.current) { asked.current = true; take(v.page); } }, [v, pic]);
  if (!v && !pic) return <Loading error={error} />;
  return <><main>
    {pic && <><img className="shot" src={pic} alt={x.seePage} /><p className="muted">{fill(x.pictureFrom, { time: clock(s.pictureAt[slot] ?? 0, lang) })}</p></>}
    {bad && <div className="note"><small>{bad}</small></div>}
    {busy && <div className="thinking" role="status"><Logo size={54} think={s.laptop} /><b>{s.laptop ? x.shooting : x.needLaptop}</b></div>}
  </main><footer className="ft"><button type="button" className="btn p" disabled={busy || !v} onClick={() => v && take(v.page)}>{x.newPicture}</button></footer></>;
}

export function Git({ root }: { root: string }) {
  const ctx = useCtx(), { x, s } = ctx, { v, error } = useSight({ k: "git", root }, "git"), [text, setText] = useState<string | null>(null), [draft, setDraft] = useState(""), [busy, setBusy] = useState(false), [said, setSaid] = useState(""), asked = useRef(false), here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  const suggest = async (state: string) => { setBusy(true); const r = await client.answer(client.send({ k: "vorschlag", root, state })); if (!here.current) return; setBusy(false); const got = textIn(r ?? ""); if (got) { setDraft(got); setText(null); } else if (r) ctx.toast(r); };
  // Einmal von selbst vorschlagen. Ändert sich danach etwas, nur noch auf Wunsch: jede Frage kostet vom Abo.
  useEffect(() => { if (v?.repo && v.files.length && !asked.current) { asked.current = true; void suggest(v.state); } }, [v]);
  const running = useRunning((c) => c.k === "git" && c.root === root), [works, setWorks] = useState(false);
  if (!v) return <Loading error={error} />;
  if (!v.repo) return <main><Empty>{x.noGitHelp}</Empty></main>;
  const message = (text ?? draft).trim(), branch = v.main ? branchSlug(message.split("\n")[0]) || "lenzo/vom-handy" : v.branch, wait = running || works, can = v.files.length > 0 || v.own > 0, up = can || v.ahead > 0;
  const run = async (what: "speichern" | "hochladen" | "pr") => {
    setWorks(true); setSaid("");
    const r = await client.answer(client.send({ k: "git", root, do: what, state: v.state, message, branch }));
    if (!here.current) return;
    setWorks(false); setSaid(r ?? x.micLost); setDraft(""); setText(null);
  };
  const ask = (what: "hochladen" | "pr") => ctx.setAsk({
    text: [what === "pr" ? x.prAsk : x.upAsk, v.main && fill(x.upBranch, { branch: v.branch, name: branch }), v.secret.length > 0 && fill(x.secretWarn, { files: v.secret.join(", ") })].filter(Boolean).join(" "),
    yes: what === "pr" ? x.yesPr : x.yesUp, calm: !v.secret.length, do: () => void run(what),
  });
  const link = /https:\/\/github\.com\/[\w./-]+/.exec(said)?.[0], pull = (s.stand?.can ?? 0) >= 3 ? Number(/\/pull\/(\d+)$/.exec(link ?? "")?.[1] ?? 0) : 0;
  return <><main>
    {said && <div className="note calm"><small>{link ? said.replace(link, "").trim() : said}</small>{link && <a href={link} target="_blank" rel="noreferrer">{link.replace("https://github.com/", "")}</a>}</div>}
    {pull > 0 && <div className="lst"><Line icon="git" title={`Pull Request ${pull}`} note={x.prOpenNote} end={<Icon n="right" />} onClick={() => ctx.go({ v: "pr", root, n: pull })} /></div>}
    {!v.files.length && <Empty>{x.allSaved}</Empty>}
    {v.files.length > 0 && <Diffs text={v.text} files={v.files} open={2} />}
    {v.cut && <Empty>{x.cut}</Empty>}
    {v.ahead > 0 && <p className="muted">{v.ahead === 1 ? x.upWaiting1 : fill(x.upWaiting, { n: v.ahead })}</p>}
    {can && <><h2>{draft && text === null ? x.describeBy : x.describe}</h2>
      {busy ? <Empty busy>{x.describing}</Empty> : <textarea className="tx" rows={3} aria-label={x.describe} placeholder={x.describeHint} value={text ?? draft} onChange={(e) => setText(e.target.value)} />}
      {!busy && v.files.length > 0 && <button type="button" className="quiet" onClick={() => void suggest(v.state)}>{x.suggest}</button>}
      {v.own > 0 && <p className="muted">{v.own === 1 ? x.ownFiles1 : fill(x.ownFiles, { n: v.own })}</p>}</>}
    {v.secret.length > 0 && <div className="note"><small>{fill(x.secretWarn, { files: v.secret.join(", ") })}</small></div>}
    {!v.remote && <p className="muted">{x.noRemote}</p>}
  </main>
    {up && <footer className="ft">{v.remote && <button type="button" className="btn p" disabled={wait || !s.laptop} onClick={() => ask("hochladen")}>{wait ? x.working : can ? x.saveUp : x.upOnly}</button>}
      {(can || v.remote) && <div className={v.remote && can ? "two" : ""}>{can && <button type="button" className={`btn${v.remote ? "" : " p"}`} disabled={wait || !s.laptop} onClick={() => void run("speichern")}>{x.saveOnly}</button>}{v.remote && <button type="button" className="btn" disabled={wait || !s.laptop} onClick={() => ask("pr")}>Pull Request</button>}</div>}</footer>}
  </>;
}

export function Folder({ root, path }: { root: string; path: string }) {
  const { x, go, s } = useCtx(), [q, setQ] = useState(""), late = useLater(q.trim(), 450), finds = late.length > 1;
  const got = useSight<"ordner" | "suche">(finds ? { k: "suche", root, text: late } : { k: "ordner", root, path }, finds ? "suche" : "ordner");
  const dir = { v: got.v?.k === "ordner" ? got.v : null, error: got.error }, hit = { v: got.v?.k === "suche" ? got.v : null, error: got.error };
  const sorted = [...(dir.v?.list ?? [])].sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name));
  return <main>
    <label className="find"><Icon n="search" /><input type="search" value={q} placeholder={x.search} aria-label={x.search} autoCapitalize="none" autoCorrect="off" onChange={(e) => setQ(e.target.value)} /></label>
    {finds ? <>{!hit.v ? <Empty busy={!hit.error && s.laptop}>{hit.error || (s.laptop ? x.loading : x.needLaptop)}</Empty> : <div className="lst">{hit.v.hits.map((h, i) => <button type="button" key={i} className="ln" onClick={() => go({ v: "datei", root, path: h.path })}><span>{h.path}<small className="mono">{h.line}: {h.text.trim()}</small></span></button>)}{!hit.v.hits.length && <Empty>{x.searchNone}</Empty>}{hit.v.cut && <Empty>{x.searchCut}</Empty>}</div>}</>
      : !dir.v ? <Empty busy={!dir.error && s.laptop}>{dir.error || (s.laptop ? x.loading : x.needLaptop)}</Empty>
      : <div className="lst">{sorted.map((e) => <Line key={e.name} icon={e.dir ? "folder" : "file"} title={e.name} end={e.dir && <Icon n="right" />} onClick={() => go({ v: e.dir ? "ordner" : "datei", root, path: path ? `${path}/${e.name}` : e.name })} />)}{!sorted.length && <Empty>{x.folderEmpty}</Empty>}</div>}
  </main>;
}

export function File({ root, path }: { root: string; path: string }) {
  const { x } = useCtx(), { v, error } = useSight({ k: "datei", root, path }, "datei");
  if (!v) return <Loading error={error} />;
  return <main>{/\.md$/i.test(path) ? <Prose text={v.text} /> : v.text.trim() ? <pre className="code">{v.text}</pre> : <Empty>{x.noText}</Empty>}{v.cut && <Empty>{x.fileCut}</Empty>}</main>;
}

export function Docs({ root }: { root: string }) {
  const { x } = useCtx(), { v, error } = useSight({ k: "plan", root }, "plan"), [which, setWhich] = useState<"plan" | "business">("plan");
  if (!v) return <Loading error={error} />;
  // Kommentare in den Vorlagen sind für die Programme, nicht zum Lesen
  const text = v[which].replace(/<!--[\s\S]*?-->/g, "").replace(/^---\n[\s\S]*?\n---\n/, "").trim();
  return <main><Seg value={which} onChange={setWhich} list={[["plan", x.planOnly], ["business", x.business]]} />{text ? <Prose text={text} /> : <Empty>{x.docEmpty}</Empty>}</main>;
}

export function MemoryList({ root }: { root: string }) {
  const ctx = useCtx(), { x, lang } = ctx, { v, error } = useSight({ k: "gedaechtnis", root }, "gedaechtnis");
  if (!v) return <Loading error={error} />;
  return <><main>{v.list.length > 0 && <div className="grp">{v.list.map((m) => <div key={m.id} className="mem"><div><Prose text={m.text} /><small>{[m.by && fill(x.onlyFor, { name: m.by }), m.at && when(Date.parse(m.at), lang, x)].filter(Boolean).join(", ")}</small></div>
    <button type="button" className="ic" aria-label={x.remove} onClick={() => ctx.setAsk({ text: x.memoryAsk, note: m.text.slice(0, 300), yes: x.yesRemove, do: () => ctx.act({ k: "merken", root, do: "weg", id: m.id }) })}><Icon n="bin" /></button></div>)}</div>}{!v.list.length && <Empty>{x.memory0}</Empty>}</main>
    <footer className="cmp"><Composer photos={false} hint={x.memoryNew} onSend={(text) => !!ctx.act({ k: "merken", root, do: "neu", text })} /></footer></>;
}

export function Log({ root }: { root: string }) {
  const { x, lang } = useCtx(), { v, error } = useSight({ k: "verlauf", root }, "verlauf");
  if (!v) return <Loading error={error} />;
  let day = "";
  return <main>{v.list.map((e, i) => {
    const at = Date.parse(e.at), d = new Date(at).toLocaleDateString(lang === "de" ? "de-CH" : lang, { weekday: "long", day: "numeric", month: "long" }), head = d !== day && (day = d), bad = ["fehler", "abgelehnt", "gesperrt"].includes(e.kind);
    return <div key={i} className="day">{head && <h2>{d}</h2>}<div className="log"><time>{clock(at, lang)}</time><div><b>{e.name}</b> <em className={bad ? "del" : ""}>{e.what}</em>{e.text && <small>{e.text}</small>}</div></div></div>;
  })}{!v.list.length && <Empty>{x.historyNone}</Empty>}</main>;
}
