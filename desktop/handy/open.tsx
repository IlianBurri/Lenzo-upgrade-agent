// Was steht, wenn es noch nichts zu zeigen gibt: lädt noch, oder in Lenzo ist kein Projekt offen
import { useState } from "react";
import { client, useCtx } from "./app";
import { Empty, Idle, Logo, useSlow, when } from "./parts";

/** Bis Lenzo geantwortet hat. Dauert es länger, steht da, was los ist. */
export function Loading({ error }: { error: string }) {
  const { x, s } = useCtx(), waits = !error && s.laptop, slow = useSlow(waits);
  if (!waits) return <main><Empty>{error || x.needLaptop}</Empty></main>;
  return <main><div className="load" role="status"><Logo size={64} think /><p>{slow ? x.slow : x.loading}</p></div></main>;
}

export function NoProject() {
  const { x, s, lang, toast } = useCtx(), st = s.stand, [busy, setBusy] = useState("");
  if (!st) return <Loading error="" />;
  // Ein älteres Lenzo kann vom Handy aus noch nichts öffnen
  const list = (st.can ?? 0) >= 2 ? st.recent ?? [] : [];
  const open = async (path: string) => { setBusy(path); const r = await client.answer(client.send({ k: "oeffnen", path })); setBusy(""); if (r !== "") toast(r ?? x.micLost); };
  return <main className="calm"><Idle title={x.noProject} text={!s.laptop ? x.needLaptop : list.length ? x.noProjectTap : x.noProjectLaptop} />
    {list.length > 0 && <div className="grp">{list.map((p) => <button type="button" key={p.path} className="r" disabled={!!busy || !s.laptop} onClick={() => void open(p.path)}><div><b>{p.name}</b><small>{p.at ? when(p.at, lang, x) : p.path.split(/[\\/]/).slice(-2, -1)[0]}</small></div>{busy === p.path ? <Logo size={30} think /> : s.laptop && <span className="pill do">{x.open}</span>}</button>)}</div>}</main>;
}
