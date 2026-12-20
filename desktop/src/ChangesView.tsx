// Live-Team, Teil 3: was alle gerade ändern. Pro Person Branch und Dateien (mit Agent), Diff auf Klick, Warnung bei
// gleicher Datei. Oben der eigene Stand mit dem Knopf für den eigenen Branch.
import { useEffect, useState } from "react";
import { AlertTriangle, GitBranch, LoaderCircle, X } from "lucide-react";
import { diffLines, isShared, personalBranch, type FileChange, type MemberChanges, type Overlap } from "./liveChanges";
import { t } from "./i18n";

export interface ChangesProps {
  myName: string;
  mine: { branch: string; files: FileChange[] } | null;
  others: { member: string; name: string; online: boolean; changes?: MemberChanges }[];
  overlaps: Overlap[];
  diff: { member: string; path: string; diff: string } | null;
  onDiff: (member: string, path: string) => void;
  onBranch: () => Promise<void>;
  onClose: () => void;
}

export function ChangesView({ myName, mine, others, overlaps, diff, onDiff, onBranch, onClose }: ChangesProps) {
  const [open, setOpen] = useState<{ member: string; path: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, []);
  const hot = new Set(overlaps.map((o) => o.path));
  const own = personalBranch(myName);
  const show = (member: string, path: string) => { setOpen({ member, path }); onDiff(member, path); };
  const loaded = open && diff && diff.member === open.member && diff.path === open.path ? diff.diff : null;

  return (
    <div className="agent-layer open changes-layer">
      <div className="agent-backdrop" onClick={onClose} />
      <section className="agent-window changes-window" role="dialog" aria-modal="true" aria-label={t("Änderungen im Team")}>
        <header className="live-head">
          <GitBranch size={18} aria-hidden="true" /><b>{t("Änderungen im Team")}</b><span className="spacer" />
          <button className="icon-btn" title={t("Schliessen (Esc)")} aria-label={t("Schliessen")} onClick={onClose}><X size={16} /></button>
        </header>
        <div className="changes-body">
          <div className="changes-list">
            {overlaps.length > 0 && (
              <div className="live-conflict-box" role="alert">
                <AlertTriangle size={16} aria-hidden="true" />
                <div>
                  <b>{t("Gleiche Dateien")}</b>
                  {overlaps.map((o) => <p key={o.path}><code>{o.path}</code>: {o.others.map((x) => `${x.name}${x.by ? ` (${x.by})` : ""}`).join(", ")} {t("und du")}{o.mine ? ` (${o.mine})` : ""}</p>)}
                  <small className="muted">{t("Sprecht euch ab, wer weitermacht, sonst gibt es beim Zusammenführen Konflikte.")}</small>
                </div>
              </div>
            )}

            <div className="changes-member">
              <div className="changes-head"><b>{t("Du")}</b><code className="changes-branch">{mine?.branch || t("kein Git")}</code></div>
              {mine && isShared(mine.branch) && (
                <div className="changes-hint">
                  <span>{t("Im Team arbeitet jeder auf einem eigenen Branch. Deine Änderungen kommen mit.")}</span>
                  <button className="primary-btn" disabled={busy} onClick={() => { setBusy(true); setError(""); onBranch().catch((e) => setError(String(e))).finally(() => setBusy(false)); }}>
                    {busy ? "Lege an…" : `Eigenen Branch ${own} anlegen`}
                  </button>
                </div>
              )}
              <FileList files={mine?.files ?? []} hot={hot} empty={t("Noch keine Änderungen.")} />
            </div>

            {others.map((o) => (
              <div key={o.member} className="changes-member">
                <div className="changes-head">
                  <span className={`live-online-dot ${o.online ? "on" : ""}`} aria-hidden="true" /><b>{o.name}</b>
                  <code className="changes-branch">{o.changes?.branch ?? "…"}</code>
                </div>
                <FileList files={o.changes?.files ?? []} hot={hot} empty={o.changes ? t("Keine Änderungen.") : o.online ? t("Wartet auf den Stand…") : t("Offline.")}
                  active={open?.member === o.member ? open.path : undefined} onPick={(p) => show(o.member, p)} />
              </div>
            ))}
            {error && <p className="error">{error}</p>}
          </div>

          <div className="changes-diff" aria-live="polite">
            {!open ? <p className="muted changes-empty">{t("Klick auf eine Datei von jemand anderem, um seine Änderung zu sehen.")}</p>
              : loaded === null ? <p className="muted changes-empty"><LoaderCircle size={16} className="spin" aria-hidden="true" /> {t("Hole die Änderung…")}</p>
              : (
                <>
                  <div className="changes-diff-head"><code>{open.path}</code><span className="muted"> · {others.find((o) => o.member === open.member)?.name}</span></div>
                  <pre className="diff">{diffLines(loaded).map((l, i) => <span key={i} className={`dl ${l.kind}`}>{l.text}{"\n"}</span>)}</pre>
                </>
              )}
          </div>
        </div>
      </section>
    </div>
  );
}

function FileList({ files, hot, empty, active, onPick }: { files: FileChange[]; hot: Set<string>; empty: string; active?: string; onPick?: (path: string) => void }) {
  if (!files.length) return <p className="muted changes-none">{empty}</p>;
  return (
    <ul className="changes-files">
      {files.map((f) => {
        const body = <><span className={`changes-status s-${f.status.trim()[0] ?? "M"}`}>{f.status.trim() === "??" ? "N" : f.status.trim()[0]}</span><span className="changes-path">{f.path}</span>{f.by && <small className="muted">{f.by}</small>}{hot.has(f.path) && <AlertTriangle size={13} className="changes-hot" aria-label={t("Ändert auch jemand anders")} />}</>;
        return <li key={f.path}>{onPick ? <button className={active === f.path ? "on" : ""} onClick={() => onPick(f.path)}>{body}</button> : <div>{body}</div>}</li>;
      })}
    </ul>
  );
}
