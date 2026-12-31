// Git-Reiter → Pull Requests: offene PRs des Repos, Review durch Claude Code (auf Knopfdruck als Kommentar), Prüfungen,
// «Lenzo passt auf» (prWatch.ts) und Mergen. Gemergt wird nur auf Knopfdruck und nur der gezeigte Stand.
import { useState } from "react";
import { invoke } from "./invoke";
import { ExternalLink, GitMerge, ListChecks, LoaderCircle, MessageSquarePlus, RefreshCw, ScanSearch } from "lucide-react";
import { prComment, prReviewPrompt } from "./prReview";
import { checksLabel } from "./ghTasks";
import { mergeHint, mergeOpen, type PullInfo } from "./prWatch";
import { useWatch } from "./watchStore";
import { ask } from "./Ask";
import { t } from "./i18n";

interface Pull { number: number; title: string; author: string; branch: string; url: string }

export function PrReviews({ root }: { root: string }) {
  const [pulls, setPulls] = useState<Pull[] | null>(null);
  const [busy, setBusy] = useState("");
  const [reviews, setReviews] = useState<Record<number, string>>({});
  const [posted, setPosted] = useState<Record<number, string>>({});
  const [error, setError] = useState("");
  const [info, setInfo] = useState<Record<number, PullInfo>>({}), [merged, setMerged] = useState("");
  const watch = useWatch();

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label); setError("");
    try { await fn(); } catch (e) { setError(String(e)); }
    setBusy("");
  };
  const load = () => run("load", async () => setPulls(await invoke<Pull[]>("gh_pulls", { dir: root })));
  const look = (n: number) => run(`i${n}`, async () => { const v = await invoke<PullInfo>("gh_pr", { dir: root, number: n }); setInfo((x) => ({ ...x, [n]: v })); });
  const merge = async (v: PullInfo) => {
    const red = v.checks.filter((c) => c.state === "rot").length;
    if (!(await ask([t("Pull Request {n} in «{base}» mergen?", { n: v.number, base: v.base }), red ? t("Achtung, rote Prüfungen: {n}.", { n: red }) : v.checks.some((c) => c.state === "laeuft") ? t("Es laufen noch Prüfungen.") : ""].filter(Boolean).join(" "), { danger: red > 0, ok: t("Mergen") }))) return;
    void run(`m${v.number}`, async () => {
      setMerged("");
      await invoke("gh_pr_merge", { dir: root, number: v.number, sha: v.sha });
      setMerged(t("Pull Request {n} ist gemergt.", { n: v.number }));
      setInfo(({ [v.number]: _, ...rest }) => rest);
      setPulls(await invoke<Pull[]>("gh_pulls", { dir: root }));
    });
  };
  const review = (p: Pull) => run(`r${p.number}`, async () => {
    const diff = await invoke<string>("gh_pr_diff", { dir: root, number: p.number });
    const text = await invoke<string>("ai_suggest", { prompt: prReviewPrompt(p.title, diff) });
    setReviews((r) => ({ ...r, [p.number]: text.trim() }));
  });
  const post = async (p: Pull) => {
    if (!(await ask(t("Review als Kommentar in «{title}» (#{n}) auf GitHub posten? Alle mit Zugriff auf das Repo sehen ihn.", { title: p.title, n: p.number }), { ok: t("Posten") }))) return;
    void run(`c${p.number}`, async () => {
      const url = await invoke<string>("gh_pr_comment", { dir: root, number: p.number, body: prComment(reviews[p.number]) });
      setPosted((x) => ({ ...x, [p.number]: url }));
    });
  };

  return (
    <section className="pr-reviews">
      <div className="pr-head">
        <h3>{t("Pull Requests")}</h3>
        <button className="with-icon" disabled={!!busy} onClick={() => void load()}>
          {busy === "load" ? <LoaderCircle size={14} className="spin" /> : <RefreshCw size={14} aria-hidden="true" />}{pulls ? t("Neu laden") : t("Offene Pull Requests laden")}
        </button>
      </div>
      <p className="muted small">{t("Claude Code liest den Pull Request und dein Projekt und meldet Fehler, Sicherheitslücken und fehlende Tests, wichtigste zuerst. Es ändert nichts. Gepostet wird nur, wenn du auf «Als Kommentar posten» klickst.")}</p>
      {pulls && pulls.length === 0 && <p className="muted">{t("Keine offenen Pull Requests.")}</p>}
      {pulls?.map((p) => (
        <div key={p.number} className="pr-item">
          <div className="pr-row">
            <b>#{p.number} {p.title}</b>
            <span className="muted small">{p.author} · {p.branch}</span>
            <button className="icon-btn" title={t("Auf GitHub öffnen")} aria-label={t("{label} auf GitHub öffnen", { label: `#${p.number}` })} onClick={() => void invoke("browser_open", { url: p.url })}><ExternalLink size={14} /></button>
            <button className="with-icon" disabled={!!busy} onClick={() => void review(p)}>
              {busy === `r${p.number}` ? <LoaderCircle size={14} className="spin" /> : <ScanSearch size={14} aria-hidden="true" />}{busy === `r${p.number}` ? t("Prüft …") : reviews[p.number] ? t("Nochmal prüfen") : t("Prüfen")}
            </button>
            <button className="with-icon" disabled={!!busy} onClick={() => void look(p.number)}>{busy === `i${p.number}` ? <LoaderCircle size={14} className="spin" /> : <ListChecks size={14} aria-hidden="true" />}{info[p.number] ? t("Neu laden") : t("Abschliessen")}</button>
          </div>
          {info[p.number] && ((v: PullInfo) => (
            <div className="pr-end">
              <p>{v.files === 1 ? t("1 Datei") : t("{n} Dateien", { n: v.files })} <span className="plus">+{v.added}</span> <span className="minus">−{v.removed}</span> · {checksLabel(v.checks)}{v.checks.some((c) => c.state === "rot") && `: ${v.checks.filter((c) => c.state === "rot").map((c) => c.name).join(", ")}`}</p>
              {v.own && watch && <label className="pr-watch"><span className="switch"><input type="checkbox" checked={watch.on(root, v.number)} onChange={(e) => watch.set(root, v, e.target.checked)} /><span /></span><span><b>{t("Lenzo passt auf")}</b><small className="muted">{t("Wird etwas rot, behebt es ein Agent und meldet sich.")}</small></span></label>}
              <div className="pr-row"><span className="muted small pr-hint">{mergeHint(v) || t("Gemergt wird nur, wenn du klickst. Nie von selbst.")}</span><button className="primary-btn with-icon" disabled={!!busy || !mergeOpen(v)} onClick={() => void merge(v)}>{busy === `m${v.number}` ? <LoaderCircle size={14} className="spin" /> : <GitMerge size={14} aria-hidden="true" />}{t("Mergen")}</button></div>
            </div>
          ))(info[p.number])}
          {reviews[p.number] && (
            <>
              <pre className="pr-review">{reviews[p.number]}</pre>
              {posted[p.number]
                ? <p className="ok-msg">{t("Gepostet:")} <button className="link-btn" onClick={() => void invoke("browser_open", { url: posted[p.number] })}>{t("Kommentar ansehen")}</button></p>
                : <button className="with-icon" disabled={!!busy} onClick={() => post(p)}>{busy === `c${p.number}` ? <LoaderCircle size={14} className="spin" /> : <MessageSquarePlus size={14} aria-hidden="true" />}{t("Als Kommentar posten")}</button>}
            </>
          )}
        </div>
      ))}
      {merged && <p className="ok-msg">{merged}</p>}
      {error && <p className="error">{error}</p>}
    </section>
  );
}
