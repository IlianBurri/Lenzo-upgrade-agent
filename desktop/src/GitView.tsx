// Git-Reiter: was sich geändert hat, Unterschiede ansehen, Branch wählen oder anlegen, committen, pushen, Pull Request.
// Pushen geht nie direkt auf main oder master (git.rs). GitHub-Teile brauchen eine Anmeldung (Einstellungen → GitHub).
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Check, CloudUpload, GitBranch, GitCommitHorizontal, GitPullRequest, LoaderCircle, Plus, RefreshCw, Sparkles } from "lucide-react";
import { fileIcon } from "./fileIcons";
import { GitHubWork } from "./GitHubWork";
import { clearIssues, loadIssues, prDraft } from "./ghTasks";
import { PrReviews } from "./PrReviews";
import { PROTECTED_BRANCHES, branchSlug, cleanCommitMessage, commitPrompt, diffKind, type GitStatus } from "./git";
import { t } from "./i18n";

export function GitView({ root, visible, agents, agent, onTask, onOpenSettings }: {
  root: string; visible: boolean;
  agents: { id: string; name: string }[]; agent: string;
  /** Auftrag aus einer roten Prüfung oder einem Issue */
  onTask?: (agent: string, text: string, shown: string) => void;
  onOpenSettings?: () => void;
}) {
  const [st, setSt] = useState<GitStatus | null>(null);
  const [branches, setBranches] = useState<string[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [diff, setDiff] = useState("");
  const [message, setMessage] = useState("");
  const [newBranch, setNewBranch] = useState("");
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState("");
  const [pushes, setPushes] = useState(0);
  const [error, setError] = useState("");
  const [pr, setPr] = useState<{ title: string; body: string } | null>(null);

  const load = async () => {
    try {
      const s = await invoke<GitStatus>("git_status", { dir: root });
      setSt(s);
      if (s.isRepo) setBranches(await invoke<string[]>("git_branches", { dir: root }).catch(() => []));
    } catch (e) { setError(String(e)); }
  };
  useEffect(() => { if (visible) void load(); }, [visible, root]);
  useEffect(() => {
    if (!selected) { setDiff(""); return; }
    invoke<string>("git_diff", { dir: root, path: selected }).then(setDiff, (e) => setDiff(String(e)));
  }, [selected, st]);

  // Aktion mit Ladeanzeige und Meldung
  const act = async (label: string, fn: () => Promise<string | void>) => {
    setBusy(label); setError(""); setNote("");
    try { const msg = await fn(); if (msg) setNote(msg); await load(); }
    catch (e) { setError(String(e)); }
    setBusy("");
  };

  if (!st) return <div className="gitview"><p className="muted"><LoaderCircle size={14} className="spin" /> {t("Lese Git…")}</p></div>;
  if (!st.isRepo) {
    return (
      <div className="gitview">
        <h2><GitBranch size={18} aria-hidden="true" /> Git</h2>
        <p className="muted">{t("Dieses Projekt ist noch kein Git-Repository. Mit Git ist jeder Stand gesichert und du kannst später auf GitHub pushen.")}</p>
        <div><button className="primary-btn" disabled={!!busy} onClick={() => void act("init", async () => { await invoke("git_init", { dir: root }); return t("Git ist eingerichtet (Branch main)."); })}>{t("Git einrichten")}</button></div>
        {error && <p className="error">{error}</p>}
      </div>
    );
  }

  const onMain = PROTECTED_BRANCHES.includes(st.branch);
  const isGithub = st.remote.includes("github.com");

  return (
    <div className="gitview">
      <div className="git-top">
        <h2><GitBranch size={18} aria-hidden="true" /> Git</h2>
        <span className="git-branch-chip" title={st.upstream ? t("verfolgt {upstream}", { upstream: st.upstream }) : t("noch nicht gepusht")}><GitBranch size={13} aria-hidden="true" />{st.branch || t("(kein Branch)")}</span>
        {st.ahead > 0 && <span className="chip">{t("{n} zum Pushen", { n: st.ahead })}</span>}
        {st.behind > 0 && <span className="chip">{t("{n} neuer auf GitHub", { n: st.behind })}</span>}
        <span className="spacer" />
        <button className="icon-btn" title={t("Neu laden")} aria-label={t("Neu laden")} onClick={() => void load()}><RefreshCw size={15} /></button>
      </div>
      {st.remote ? <p className="muted small">origin: {st.remote}</p> : <p className="muted small">{t("Kein Remote eingetragen. Pushen geht erst, wenn das Repo mit GitHub verbunden ist.")}</p>}

      <div className="git-branch-row">
        <select value={st.branch} disabled={!!busy} onChange={(e) => void act("switch", () => invoke("git_switch", { dir: root, name: e.target.value, create: false }))} aria-label={t("Branch wechseln")}>
          {[...new Set([st.branch, ...branches])].filter(Boolean).map((b) => <option key={b} value={b}>{b}</option>)}
        </select>
        <input value={newBranch} onChange={(e) => setNewBranch(e.target.value)} placeholder={t("Neuer Branch, z. B. «Login-Seite bauen»")} />
        <button className="with-icon" disabled={!newBranch.trim() || !!busy} onClick={() => void act("branch", async () => {
          const name = newBranch.includes("/") || /^[a-z0-9._-]+$/.test(newBranch) ? newBranch.trim() : branchSlug(newBranch);
          await invoke("git_switch", { dir: root, name, create: true });
          setNewBranch("");
          return t("Branch «{name}» angelegt. Deine Änderungen kommen mit.", { name });
        })}><Plus size={14} aria-hidden="true" />{t("Branch anlegen")}</button>
      </div>
      {onMain && <p className="git-warn">{t("Du bist auf «{branch}». Committen geht, aber pushen nur von einem eigenen Branch. Leg oben einen an.", { branch: st.branch })}</p>}

      <div className="git-grid">
        <section className="git-files">
          <h3>{t("Änderungen")} <small className="muted">{st.files.length}</small></h3>
          {st.files.length === 0 && <p className="muted">{t("Alles gespeichert, nichts Neues.")}</p>}
          <ul>
            {st.files.map((f) => {
              const { icon: Icon, color } = fileIcon(f.path.split("/").pop() ?? f.path);
              return (
                <li key={f.path}>
                  <button className={`git-file ${selected === f.path ? "on" : ""}`} onClick={() => setSelected(selected === f.path ? null : f.path)} title={f.path}>
                    <Icon size={14} color={color} aria-hidden="true" /><span className="git-path">{f.path}</span><span className={`git-st st-${f.status}`}>{f.status}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          {st.files.length > 0 && (
            <div className="git-commit">
              <textarea rows={3} value={message} onChange={(e) => setMessage(e.target.value)} placeholder={t("Was hast du geändert? (Commit-Nachricht)")} />
              <div className="git-actions">
                <button className="with-icon" disabled={!!busy} onClick={() => void act("ki", async () => {
                  const summary = await invoke<string>("git_diff_summary", { dir: root });
                  setMessage(cleanCommitMessage(await invoke<string>("ai_suggest", { prompt: commitPrompt(summary) })));
                })}>{busy === "ki" ? <LoaderCircle size={14} className="spin" /> : <Sparkles size={14} aria-hidden="true" />}KI-Vorschlag</button>
                <button className="primary-btn with-icon" disabled={!message.trim() || !!busy} onClick={() => void act("commit", async () => {
                  await invoke("git_commit", { dir: root, message });
                  setMessage(""); setSelected(null);
                  return t("Committet.");
                })}><GitCommitHorizontal size={14} aria-hidden="true" />Committen</button>
              </div>
            </div>
          )}
        </section>

        <section className="git-diff">
          {selected ? (
            <pre>{diff.split("\n").map((l, i) => <span key={i} className={`d-${diffKind(l)}`}>{l || " "}{"\n"}</span>)}</pre>
          ) : <p className="muted git-diff-empty">{t("Datei links anklicken, um die Unterschiede zu sehen.")}</p>}
        </section>
      </div>

      <div className="git-actions git-bottom">
        <button className="with-icon" disabled={onMain || !st.remote || !!busy} title={onMain ? t("Nicht direkt auf main pushen") : ""} onClick={() => void act("push", async () => {
          const b = await invoke<string>("git_push", { dir: root });
          setPushes((n) => n + 1);
          return t("«{branch}» ist gepusht.", { branch: b });
        })}>{busy === "push" ? <LoaderCircle size={14} className="spin" /> : <CloudUpload size={14} aria-hidden="true" />}Pushen</button>
        {isGithub && !onMain && (pr === null
          ? <button className="with-icon" disabled={!!busy} onClick={() => setPr(prDraft(loadIssues(root, st.branch), message.split("\n")[0] || st.branch))}><GitPullRequest size={14} aria-hidden="true" />{t("Pull Request öffnen")}</button>
          : (
            <form className="git-pr" onSubmit={(e) => { e.preventDefault(); void act("pr", async () => {
              const url = await invoke<string>("gh_create_pr", { dir: root, title: pr.title, body: pr.body });
              setPr(null);
              clearIssues(root, st.branch);
              void invoke("browser_open", { url });
              return t("Pull Request geöffnet: {url}", { url });
            }); }}>
              <input value={pr.title} onChange={(e) => setPr({ ...pr, title: e.target.value })} placeholder="Titel" />
              <textarea rows={2} value={pr.body} onChange={(e) => setPr({ ...pr, body: e.target.value })} placeholder={t("Beschreibung (optional)")} />
              <div className="git-actions">
                <button type="button" onClick={() => setPr(null)}>Abbrechen</button>
                <button className="primary-btn with-icon" disabled={!!busy}><Check size={14} aria-hidden="true" />Erstellen</button>
              </div>
            </form>
          ))}
      </div>
      {note && <p className="ok-msg">{note}</p>}
      {isGithub && <GitHubWork root={root} branch={st.branch} head={`${st.branch}:${st.upstream}:${pushes}`} agents={agents} agent={agent} onTask={onTask} onBranch={load} onOpenSettings={onOpenSettings} />}
      {isGithub && <PrReviews root={root} />}
      {error && <p className="error">{error}{/GitHub|Anmeldung|verbunden/.test(error) && onOpenSettings && <button className="link-btn" onClick={onOpenSettings}>{t("GitHub verbinden")}</button>}</p>}
    </div>
  );
}
