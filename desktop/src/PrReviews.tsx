// Git-Reiter → Pull Requests prüfen: offene PRs des Repos, Review durch Claude Code, auf Knopfdruck als Kommentar posten.
import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ExternalLink, LoaderCircle, MessageSquarePlus, RefreshCw, ScanSearch } from "lucide-react";
import { prComment, prReviewPrompt } from "./prReview";
import { ask } from "./Ask";
import { t } from "./i18n";

interface Pull { number: number; title: string; author: string; branch: string; url: string }

export function PrReviews({ root }: { root: string }) {
  const [pulls, setPulls] = useState<Pull[] | null>(null);
  const [busy, setBusy] = useState("");
  const [reviews, setReviews] = useState<Record<number, string>>({});
  const [posted, setPosted] = useState<Record<number, string>>({});
  const [error, setError] = useState("");

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label); setError("");
    try { await fn(); } catch (e) { setError(String(e)); }
    setBusy("");
  };
  const load = () => run("load", async () => setPulls(await invoke<Pull[]>("gh_pulls", { dir: root })));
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
        <h3>{t("Pull Requests prüfen")}</h3>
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
          </div>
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
      {error && <p className="error">{error}</p>}
    </section>
  );
}
