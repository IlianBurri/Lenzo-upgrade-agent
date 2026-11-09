// Chat-Builder: links der Chat, rechts die Vorschau. Code bleibt verborgen.
// Jede Nachricht ist ein Lauf auf dem Branch relvo/vorschau, Vercel baut daraus die Vorschau.
import { useEffect, useRef, useState } from "react";
import qrcode from "qrcode-generator";
import { api, duration, go, isActive, money, useData, when, type LogLine, type Repo, type Run } from "../api";
import { t } from "../i18n";
import { useToast, Dialog, Empty, Icon, Menu, Segmented, Skeletons, Switch, useAction } from "../ui";
import { clearDraft, readDraft } from "../draft";
import { BuildScene } from "../BuildScene";

interface Deploy { url: string; state: "building" | "ready" | "error"; branch: string; createdAt: string }
interface Project extends Repo { costUsd?: number }
interface ProjectView { project: Project; runs: Run[]; upgrades: Run[]; applied: Run[]; canRollback: boolean; limits: { perMessageUsd: number; monthlyUsd: number; monthSpentUsd: number; failStreak: number; failStreakStop: number; estimate: { low: number; high: number } | null }; costUsd: number; preview: Deploy | null; published: Deploy | null }

const DEVICES = { desktop: "100%", tablet: "768px", phone: "390px" } as const;
/** Vorschläge unter dem Eingabefeld: ein Klick füllt einen Satz ein, den man noch anpassen kann */
const IDEAS: [string, string][] = [
  ["Landingpage", "Eine Landingpage für mein Produkt mit Vorteilen, Preisen und Kontaktformular"],
  ["Portfolio", "Ein Portfolio mit meinen Projekten, einem kurzen Lebenslauf und Kontakt"],
  ["Restaurant", "Eine Website für mein Restaurant mit Speisekarte, Öffnungszeiten und Reservierung"],
  ["Online-Shop", "Ein kleiner Online-Shop mit Produktseiten und Warenkorb"],
];

/** Startseite «Was willst du bauen?»: ein Satz legt das Projekt an und schickt ihn als erste Nachricht. Darunter alle Projekte. */
export function BuilderList() {
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState(() => readDraft() ?? "");
  const [name, setName] = useState("");
  const { busy, run } = useAction();
  const { runs, repos } = useData();
  const [importId, setImportId] = useState("");
  const [creating, setCreating] = useState(false);
  const [kind, setKind] = useState<"website" | "app" | "mobile">("website");
  // Repos aus den Upgrades, die noch nicht im Builder sind
  const importable = repos.filter((r) => !r.builder);
  const importRepo = async () => {
    const p = await run(() => api.post<Project>("/api/builder/projects/import", { repoId: importId }), t("Im Builder geöffnet"));
    if (p) go(`/builder/${p.id}`);
  };
  useEffect(() => { api.get<Project[]>("/api/builder/projects").then(setProjects, (e) => setError(e.message)); }, []);

  const create = async () => {
    if (!message.trim() || busy) return;
    setCreating(true);
    const p = await run(() => api.post<Project>("/api/builder/projects", { message: message.trim(), kind, ...(name.trim() ? { name: name.trim() } : {}) }), t("Projekt angelegt"));
    setCreating(false);
    if (p) { clearDraft(); go(`/builder/${p.id}`); }
  };

  if (error) return <div className="card"><Empty title={t("Der Builder ist nicht verfügbar")}>{error}</Empty></div>;
  return (
    <>
      {creating && <BuildScene />}
      <form className="builder-new" onSubmit={(e) => { e.preventDefault(); void create(); }}>
        <h1>{t("Was willst du bauen?")}</h1>
        <div className="builder-kind"><Segmented value={kind} onChange={setKind} options={[["website", t("Website")], ["app", t("App mit Login")], ["mobile", t("Handy-App")]]} /></div>
        <div className="card builder-new__box">
          <textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={3} maxLength={4000} autoFocus
            aria-label={t("Was willst du bauen?")} placeholder={t("Zum Beispiel: Eine Website für mein Café Sonne mit Speisekarte, Öffnungszeiten und Reservierung")}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void create(); } }} />
          <div className="row">
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("Name (optional, sonst aus deinem Satz)")} aria-label={t("Name des Projekts")} maxLength={60} />
            <a className="chip-btn" href="#/skills"><Icon name="agents" size={14} /> {t("Skills")}</a>
            <button className="send-btn" disabled={busy || !message.trim()} aria-label={t("Bauen")} title={t("Bauen")}>
              {busy ? <span className="spinner" /> : <Icon name="up" size={18} />}
            </button>
          </div>
        </div>
        {busy ? <p className="muted small">{t("Lege an … (etwa 30 Sekunden)")}</p> : (
          <div className="chips builder-ideas">
            {IDEAS.map(([label, text]) => <button key={label} type="button" className="chip-btn" onClick={() => setMessage(t(text))}>{t(label)}</button>)}
          </div>
        )}
      </form>
      <h2 className="builder-list-head">{t("Deine Projekte")}</h2>
      {importable.length > 0 && (
        <form className="builder-import row" onSubmit={(e) => { e.preventDefault(); if (importId) void importRepo(); }}>
          <select value={importId} onChange={(e) => setImportId(e.target.value)} aria-label={t("Bestehendes Repo")}>
            <option value="">{t("Bestehendes Repo im Builder öffnen …")}</option>
            {importable.map((r) => <option key={r.id} value={r.id}>{r.path ?? r.name}</option>)}
          </select>
          <button className="btn" disabled={busy || !importId}>{t("Öffnen")}</button>
        </form>
      )}
      {!projects ? <div className="builder-rows-wrap"><Skeletons rows={3} label={t("Lade deine Projekte …")} /></div>
        : projects.length === 0 ? <div className="card builder-rows-wrap"><Empty lens title={t("Noch kein Projekt")}>{t("Beschreib oben, was du willst, und leg los.")}</Empty></div>
          : (
            <div className="card builder-rows">
              {projects.map((p) => {
                const working = runs.some((r) => r.repoId === p.id && isActive(r));
                return (
                  <a key={p.id} className="builder-row" href={`#/builder/${p.id}`}>
                    <strong>{p.name}</strong>
                    <span className={`builder-status ${working ? "is-working" : p.builder?.publishedAt || p.builder?.prUrl ? "is-live" : ""}`}>
                      {working ? t("arbeitet") : p.builder?.prUrl ? t("Pull Request") : p.builder?.publishedAt ? t("Live") : t("Entwurf")}
                    </span>
                    <span className="faint small hide-sm">{money(p.costUsd ?? 0)}</span>
                    <span className="faint small">{p.builder?.publishedAt ? when(p.builder.publishedAt) : when(p.createdAt)}</span>
                  </a>
                );
              })}
            </div>
          )}
    </>
  );
}

/** Logzeile in einen Satz ohne Fachjargon übersetzen, für «was macht Lenzo gerade?» */
function stepText(line: string): string {
  const round = line.match(/Runde (\d+)/);
  if (round) return t("Schreibt Code (Runde {n})", { n: round[1] });
  if (/^Installation/.test(line)) return t("Installiert die Bausteine der Website");
  if (/^Checks vor/.test(line)) return t("Schaut sich die Website an");
  if (/^Prüft die Seite im Browser/.test(line)) return t("Testet die fertige Seite im Browser");
  if (/^Startet die Live-Vorschau/.test(line)) return t("Startet die Live-Vorschau");
  if (/^Checks|bestanden|fehlgeschlagen|npm run build/.test(line)) return t("Prüft, ob die Website fehlerfrei baut");
  if (/^Branch|^Auftrag/.test(line)) return t("Bereitet alles vor");
  if (/Commit|Report/.test(line)) return t("Speichert die Änderung");
  return line;
}

/** Läuft: was Lenzo gerade macht, seit wann, und die letzten Schritte */
function Progress({ run, onChange }: { run: Run; onChange: () => void }) {
  const [log, setLog] = useState<LogLine[]>([]);
  const [now, setNow] = useState(Date.now());
  const { busy, run: act } = useAction();
  useEffect(() => {
    const load = () => api.get<{ log: LogLine[] }>(`/api/runs/${run.id}`).then((r) => setLog(r.log), () => undefined);
    void load();
    const poll = setInterval(load, 4000);
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => { clearInterval(poll); clearInterval(tick); };
  }, [run.id]);
  const steps = log.filter((l) => l.kind === "step");
  const waitingForGithub = run.runner === "actions" && !run.workflowRunId;
  const current = waitingForGithub ? t("Wartet, bis GitHub einen Rechner frei hat …") : steps.length ? stepText(steps[steps.length - 1].text) : t("Startet …");
  const since = run.startedAt ? duration(now - Date.parse(run.startedAt)) : "";
  return (
    <div className="bubble bubble--agent bubble--live" aria-live="polite">
      <div className="row"><span className="spinner" /><strong>{current}</strong><span className="faint small right">{since}</span></div>
      {steps.length > 1 && (
        <ul className="builder-steps">
          {steps.slice(-4, -1).map((l, i) => <li key={i}><span aria-hidden="true">✓</span> {stepText(l.text)}</li>)}
        </ul>
      )}
      <div className="row">
        <a className="faint small" href={`#/runs/${run.id}`}>{t("Alles ansehen")}</a>
        <button className="btn sm ghost right" disabled={busy} onClick={async () => { if (await act(() => api.post(`/api/runs/${run.id}/cancel`), t("Gestoppt"))) onChange(); }}>{t("Stoppen")}</button>
      </div>
    </div>
  );
}

/** Wartet in der Reihe: zurücknehmen oder jetzt dazwischen */
function Queued({ run, projectId, onChange }: { run: Run; projectId: string; onChange: () => void }) {
  const { busy, run: act } = useAction();
  return (
    <div className="bubble bubble--agent bubble--queued">
      <span>{t("Wartet. Lenzo macht das, sobald die Nachricht davor fertig ist.")}</span>
      <div className="row">
        <button className="btn sm" disabled={busy} onClick={async () => { if (await act(() => api.post(`/api/builder/projects/${projectId}/runs/${run.id}/now`))) onChange(); }}
          title={t("Bricht die laufende Arbeit ab und macht mit beidem weiter")}>{t("Jetzt")}</button>
        <button className="btn sm ghost" disabled={busy} onClick={async () => { if (await act(() => api.post(`/api/runs/${run.id}/cancel`))) onChange(); }}>{t("Zurücknehmen")}</button>
      </div>
    </div>
  );
}

/** Dev-Modus: was technisch passiert ist */
function DevInfo({ run, path }: { run: Run; path?: string }) {
  return (
    <div className="builder-dev">
      {run.commit && path ? <a href={`https://github.com/${path}/commit/${run.commit}`} target="_blank" rel="noreferrer">{run.commit.slice(0, 7)}</a> : null}
      <span>{money(run.costUsd)}</span>
      <span>{t("{n} Runden", { n: run.rounds })}</span>
      {run.model && <span>{run.model}</span>}
      {run.diffStat && <span>{run.diffStat.trim().split("\n").pop()}</span>}
      <a href={`#/runs/${run.id}/diff`}>{t("Diff")}</a>
      <a href={`#/runs/${run.id}/log`}>{t("Log")}</a>
    </div>
  );
}

interface RunProof { shots: { label: "desktop" | "phone"; jpeg: string }[]; pages: number; problems: string[] }

/** Beweis im Chat: was im Browser geprüft wurde, mit Screenshots zum Vergrössern */
function ProofView({ proof }: { proof: RunProof }) {
  const [open, setOpen] = useState<RunProof["shots"][number] | null>(null);
  const title = (label: string) => label === "phone" ? t("Handy") : t("Desktop");
  const src = (jpeg: string) => `data:image/jpeg;base64,${jpeg}`;
  return (
    <div className="builder-proof">
      <strong className={proof.problems.length ? "is-warn" : "is-ok"}>
        {proof.problems.length ? t("Im Browser getestet: {n} Punkte gefunden", { n: proof.problems.length }) : t("Im Browser getestet: {n} Seiten ohne Fehler", { n: proof.pages })}
      </strong>
      {proof.problems.length > 0 && <ul>{proof.problems.map((p) => <li key={p}>{p}</li>)}</ul>}
      <div className="builder-proof__shots">
        {proof.shots.map((s) => <button key={s.label} type="button" onClick={() => setOpen(s)} aria-label={t("Screenshot {name} vergrössern", { name: title(s.label) })}><img src={src(s.jpeg)} alt={t("Screenshot {name}", { name: title(s.label) })} /></button>)}
      </div>
      {open && <Dialog wide title={t("Screenshot {name}", { name: title(open.label) })} onClose={() => setOpen(null)}><img className="builder-proof__big" src={src(open.jpeg)} alt="" /></Dialog>}
    </div>
  );
}

/** Erster Absatz des Reports als Antwort im Chat, ohne Überschriften und Markdown-Zeichen */
function Reply({ run, projectId, onChange, onPublish }: { run: Run; projectId: string; onChange: () => void; onPublish?: () => void }) {
  const [text, setText] = useState("");
  const [proof, setProof] = useState<RunProof | null>(null);
  useEffect(() => {
    if (isActive(run) || run.status === "error") return;
    api.get<{ report?: string; proof?: RunProof }>(`/api/runs/${run.id}`).then((r) => {
      setProof(r.proof ?? null);
      // Nur was der Agent geschrieben hat, nicht der zitierte Auftrag und die Checks oben im Report
      const answer = (r.report ?? "").split("## Was der Agent gemacht hat").pop()!.split("\n---")[0].replace(/^#+ .*$/gm, "");
      const para = answer.split(/\n\s*\n/).map((s) => s.trim()).find(Boolean);
      setText((para ?? "").replace(/[*_`>#]/g, "").slice(0, 600));
    }, () => undefined);
  }, [run.id, run.status]);

  if (run.status === "queued") return <Queued run={run} projectId={projectId} onChange={onChange} />;
  if (run.status === "running") return <Progress run={run} onChange={onChange} />;
  if (run.status === "cancelled") return <div className="bubble bubble--agent faint">{t("Abgebrochen.")}</div>;
  if (run.status === "error") return <div className="bubble bubble--agent bubble--error">{run.error ?? t("Das hat nicht geklappt. Versuch es nochmal.")}</div>;
  return (
    <div className="bubble bubble--agent">
      {text || (run.status === "green" ? t("Fertig. Die Vorschau wird aktualisiert.") : t("Fertig, aber nicht alles hat geklappt. Schau dir die Vorschau an."))}
      {proof && <ProofView proof={proof} />}
      {run.repair && run.status === "green" && onPublish && <button className="btn sm primary" style={{ justifySelf: "start" }} onClick={onPublish}>{t("Korrektur live stellen")}</button>}
      <a className="faint small" href={`#/runs/${run.id}`}>{t("Details")}</a>
    </div>
  );
}

/** QR-Code als SVG, damit man die Vorschau mit dem Handy öffnen kann */
function Qr({ text }: { text: string }) {
  const code = qrcode(0, "M");
  code.addData(text);
  code.make();
  const size = code.getModuleCount();
  let path = "";
  for (let row = 0; row < size; row++) for (let col = 0; col < size; col++) if (code.isDark(row, col)) path += `M${col} ${row}h1v1h-1z`;
  return (
    <svg viewBox={`-2 -2 ${size + 4} ${size + 4}`} role="img" aria-label={t("QR-Code zur Vorschau")}>
      <rect x={-2} y={-2} width={size + 4} height={size + 4} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}

/** Löschen nur mit eingetipptem Namen, damit es nicht aus Versehen passiert */
function DeleteDialog({ project, onClose }: { project: Project; onClose: () => void }) {
  const [typed, setTyped] = useState("");
  const { busy, run } = useAction();
  const existing = project.builder?.kind === "existing";
  const remove = async () => {
    if (await run(() => api.del(`/api/builder/projects/${project.id}`), t("Projekt entfernt"))) go("/");
  };
  return (
    <Dialog title={existing ? t("Aus dem Builder entfernen?") : t("Projekt löschen?")} onClose={onClose} footer={<>
      <button className="btn" onClick={onClose}>{t("Nein, behalten")}</button>
      <button className="btn danger" disabled={busy || typed !== project.name} onClick={() => void remove()}>
        {busy ? <span className="spinner" /> : null} {existing ? t("Ja, entfernen") : t("Ja, löschen")}
      </button>
    </>}>
      <form className="form" onSubmit={(e) => { e.preventDefault(); if (typed === project.name && !busy) void remove(); }}>
        <p className="muted" style={{ margin: 0 }}>{existing
          ? t("Das Repo bleibt in den Upgrades, nur die Vorschau verschwindet.")
          : t("Die Website geht offline und der Update-Job wird entfernt. Das Repo auf GitHub und gespeicherte Daten bleiben.")}</p>
        <div className="field">
          <label htmlFor="delete-name">{t("Tippe zur Bestätigung den Namen ein:")} <code>{project.name}</code></label>
          <input id="delete-name" value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus autoComplete="off" spellCheck={false} />
        </div>
      </form>
    </Dialog>
  );
}

/** Was Lenzo über das Projekt weiss, zum Lesen und Ändern */
function MemoryDialog({ projectId, onClose }: { projectId: string; onClose: () => void }) {
  const [text, setText] = useState<string | null>(null);
  const { busy, run } = useAction();
  useEffect(() => { api.get<{ text: string }>(`/api/builder/projects/${projectId}/memory`).then((r) => setText(r.text), () => setText("")); }, [projectId]);
  const save = async () => { if (await run(() => api.put(`/api/builder/projects/${projectId}/memory`, { text }), t("Gespeichert"))) onClose(); };
  return (
    <Dialog wide title={t("Was Lenzo über dein Projekt weiss")} onClose={onClose} footer={<>
      <button className="btn" onClick={onClose}>{t("Abbrechen")}</button>
      <button className="btn primary" disabled={busy || text === null} onClick={() => void save()}>{t("Speichern")}</button>
    </>}>
      {text === null ? <Skeletons rows={3} /> : (
        <div className="form">
          <p className="muted" style={{ margin: 0 }}>{t("Lenzo liest das bei jeder Nachricht. Schreib hier Regeln hinein, an die er sich immer halten soll, zum Beispiel: Die Preise nie ändern.")}</p>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={12} maxLength={8000} aria-label={t("Was Lenzo über dein Projekt weiss")} />
        </div>
      )}
    </Dialog>
  );
}

interface Finding { level: "blocker" | "warning"; file: string; text: string }

/** Ergebnis des Sicherheits-Checks vor dem Veröffentlichen */
function ReviewDialog({ review, onClose, onAck, onFix }: { review: { blockers: Finding[]; warnings: Finding[] }; onClose: () => void; onAck: () => void; onFix: (text: string) => void }) {
  const blocked = review.blockers.length > 0;
  const all = [...review.blockers, ...review.warnings];
  return (
    <Dialog title={blocked ? t("Veröffentlichen ist gestoppt") : t("Bitte kurz anschauen")} onClose={onClose} footer={<>
      <button className="btn" onClick={onClose}>{t("Abbrechen")}</button>
      {!blocked && <button className="btn" onClick={onAck}>{t("Trotzdem veröffentlichen")}</button>}
      <button className="btn primary" onClick={() => onFix(t("Behebe bitte diese Punkte aus dem Sicherheits-Check:") + "\n" + all.map((f) => `- ${f.file}: ${f.text}`).join("\n"))}>{t("Lenzo beheben lassen")}</button>
    </>}>
      <p className="muted" style={{ marginTop: 0 }}>{blocked ? t("Der Sicherheits-Check hat etwas gefunden, das nicht online gehen darf.") : t("Der Sicherheits-Check hat etwas gefunden, das du prüfen solltest.")}</p>
      <ul className="builder-findings">{all.map((f) => <li key={f.file + f.text} className={f.level === "blocker" ? "is-blocker" : ""}><strong>{t(f.text)}</strong><code>{f.file}</code></li>)}</ul>
    </Dialog>
  );
}

/** Rückfrage im Stil der Seite statt des Browser-Dialogs */
interface Ask { title: string; text: string; yes: string; action: () => void }
function AskDialog({ ask, onClose }: { ask: Ask; onClose: () => void }) {
  return (
    <Dialog title={ask.title} onClose={onClose} footer={<>
      <button className="btn" onClick={onClose}>{t("Abbrechen")}</button>
      <button className="btn primary" onClick={() => { onClose(); ask.action(); }}>{ask.yes}</button>
    </>}>
      <p className="muted" style={{ margin: 0 }}>{ask.text}</p>
    </Dialog>
  );
}

/** Grösseres Update: Lenzo hat es geprüft, du entscheidest */
function UpgradeCard({ run, projectId, onChange }: { run: Run; projectId: string; onChange: () => void }) {
  const { busy, run: act } = useAction();
  const decide = async (action: "apply" | "later", done: string) => {
    if (await act(() => api.post(`/api/builder/projects/${projectId}/upgrades/${run.id}/${action}`), done)) onChange();
  };
  return (
    <div className="bubble bubble--agent builder-upgrade">
      <span>{t("Update bereit: {pkg} {from} → {to}. Alle Prüfungen sind bestanden.", { pkg: run.pkg, from: run.from ?? "", to: run.to ?? "" })}</span>
      <div className="row">
        <button className="btn sm primary" disabled={busy} onClick={() => void decide("apply", t("Update übernommen"))}>{t("Übernehmen")}</button>
        <button className="btn sm ghost" disabled={busy} onClick={() => void decide("later", t("Kommt in einer Woche wieder"))}>{t("Später")}</button>
        {run.prUrl && <a className="faint small right" href={run.prUrl} target="_blank" rel="noreferrer">{t("Details")}</a>}
      </div>
    </div>
  );
}

export function BuilderProject({ id }: { id: string }) {
  const [view, setView] = useState<ProjectView | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [device, setDevice] = useState<keyof typeof DEVICES>("desktop");
  const [frameKey, setFrameKey] = useState(0);
  const [pane, setPane] = useState<"chat" | "preview">("chat");
  const { settings, agents } = useData();
  const dev = !!settings.devMode;
  const [agentId, setAgentId] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [memory, setMemory] = useState(false);
  const toast = useToast();
  const [review, setReview] = useState<{ blockers: Finding[]; warnings: Finding[] } | null>(null);
  const [protectedText, setProtectedText] = useState("");
  const { busy, run } = useAction();
  const end = useRef<HTMLDivElement>(null);

  const load = () => api.get<ProjectView>(`/api/builder/projects/${id}`).then((v) => { setView(v); setError(""); }, (e) => setError(e.message));
  const working = !!view?.runs.some(isActive);
  // Bestehendes Repo: Änderungen gehen als Pull Request, nie direkt live
  const existing = view?.project.builder?.kind === "existing";
  const building = view?.preview?.state === "building";
  useEffect(() => { void load(); }, [id]);
  useEffect(() => { setProtectedText((view?.project.builder?.protectedPaths ?? []).join(" ")); }, [view?.project.builder?.protectedPaths?.join(" ")]);
  // Handy-App: gleich in Handy-Grösse zeigen
  const mobile = view?.project.builder?.kind === "mobile";
  useEffect(() => { if (mobile) setDevice("phone"); }, [mobile]);
  // Solange Lenzo arbeitet oder Vercel baut, öfter nachfragen
  useEffect(() => {
    const timer = setInterval(() => void load(), working || building ? 5000 : 20000);
    return () => clearInterval(timer);
  }, [id, working, building]);
  // Neue Vorschau: das Fenster neu laden
  useEffect(() => { setFrameKey((k) => k + 1); }, [view?.preview?.url]);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [view?.runs.length]);

  // force: laufende Arbeit abbrechen und mit beidem weitermachen
  const send = async (force = false) => {
    if (!message.trim()) return;
    if (view && view.limits.failStreak >= view.limits.failStreakStop) {
      setAsk({ title: t("Trotzdem weitermachen?"), text: t("Lenzo ist hier mehrmals hintereinander gescheitert. Ein neuer Versuch kostet erneut."), yes: t("Weitermachen"), action: () => void post(force, true) });
      return;
    }
    await post(force, false);
  };
  const post = async (force: boolean, retry: boolean) => {
    if (await run(() => api.post(`/api/builder/projects/${id}/chat`, { message: message.trim(), force, retry, ...(dev && agentId ? { agentId } : {}) }))) { setMessage(""); await load(); }
  };
  const publish = async (ack = false) => {
    const result = await run(() => api.post<{ review?: { blockers: Finding[]; warnings: Finding[] } }>(`/api/builder/projects/${id}/publish`, { ack }));
    if (!result) return;
    if (result.review) { setReview(result.review); return; }
    toast(existing ? t("Pull Request erstellt. Prüfe und merge ihn auf GitHub.") : t("Veröffentlicht. Die Seite ist in etwa einer Minute online."));
    await load();
  };

  const rollback = () => setAsk({
    title: t("Vorherige Version online stellen?"), text: t("Die vorherige Live-Version geht wieder online. Dein Code bleibt erhalten."), yes: t("Zurückstellen"),
    action: () => void run(() => api.post(`/api/builder/projects/${id}/rollback`), t("Die vorherige Version ist in etwa einer Minute online.")),
  });
  const restore = (runId: string, n: number) => setAsk({
    title: t("Version {n} wiederherstellen?", { n }), text: t("Die Vorschau bekommt wieder den Stand von Version {n}. Spätere Versionen bleiben erhalten, nichts geht verloren.", { n }), yes: t("Wiederherstellen"),
    action: () => void run(() => api.post(`/api/builder/projects/${id}/restore/${runId}`), t("Wiederhergestellt. Die Vorschau wird gebaut.")).then(() => load()),
  });
  const saveProtected = async () => {
    const paths = protectedText.split(/[\s,]+/).filter(Boolean);
    if (await run(() => api.put(`/api/builder/projects/${id}/protected`, { paths }), t("Gespeichert"))) await load();
  };
  const setAutoPatches = async (on: boolean) => {
    if (await run(() => api.put(`/api/builder/projects/${id}/auto-patches`, { on }))) await load();
  };

  if (error) return <div className="card"><Empty title={t("Projekt nicht gefunden")} action={<a className="btn" href="#/">{t("Zu den Projekten")}</a>}>{error}</Empty></div>;
  if (!view) return (
    <div className="builder" data-pane="chat" role="status" aria-label={t("Öffne das Projekt …")}>
      <section className="builder-chat card skel-chat">
        <span className="skeleton" style={{ width: "46%", height: 18 }} />
        <span className="skeleton skel-chat__me" /><span className="skeleton skel-chat__agent" /><span className="skeleton skel-chat__me" />
      </section>
      <section className="builder-preview card"><div className="builder-preview__stage skeleton" /></section>
    </div>
  );
  const { project, runs, preview, upgrades, applied, canRollback } = view;
  // Solange Lenzo arbeitet und der Lauf einen Live-Link hat, zeigt das Fenster die entstehende Seite
  const liveUrl = runs.find((r) => isActive(r) && r.liveUrl)?.liveUrl;
  // Übernommene Updates erscheinen als kleine Zeile an ihrem Platz im Verlauf
  const timeline = [...runs, ...applied].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const live = project.builder?.productionUrl;

  return (
    <div className="builder" data-pane={pane}>
      {deleting && <DeleteDialog project={project} onClose={() => setDeleting(false)} />}
      {ask && <AskDialog ask={ask} onClose={() => setAsk(null)} />}
      {memory && <MemoryDialog projectId={id} onClose={() => setMemory(false)} />}
      {review && <ReviewDialog review={review} onClose={() => setReview(null)} onAck={() => { setReview(null); void publish(true); }} onFix={(text) => { setMessage(text); setReview(null); setPane("chat"); }} />}
      <div className="builder-switch"><Segmented value={pane} onChange={setPane} options={[["chat", t("Chat")], ["preview", t("Vorschau")]]} /></div>
      <section className="builder-chat card" aria-label={t("Chat")}>
        <div className="card-head">
          <a href="#/" className="back" aria-label={t("Zu den Projekten")}><Icon name="left" size={14} /></a>
          <div className="builder-title">
            <h2 title={project.name}>{project.name}</h2>
            <span className="faint small">{t("{spent} von {cap} diesen Monat", { spent: money(view.limits.monthSpentUsd), cap: money(view.limits.monthlyUsd) })}</span>
          </div>
          <button className="icon-btn" onClick={() => setMemory(true)} aria-label={t("Was Lenzo über dein Projekt weiss")} title={t("Was Lenzo über dein Projekt weiss")}><Icon name="edit" size={14} /></button>
          <button className="icon-btn" onClick={() => setDeleting(true)} aria-label={t("Projekt löschen")} title={t("Projekt löschen")}><Icon name="trash" size={14} /></button>
        </div>
        <div className="builder-chat__log">
          {runs.length === 0 && <p className="muted">{t("Beschreib deine Website: Wofür ist sie, was soll draufstehen, wie soll sie wirken? Zum Beispiel: Eine Landingpage für ein Café mit Öffnungszeiten und Karte.")}</p>}
          {timeline.map((r) => r.builder ? (
            <div key={r.id} className="builder-turn">
              <div className="bubble bubble--me">{r.task}</div>
              <Reply run={r} projectId={id} onChange={() => void load()} onPublish={project.builder?.outage ? () => void publish() : undefined} />
              {dev && !isActive(r) && <DevInfo run={r} path={project.path} />}
              {r.commit && (
                <span className="faint small builder-version">
                  {t("Version {n}", { n: runs.indexOf(r) + 1 })}
                  {!working && r !== runs[runs.length - 1] && <> · <button className="link-btn" onClick={() => restore(r.id, runs.indexOf(r) + 1)}>{t("Wiederherstellen")}</button></>}
                </span>
              )}
            </div>
          ) : (
            <p key={r.id} className="faint small builder-event">
              <Icon name="check" size={13} /> {r.applied === "auto"
                ? t("{pkg} automatisch auf {to} aktualisiert", { pkg: r.pkg, to: r.to ?? "" })
                : t("{pkg} auf {to} aktualisiert", { pkg: r.pkg, to: r.to ?? "" })}
            </p>
          ))}
          {project.builder?.outage && <div className="bubble bubble--agent bubble--error">{t("Deine Live-Seite antwortet nicht richtig (seit {when}).", { when: when(project.builder.outage.since) })}</div>}
          {view.limits.failStreak >= view.limits.failStreakStop && <div className="bubble bubble--agent bubble--error">{t("Lenzo ist hier mehrmals hintereinander gescheitert und macht Pause, damit nicht weiter Geld verloren geht. Beschreib den Auftrag am besten anders oder einfacher.")}</div>}
          {upgrades.map((r) => <UpgradeCard key={r.id} run={r} projectId={id} onChange={() => void load()} />)}
          <div ref={end} />
        </div>
        {project.builder?.kind !== "existing" && (
          <div className="builder-auto small muted">
            {t("Kleine Updates automatisch übernehmen")}
            <span className="right"><Switch checked={project.builder?.autoPatches !== false} onChange={(v) => void setAutoPatches(v)} label={t("Kleine Updates automatisch übernehmen")} /></span>
          </div>
        )}
        {dev && (
          <div className="builder-auto small muted">
            <input value={protectedText} onChange={(e) => setProtectedText(e.target.value)} onBlur={() => { if (protectedText !== (project.builder?.protectedPaths ?? []).join(" ")) void saveProtected(); }}
              placeholder={t("Geschützte Dateien, z. B. lib/auth.js app/impressum/*")} aria-label={t("Geschützte Dateien")} />
          </div>
        )}
        <form className="builder-chat__input" onSubmit={(e) => { e.preventDefault(); void send(); }}>
          <textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={3} maxLength={4000} aria-label={t("Nachricht an Lenzo")}
            placeholder={working ? t("Lenzo arbeitet. Du kannst trotzdem schreiben, es kommt danach dran.") : t("Was soll Lenzo ändern oder bauen?")}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); } }} />
          <div className="row" style={{ justifyContent: "flex-end" }}>
            {dev && (
              <select className="builder-agent" value={agentId} onChange={(e) => setAgentId(e.target.value)} aria-label={t("Agent")}>
                <option value="">{t("Standard")}</option>
                {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            )}
            <span className="faint small builder-cost">
              {view.limits.estimate && <>{t("etwa {low}–{high}", { low: money(view.limits.estimate.low), high: money(view.limits.estimate.high) })} · </>}
              {t("höchstens {max}", { max: money(view.limits.perMessageUsd) })}
            </span>
            {working && <button type="button" className="btn" disabled={busy || !message.trim()} onClick={() => void send(true)}
              title={t("Bricht die laufende Arbeit ab und macht mit beidem weiter")}>{t("Jetzt senden")}</button>}
            <button className="btn primary" disabled={busy || !message.trim()}>{working ? t("In die Reihe") : t("Senden")}</button>
          </div>
        </form>
      </section>

      <section className="builder-preview card" aria-label={t("Vorschau")}>
        <div className="card-head builder-preview__bar">
          <Segmented value={device} onChange={setDevice} options={[["desktop", t("Desktop")], ["tablet", t("Tablet")], ["phone", t("Handy")]]} />
          <span className="small muted builder-url">
            {liveUrl ? <><span className="builder-livedot" /> {t("Live, während Lenzo arbeitet")}</> : preview?.state === "ready" ? preview.url.replace(/^https?:\/\//, "") : !preview ? t("Noch keine Vorschau") : preview.state === "building" ? <><span className="spinner" /> {t("Vorschau wird gebaut …")}</>
              : preview.state === "error" ? t("Die Vorschau konnte nicht gebaut werden") : t("Vorschau bereit")}
          </span>
          <div className="row right">
            <Menu label={t("Mehr")}>
              {preview && <a className="btn sm ghost" href={preview.url} target="_blank" rel="noreferrer">{t("In neuem Tab")}</a>}
              {dev && <a className="btn sm ghost" href={`https://github.com/${project.path}/tree/relvo/vorschau`} target="_blank" rel="noreferrer">{t("Code")}</a>}
              {dev && <a className="btn sm ghost" href={`https://github.com/${project.path}/edit/relvo/vorschau/AGENTS.md`} target="_blank" rel="noreferrer">AGENTS.md</a>}
              {/* quickstart=1 öffnet einen laufenden Codespace wieder, statt einen neuen anzulegen */}
              <a className="btn sm ghost" href={`https://codespaces.new/${project.path}/tree/relvo/vorschau?quickstart=1`} target="_blank" rel="noreferrer"
                title={t("Eigener Computer mit Desktop bei GitHub, gratis etwa 60 Stunden im Monat")}>{t("Im Codespace öffnen")}</a>
              {canRollback && <button className="btn sm ghost" disabled={busy} onClick={rollback}>{t("Zurück")}</button>}
            </Menu>
            {live && project.builder?.publishedAt && <a className="btn sm" href={live} target="_blank" rel="noreferrer">{t("Live ansehen")}</a>}
            {existing && project.builder?.prUrl
              ? <a className="btn sm primary" href={project.builder.prUrl} target="_blank" rel="noreferrer">{t("Pull Request ansehen")}</a>
              : <button className="btn sm primary" disabled={busy || working || runs.length === 0} onClick={() => void publish()}
                title={existing ? t("Deine Änderungen als Pull Request auf GitHub, du entscheidest dort über das Mergen") : undefined}>{existing ? t("Als Pull Request") : t("Veröffentlichen")}</button>}
          </div>
        </div>
        <div className="builder-preview__stage">
          {liveUrl
            ? <iframe src={liveUrl} title={t("Live-Ansicht von {name}", { name: project.name })} style={{ width: DEVICES[device] }} />
            : preview?.state === "ready"
            ? <iframe key={frameKey} src={preview.url} title={t("Vorschau von {name}", { name: project.name })} style={{ width: DEVICES[device] }} />
            : <Empty lens title={runs.length ? t("Die Vorschau erscheint, sobald Vercel fertig gebaut hat") : mobile ? t("Hier erscheint deine App") : t("Hier erscheint deine Website")} />}
          {mobile && preview?.state === "ready" && (
            <div className="builder-qr card"><Qr text={preview.url} /><span className="small muted">{t("Mit dem Handy scannen")}</span></div>
          )}
        </div>
      </section>
    </div>
  );
}
