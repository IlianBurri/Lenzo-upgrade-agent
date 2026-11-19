// Startseite «Heute» in der Cloud: wo der Bauplan steht, was gerade läuft, Desktop-App.
import { useEffect, useState } from "react";
import { api, isActive, scheduleText, useData, when } from "../api";
import { DesktopDownload } from "../DesktopDownload";
import { useMe } from "../me";
import { t } from "../i18n";
import { Icon } from "../ui";
import { stepDone, STEPS, type Blueprint } from "../../../src/cloud/blueprint";

export function Today() {
  const me = useMe();
  const { runs, jobs, repos } = useData();
  const [bp, setBp] = useState<Blueprint | null>(null);
  useEffect(() => { api.get<Blueprint>("/api/blueprint").then(setBp, () => undefined); }, []);

  const done = bp ? STEPS.filter((s) => stepDone(bp, s.id)).length : 0;
  const active = runs.filter(isActive);
  const next = jobs.filter((j) => j.enabled && j.nextRunAt).sort((a, b) => a.nextRunAt!.localeCompare(b.nextRunAt!))[0];

  return (
    <>
      <div className="page-head">
        <h1>{me ? t("Hallo {name}", { name: me.login }) : t("Heute")}</h1>
        <span className="sub">{t("Was ansteht, auf einen Blick.")}</span>
      </div>

      <div className="grid-2" style={{ marginBottom: 16 }}>
        <section className="card" aria-labelledby="today-plan">
          <div className="card-head"><h2 id="today-plan">{t("Bauplan")}</h2>{bp && <span className="right small muted">{t("{d} von {n} Schritten", { d: done, n: STEPS.length })}</span>}</div>
          <div className="card-body stack" style={{ gap: 10 }}>
            <p style={{ margin: 0 }}><b>{bp?.name || t("Noch ohne Namen")}</b></p>
            <div className="share-bar" role="progressbar" aria-valuemin={0} aria-valuemax={STEPS.length} aria-valuenow={done} aria-label={t("Fortschritt im Bauplan")}>
              <div style={{ width: `${(done / STEPS.length) * 100}%`, background: "var(--accent)" }} />
            </div>
            <div className="row"><a className="btn primary" href="#/plan">{done ? t("Weiterplanen") : t("Bauplan starten")} <Icon name="arrow" /></a></div>
          </div>
        </section>

        <section className="card" aria-labelledby="today-manage">
          <div className="card-head"><h2 id="today-manage">{t("Managen")}</h2><div className="actions"><a href="#/upgrades" className="small">{t("Alles ansehen")}</a></div></div>
          {active.map((r) => (
            <a key={r.id} href={`#/runs/${r.id}`} className="list-item" style={{ color: "inherit", textDecoration: "none" }}>
              {r.status === "running" ? <span className="spinner" /> : <span className="badge">{t("Wartet")}</span>}
              <span className="pkg">{r.pkg}</span>
              <span className="muted small">{repos.find((x) => x.id === r.repoId)?.name}</span>
            </a>
          ))}
          {next && (
            <div className="list-item">
              <Icon name="jobs" /><span>{next.name}</span><span className="muted small">{scheduleText(next.schedule)}</span>
              <span className="right small nowrap">{when(next.nextRunAt)}</span>
            </div>
          )}
          {!active.length && !next && <div className="card-body muted">{repos.length ? t("Nichts in Arbeit, kein Lauf geplant.") : t("Noch kein Repo verbunden.")}</div>}
        </section>
      </div>

      <DesktopDownload admin={!!me?.admin} />
    </>
  );
}
