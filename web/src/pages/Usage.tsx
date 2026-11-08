// Nutzung: Limits von Claude und Codex, Tokens pro Werkzeug und Tag, pro Modell.
import { useCallback, useEffect, useMemo, useState } from "react";
import { api, CLOUD, money, tokens, useData } from "../api";
import { isoDay, lastDays, Legend, Meter, StackedDays, type Series } from "../charts";
import { locale, t } from "../i18n";
import { Segmented, useAction } from "../ui";

interface Tok { input: number; output: number; cacheRead: number; cacheWrite: number }
interface Window { utilization: number; resetsAt: string; status: string }
interface ToolUsage { available: boolean; days: Record<string, Tok>; models: Record<string, Tok>; total: Tok; sessions: number; lastActivity?: string }
interface CodexLimit { usedPercent: number; windowMinutes: number; resetsAt: string }
interface UsageData {
  claudeLimits: { observedAt: string; status: string; fiveHour?: Window; sevenDay?: Window } | null;
  auth: "api-key" | "claude-login";
  own: { days: Record<string, Tok>; costUsd: number; runs: number };
  claudeCode: ToolUsage;
  codex: ToolUsage & { plan?: string; limits?: { primary?: CodexLimit; secondary?: CodexLimit; observedAt: string } };
}

const sum = (x?: Tok) => (x ? x.input + x.output + x.cacheRead + x.cacheWrite : 0);
/** Was ein Modell wirklich verarbeitet hat, ohne Cache-Lesezugriffe */
const fresh = (x?: Tok) => (x ? x.input + x.output + x.cacheWrite : 0);

function relTime(iso: string) {
  const diff = Date.parse(iso) - Date.now();
  const abs = Math.abs(diff), min = Math.round(abs / 60000);
  const text = min < 60 ? t("{n} min", { n: min }) : min < 48 * 60 ? t("{h} h {m} min", { h: Math.floor(min / 60), m: min % 60 }) : t("{d} Tagen", { d: Math.round(min / 1440) });
  return diff >= 0 ? t("in {x}", { x: text }) : t("vor {x}", { x: text });
}
const at = (iso: string) => new Date(iso).toLocaleString(locale(), { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const windowName = (minutes: number) => minutes >= 1440 ? t("{d}-Tage-Fenster", { d: Math.round(minutes / 1440) }) : t("{h}-Stunden-Fenster", { h: Math.round(minutes / 60) });

function LimitRow({ title, percent, resetsAt }: { title: string; percent: number; resetsAt: string }) {
  const past = Date.parse(resetsAt) < Date.now();
  return (
    <div className="limit">
      <div className="limit-head">
        <span>{title}</span>
        <b>{Math.round(percent)} %</b>
      </div>
      <Meter percent={percent} label={title} />
      <div className="small muted">
        {past ? t("Zurückgesetzt am {t}: der aktuelle Stand ist erst nach der nächsten Nutzung bekannt.", { t: at(resetsAt) })
          : t("Setzt zurück {rel} ({t})", { rel: relTime(resetsAt), t: at(resetsAt) })}
      </div>
    </div>
  );
}

export function Usage() {
  const { runs, usageTick } = useData();
  const [data, setData] = useState<UsageData | null>(null);
  const [error, setError] = useState("");
  const [range, setRange] = useState<"7" | "30" | "90">("30");
  const [cacheMode, setCacheMode] = useState<"fresh" | "all">("fresh");
  const { busy, run } = useAction();

  const load = useCallback(() => api.get<UsageData>("/api/usage").then((d) => { setData(d); setError(""); }, (e) => setError(e.message)), []);
  // Neu laden bei neuen Läufen und wenn ein Lauf Limit-Angaben gemeldet hat
  useEffect(() => { void load(); }, [load, runs.length, usageTick]);

  const count = cacheMode === "fresh" ? fresh : sum;
  const series: Series[] = [
    { key: "own", label: "Lenzo", color: "var(--series-1)" },
    { key: "claudeCode", label: "Claude Code", color: "var(--series-2)" },
    { key: "codex", label: "Codex", color: "var(--series-3)" },
  ];
  const days = useMemo(() => !data ? [] : lastDays(Number(range)).map((date) => {
    const k = isoDay(date);
    return { date, values: { own: count(data.own.days[k]), claudeCode: count(data.claudeCode.days[k]), codex: count(data.codex.days[k]) } };
  }), [data, range, count]);

  if (error) return <div className="error-box">{error}</div>;
  if (!data) return <div className="row muted"><span className="spinner" /> {t("Lese Nutzungsdaten …")}</div>;

  const periodTotal = (d: Record<string, Tok>, n: number) => lastDays(n).reduce((s, date) => s + count(d[isoDay(date)]), 0);
  const rows = [
    { name: "Lenzo", days: data.own.days, total: Object.values(data.own.days).reduce((s, x) => s + count(x), 0), note: t("{n} Läufe, ca. {c}", { n: data.own.runs, c: money(data.own.costUsd) }), available: true },
    { name: "Claude Code", days: data.claudeCode.days, total: count(data.claudeCode.total), note: data.claudeCode.lastActivity ? t("zuletzt {rel}", { rel: relTime(data.claudeCode.lastActivity) }) : "", available: data.claudeCode.available },
    { name: "Codex", days: data.codex.days, total: count(data.codex.total), note: data.codex.lastActivity ? t("zuletzt {rel}", { rel: relTime(data.codex.lastActivity) }) : "", available: data.codex.available },
  ];
  const models = [
    ...Object.entries(data.claudeCode.models).map(([m, x]) => ({ tool: "Claude Code", model: m, x })),
    ...Object.entries(data.codex.models).map(([m, x]) => ({ tool: "Codex", model: m, x })),
  ].sort((a, b) => sum(b.x) - sum(a.x));
  const limits = data.claudeLimits;

  return (
    <>
      <div className="page-head">
        <h1>{t("Nutzung")}</h1>
        <span className="sub">{CLOUD ? t("Tokens und Kosten deiner Lenzo-Läufe") : t("Limits und Tokens deiner KI-Werkzeuge auf diesem Rechner")}</span>
      </div>

      <div className="grid-2" style={{ marginBottom: 16 }}>
        <section className="card" aria-labelledby="u-claude">
          <div className="card-head">
            <h2 id="u-claude">Claude</h2>
            <span className="badge">{data.auth === "api-key" ? t("API-Key") : t("Abo über Claude-Code-Login")}</span>
            <div className="actions">
              {data.auth !== "api-key" && (
                <button className="btn sm" disabled={busy} onClick={() => run(() => api.post("/api/usage/claude/check").then(load), t("Limits aktualisiert"))}>
                  {busy ? <span className="spinner" /> : null} {t("Jetzt prüfen")}
                </button>
              )}
            </div>
          </div>
          <div className="card-body stack" style={{ gap: 18 }}>
            {data.auth === "api-key" ? <div className="muted">{t("Mit API-Key gibt es keine Abo-Limits. Die Kosten stehen bei den Läufen.")}</div>
              : !limits ? <div className="muted">{t("Noch keine Angaben. Sie kommen mit dem nächsten Lauf, oder über «Jetzt prüfen».")}</div>
              : <>
                {limits.fiveHour && <LimitRow title={t("5-Stunden-Fenster")} percent={limits.fiveHour.utilization * 100} resetsAt={limits.fiveHour.resetsAt} />}
                {limits.sevenDay && <LimitRow title={t("7-Tage-Fenster")} percent={limits.sevenDay.utilization * 100} resetsAt={limits.sevenDay.resetsAt} />}
                <div className="faint small">{t("Stand: {t}", { t: at(limits.observedAt) })}</div>
              </>}
            {data.auth !== "api-key" && <div className="faint small">{t("«Jetzt prüfen» schickt eine kleinstmögliche Anfrage an Claude (Haiku). Sie zählt minimal zum Limit.")}</div>}
          </div>
        </section>

        <section className="card" aria-labelledby="u-codex">
          <div className="card-head">
            <h2 id="u-codex">Codex</h2>
            {data.codex.plan && <span className="badge">{t("Plan: {p}", { p: data.codex.plan })}</span>}
          </div>
          <div className="card-body stack" style={{ gap: 18 }}>
            {!data.codex.available ? <div className="muted">{CLOUD ? t("In der Cloud nicht verfügbar.") : t("Codex wurde auf diesem Rechner nicht gefunden (~/.codex).")}</div>
              : !data.codex.limits ? <div className="muted">{t("Keine Limit-Angaben in den Codex-Sitzungen gefunden.")}</div>
              : <>
                {data.codex.limits.primary && <LimitRow title={windowName(data.codex.limits.primary.windowMinutes)} percent={data.codex.limits.primary.usedPercent} resetsAt={data.codex.limits.primary.resetsAt} />}
                {data.codex.limits.secondary && <LimitRow title={windowName(data.codex.limits.secondary.windowMinutes)} percent={data.codex.limits.secondary.usedPercent} resetsAt={data.codex.limits.secondary.resetsAt} />}
                <div className="faint small">{t("Stand: {t}, aus der letzten Codex-Sitzung. Aktualisiert sich, sobald Codex wieder benutzt wird.", { t: at(data.codex.limits.observedAt) })}</div>
              </>}
          </div>
        </section>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-head">
          <h2>{t("Tokens pro Tag")}</h2>
          <div className="actions">
            <Segmented value={cacheMode} onChange={setCacheMode} options={[["fresh", t("Ohne Cache-Lesen")], ["all", t("Alles")]]} />
            <Segmented value={range} onChange={setRange} options={[["7", t("7 T")], ["30", t("30 T")], ["90", t("90 T")]]} />
          </div>
        </div>
        <div className="card-body" style={{ paddingBottom: 0 }}><Legend series={series} /></div>
        <StackedDays days={days} series={series} format={tokens} label={t("Tokens pro Tag und Werkzeug")} />
        <div className="card-body faint small" style={{ paddingTop: 0 }}>
          {t("Cache-Lesen: Text, den das Modell aus dem Zwischenspeicher wiederverwendet. Er macht oft über 90 % aus, kostet aber nur einen Bruchteil.")}
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="card-head"><h2>{t("Pro Werkzeug")}</h2></div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>{t("Werkzeug")}</th><th className="num">{t("Heute")}</th><th className="num">{t("7 Tage")}</th><th className="num">{t("30 Tage")}</th><th className="num">{t("Gesamt")}</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.name}>
                    <td><div style={{ fontWeight: 500 }}>{r.name}</div><div className="small faint">{r.available ? r.note : t("nicht gefunden")}</div></td>
                    <td className="num nowrap">{tokens(periodTotal(r.days, 1))}</td>
                    <td className="num nowrap">{tokens(periodTotal(r.days, 7))}</td>
                    <td className="num nowrap">{tokens(periodTotal(r.days, 30))}</td>
                    <td className="num nowrap">{tokens(r.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div className="card">
          <div className="card-head"><h2>{t("Pro Modell")}</h2></div>
          {models.length === 0 ? <div className="card-body muted">{t("Keine Daten.")}</div> : (
            <div className="table-wrap">
              <table>
                <thead><tr><th>{t("Modell")}</th><th>{t("Werkzeug")}</th><th className="num">{t("Eingabe")}</th><th className="num">{t("Ausgabe")}</th><th className="num">{t("Cache")}</th></tr></thead>
                <tbody>
                  {models.map((m) => (
                    <tr key={m.tool + m.model}>
                      <td className="mono small">{m.model}</td>
                      <td className="muted">{m.tool}</td>
                      <td className="num nowrap">{tokens(m.x.input)}</td>
                      <td className="num nowrap">{tokens(m.x.output)}</td>
                      <td className="num nowrap">{tokens(m.x.cacheRead + m.x.cacheWrite)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
      <p className="faint small" style={{ marginTop: 16 }}>
        {t("Gelesen werden nur Zahlen (Tokens, Modell, Zeit, Limits) aus ~/.claude/projects und ~/.codex/sessions, nie Inhalte oder Zugangsdaten.")}
      </p>
    </>
  );
}
