// Chat-Builder: links der Chat, rechts die Vorschau. Code bleibt verborgen.
// Jede Nachricht ist ein Lauf auf dem Branch relvo/vorschau, Vercel baut daraus die Vorschau.
import { useEffect, useRef, useState } from "react";
import { api, go, isActive, money, when, type Repo, type Run } from "../api";
import { t } from "../i18n";
import { Empty, Icon, Segmented, useAction } from "../ui";

interface Deploy { url: string; state: "building" | "ready" | "error"; branch: string; createdAt: string }
interface Project extends Repo { costUsd?: number }
interface ProjectView { project: Project; runs: Run[]; costUsd: number; preview: Deploy | null; published: Deploy | null }

const DEVICES = { desktop: "100%", tablet: "768px", phone: "390px" } as const;

/** Liste aller Builder-Projekte und «Neues Projekt» */
export function BuilderList() {
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const { busy, run } = useAction();
  useEffect(() => { api.get<Project[]>("/api/builder/projects").then(setProjects, (e) => setError(e.message)); }, []);

  const create = async () => {
    const p = await run(() => api.post<Project>("/api/builder/projects", { name: name.trim() }), t("Projekt angelegt"));
    if (p) go(`/builder/${p.id}`);
  };

  if (error) return <div className="card"><Empty title={t("Der Builder ist nicht verfügbar")}>{error}</Empty></div>;
  return (
    <>
      <div className="page-head">
        <h1>{t("Builder")}</h1>
        <span className="sub">{t("Beschreib im Chat, was du willst. Lenzo baut es und hält es aktuell.")}</span>
      </div>
      <form className="card builder-new" onSubmit={(e) => { e.preventDefault(); void create(); }}>
        <div className="card-body row">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("Name, zum Beispiel Café Sonne")} aria-label={t("Name des Projekts")} maxLength={60} />
          <button className="btn primary" disabled={busy || !name.trim()}>
            {busy ? <><span className="spinner" /> {t("Lege an … (etwa 30 Sekunden)")}</> : <><Icon name="plus" /> {t("Neue Website")}</>}
          </button>
        </div>
      </form>
      {!projects ? <div className="muted"><span className="spinner" /> {t("Lade …")}</div>
        : projects.length === 0 ? <div className="card"><Empty title={t("Noch kein Projekt")}>{t("Gib oben einen Namen ein und leg los.")}</Empty></div>
          : (
            <div className="builder-grid">
              {projects.map((p) => (
                <a key={p.id} className="card builder-card" href={`#/builder/${p.id}`}>
                  <strong>{p.name}</strong>
                  <span className="muted small">{p.builder?.publishedAt ? t("Veröffentlicht {when}", { when: when(p.builder.publishedAt) }) : t("Noch nicht veröffentlicht")}</span>
                  <span className="faint small">{t("KI-Kosten bisher: {cost}", { cost: money(p.costUsd ?? 0) })}</span>
                </a>
              ))}
            </div>
          )}
    </>
  );
}

/** Erster Absatz des Reports als Antwort im Chat, ohne Überschriften und Markdown-Zeichen */
function Reply({ run }: { run: Run }) {
  const [text, setText] = useState("");
  useEffect(() => {
    if (isActive(run) || run.status === "error") return;
    api.get<{ report?: string }>(`/api/runs/${run.id}`).then((r) => {
      const para = (r.report ?? "").split(/\n\s*\n/).map((s) => s.trim()).find((s) => s && !s.startsWith("#"));
      setText((para ?? "").replace(/[*_`>#]/g, "").slice(0, 600));
    }, () => undefined);
  }, [run.id, run.status]);

  if (isActive(run)) return <div className="bubble bubble--agent"><span className="spinner" /> {t("Lenzo baut … das dauert meist ein paar Minuten.")}</div>;
  if (run.status === "error") return <div className="bubble bubble--agent bubble--error">{run.error ?? t("Das hat nicht geklappt. Versuch es nochmal.")}</div>;
  return (
    <div className="bubble bubble--agent">
      {text || (run.status === "green" ? t("Fertig. Die Vorschau wird aktualisiert.") : t("Fertig, aber nicht alles hat geklappt. Schau dir die Vorschau an."))}
      <a className="faint small" href={`#/runs/${run.id}`}>{t("Details")}</a>
    </div>
  );
}

export function BuilderProject({ id }: { id: string }) {
  const [view, setView] = useState<ProjectView | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [device, setDevice] = useState<keyof typeof DEVICES>("desktop");
  const [frameKey, setFrameKey] = useState(0);
  const { busy, run } = useAction();
  const end = useRef<HTMLDivElement>(null);

  const load = () => api.get<ProjectView>(`/api/builder/projects/${id}`).then((v) => { setView(v); setError(""); }, (e) => setError(e.message));
  const working = !!view?.runs.some(isActive);
  const building = view?.preview?.state === "building";
  useEffect(() => { void load(); }, [id]);
  // Solange Lenzo arbeitet oder Vercel baut, öfter nachfragen
  useEffect(() => {
    const timer = setInterval(() => void load(), working || building ? 5000 : 20000);
    return () => clearInterval(timer);
  }, [id, working, building]);
  // Neue Vorschau: das Fenster neu laden
  useEffect(() => { setFrameKey((k) => k + 1); }, [view?.preview?.url]);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [view?.runs.length]);

  const send = async () => {
    if (await run(() => api.post(`/api/builder/projects/${id}/chat`, { message: message.trim() }))) { setMessage(""); await load(); }
  };
  const publish = async () => {
    if (await run(() => api.post(`/api/builder/projects/${id}/publish`), t("Veröffentlicht. Die Seite ist in etwa einer Minute online."))) await load();
  };

  if (error) return <div className="card"><Empty title={t("Projekt nicht gefunden")} action={<a className="btn" href="#/builder">{t("Zu den Projekten")}</a>}>{error}</Empty></div>;
  if (!view) return <div className="muted"><span className="spinner" /> {t("Lade …")}</div>;
  const { project, runs, preview } = view;
  const live = project.builder?.productionUrl;

  return (
    <div className="builder">
      <section className="builder-chat card" aria-label={t("Chat")}>
        <div className="card-head">
          <a href="#/builder" className="back"><Icon name="left" size={14} /></a>
          <h2>{project.name}</h2>
          <span className="faint small right">{t("KI-Kosten: {cost}", { cost: money(view.costUsd) })}</span>
        </div>
        <div className="builder-chat__log">
          {runs.length === 0 && <p className="muted">{t("Beschreib deine Website: Wofür ist sie, was soll draufstehen, wie soll sie wirken? Zum Beispiel: Eine Landingpage für ein Café mit Öffnungszeiten und Karte.")}</p>}
          {runs.map((r, i) => (
            <div key={r.id} className="builder-turn">
              <div className="bubble bubble--me">{r.task}</div>
              <Reply run={r} />
              {r.commit && <span className="faint small builder-version">{t("Version {n}", { n: i + 1 })}</span>}
            </div>
          ))}
          <div ref={end} />
        </div>
        <form className="builder-chat__input" onSubmit={(e) => { e.preventDefault(); void send(); }}>
          <textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={3} maxLength={4000} aria-label={t("Nachricht an Lenzo")}
            placeholder={working ? t("Lenzo arbeitet noch …") : t("Was soll Lenzo ändern oder bauen?")}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); if (message.trim() && !working) void send(); } }} />
          <button className="btn primary" disabled={busy || working || !message.trim()}>{t("Senden")}</button>
        </form>
      </section>

      <section className="builder-preview card" aria-label={t("Vorschau")}>
        <div className="card-head builder-preview__bar">
          <Segmented value={device} onChange={setDevice} options={[["desktop", t("Desktop")], ["tablet", t("Tablet")], ["phone", t("Handy")]]} />
          <span className="small muted">
            {!preview ? t("Noch keine Vorschau") : preview.state === "building" ? <><span className="spinner" /> {t("Vorschau wird gebaut …")}</>
              : preview.state === "error" ? t("Die Vorschau konnte nicht gebaut werden") : t("Vorschau bereit")}
          </span>
          <div className="row right">
            {preview && <a className="btn sm ghost" href={preview.url} target="_blank" rel="noreferrer">{t("In neuem Tab")}</a>}
            {live && project.builder?.publishedAt && <a className="btn sm" href={live} target="_blank" rel="noreferrer">{t("Live ansehen")}</a>}
            <button className="btn sm primary" disabled={busy || working || runs.length === 0} onClick={publish}>{t("Veröffentlichen")}</button>
          </div>
        </div>
        <div className="builder-preview__stage">
          {preview?.state === "ready"
            ? <iframe key={frameKey} src={preview.url} title={t("Vorschau von {name}", { name: project.name })} style={{ width: DEVICES[device] }} />
            : <Empty title={runs.length ? t("Die Vorschau erscheint, sobald Vercel fertig gebaut hat") : t("Hier erscheint deine Website")} />}
        </div>
      </section>
    </div>
  );
}
