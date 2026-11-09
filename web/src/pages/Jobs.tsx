import { locale, t } from "../i18n";
import { useState } from "react";
import { api, CLOUD, go, when, useData, type JobInfo, type Run, type Schedule } from "../api";
import { scheduleText } from "../api";
import { Dialog, Empty, Field, Icon, Segmented, Switch, useAction } from "../ui";

// Wochentage in der eingestellten Sprache (2023-01-01 war ein Sonntag)
const days = () => Array.from({ length: 7 }, (_, i) => new Date(2023, 0, 1 + i).toLocaleDateString(locale(), { weekday: "long" }));

interface Draft {
  name: string; repoId: string; agentId: string; packages: string[]; step: "next" | "latest";
  maxPackages: number; schedule: Schedule; enabled: boolean;
}

function ScheduleEditor({ value, onChange }: { value: Schedule; onChange: (s: Schedule) => void }) {
  // In der Cloud weckt Vercel Lenzo nur einmal am Tag (06:00 Schweizer Zeit), Uhrzeit und Intervall gibt es dort nicht
  const time = CLOUD ? "06:00" : "time" in value ? value.time : "06:00";
  const kinds: [Schedule["kind"], string][] = [["manual", t("Nur von Hand")], ["daily", t("Täglich")], ["weekly", t("Wöchentlich")]];
  return (
    <div className="stack" style={{ gap: 10 }}>
      <Segmented value={value.kind} onChange={(kind) => onChange(
        kind === "manual" ? { kind } : kind === "interval" ? { kind, hours: 24 }
          : kind === "daily" ? { kind, time } : { kind, day: 1, time },
      )} options={CLOUD ? kinds : [...kinds, ["interval", t("Intervall")]]} />
      {CLOUD && value.kind !== "manual" && <div className="faint small">{t("Läuft morgens zwischen 6 und 7 Uhr (Schweizer Zeit).")}</div>}
      {CLOUD && value.kind === "weekly" && (
        <div className="row"><span className="muted">{t("jeden")}</span>
          <select value={value.day} onChange={(e) => onChange({ ...value, day: Number(e.target.value) })} style={{ width: 150 }}>
            {days().map((d, i) => <option key={i} value={i}>{d}</option>)}
          </select></div>
      )}
      {!CLOUD && value.kind === "daily" && (
        <div className="row"><span className="muted">{t("um")}</span>
          <input type="time" value={value.time} onChange={(e) => onChange({ ...value, time: e.target.value })} style={{ width: 120 }} /></div>
      )}
      {!CLOUD && value.kind === "weekly" && (
        <div className="row"><span className="muted">{t("jeden")}</span>
          <select value={value.day} onChange={(e) => onChange({ ...value, day: Number(e.target.value) })} style={{ width: 150 }}>
            {days().map((d, i) => <option key={i} value={i}>{d}</option>)}
          </select>
          <span className="muted">{t("um")}</span>
          <input type="time" value={value.time} onChange={(e) => onChange({ ...value, time: e.target.value })} style={{ width: 120 }} /></div>
      )}
      {!CLOUD && value.kind === "interval" && (
        <div className="row"><span className="muted">{t("alle")}</span>
          <input type="number" min={1} max={720} value={value.hours} onChange={(e) => onChange({ ...value, hours: Number(e.target.value) })} style={{ width: 90 }} />
          <span className="muted">{t("Stunden")}</span></div>
      )}
      {!CLOUD && value.kind !== "manual" && <div className="faint small">{t("Läuft nur, solange der Server läuft. Verpasste Termine werden beim nächsten Start einmal nachgeholt.")}</div>}
    </div>
  );
}

function JobDialog({ job, onClose }: { job?: JobInfo; onClose: () => void }) {
  const { repos, agents, reload } = useData();
  const [d, setD] = useState<Draft>(job ?? {
    name: "", repoId: repos[0]?.id ?? "", agentId: agents[0]?.id ?? "", packages: [], step: "next",
    maxPackages: 3, schedule: { kind: "weekly", day: 1, time: "06:00" }, enabled: true,
  });
  const [pkgText, setPkgText] = useState((job?.packages ?? []).join(", "));
  const [which, setWhich] = useState<"all" | "some">(job && job.packages.length ? "some" : (job ? "all" : "some"));
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));
  const { busy, run } = useAction();

  const save = async () => {
    const body = { ...d, packages: which === "all" ? [] : pkgText.split(/[\s,]+/).filter(Boolean) };
    const ok = await run(() => (job ? api.put(`/api/jobs/${job.id}`, body) : api.post("/api/jobs", body)), t("Job gespeichert"));
    if (ok) { await reload(); onClose(); }
  };

  return (
    <Dialog wide title={job ? t("Job «{name}» bearbeiten", { name: job.name }) : t("Neuer Job")} onClose={onClose} footer={<>
      <button className="btn" onClick={onClose}>{t("Abbrechen")}</button>
      <button className="btn primary" disabled={busy || !d.name.trim() || !d.repoId || (which === "some" && !pkgText.trim())} onClick={save}>{t("Speichern")}</button>
    </>}>
      <div className="form">
        <Field label={t("Name")}><input value={d.name} onChange={(e) => set("name", e.target.value)} placeholder={t("z. B. EMBERFALL – Three.js wöchentlich")} autoFocus /></Field>
        <div className="form-row">
          <Field label={t("Repo")}>
            <select value={d.repoId} onChange={(e) => set("repoId", e.target.value)}>
              {repos.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </Field>
          <Field label={t("Agent")}>
            <select value={d.agentId} onChange={(e) => set("agentId", e.target.value)}>
              {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </Field>
        </div>
        <div className="field">
          <span className="label">{t("Welche Pakete")}</span>
          <Segmented value={which} onChange={setWhich} options={[["some", t("Bestimmte Pakete")], ["all", t("Alle veralteten")]]} />
          {which === "some"
            ? <input value={pkgText} onChange={(e) => setPkgText(e.target.value)} placeholder={t("three, ws   (oder three@0.175.0)")} className="mono" />
            : <div className="row"><span className="muted">{t("höchstens")}</span>
                <input type="number" min={1} max={50} value={d.maxPackages} onChange={(e) => set("maxPackages", Number(e.target.value))} style={{ width: 80 }} />
                <span className="muted">{t("Pakete pro Auslösung (alphabetisch)")}</span></div>}
        </div>
        <div className="field">
          <span className="label">{t("Wie weit pro Lauf")}</span>
          <Segmented value={d.step} onChange={(v) => set("step", v)} options={[["next", t("Nächste Version")], ["latest", t("Gleich die neueste")]]} />
          <span className="hint">{t("«Nächste Version» macht kleine Schritte: weniger Breaking Changes pro Lauf, besser prüfbar.")}</span>
        </div>
        <div className="field"><span className="label">{t("Zeitplan")}</span><ScheduleEditor value={d.schedule} onChange={(s) => set("schedule", s)} /></div>
      </div>
    </Dialog>
  );
}

export function Jobs() {
  const { jobs, repos, agents, runs, reload } = useData();
  const [editing, setEditing] = useState<JobInfo | "new" | null>(null);
  const { busy, run } = useAction();

  const toggle = async (j: JobInfo, enabled: boolean) => {
    const { id: _id, createdAt: _c, scheduleText: _s, lastRunAt: _l, nextRunAt: _n, lastNote: _note, ...rest } = j;
    if (await run(() => api.put(`/api/jobs/${j.id}`, { ...rest, enabled }), enabled ? t("Job aktiviert") : t("Job pausiert"))) await reload();
  };
  const trigger = async (j: JobInfo) => {
    const started = await run(() => api.post<Run[]>(`/api/jobs/${j.id}/run`));
    if (started?.length === 1) go(`/runs/${started[0].id}`);
    else if (started) await reload();
  };
  const remove = async (j: JobInfo) => {
    if (!confirm(t("Job «{name}» löschen? Bisherige Läufe bleiben erhalten.", { name: j.name }))) return;
    if (await run(() => api.del(`/api/jobs/${j.id}`), t("Gelöscht"))) await reload();
  };

  const canCreate = repos.length > 0;
  return (
    <>
      <div className="page-head">
        <h1>{t("Jobs & Zeitplan")}</h1>
        <span className="sub">{t("Was wann automatisch aktualisiert wird")}</span>
        <div className="actions"><button className="btn primary" disabled={!canCreate} onClick={() => setEditing("new")}><Icon name="plus" />{" "}{t("Neuer Job")}</button></div>
      </div>

      {jobs.length === 0 && (
        <div className="card"><Empty lens title={t("Noch keine Jobs")} action={canCreate
          ? <button className="btn primary" onClick={() => setEditing("new")}><Icon name="plus" />{" "}{t("Job anlegen")}</button>
          : <a className="btn primary" href="#/repos">{t("Zuerst ein Repo hinzufügen")}</a>}>
          {t("Ein Job sagt: welches Repo, welche Pakete, welcher Agent und wie oft.")}
        </Empty></div>
      )}

      {jobs.length > 0 && (
        <div className="card">
          <div className="table-wrap">
            <table>
              <thead><tr><th>{t("Aktiv")}</th><th>{t("Job")}</th><th>{t("Pakete")}</th><th className="hide-sm">{t("Agent")}</th><th>{t("Zeitplan")}</th><th>{t("Nächster Lauf")}</th><th className="hide-sm">{t("Zuletzt")}</th><th /></tr></thead>
              <tbody>
                {jobs.map((j) => {
                  const last = runs.find((r) => r.jobId === j.id);
                  return (
                    <tr key={j.id}>
                      <td><Switch checked={j.enabled} onChange={(v) => toggle(j, v)} label={t("Job aktiv")} /></td>
                      <td><div style={{ fontWeight: 500 }}>{j.name}</div><div className="small muted">{repos.find((r) => r.id === j.repoId)?.name}</div></td>
                      <td>
                        {j.packages.length ? <div className="chips">{j.packages.map((p) => <span key={p} className="tag">{p}</span>)}</div>
                          : <span className="badge blue">alle veralteten (max. {j.maxPackages})</span>}
                        <div className="small faint">{j.step === "next" ? t("nächste Version") : t("neueste Version")}</div>
                      </td>
                      <td className="hide-sm muted">{agents.find((a) => a.id === j.agentId)?.name}</td>
                      <td className="nowrap">{scheduleText(j.schedule)}</td>
                      <td className="nowrap">{j.enabled && j.nextRunAt ? when(j.nextRunAt) : <span className="faint">–</span>}</td>
                      <td className="hide-sm small">
                        {last ? <a href={`#/runs/${last.id}`}>{when(last.createdAt)}</a> : <span className="faint">{t("nie")}</span>}
                        {j.lastNote && <div className="faint">{j.lastNote}</div>}
                      </td>
                      <td className="num nowrap">
                        <button className="btn sm" disabled={busy} onClick={() => trigger(j)}><Icon name="play" size={12} />{" "}{t("Jetzt")}</button>{" "}
                        <button className="btn ghost sm" onClick={() => setEditing(j)} aria-label={t("Bearbeiten")}><Icon name="edit" size={14} /></button>
                        <button className="btn ghost sm danger" onClick={() => remove(j)} aria-label={t("Löschen")}><Icon name="trash" size={14} /></button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {editing && <JobDialog job={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />}
    </>
  );
}
