// Protokoll-Reiter: was die Agenten in diesem Projekt getan haben, wer was erlaubt hat und was es heute gekostet hat.
// Liest .lenzo/protokoll.jsonl und lädt alle paar Sekunden neu, solange der Reiter offen ist.
import { useEffect, useState } from "react";
import { invoke } from "./invoke";
import { RefreshCw, ScrollText } from "lucide-react";
import { AgentAvatar } from "./AgentAvatar";
import { KIND_LABEL, LOG_PATH, costByAgent, dayOf, formatUsd, localDay, parseLog, type LogEntry, type LogKind } from "./log";
import { t, locale } from "./i18n";

const FILTERS: [string, string, LogKind[]][] = [
  ["alle", "Alles", []],
  ["freigaben", "Freigaben", ["erlaubt", "abgelehnt", "gesperrt"]],
  ["auftraege", "Aufträge", ["auftrag", "auftrag-vergeben", "ergebnis", "fertig"]],
  ["werkzeuge", "Werkzeuge", ["werkzeug"]],
  ["probleme", "Probleme", ["fehler", "gestoppt", "abgelehnt", "gesperrt"]],
];

export function LogView({ root, visible }: { root: string; visible: boolean }) {
  const [entries, setEntries] = useState<LogEntry[]>([]);
  const [filter, setFilter] = useState("alle");
  const [agent, setAgent] = useState("alle");
  const [limit, setLimit] = useState(200);

  const load = () => invoke<string>("read_file", { path: `${root}/${LOG_PATH}` }).then((t) => setEntries(parseLog(t)), () => setEntries([]));
  useEffect(() => {
    if (!visible) return;
    void load();
    const t = setInterval(() => void load(), 5000);
    return () => clearInterval(t);
  }, [visible, root]);

  const kinds = FILTERS.find(([id]) => id === filter)![2];
  const shown = entries.filter((e) => (agent === "alle" || e.agent === agent) && (kinds.length === 0 || kinds.includes(e.kind)));
  const today = localDay();
  const costs = Object.entries(costByAgent(entries, today));
  const agents = [...new Map(entries.map((e) => [e.agent, e.name || "Allgemein"])).entries()];

  return (
    <div className="logview">
      <div className="log-top">
        <h2><ScrollText size={18} aria-hidden="true" /> Protokoll</h2>
        <span className="spacer" />
        <button className="icon-btn" title={t("Neu laden")} aria-label={t("Neu laden")} onClick={() => void load()}><RefreshCw size={15} /></button>
      </div>
      <p className="muted">{t("Alles, was Agenten in diesem Projekt tun, und jede Freigabe. Die Datei liegt in")} <code>{LOG_PATH}</code>.</p>

      {costs.length > 0 && (
        <div className="log-costs">
          <b>Heute</b>
          {costs.map(([id, c]) => <span key={id} className="chip">{id && <AgentAvatar name={c.name} size={16} />}{c.name || "Allgemein"} {formatUsd(c.cost)}</span>)}
        </div>
      )}

      <div className="log-filters">
        <div className="segmented">{FILTERS.map(([id, label]) => <button key={id} className={filter === id ? "on" : ""} onClick={() => setFilter(id)}>{label}</button>)}</div>
        {agents.length > 1 && (
          <select value={agent} onChange={(e) => setAgent(e.target.value)} aria-label="Agent">
            <option value="alle">{t("Alle Agenten")}</option>
            {agents.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        )}
      </div>

      {shown.length === 0 && <p className="muted log-empty">{entries.length === 0 ? t("Noch nichts passiert. Sobald ein Agent arbeitet, steht es hier.") : t("Nichts für diesen Filter.")}</p>}
      <ol className="log-list">
        {shown.slice(0, limit).map((e, i) => {
          const day = dayOf(e.t);
          const showDay = i === 0 || dayOf(shown[i - 1].t) !== day;
          return (
            <li key={`${e.t}-${i}`}>
              {showDay && <div className="log-day">{day === today ? t("Heute") : new Date(e.t).toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long" })}</div>}
              <div className={`log-row k-${e.kind}`}>
                <time className="muted">{new Date(e.t).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</time>
                {e.agent ? <AgentAvatar name={e.name} size={18} /> : <span className="log-dot" />}
                <span className="log-name">{e.name || "Allgemein"}</span>
                <span className={`log-kind k-${e.kind}`}>{KIND_LABEL[e.kind] ?? e.kind}</span>
                <span className="log-text" title={e.text}>{e.text}</span>
                {e.cost ? <span className="muted log-cost">{formatUsd(e.cost)}</span> : null}
              </div>
            </li>
          );
        })}
      </ol>
      {shown.length > limit && <button className="log-more" onClick={() => setLimit((l) => l + 200)}>Ältere zeigen ({shown.length - limit})</button>}
    </div>
  );
}
