import { useEffect, useState, type ReactNode } from "react";
import { api, useData, type Settings } from "../api";
import { Segmented, Switch, useToast } from "../ui";
import { LANGUAGES } from "../i18n";

interface Status {
  home: string;
  version: string;
  node: string;
  auth: "api-key" | "claude-login";
  githubToken: boolean;
}

/** Eine Zeile: links Beschriftung und Erklärung, rechts das Bedienelement */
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

  const save = async (patch: Partial<Settings>, message = "Gespeichert") => {
    try { await saveSettings(patch); toast(message); }
    catch (err) { toast((err as Error).message, true); }
  };

  const scheduled = jobs.filter((j) => j.enabled && j.schedule.kind !== "manual").length;

  return (
    <>
      <div className="page-head">
        <h1>Einstellungen</h1>
        <span className="sub">Änderungen werden sofort gespeichert</span>
      </div>

      <div className="stack settings">
        <section className="card" aria-labelledby="s-look">
          <div className="card-head"><h2 id="s-look">Darstellung</h2></div>
          <Row title="Farbschema" hint="«System» folgt der Einstellung deines Betriebssystems.">
            <Segmented value={settings.theme} onChange={(theme) => save({ theme })}
              options={[["system", "System"], ["light", "Hell"], ["dark", "Dunkel"]]} />
          </Row>
          <Row title="Sprache" hint="Sprache der Oberfläche. Logs und Reports der Agents bleiben auf Deutsch.">
            <select value={settings.language} onChange={(e) => save({ language: e.target.value as Settings["language"] })} aria-label="Sprache">
              {LANGUAGES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
            </select>
          </Row>
          <Row title="Dichte" hint="Kompakt zeigt mehr Zeilen in Tabellen und Listen.">
            <Segmented value={settings.density} onChange={(density) => save({ density })}
              options={[["comfortable", "Normal"], ["compact", "Kompakt"]]} />
          </Row>
        </section>

        <section className="card" aria-labelledby="s-runs">
          <div className="card-head"><h2 id="s-runs">Neue Läufe</h2></div>
          <Row title="Standard-Agent" hint="Ist in «Neuer Lauf» vorausgewählt.">
            <select value={settings.defaultAgentId} onChange={(e) => save({ defaultAgentId: e.target.value })} aria-label="Standard-Agent">
              <option value="">Erster in der Liste{agents[0] ? ` (${agents[0].name})` : ""}</option>
              {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </Row>
          <Row title="Zielversion" hint="«Nächste Version» macht kleine Schritte mit weniger Breaking Changes pro Lauf.">
            <Segmented value={settings.defaultVersion} onChange={(defaultVersion) => save({ defaultVersion })}
              options={[["next", "Nächste Version"], ["latest", "Neueste"]]} />
          </Row>
        </section>

        <section className="card" aria-labelledby="s-schedule">
          <div className="card-head"><h2 id="s-schedule">Läufe und Zeitplan</h2></div>
          <Row title="Gleichzeitige Läufe" hint="So viele Upgrades laufen parallel, immer höchstens eines pro Repo. Mehr Läufe verbrauchen das Limit schneller.">
            <Segmented value={String(settings.maxParallel) as "1" | "2" | "3" | "4"} onChange={(v) => save({ maxParallel: Number(v) })}
              options={[["1", "1"], ["2", "2"], ["3", "3"], ["4", "4"]]} />
          </Row>
          <Row title="Alle geplanten Jobs pausieren"
            hint={<>Hält {scheduled === 1 ? "den geplanten Job" : `alle ${scheduled} geplanten Jobs`} an, ohne sie einzeln auszuschalten.
              Beim Fortsetzen wird ein verpasster Termin einmal nachgeholt. «Jetzt starten» geht weiterhin.</>}>
            <Switch checked={settings.schedulerPaused} label="Zeitplan pausieren"
              onChange={(v) => save({ schedulerPaused: v }, v ? "Zeitplan pausiert" : "Zeitplan läuft wieder")} />
          </Row>
        </section>

        <section className="card" aria-labelledby="s-env">
          <div className="card-head"><h2 id="s-env">Anmeldung und Umgebung</h2></div>
          {!status ? <div className="card-body muted">Lade …</div> : (
            <>
              <Row title="Anmeldung bei Claude" hint={status.auth === "api-key"
                ? "ANTHROPIC_API_KEY ist gesetzt. Kosten werden über den API-Key abgerechnet."
                : "Kein ANTHROPIC_API_KEY gesetzt. Das SDK nutzt deinen Claude-Code-Login, Kosten sind dann nur geschätzt."}>
                <span className="badge">{status.auth === "api-key" ? "API-Key" : "Claude-Code-Login"}</span>
              </Row>
              <Row title="GitHub-Token" hint="Ohne Token erlaubt GitHub 60 Anfragen pro Stunde für Release Notes. Setzen über die Umgebungsvariable GITHUB_TOKEN vor dem Start.">
                <span className={`badge ${status.githubToken ? "green" : ""}`}>{status.githubToken ? "Gesetzt" : "Nicht gesetzt"}</span>
              </Row>
              <Row title="Datenordner" hint="Repos, Agents, Jobs, Läufe und Logs. Ändern mit UPGRADE_AGENT_HOME vor dem Start.">
                <code className="setting__value">{status.home}</code>
              </Row>
              <Row title="Version">
                <span className="setting__value">{status.version}, Node {status.node}</span>
              </Row>
            </>
          )}
          <div className="card-body faint small" style={{ borderTop: "1px solid var(--border)" }}>
            Schlüssel und Tokens werden nie in der Oberfläche eingegeben oder gespeichert, nur über Umgebungsvariablen gesetzt.
          </div>
        </section>
      </div>
    </>
  );
}
