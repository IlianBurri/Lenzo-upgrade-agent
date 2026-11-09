import { t } from "../i18n";
import { useEffect, useState } from "react";
import { api, CLOUD, useData, type Outdated, type RepoInfo } from "../api";
import { Dialog, Empty, Field, Icon, Segmented, Skeletons, useAction, showLoading } from "../ui";
import { SetupDialog } from "./Setup";
import { connectGithub, useMe } from "../me";
import { useGithubStatus } from "../GitHubConnect";
import { NewRunDialog } from "./NewRun";

interface GithubRepo { fullName: string; name: string; private: boolean; description: string | null; cloneUrl: string; pushedAt: string }

/** Repos des GitHub-Kontos als durchsuchbare Liste */
function GithubRepoPicker({ value, onPick, taken }: { value: string; onPick: (url: string, name: string) => void; taken: Set<string> }) {
  const [repos, setRepos] = useState<GithubRepo[] | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => { api.get<GithubRepo[]>("/api/github/repos").then(setRepos, (e) => setError(e.message)); }, []);
  if (error) return <div className="error-box">{error}</div>;
  if (!repos) return <Skeletons rows={3} label={t("Lade deine Repos von GitHub …")} />;
  const q = query.trim().toLowerCase();
  const shown = repos.filter((r) => !q || r.fullName.toLowerCase().includes(q) || (r.description ?? "").toLowerCase().includes(q));
  return (
    <div className="field">
      <span className="label">{t("Repo von GitHub")}</span>
      <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("Suchen …")} aria-label={t("Repos durchsuchen")} />
      <select size={Math.min(8, Math.max(3, shown.length))} value={value} onChange={(e) => {
        const r = repos.find((x) => x.cloneUrl === e.target.value);
        if (r) onPick(r.cloneUrl, r.name);
      }} aria-label={t("Repo von GitHub")} className="repo-list">
        {shown.map((r) => (
          <option key={r.fullName} value={r.cloneUrl} disabled={taken.has(r.cloneUrl.replace(/\.git$/, ""))}>
            {r.fullName}{r.private ? ` (${t("privat")})` : ""}{taken.has(r.cloneUrl.replace(/\.git$/, "")) ? ` · ${t("schon eingetragen")}` : ""}
          </option>
        ))}
      </select>
      <span className="hint">{t("{n} Repos, zuletzt geänderte zuerst", { n: repos.length })}</span>
    </div>
  );
}

function RepoDialog({ repo, onClose }: { repo?: RepoInfo; onClose: () => void }) {
  const { reload, repos } = useData();
  const [gh] = useGithubStatus();
  const ghReady = !!gh && (gh.connected || gh.envToken);
  const [manualUrl, setManualUrl] = useState(false);
  const taken = new Set(repos.map((r) => (r.url ?? "").replace(/\.git$/, "")).filter(Boolean));
  const [path, setPath] = useState(repo?.path ?? "");
  const [source, setSource] = useState<"folder" | "url">(CLOUD ? "url" : "folder");
  const [url, setUrl] = useState("");
  const [name, setName] = useState(repo?.name ?? "");
  const [checks, setChecks] = useState((repo?.checks ?? []).join("\n"));
  const { busy, run } = useAction();

  const save = async () => {
    const body = { ...(source === "url" ? { url: url.trim() } : { path }), name, checks: checks.split("\n").map((c) => c.trim()).filter(Boolean) };
    const ok = await run(() => (repo ? api.put(`/api/repos/${repo.id}`, body) : api.post("/api/repos", body)), t("Gespeichert"));
    if (ok) { await reload(); onClose(); }
  };

  return (
    <Dialog title={repo ? t("{name} bearbeiten", { name: repo.name }) : t("Repo hinzufügen")} onClose={onClose} footer={<>
      <button className="btn" onClick={onClose}>{t("Abbrechen")}</button>
      <button className="btn primary" disabled={busy || (!repo && !(source === "url" ? url.trim() : path.trim()))} onClick={save}>
        {busy && source === "url" && !repo ? <><span className="spinner" /> {t("Klone …")}</> : repo ? t("Speichern") : t("Hinzufügen")}
      </button>
    </>}>
      <div className="form">
        {!repo && !CLOUD && (
          <div className="field">
            <span className="label">{t("Quelle")}</span>
            <Segmented value={source} onChange={setSource} options={[["folder", t("Ordner auf diesem Rechner")], ["url", t("Von GitHub klonen")]]} />
          </div>
        )}
        {!repo && source === "url" && ghReady && !manualUrl && (
          <>
            <GithubRepoPicker value={url} taken={taken} onPick={(u, n) => { setUrl(u); if (!name) setName(n); }} />
            <button type="button" className="btn ghost sm" style={{ alignSelf: "flex-start" }} onClick={() => setManualUrl(true)}>{t("Andere Adresse eingeben")}</button>
          </>
        )}
        {!repo && source === "url" && !ghReady && gh && (
          <div className="note-box">{t("Tipp: Unter Einstellungen → GitHub anmelden, dann erscheinen hier deine Repos zur Auswahl.")}</div>
        )}
        {!repo && source === "url" && (!ghReady || manualUrl) && (
          <Field label={t("Adresse")} hint={CLOUD ? t("HTTPS-Adresse eines GitHub-Repos, auf das dein Konto Zugriff hat.") : t("HTTPS-Adresse des Repos. Für private Repos braucht der Server GITHUB_TOKEN. Lenzo holt vor jedem Lauf den neuesten Stand.")}>
            <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://github.com/name/repo" autoFocus className="mono" inputMode="url" />
          </Field>
        )}
        {!repo && source === "folder" && (
          <Field label={t("Ordner")} hint={t("Absoluter Pfad zu einem Git-Repo mit package.json, z. B. ~/Dokumente/upgrade-lab/emberfall")}>
            <input value={path} onChange={(e) => setPath(e.target.value)} placeholder={t("/home/…/projekt")} autoFocus className="mono" />
          </Field>
        )}
        <Field label={t("Name")} hint={repo ? undefined : CLOUD ? t("Leer lassen = Name des Repos") : t("Leer lassen = Ordnername")}>
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label={t("Checks")} hint={t("Ein Befehl pro Zeile, z. B. node scripts/smoke.mjs. Leer = automatisch ({checks}).", {
          checks: repo?.detectedChecks.length ? repo.detectedChecks.join(", ") : t("typecheck/lint/test/build aus package.json"),
        })}>
          <textarea value={checks} onChange={(e) => setChecks(e.target.value)} rows={3} />
        </Field>
      </div>
    </Dialog>
  );
}

/** Neues Repo auf GitHub aus einer Vorlage. Danach geht es direkt in die Einrichtung (Workflow-PR, Schlüssel). */
function NewRepoDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (repo: RepoInfo) => void }) {
  const { reload } = useData();
  const [templates, setTemplates] = useState<{ id: string; label: string }[]>([]);
  const [name, setName] = useState("");
  const [template, setTemplate] = useState("vite-react");
  const [visibility, setVisibility] = useState<"private" | "public">("private");
  const { busy, run } = useAction();
  useEffect(() => { api.get<{ id: string; label: string }[]>("/api/templates").then(setTemplates, () => undefined); }, []);
  const valid = /^[A-Za-z0-9._-]+$/.test(name.trim());

  const create = async () => {
    const repo = await run(() => api.post<RepoInfo>("/api/repos/new", { name: name.trim(), template, private: visibility === "private" }), t("Repo angelegt"));
    if (repo) { await reload(); onCreated(repo); }
  };

  return (
    <Dialog title={t("Neues Repo")} onClose={onClose} footer={<>
      <button className="btn" onClick={onClose}>{t("Abbrechen")}</button>
      <button className="btn primary" disabled={busy || !valid} onClick={create}>
        {busy ? <><span className="spinner" /> {t("Lege an …")}</> : t("Anlegen")}
      </button>
    </>}>
      <div className="form">
        <Field label={t("Name")} hint={t("Wird so auf GitHub angelegt: Buchstaben, Ziffern, Punkt, Bindestrich, Unterstrich.")}>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="mein-projekt" autoFocus className="mono" />
        </Field>
        <Field label={t("Vorlage")}>
          <select value={template} onChange={(e) => setTemplate(e.target.value)}>
            {templates.map((x) => <option key={x.id} value={x.id}>{t(x.label)}</option>)}
          </select>
        </Field>
        <div className="field">
          <span className="label">{t("Sichtbarkeit")}</span>
          <Segmented value={visibility} onChange={setVisibility} options={[["private", t("Privat")], ["public", t("Öffentlich")]]} />
        </div>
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
        {loading ? <><span className="spinner" />{" "}{t("Suche veraltete Pakete …")}</>
          : <button className="btn sm" onClick={() => load()}><Icon name="refresh" size={14} />{" "}{t("Veraltete Pakete suchen")}</button>}
      </div>
    );
  }
  return (
    <>
      <div className="list-item">
        <span className="small muted">{list.length ? t("{n} veraltete Pakete", { n: list.length }) : t("Alle Pakete sind aktuell.")}</span>
        <button className="btn ghost sm right" disabled={loading} onClick={() => load(true)}>
          {loading ? <span className="spinner" /> : <Icon name="refresh" size={14} />} {t("Neu prüfen")}
        </button>
      </div>
      {list.length > 0 && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>{t("Paket")}</th><th>{t("Aktuell")}</th><th>{t("Nächste")}</th><th>{t("Neueste")}</th><th>{t("Sprung")}</th><th /></tr></thead>
            <tbody>
              {list.map((o) => (
                <tr key={o.name}>
                  <td className="pkg">{o.name}</td>
                  <td className="ver">{o.current}</td>
                  <td className="ver">{o.next}</td>
                  <td className="ver">{o.latest}</td>
                  <td><span className={`badge ${o.diff === "major" || o.diff === "premajor" ? "red" : o.diff === "minor" ? "amber" : ""}`}>{o.diff ?? "–"}</span></td>
                  <td className="num"><button className="btn sm" onClick={() => onUpgrade(o.name)}><Icon name="play" size={12} />{" "}{t("Upgrade")}</button></td>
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
  const [settingUp, setSettingUp] = useState<RepoInfo | null>(null);
  const [creating, setCreating] = useState(false);
  const { run } = useAction();
  const me = useMe();
  const [github] = useGithubStatus();

  const remove = async (r: RepoInfo) => {
    if (!confirm(CLOUD ? t("«{name}» aus der Liste entfernen? Das Repo auf GitHub und seine Branches bleiben erhalten.", { name: r.name }) : t("«{name}» aus der Liste entfernen? Der Ordner und die Branches bleiben erhalten.", { name: r.name }))) return;
    if (await run(() => api.del(`/api/repos/${r.id}`), t("Entfernt"))) await reload();
  };

  return (
    <>
      <div className="page-head">
        <h1>{t("Repos")}</h1>
        <span className="sub">{t("Projekte, die der Agent aktualisieren darf")}</span>
        <div className="actions">
          {CLOUD && <button className="btn" onClick={() => setCreating(true)}><Icon name="plus" />{" "}{t("Neues Repo")}</button>}
          <button className="btn primary" onClick={() => setEditing("new")}><Icon name="plus" />{" "}{t("Repo hinzufügen")}</button>
        </div>
      </div>

      {repos.length === 0 && (
        <div className="card"><Empty lens title={t("Noch kein Repo")} action={
          <button className="btn primary" onClick={() => setEditing("new")}><Icon name="plus" />{" "}{t("Repo hinzufügen")}</button>
        }>{CLOUD ? t("Wähle ein GitHub-Repo mit package.json aus.") : t("Trag einen Projektordner ein. Er muss ein Git-Repo mit package.json sein.")}</Empty></div>
      )}

      {CLOUD && github && !github.connected && (
        <div className="card" style={{ marginBottom: 16 }}>
          <div className="card-body row">
            <span>{t("Verbinde zuerst GitHub, damit Lenzo deine Repos sieht und Pull Requests öffnen kann.")}</span>
            <button className="btn primary right" onClick={(e) => void showLoading(e.currentTarget, connectGithub())}>{t("GitHub verbinden")}</button>
          </div>
        </div>
      )}
      {settingUp && <SetupDialog repo={settingUp} onClose={() => { setSettingUp(null); void reload(); }} />}
      {creating && <NewRepoDialog onClose={() => setCreating(false)} onCreated={(r) => { setCreating(false); setSettingUp(r); }} />}

      <div className="stack">
        {repos.map((r) => (
          <div className="card" key={r.id}>
            <div className="card-head">
              <Icon name="repos" />
              <h2>{r.name}</h2>
              <span className="badge">{r.packageManager}</span>
              {!r.exists && <span className="badge red">{CLOUD ? t("Kein Zugriff") : t("Ordner fehlt")}</span>}
              {r.dirty && <span className="badge amber" title={t("Läufe arbeiten in eigenem Worktree, das stört nicht")}>{t("ungespeicherte Änderungen")}</span>}
              <div className="actions">
                <button className="btn ghost sm" onClick={() => setEditing(r)} aria-label={t("Bearbeiten")}><Icon name="edit" size={14} /></button>
                <button className="btn ghost sm danger" onClick={() => remove(r)} aria-label={t("Entfernen")}><Icon name="trash" size={14} /></button>
              </div>
            </div>
            <div className="card-body">
              <dl className="meta" style={{ margin: 0 }}>
                <div><dt>{CLOUD ? "GitHub" : t("Ordner")}</dt><dd className="mono small">{r.path}</dd></div>
                <div><dt>{t("Ausgecheckt")}</dt><dd><Icon name="branch" size={13} /> <span className="mono small">{r.branch || "–"}</span><div className="faint small">{t("Upgrades zweigen hiervon ab")}</div></dd></div>
                <div>
                  <dt>{t("Checks")}</dt>
                  <dd>
                    {(r.checks.length ? r.checks : r.detectedChecks).map((c) => <div key={c} className="mono small">{c}</div>)}
                    {!r.checks.length && !r.detectedChecks.length && <span className="badge amber">{t("keine – Agent kann nichts prüfen")}</span>}
                    {!r.checks.length && r.detectedChecks.length > 0 && <div className="faint small">{t("automatisch erkannt")}</div>}
                  </dd>
                </div>
                <div><dt>{t("Upgrade-Branches")}</dt><dd>{r.upgradeBranches.length
                  ? r.upgradeBranches.map((b) => <div key={b} className="mono small">{b}</div>)
                  : <span className="muted">{t("keine")}</span>}</dd></div>
                {CLOUD && r.exists && (
                  <div>
                    <dt>{t("Läufe in")}</dt>
                    <dd>
                      {r.workflow ? (
                        <>
                          <span className="badge green">GitHub Actions</span>
                          <div className="faint small">{t("Mit deinen Actions-Minuten und dem KI-Schlüssel aus den Secrets des Repos")}</div>
                          <button className="btn ghost sm" style={{ marginTop: 4 }} onClick={() => setSettingUp(r)}>{t("Einrichtung prüfen")}</button>
                        </>
                      ) : (
                        <>
                          {me?.admin ? <span className="badge">Vercel Sandbox</span> : <span className="badge amber">{t("Noch nicht eingerichtet")}</span>}
                          <div className="row" style={{ marginTop: 6 }}>
                            <button className="btn sm primary" onClick={() => setSettingUp(r)}>{t("In GitHub Actions einrichten")}</button>
                          </div>
                          <div className="faint small">{t("Drei Schritte im Browser: Workflow vorschlagen, mergen, Schlüssel hinterlegen.")}</div>
                        </>
                      )}
                    </dd>
                  </div>
                )}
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
