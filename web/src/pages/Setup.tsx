// Einrichtung eines Repos ganz im Browser: Workflow per PR, mergen, Schlüssel als Secret.
import { useEffect, useState } from "react";
import { api, type RepoInfo } from "../api";
import { t } from "../i18n";
import { Dialog, Field, Icon, useAction } from "../ui";

interface SetupState {
  workflow: boolean;
  setupPr: { number: number; url: string } | null;
  secrets: string[];
  canManageSecrets: boolean;
  options: { value: string; label: string }[];
  ready: boolean;
}

const KEY_LINKS: Record<string, [string, string]> = {
  ANTHROPIC_API_KEY: ["console.anthropic.com", "https://console.anthropic.com/settings/keys"],
  OPENAI_API_KEY: ["platform.openai.com", "https://platform.openai.com/api-keys"],
};

function Step({ n, done, title, children }: { n: number; done: boolean; title: string; children: React.ReactNode }) {
  return (
    <li className={`setup-step ${done ? "is-done" : ""}`}>
      <span className="setup-step__n" aria-hidden="true">{done ? <Icon name="check" size={14} /> : n}</span>
      <div className="setup-step__body">
        <h3>{title}{done && <span className="visually-hidden"> ({t("erledigt")})</span>}</h3>
        {children}
      </div>
    </li>
  );
}

/** Läufe ohne eigenen Schlüssel, bezahlt mit Lenzo-Credits: noch nicht da, Interesse wird gezählt */
function LenzoModelHint() {
  const [interested, setInterested] = useState<boolean | null>(null);
  const { busy, run } = useAction();
  useEffect(() => { api.get<{ interested: boolean }>("/api/interest").then((r) => setInterested(r.interested), () => undefined); }, []);
  if (interested === null) return null;
  return (
    <div className="note-box row" style={{ marginTop: 12 }}>
      <span>{t("Kein eigener Schlüssel? Bald kannst du Läufe mit Lenzo-Credits bezahlen, mit einem guten Modell und ohne eigenes Konto beim KI-Anbieter.")}</span>
      {interested ? <span className="badge green right">{t("Vorgemerkt")}</span>
        : <button className="btn sm right" disabled={busy} onClick={async () => { if (await run(() => api.post("/api/interest"), t("Danke, du wirst informiert"))) setInterested(true); }}>{t("Interesse melden")}</button>}
    </div>
  );
}

export function SetupDialog({ repo, onClose }: { repo: RepoInfo; onClose: () => void }) {
  const [state, setState] = useState<SetupState | null>(null);
  const [error, setError] = useState("");
  const [name, setName] = useState("ANTHROPIC_API_KEY");
  const [value, setValue] = useState("");
  const [replace, setReplace] = useState(false);
  const { busy, run } = useAction();

  const load = () => api.get<SetupState>(`/api/repos/${repo.id}/setup`).then((s) => { setState(s); setError(""); }, (e) => setError((e as Error).message));
  useEffect(() => { void load(); }, [repo.id]);

  const propose = async () => {
    const res = await run(() => api.post<{ prUrl: string }>(`/api/repos/${repo.id}/setup`), t("Pull Request mit dem Workflow geöffnet"));
    if (res) await load();
  };
  const merge = async () => {
    if (await run(() => api.post(`/api/repos/${repo.id}/setup/merge`), t("Workflow ist im Repo"))) await load();
  };
  const saveKey = async () => {
    const ok = await run(() => api.put(`/api/repos/${repo.id}/secret`, { name, value }), t("Schlüssel verschlüsselt bei GitHub gespeichert"));
    // Den Schlüssel sofort aus dem Formular entfernen, egal wie es ausging
    setValue("");
    if (ok) { setReplace(false); await load(); }
  };

  const link = KEY_LINKS[name];
  const hasKey = !!state?.secrets.length;

  return (
    <Dialog title={t("{name} einrichten", { name: repo.name })} onClose={onClose} footer={
      <button className={`btn ${state?.ready ? "primary" : ""}`} onClick={onClose}>{state?.ready ? t("Fertig") : t("Später weitermachen")}</button>
    }>
      {error && <div className="error-box">{error}</div>}
      {!state && !error && <div className="muted"><span className="spinner" /> {t("Prüfe das Repo …")}</div>}
      {state && (
        <ol className="setup">
          <Step n={1} done={state.workflow} title={t("Workflow ins Repo")}>
            {state.workflow ? <p className="muted">{t("Der Lenzo-Workflow ist im Repo. Läufe starten in deinen GitHub Actions.")}</p>
              : state.setupPr ? (
                <>
                  <p className="muted">{t("Der Pull Request mit dem Workflow ist offen. Mit einem Klick kommt er ins Repo.")}</p>
                  <div className="row">
                    <button className="btn primary" disabled={busy} onClick={merge}>{t("Jetzt mergen")}</button>
                    <a className="btn ghost" href={state.setupPr.url} target="_blank" rel="noreferrer">{t("PR #{n} ansehen", { n: state.setupPr.number })}</a>
                  </div>
                </>
              ) : (
                <>
                  <p className="muted">{t("Lenzo schlägt eine kleine Workflow-Datei per Pull Request vor. Sie startet nur, wenn Lenzo einen Lauf auslöst.")}</p>
                  <button className="btn primary" disabled={busy} onClick={propose}>{t("Workflow vorschlagen")}</button>
                </>
              )}
          </Step>

          <Step n={2} done={hasKey && !replace} title={t("Schlüssel für den Agent")}>
            {hasKey && !replace ? (
              <>
                <p className="muted">{t("Gesetzt als Secret: {names}. Den Wert kennt nur GitHub.", { names: state.secrets.join(", ") })}</p>
                <button className="btn sm" onClick={() => setReplace(true)}>{t("Anderen Schlüssel hinterlegen")}</button>
              </>
            ) : !state.canManageSecrets ? (
              <div className="note-box">{t("Für Secrets in diesem Repo brauchst du Admin-Rechte. Bitte die Person mit Admin-Rechten, den Schlüssel unter Settings → Secrets and variables → Actions einzutragen.")}</div>
            ) : (
              <form className="form" onSubmit={(e) => { e.preventDefault(); void saveKey(); }}>
                <Field label={t("Art")}>
                  <select value={name} onChange={(e) => setName(e.target.value)}>
                    {state.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                </Field>
                <Field label={t("Schlüssel")} hint={link
                  ? <>{t("Holen auf")} <a href={link[1]} target="_blank" rel="noreferrer">{link[0]}</a>. {t("Lenzo verschlüsselt ihn für GitHub und speichert ihn nicht.")}</>
                  : t("Lenzo verschlüsselt ihn für GitHub und speichert ihn nicht.")}>
                  <input type="password" value={value} onChange={(e) => setValue(e.target.value)} autoComplete="off" spellCheck={false} placeholder="sk-…" />
                </Field>
                <div className="row">
                  <button type="submit" className="btn primary" disabled={busy || !value.trim()}>{t("Verschlüsselt speichern")}</button>
                  {replace && <button type="button" className="btn ghost" onClick={() => { setReplace(false); setValue(""); }}>{t("Abbrechen")}</button>}
                </div>
              </form>
            )}
            {!hasKey && <LenzoModelHint />}
          </Step>

          <Step n={3} done={state.ready} title={t("Bereit")}>
            <p className="muted">{state.ready
              ? t("Alles eingerichtet. Neue Läufe und Aufträge für dieses Repo laufen in deinen GitHub Actions.")
              : t("Sobald Workflow und Schlüssel da sind, kann es losgehen.")}</p>
          </Step>
        </ol>
      )}
    </Dialog>
  );
}
