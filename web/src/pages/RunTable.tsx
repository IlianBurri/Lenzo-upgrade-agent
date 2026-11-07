import { t } from "../i18n";
import { duration, go, money, tokens, totalTokens, when, useData, type Run } from "../api";
import { StatusBadge, Versions } from "../ui";

export function RunTable({ runs }: { runs: Run[] }) {
  const { repos, agents } = useData();
  const repoName = (id: string) => repos.find((r) => r.id === id)?.name ?? "(gelöscht)";
  const agentName = (id: string) => agents.find((a) => a.id === id)?.name ?? "(gelöscht)";
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>{t("Status")}</th><th>{t("Paket")}</th><th>{t("Repo")}</th><th className="hide-sm">{t("Agent")}</th>
            <th className="hide-sm">{t("Auslöser")}</th><th className="num">{t("Runden")}</th><th className="num">{t("Dauer")}</th>
            <th className="num">{t("Tokens")}</th><th className="num">{t("Kosten")}</th><th className="num">{t("Erstellt")}</th>
          </tr>
        </thead>
        <tbody>
          {runs.map((r) => (
            <tr key={r.id} className="clickable" onClick={() => go(`/runs/${r.id}`)}>
              <td><StatusBadge status={r.status} unchecked={r.unchecked} /></td>
              <td><a href={`#/runs/${r.id}`} className="pkg" onClick={(e) => e.stopPropagation()}>{r.pkg}</a> <Versions run={r} /></td>
              <td>{repoName(r.repoId)}</td>
              <td className="hide-sm muted">{agentName(r.agentId)}</td>
              <td className="hide-sm muted">{r.trigger === "schedule" ? t("Zeitplan") : t("Von Hand")}</td>
              <td className="num">{r.rounds || "–"}</td>
              <td className="num nowrap">{duration(r.durationMs)}</td>
              <td className="num nowrap">{tokens(totalTokens(r))}</td>
              <td className="num">{r.costUsd ? money(r.costUsd) : "–"}</td>
              <td className="num nowrap muted">{when(r.createdAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
