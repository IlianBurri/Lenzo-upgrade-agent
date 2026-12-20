// Git-Reiter → GitHub: Prüfungen des letzten Pushs (rote behebt ein Agent) und offene Issues als Auftrag (Regeln in ghTasks.ts).
import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { CircleCheck, CircleDashed, CircleMinus, CircleX, ExternalLink, LoaderCircle, RefreshCw } from "lucide-react";
import { PROTECTED_BRANCHES } from "./git";
import { checkPrompt, checkShown, checksLabel, issueBranch, issuePrompt, issueShown, linkIssue, logExcerpt, sortChecks, type GhCheck, type GhChecks, type GhIssue } from "./ghTasks";
import { t } from "./i18n";

const ICON = { gut: CircleCheck, rot: CircleX, laeuft: CircleDashed, egal: CircleMinus };
const WORD = { gut: t("bestanden"), rot: t("fehlgeschlagen"), laeuft: t("läuft noch"), egal: t("übersprungen") };

export function GitHubWork({ root, branch, head, agents, agent: first, onTask, onBranch, onOpenSettings }: {
  root: string; branch: string;
  /** Ändert sich nach Push oder Branchwechsel: dann die Prüfungen neu laden */
  head: string;
  agents: { id: string; name: string }[];
  /** Mit wem du gerade sprichst */
  agent: string;
  /** Fehlt, solange keine Aufträge möglich sind */
  onTask?: (agent: string, text: string, shown: string) => void;
  onBranch: () => Promise<void>;
  onOpenSettings?: () => void;
}) {
  const [agent, setAgent] = useState(agents.some((a) => a.id === first) ? first : agents[0]?.id ?? "");
  const [checks, setChecks] = useState<GhChecks | null>(null);
  const [issues, setIssues] = useState<GhIssue[] | null>(null);
  const [open, setOpen] = useState(0);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const name = agents.find((a) => a.id === agent)?.name ?? "Allgemein";
  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label); setError("");
    try { await fn(); } catch (e) { setError(String(e)); }
    setBusy("");
  };
  const turn = useRef(0);
  const loadChecks = async () => { const n = ++turn.current; const c = await invoke<GhChecks>("gh_checks", { dir: root }); if (n === turn.current) setChecks(c); };
  // Beim Öffnen still laden. Ohne Anmeldung bei GitHub steht hier nur der Knopf.
  useEffect(() => { setChecks(null); loadChecks().catch(() => {}); return () => { turn.current++; }; }, [root, head]);

  const fix = (c: GhCheck) => run(`c${c.id}`, async () => {
    // Ohne Ausgabe geht es auch: dann bekommt der Agent die Zusammenfassung oder die Adresse
    const log = c.log ? logExcerpt(await invoke<string>("gh_check_log", { dir: root, id: c.id }).catch(() => "")) : "";
    onTask?.(agent, checkPrompt(c, checks!, log), checkShown(c));
  });
  const start = (i: GhIssue) => run(`i${i.number}`, async () => {
    let on = branch;
    if (PROTECTED_BRANCHES.includes(branch)) {
      on = issueBranch(i);
      const all = await invoke<string[]>("git_branches", { dir: root });
      await invoke("git_switch", { dir: root, name: on, create: !all.includes(on) });
      await onBranch();
    }
    linkIssue(root, on, i);
    onTask?.(agent, issuePrompt(i), issueShown(i));
  });
  const link = (url: string, label: string) => <button className="icon-btn" title={t("Auf GitHub öffnen")} aria-label={t("{label} auf GitHub öffnen", { label })} onClick={() => void invoke("browser_open", { url })}><ExternalLink size={14} aria-hidden="true" /></button>;
  const spin = <LoaderCircle size={14} className="spin" aria-hidden="true" />;
  const list = checks?.checks ? sortChecks(checks.checks) : [];

  return (
    <section className="pr-reviews gh-work">
      <div className="pr-head">
        <h3>{t("Prüfungen auf GitHub")}</h3>
        <button className="with-icon" disabled={!!busy} onClick={() => void run("checks", loadChecks)}>{busy === "checks" ? spin : <RefreshCw size={14} aria-hidden="true" />}{checks ? t("Neu laden") : t("Prüfungen laden")}</button>
      </div>
      {checks && <p className="muted small">{checks.checks === null ? t("Dieser Branch ist noch nicht auf GitHub. Nach dem Pushen stehen hier seine Prüfungen.") : `${checksLabel(checks.checks)} · ${t("letzter Push")}, ${checks.sha.slice(0, 7)}`}</p>}
      {list.length > 0 && (
        <ul className="gh-list">
          {list.map((c) => {
            const Icon = ICON[c.state];
            return (
              <li key={`${c.id}:${c.name}`} className={`is-${c.state}`}>
                <Icon size={15} aria-label={WORD[c.state]} /><span className="gh-title">{c.name}</span>
                {c.url && link(c.url, c.name)}
                {c.state === "rot" && onTask && <button disabled={!!busy} className="with-icon" title={t("{name} bekommt die Ausgabe und behebt die Ursache", { name })} onClick={() => void fix(c)}>{busy === `c${c.id}` && spin}{t("Beheben lassen")}</button>}
              </li>
            );
          })}
        </ul>
      )}

      <div className="pr-head">
        <h3>Issues</h3>
        <button className="with-icon" disabled={!!busy} onClick={() => void run("issues", async () => setIssues(await invoke<GhIssue[]>("gh_issues", { dir: root })))}>{busy === "issues" ? spin : <RefreshCw size={14} aria-hidden="true" />}{issues ? t("Neu laden") : t("Offene Issues laden")}</button>
      </div>
      {issues?.length === 0 && <p className="muted small">{t("Keine offenen Issues.")}</p>}
      {issues && issues.length > 0 && (
        <>
          <p className="muted small">{PROTECTED_BRANCHES.includes(branch) ? t("Lenzo legt dafür einen eigenen Branch an.") : t("Die Arbeit kommt auf den Branch «{branch}».", { branch })} {t("Wenn du übernommen, committet und gepusht hast, ist der Pull Request schon vorbereitet.")}</p>
          <ul className="gh-list">
            {issues.map((i) => (
              <li key={i.number}>
                <span className="muted gh-no">#{i.number}</span>
                <button className="gh-title" aria-expanded={open === i.number} onClick={() => setOpen(open === i.number ? 0 : i.number)}>{i.title}{i.labels.map((l) => <small key={l} className="muted">{l}</small>)}</button>
                {link(i.url, `#${i.number}`)}
                {onTask && <button disabled={!!busy} className="with-icon" onClick={() => void start(i)}>{busy === `i${i.number}` && spin}{t("Umsetzen lassen")}</button>}
                {open === i.number && <p className="gh-body">{i.body.trim() || t("Keine Beschreibung.")}<small className="muted">{t("von {name}", { name: i.author })}</small></p>}
              </li>
            ))}
          </ul>
        </>
      )}
      {onTask && (list.some((c) => c.state === "rot") || !!issues?.length) && (
        <label className="gh-who">{t("Aufträge gehen an")}<select value={agent} onChange={(e) => setAgent(e.target.value)}>{agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
      )}
      {error && <p className="error">{error}{/verbunden|Anmeldung|verbinden/.test(error) && onOpenSettings && <button className="link-btn" onClick={onOpenSettings}>{t("GitHub verbinden")}</button>}</p>}
    </section>
  );
}
