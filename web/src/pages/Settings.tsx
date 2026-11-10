import { useEffect, useState, type ReactNode } from "react";
import { api, CLOUD, useData, type Settings } from "../api";
import { Segmented, Switch, useToast } from "../ui";
import { PushSwitch } from "../Push";
import { LANGUAGES, t } from "../i18n";
import { GitHubConnect } from "../GitHubConnect";
import { HostingConnect } from "../HostingConnect";
import { useMe } from "../me";
import { PlanCredits, setPlan, type Credits } from "../ai";

interface Status {
  home: string;
  version: string;
  node: string;
  auth: "api-key" | "claude-login";
  githubToken: boolean;
  authRequired?: boolean;
}

interface WaitlistEntry {
  userId: string; email: string; at: string; task: string; name?: string; lang?: string; source?: string;
  /** Antworten aus der Einrichtung nach der Anmeldung (nur bei Konten) */
  profile?: { experience?: string; goals?: string[]; source?: string; sourceOther?: string } | null;
}
const SOURCE_LABEL: Record<string, string> = { instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube", google: "Google", friends: "Freunde", other: "Anderes" };
const EXPERIENCE_LABEL: Record<string, string> = { none: "Programmiert nicht", some: "Programmiert ein bisschen", pro: "Programmiert beruflich" };
const sourceOf = (w: WaitlistEntry) => w.profile?.source ? (w.profile.source === "other" && w.profile.sourceOther ? w.profile.sourceOther : SOURCE_LABEL[w.profile.source]) : "";

/** Warteliste als CSV für Excel oder Google Sheets. Semikolon und BOM, damit Umlaute und Spalten in Excel stimmen. */
function downloadCsv(list: WaitlistEntry[]) {
  const cell = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const rows = [["E-Mail", "Name", "Idee", "Sprache", "Eingetragen über", "Gefunden über", "Erfahrung", "Will bauen", "Eingetragen"],
    ...list.map((w) => [w.email, w.name ?? "", w.task ?? "", w.lang ?? "", w.userId ? "Konto" : "Formular", sourceOf(w),
      w.profile?.experience ? EXPERIENCE_LABEL[w.profile.experience] ?? "" : "", (w.profile?.goals ?? []).join(", "), w.at])];
  const blob = new Blob(["\uFEFF" + rows.map((r) => r.map((c) => cell(String(c))).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" });
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `lenzo-warteliste-${new Date().toISOString().slice(0, 10)}.csv` });
  a.click();
  URL.revokeObjectURL(a.href);
}
interface Member { userId: string; email: string; addedAt: string; credits: Credits | null }
const PLAN_OPTIONS: [string, string][] = [["free", "Free"], ["pro", "Pro"], ["max", "Max"]];

/** Nur für den Admin: Warteliste freischalten und freigeschaltete Konten verwalten (nur in der Cloud) */
function Access() {
  const [list, setList] = useState<WaitlistEntry[] | null>(null);
  const [members, setMembers] = useState<Member[] | null>(null);
  const [interest, setInterest] = useState<number | null>(null);
  const toast = useToast();
  const load = () => {
    api.get<{ count?: number }>("/api/interest").then((r) => setInterest(r.count ?? null), () => undefined);
    api.get<WaitlistEntry[]>("/api/waitlist").then(setList, () => setList([]));
    api.get<Member[]>("/api/admin/members").then(setMembers, () => setMembers([]));
  };
  useEffect(load, []);
  const approve = async (w: WaitlistEntry) => {
    try { await api.post("/api/admin/members", { userId: w.userId }); toast(t("{e} ist freigeschaltet", { e: w.email || w.userId })); load(); }
    catch (err) { toast((err as Error).message, true); }
  };
  const changePlan = async (m: Member, plan: string) => {
    try { await setPlan(m.userId, plan, false); toast(t("Plan für {e} geändert", { e: m.email || m.userId })); load(); }
    catch (err) { toast((err as Error).message, true); }
  };
  const revoke = async (m: Member) => {
    if (!confirm(t("Zugang für {e} entziehen? Repos und Läufe bleiben gespeichert.", { e: m.email || m.userId }))) return;
    try { await api.del(`/api/admin/members/${m.userId}`); toast(t("Zugang entzogen")); load(); }
    catch (err) { toast((err as Error).message, true); }
  };
  return (
    <>
      <section className="card" aria-labelledby="s-waitlist">
        <div className="card-head"><h2 id="s-waitlist">{t("Warteliste")}</h2>{list && <span className="badge">{list.length}</span>}
          {!!list?.length && <button className="btn sm right" onClick={() => downloadCsv(list)}>{t("Als CSV herunterladen")}</button>}</div>
        {!list ? <div className="card-body muted">{t("Lade …")}</div>
          : list.length === 0 ? <div className="card-body muted">{t("Noch niemand auf der Warteliste.")}</div>
            : list.map((w) => (
              <div className="list-item" key={w.userId} style={{ display: "block" }}>
                <div className="row">
                  <strong>{w.email || w.userId}</strong>
                  {w.name && <span className="muted small">{w.name}</span>}
                  {sourceOf(w) && <span className="badge" title={t("Wie hat diese Person von Lenzo erfahren?")}>{t(sourceOf(w))}</span>}
                  <span className="faint small">{new Date(w.at).toLocaleString()}</span>
                  {/* Einträge aus dem Formular haben noch kein Konto: freischalten geht erst, wenn sie sich anmelden */}
                  {w.userId ? <button className="btn sm primary right" onClick={() => approve(w)}>{t("Freischalten")}</button>
                    : <span className="badge right" title={t("Eingetragen über das Formular auf der Startseite. Freischalten geht, sobald sich die Person mit dieser E-Mail anmeldet.")}>{t("Ohne Konto")}</span>}
                </div>
                {w.task && <div className="muted small" style={{ whiteSpace: "pre-wrap", marginTop: 4 }}>{w.task}</div>}
              </div>
            ))}
      </section>
      <section className="card" aria-labelledby="s-members">
        <div className="card-head"><h2 id="s-members">{t("Freigeschaltete Konten")}</h2>{members && <span className="badge">{members.length}</span>}</div>
        {!members ? <div className="card-body muted">{t("Lade …")}</div>
          : members.length === 0 ? <div className="card-body muted">{t("Ausser dir hat noch niemand Zugang.")}</div>
            : members.map((m) => (
              <div className="list-item" key={m.userId}>
                <strong>{m.email || m.userId}</strong>
                <span className="faint small">{t("seit {d}", { d: new Date(m.addedAt).toLocaleDateString() })}</span>
                {m.credits && <>
                  <span className="faint small">{t("{n}/{max} Credits", { n: m.credits.creditsLeft, max: m.credits.creditsPerMonth })}</span>
                  <select className="right" value={m.credits.plan} onChange={(e) => changePlan(m, e.target.value)}
                    aria-label={t("Plan für {e}", { e: m.email || m.userId })}>
                    {PLAN_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                </>}
                <button className="btn sm ghost danger right" onClick={() => revoke(m)}>{t("Zugang entziehen")}</button>
              </div>
            ))}
        <div className="card-body faint small" style={{ borderTop: "1px solid var(--border)" }}>
          {t("Freigeschaltete Konten sehen nur ihre eigenen Repos und Läufe. Ihre Läufe laufen in ihren eigenen GitHub Actions mit ihrem eigenen Schlüssel.")}
          {interest !== null && <> {t("{n} Konten möchten Läufe mit Lenzo-Credits statt eigenem Schlüssel.", { n: interest })}</>}
        </div>
      </section>
    </>
  );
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
  const me = useMe();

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
        {CLOUD && <PlanCredits admin={!!me?.admin} userId={me?.userId} />}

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
          <Row title={t("Dev-Modus")} hint={t("Zeigt im Builder Code-Änderungen, Logs und Kosten pro Nachricht und lässt dich den Agent wählen.")}>
            <Switch checked={!!settings.devMode} onChange={(devMode) => save({ devMode })} label={t("Dev-Modus")} />
          </Row>
          <Row title={t("Nachrichten aufs Handy")} hint={t("Meldet sich, wenn Lenzo fertig ist oder dich braucht. Gilt für dieses Gerät.")}>
            <PushSwitch />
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
              options={([["1", "1"], ["2", "2"], ["3", "3"], ["4", "4"]] as ["1" | "2" | "3" | "4", string][])
                .filter(([v]) => !me?.limits || Number(v) <= me.limits.maxParallel)} />
          </Row>
          <Row title={t("Alle geplanten Jobs pausieren")}
            hint={t("Hält alle geplanten Jobs an ({n} aktiv), ohne sie einzeln auszuschalten. Beim Fortsetzen wird ein verpasster Termin einmal nachgeholt. «Jetzt starten» geht weiterhin.", { n: scheduled })}>
            <Switch checked={settings.schedulerPaused} label={t("Zeitplan pausieren")}
              onChange={(v) => save({ schedulerPaused: v }, v ? t("Zeitplan pausiert") : t("Zeitplan läuft wieder"))} />
          </Row>
        </section>

        {me?.admin && <Access />}

        <section className="card" aria-labelledby="s-github">
          <div className="card-head"><h2 id="s-github">GitHub</h2></div>
          <GitHubConnect />
        </section>

        {CLOUD && (
          <section className="card" aria-labelledby="s-hosting">
            <div className="card-head"><h2 id="s-hosting">{t("Hosting")}</h2></div>
            <HostingConnect />
          </section>
        )}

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
              ? t("Den Schlüssel für den Agent hinterlegst du pro Repo unter «Repos → Einrichten». Lenzo verschlüsselt ihn für GitHub und speichert ihn nicht.")
              : t("Schlüssel und Tokens werden nie in der Oberfläche eingegeben oder gespeichert, nur über Umgebungsvariablen gesetzt.")}
          </div>
        </section>
      </div>
    </>
  );
}
