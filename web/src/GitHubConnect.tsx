// Anmeldung bei GitHub per Gerätecode, für die Einstellungsseite.
import { useEffect, useRef, useState } from "react";
import { api, CLOUD } from "./api";
import { t } from "./i18n";
import { useToast, showLoading } from "./ui";
import { connectGithub } from "./me";

export interface GithubStatus { configured: boolean; connected: boolean; login: string | null; scopes: string | null; envToken: boolean }
interface DeviceStart { id: string; userCode: string; verificationUri: string; interval: number; expiresIn: number }
interface Poll { status: "pending" | "slow_down" | "done" | "expired" | "denied"; login?: string }

export function useGithubStatus() {
  const [status, setStatus] = useState<GithubStatus | null>(null);
  const load = () => api.get<GithubStatus>("/api/github").then(setStatus, () => setStatus(null));
  useEffect(() => { void load(); }, []);
  return [status, load] as const;
}

export function GitHubConnect() {
  const [status, reload] = useGithubStatus();
  const [flow, setFlow] = useState<DeviceStart | null>(null);
  const [state, setState] = useState<"idle" | "waiting" | "error">("idle");
  const [error, setError] = useState("");
  const timer = useRef<number>();
  const toast = useToast();

  useEffect(() => () => clearTimeout(timer.current), []);

  const start = async () => {
    setError("");
    try {
      const f = await api.post<DeviceStart>("/api/github/device");
      setFlow(f); setState("waiting");
      let interval = f.interval;
      const poll = async () => {
        try {
          const r = await api.post<Poll>(`/api/github/device/${f.id}`);
          if (r.status === "done") { setFlow(null); setState("idle"); toast(t("Mit GitHub verbunden als {l}", { l: r.login ?? "" })); await reload(); return; }
          if (r.status === "expired" || r.status === "denied") {
            setFlow(null); setState("error");
            setError(r.status === "denied" ? t("Die Anmeldung wurde auf GitHub abgelehnt.") : t("Der Code ist abgelaufen. Bitte neu starten."));
            return;
          }
          if (r.status === "slow_down") interval += 5;
          timer.current = window.setTimeout(poll, interval * 1000);
        } catch (err) { setState("error"); setError((err as Error).message); setFlow(null); }
      };
      timer.current = window.setTimeout(poll, interval * 1000);
    } catch (err) { setState("error"); setError((err as Error).message); }
  };

  const disconnect = async () => {
    if (!confirm(t("GitHub-Verbindung trennen? Bereits geklonte Repos bleiben erhalten."))) return;
    await api.del("/api/github"); await reload(); toast(t("GitHub getrennt"));
  };

  if (!status) return <div className="card-body muted">{t("Lade …")}</div>;

  return (
    <div className="card-body stack" style={{ gap: 12 }}>
      {status.connected ? (
        <div className="row">
          <span className="badge green">{t("Verbunden")}</span>
          <span>{t("als {l}", { l: status.login ?? "?" })}</span>
          {!CLOUD && <button className="btn sm right" onClick={disconnect}>{t("Trennen")}</button>}
        </div>
      ) : CLOUD ? (
        <div className="row">
          <span className="muted">{t("Dein Konto ist noch nicht mit GitHub verbunden. Lenzo braucht den Zugang, um Repos zu lesen und Pull Requests zu öffnen.")}</span>
          <button className="btn primary right" onClick={(e) => void showLoading(e.currentTarget, connectGithub())}>{t("GitHub verbinden")}</button>
        </div>
      ) : !status.configured ? (
        <>
          <div className="muted">{status.envToken
            ? t("Es wird das GITHUB_TOKEN aus der Umgebung benutzt. Für die Anmeldung per Knopfdruck braucht Lenzo eine OAuth-App:")
            : t("Für die Anmeldung per Knopfdruck braucht Lenzo einmalig eine OAuth-App auf GitHub:")}</div>
          <ol className="small muted" style={{ margin: 0, paddingLeft: 20 }}>
            <li>{t("github.com → Settings → Developer settings → OAuth Apps → «New OAuth App»")}</li>
            <li>{t("Name «Lenzo», Homepage und Callback-URL: die Adresse deines Dashboards")}</li>
            <li>{t("Nach dem Anlegen «Enable Device Flow» anhaken")}</li>
            <li>{t("Die Client-ID als RELVO_GITHUB_CLIENT_ID in .env eintragen und Lenzo neu starten")}</li>
          </ol>
        </>
      ) : flow ? (
        <div className="device-code">
          <div className="muted small">{t("Öffne die Seite und gib diesen Code ein:")}</div>
          <div className="row" style={{ gap: 12 }}>
            <code className="device-code__value">{flow.userCode}</code>
            <button className="btn sm" onClick={() => navigator.clipboard?.writeText(flow.userCode).then(() => toast(t("Kopiert")))}>{t("Kopieren")}</button>
          </div>
          <a className="btn primary" href={flow.verificationUri} target="_blank" rel="noreferrer">{t("github.com/login/device öffnen")}</a>
          <div className="row muted small"><span className="spinner" /> {t("Warte auf Bestätigung auf GitHub …")}</div>
        </div>
      ) : (
        <div className="row">
          <span className="muted">{status.envToken ? t("Im Moment wird das GITHUB_TOKEN aus der Umgebung benutzt.") : t("Nicht verbunden.")}</span>
          <button className="btn primary right" onClick={start} disabled={state === "waiting"}>{t("Mit GitHub anmelden")}</button>
        </div>
      )}
      {error && <div className="error-box" role="alert">{error}</div>}
      <div className="faint small">{t("Lenzo bekommt Lesezugriff auf deine Repos (und später Schreibzugriff für Branches). Das Token bleibt auf dem Server, der Agent sieht es nie.")}</div>
    </div>
  );
}
