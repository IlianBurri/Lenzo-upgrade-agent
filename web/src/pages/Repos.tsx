import { useEffect, useState } from "react";
import { api, useData, type Outdated, type RepoInfo } from "../api";
import { Dialog, Empty, Field, Icon, useAction } from "../ui";
import { NewRunDialog } from "./NewRun";

function RepoDialog({ repo, onClose }: { repo?: RepoInfo; onClose: () => void }) {
  const { reload } = useData();
  const [path, setPath] = useState(repo?.path ?? "");
  const [name, setName] = useState(repo?.name ?? "");
  const [checks, setChecks] = useState((repo?.checks ?? []).join("\n"));
  const { busy, run } = useAction();

  const save = async () => {
    const body = { path, name, checks: checks.split("\n").map((c) => c.trim()).filter(Boolean) };
    const ok = await run(() => (repo ? api.put(`/api/repos/${repo.id}`, body) : api.post("/api/repos", body)), "Gespeichert");
    if (ok) { await reload(); onClose(); }
  };

  return (
    <Dialog title={repo ? `${repo.name} bearbeiten` : "Repo hinzufügen"} onClose={onClose} footer={<>
      <button className="btn" onClick={onClose}>Abbrechen</button>
      <button className="btn primary" disabled={busy || (!repo && !path.trim())} onClick={save}>{repo ? "Speichern" : "Hinzufügen"}</button>
    </>}>
      <div className="form">
        {!repo && (
          <Field label="Ordner" hint="Absoluter Pfad zu einem Git-Repo mit package.json, z. B. ~/Dokumente/upgrade-lab/emberfall">
            <input value={path} onChange={(e) => setPath(e.target.value)} placeholder="/home/…/projekt" autoFocus className="mono" />
          </Field>
        )}
        <Field label="Name" hint={repo ? undefined : "Leer lassen = Ordnername"}>
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Checks" hint={<>Ein Befehl pro Zeile, z. B. <code>node scripts/smoke.mjs</code>. Leer = automatisch
          {repo?.detectedChecks.length ? <> ({repo.detectedChecks.join(", ")})</> : " (typecheck/lint/test/build aus package.json)"}.</>}>
          <textarea value={checks} onChange={(e) => setChecks(e.target.value)} rows={3} />
        </Field>
      </div>
    </Dialog>
  );
}

function OutdatedList({ repo, onUpgrade }: { repo: RepoInfo; onUpgrade: (pkg: string) => void }) {
  const [list, setList] = useState<Outdated[] | null>(null);
  const [loading, setLoading] = useState(false);
  const load = async (refresh = false) => {
    setLoading(true);
    try { setList(await api.get<Outdated[]>(`/api/repos/${repo.id}/outdated${refresh ? "?refresh" : ""}`)); }
    finally { setLoading(false); }
  };
  // Automatisch laden; der Server hält das Ergebnis 10 Minuten im Zwischenspeicher
  useEffect(() => { void load(); }, [repo.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!list) {
    return (
      <div className="card-body row muted small">
        {loading ? <><span className="spinner" /> Suche veraltete Pakete …</>
          : <button className="btn sm" onClick={() => load()}><Icon name="refresh" size={14} /> Veraltete Pakete suchen</button>}
      </div>
    );
  }
  return (
    <>
      <div className="list-item">
        <span className="small muted">{list.length ? `${list.length} veraltete Pakete` : "Alle Pakete sind aktuell."}</span>
        <button className="btn ghost sm right" disabled={loading} onClick={() => load(true)}>
          {loading ? <span className="spinner" /> : <Icon name="refresh" size={14} />} Neu prüfen
        </button>
      </div>
      {list.length > 0 && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Paket</th><th>Aktuell</th><th>Nächste</th><th>Neueste</th><th>Sprung</th><th /></tr></thead>
            <tbody>
              {list.map((o) => (
                <tr key={o.name}>
                  <td className="pkg">{o.name}</td>
                  <td className="ver">{o.current}</td>
                  <td className="ver">{o.next}</td>
                  <td className="ver">{o.latest}</td>
                  <td><span className={`badge ${o.diff === "major" || o.diff === "premajor" ? "red" : o.diff === "minor" ? "amber" : ""}`}>{o.diff ?? "–"}</span></td>
                  <td className="num"><button className="btn sm" onClick={() => onUpgrade(o.name)}><Icon name="play" size={12} /> Upgrade</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

export function Repos() {
  const { repos, reload } = useData();
  const [editing, setEditing] = useState<RepoInfo | "new" | null>(null);
  const [upgrade, setUpgrade] = useState<{ repoId: string; pkg: string } | null>(null);
  const { run } = useAction();

  const remove = async (r: RepoInfo) => {
    if (!confirm(`«${r.name}» aus der Liste entfernen? Der Ordner und die Branches bleiben erhalten.`)) return;
    if (await run(() => api.del(`/api/repos/${r.id}`), "Entfernt")) await reload();
  };

  return (
    <>
      <div className="page-head">
        <h1>Repos</h1>
        <span className="sub">Projekte, die der Agent aktualisieren darf</span>
        <div className="actions"><button className="btn primary" onClick={() => setEditing("new")}><Icon name="plus" /> Repo hinzufügen</button></div>
      </div>

      {repos.length === 0 && (
        <div className="card"><Empty title="Noch kein Repo" action={
          <button className="btn primary" onClick={() => setEditing("new")}><Icon name="plus" /> Repo hinzufügen</button>
        }>Trag einen Projektordner ein. Er muss ein Git-Repo mit package.json sein.</Empty></div>
      )}

      <div className="stack">
        {repos.map((r) => (
          <div className="card" key={r.id}>
            <div className="card-head">
              <Icon name="repos" />
              <h2>{r.name}</h2>
              <span className="badge">{r.packageManager}</span>
              {!r.exists && <span className="badge red">Ordner fehlt</span>}
              {r.dirty && <span className="badge amber" title="Läufe arbeiten in eigenem Worktree, das stört nicht">ungespeicherte Änderungen</span>}
              <div className="actions">
                <button className="btn ghost sm" onClick={() => setEditing(r)} aria-label="Bearbeiten"><Icon name="edit" size={14} /></button>
                <button className="btn ghost sm danger" onClick={() => remove(r)} aria-label="Entfernen"><Icon name="trash" size={14} /></button>
              </div>
            </div>
            <div className="card-body">
              <dl className="meta" style={{ margin: 0 }}>
                <div><dt>Ordner</dt><dd className="mono small">{r.path}</dd></div>
                <div><dt>Ausgecheckt</dt><dd><Icon name="branch" size={13} /> <span className="mono small">{r.branch || "–"}</span><div className="faint small">Upgrades zweigen hiervon ab</div></dd></div>
                <div>
                  <dt>Checks</dt>
                  <dd>
                    {(r.checks.length ? r.checks : r.detectedChecks).map((c) => <div key={c} className="mono small">{c}</div>)}
                    {!r.checks.length && !r.detectedChecks.length && <span className="badge amber">keine – Agent kann nichts prüfen</span>}
                    {!r.checks.length && r.detectedChecks.length > 0 && <div className="faint small">automatisch erkannt</div>}
                  </dd>
                </div>
                <div><dt>Upgrade-Branches</dt><dd>{r.upgradeBranches.length
                  ? r.upgradeBranches.map((b) => <div key={b} className="mono small">{b}</div>)
                  : <span className="muted">keine</span>}</dd></div>
              </dl>
            </div>
            <div style={{ borderTop: "1px solid var(--border)" }}>
              <OutdatedList repo={r} onUpgrade={(pkg) => setUpgrade({ repoId: r.id, pkg })} />
            </div>
          </div>
        ))}
      </div>

      {editing && <RepoDialog repo={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />}
      {upgrade && <NewRunDialog {...upgrade} onClose={() => setUpgrade(null)} />}
    </>
  );
}
