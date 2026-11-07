import { useEffect, useState, type ReactNode } from "react";
import { api, CLOUD, useData, type Settings } from "../api";
import { Segmented, Switch, useToast } from "../ui";
import { LANGUAGES, t } from "../i18n";
import { GitHubConnect } from "../GitHubConnect";

interface Status {
  home: string;
  version: string;
  node: string;
  auth: "api-key" | "claude-login";
  githubToken: boolean;
  authRequired?: boolean;
}

/** Eine Zeile: links Beschriftung und Erklärung, rechts das Bedienelement */
interface WaitlistEntry { userId: string; email: string; at: string; task: string }

/** Wer sich angemeldet hat, aber noch nicht zugelassen ist (nur in der Cloud) */
function Waitlist() {
  const [list, setList] = useState<WaitlistEntry[] | null>(null);
  useEffect(() => { api.get<WaitlistEntry[]>("/api/waitlist").then(setList, () => setList([])); }, []);
  return (
    <section className="card" aria-labelledby="s-waitlist">
      <div className="card-head"><h2 id="s-waitlist">{t("Warteliste")}</h2>{list && <span className="badge">{list.length}</span>}</div>
      {!list ? <div className="card-body muted">{t("Lade …")}</div>
        : list.length === 0 ? <div className="card-body muted">{t("Noch niemand auf der Warteliste.")}</div>
          : list.map((w) => (
            <div className="list-item" key={w.userId} style={{ display: "block" }}>
              <div className="row"><strong>{w.email || w.userId}</strong><span className="faint small right">{new Date(w.at).toLocaleString()}</span></div>
              {w.task && <div className="muted small" style={{ whiteSpace: "pre-wrap", marginTop: 4 }}>{w.task}</div>}
            </div>
          ))}
    </section>
  );
}

function Row({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="setting">
      <div className="setting__text">
        <div className="setting__title">{title}</div>
        {hint && <div className="setting__hint">{hint}</div>}
      </div>
      <div className="setting__control">{children}</div>
    </div>
  );
}

export function SettingsPage() {
  const { settings, saveSettings, agents, jobs } = useData();
  const [status, setStatus] = useState<Status | null>(null);
  const toast = useToast();

  useEffect(() => { api.get<Status>("/api/status").then(setStatus, () => setStatus(null)); }, []);

  const save = async (patch: Partial<Settings>, message = t("Gespeichert")) => {
    try { await saveSettings(patch); toast(message); }
    catch (err) { toast((err as Error).message, true); }
  };

  const scheduled = jobs.filter((j) => j.enabled && j.schedule.kind !== "manual").length;

  return (
    <>
      <div className="page-head">
        <h1>{t("Einstellungen")}</h1>
        <span className="sub">{t("Änderungen werden sofort gespeichert")}</span>
      </div>

      <div className="stack settings">
        <section className="card" aria-labelledby="s-look">
          <div className="card-head"><h2 id="s-look">{t("Darstellung")}</h2></div>
          <Row title={t("Farbschema")} hint={t("«System» folgt der Einstellung deines Betriebssystems.")}>
            <Segmented value={settings.theme} onChange={(theme) => save({ theme })}
              options={[["system", t("System")], ["light", t("Hell")], ["dark", t("Dunkel")]]} />
          </Row>
          <Row title={t("Sprache")} hint={t("Sprache der Oberfläche. Logs und Reports der Agents bleiben auf Deutsch.")}>
            <select value={settings.language} onChange={(e) => save({ language: e.target.value as Settings["language"] })} aria-label={t("Sprache")}>
              {LANGUAGES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
            </select>
          </Row>
          <Row title={t("Dichte")} hint={t("Kompakt zeigt mehr Zeilen in Tabellen und Listen.")}>
            <Segmented value={settings.density} onChange={(density) => save({ density })}
              options={[["comfortable", t("Normal")], ["compact", t("Kompakt")]]} />
          </Row>
        </section>

        <section className="card" aria-labelledby="s-runs">
          <div className="card-head"><h2 id="s-runs">{t("Neue Läufe")}</h2></div>
          <Row title={t("Standard-Agent")} hint={t("Ist in «Neuer Lauf» vorausgewählt.")}>
            <select value={settings.defaultAgentId} onChange={(e) => save({ defaultAgentId: e.target.value })} aria-label={t("Standard-Agent")}>
              <option value="">{t("Erster in der Liste")}{agents[0] ? ` (${agents[0].name})` : ""}</option>
              {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </Row>
          <Row title={t("Zielversion")} hint={t("«Nächste Version» macht kleine Schritte mit weniger Breaking Changes pro Lauf.")}>
            <Segmented value={settings.defaultVersion} onChange={(defaultVersion) => save({ defaultVersion })}
              options={[["next", t("Nächste Version")], ["latest", t("Neueste")]]} />
          </Row>
        </section>

        <section className="card" aria-labelledby="s-schedule">
          <div className="card-head"><h2 id="s-schedule">{t("Läufe und Zeitplan")}</h2></div>
          <Row title={t("Gleichzeitige Läufe")} hint={t("So viele Upgrades laufen parallel, immer höchstens eines pro Repo. Mehr Läufe verbrauchen das Limit schneller.")}>
            <Segmented value={String(settings.maxParallel) as "1" | "2" | "3" | "4"} onChange={(v) => save({ maxParallel: Number(v) })}
              options={[["1", "1"], ["2", "2"], ["3", "3"], ["4", "4"]]} />
          </Row>
          <Row title={t("Alle geplanten Jobs pausieren")}
            hint={t("Hält alle geplanten Jobs an ({n} aktiv), ohne sie einzeln auszuschalten. Beim Fortsetzen wird ein verpasster Termin einmal nachgeholt. «Jetzt starten» geht weiterhin.", { n: scheduled })}>
            <Switch checked={settings.schedulerPaused} label={t("Zeitplan pausieren")}
              onChange={(v) => save({ schedulerPaused: v }, v ? t("Zeitplan pausiert") : t("Zeitplan läuft wieder"))} />
          </Row>
        </section>

        {CLOUD && <Waitlist />}

        <section className="card" aria-labelledby="s-github">
          <div className="card-head"><h2 id="s-github">GitHub</h2></div>
          <GitHubConnect />
        </section>

        <section className="card" aria-labelledby="s-env">
          <div className="card-head"><h2 id="s-env">{t("Anmeldung und Umgebung")}</h2></div>
          {!status ? <div className="card-body muted">{t("Lade …")}</div> : (
            <>
              <Row title={t("Anmeldung bei Claude")} hint={status.auth === "api-key"
                ? t("ANTHROPIC_API_KEY ist gesetzt. Kosten werden über den API-Key abgerechnet.")
                : t("Kein ANTHROPIC_API_KEY gesetzt. Das SDK nutzt deinen Claude-Code-Login, Kosten sind dann nur geschätzt.")}>
                <span className="badge">{status.auth === "api-key" ? t("API-Key") : t("Claude-Code-Login")}</span>
              </Row>
              {/* Beides gibt es nur im lokalen Betrieb */}
              {!CLOUD && <>
              <Row title={t("GitHub-Token")} hint={t("Ohne Token erlaubt GitHub 60 Anfragen pro Stunde für Release Notes. Setzen über die Umgebungsvariable GITHUB_TOKEN vor dem Start.")}>
                <span className={`badge ${status.githubToken ? "green" : ""}`}>{status.githubToken ? t("Gesetzt") : t("Nicht gesetzt")}</span>
              </Row>
              <Row title={t("Datenordner")} hint={t("Repos, Agents, Jobs, Läufe und Logs. Ändern mit RELVO_HOME vor dem Start.")}>
                <code className="setting__value">{status.home}</code>
              </Row>
              </>}
              <Row title={t("Version")}>
                <span className="setting__value">{status.version}, Node {status.node}</span>
              </Row>
            </>
          )}
          {status?.authRequired && (
            <Row title={t("Abmelden")} hint={t("Beendet die Sitzung auf diesem Gerät.")}>
              <button className="btn" onClick={() => api.post("/api/logout").then(() => window.dispatchEvent(new Event("relvo:logout")))}>{t("Abmelden")}</button>
            </Row>
          )}
          <div className="card-body faint small" style={{ borderTop: "1px solid var(--border)" }}>
            {CLOUD
              ? t("Den Schlüssel für den Agent hinterlegst du pro Repo unter «Repos → Einrichten». Relvo verschlüsselt ihn für GitHub und speichert ihn nicht.")
              : t("Schlüssel und Tokens werden nie in der Oberfläche eingegeben oder gespeichert, nur über Umgebungsvariablen gesetzt.")}
          </div>
        </section>
      </div>
    </>
  );
}
