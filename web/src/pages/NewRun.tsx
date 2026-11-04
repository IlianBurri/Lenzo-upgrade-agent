import { t } from "../i18n";
// Dialog: ein einzelnes Upgrade sofort starten.
import { useEffect, useState } from "react";
import { api, go, useData, type Outdated, type Run } from "../api";
import { Dialog, Field, Segmented, useAction } from "../ui";

export function NewRunDialog({ onClose, repoId: initialRepo, pkg: initialPkg, agentId: initialAgent }: {
  onClose: () => void; repoId?: string; pkg?: string; agentId?: string;
}) {
  const { repos, agents, settings } = useData();
  const [repoId, setRepoId] = useState(initialRepo ?? repos[0]?.id ?? "");
  const [agentId, setAgentId] = useState(initialAgent ?? (agents.some((a) => a.id === settings.defaultAgentId) ? settings.defaultAgentId : agents[0]?.id) ?? "");
  const [pkg, setPkg] = useState(initialPkg ?? "");
  const [mode, setMode] = useState<"next" | "latest" | "exact">(settings.defaultVersion);
  const [exact, setExact] = useState("");
  const [outdated, setOutdated] = useState<Outdated[] | null>(null);
  const { busy, run } = useAction();

  useEffect(() => {
    if (!repoId) return;
    setOutdated(null);
    api.get<Outdated[]>(`/api/repos/${repoId}/outdated`).then(setOutdated, () => setOutdated([]));
  }, [repoId]);

  const selected = outdated?.find((o) => o.name === pkg);
  const submit = async () => {
    const created = await run(() => api.post<Run>("/api/runs", {
      repoId, agentId, pkg: pkg.trim(), version: mode === "exact" ? exact.trim() : mode,
    }), t("Lauf eingereiht"));
    if (created) { onClose(); go(`/runs/${created.id}`); }
  };

  if (repos.length === 0) {
    return (
      <Dialog title={t("Neuer Lauf")} onClose={onClose}>
        <p className="muted">{t("Zuerst ein Repo hinzufügen.")}</p>
        <a className="btn primary" href="#/repos" onClick={onClose}>{t("Zu den Repos")}</a>
      </Dialog>
    );
  }

  return (
    <Dialog title={t("Neuer Lauf")} onClose={onClose} footer={<>
      <button className="btn" onClick={onClose}>{t("Abbrechen")}</button>
      <button className="btn primary" disabled={busy || !pkg.trim() || (mode === "exact" && !exact.trim())} onClick={submit}>
        {t("Upgrade starten")}
      </button>
    </>}>
      <div className="form">
        <div className="form-row">
          <Field label={t("Repo")}>
            <select value={repoId} onChange={(e) => { setRepoId(e.target.value); setPkg(""); }}>
              {repos.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </Field>
          <Field label={t("Agent")}>
            <select value={agentId} onChange={(e) => setAgentId(e.target.value)}>
              {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </Field>
        </div>
        <Field label={t("Paket")} hint={
          outdated === null ? t("Suche veraltete Pakete …")
            : outdated.length ? t("{n} veraltete Pakete gefunden, oder einen Namen eintippen.", { n: outdated.length })
            : t("Keine veralteten Pakete gefunden.")
        }>
          <input list="outdated-list" value={pkg} onChange={(e) => setPkg(e.target.value)} placeholder={t("z. B. three")} autoFocus />
          <datalist id="outdated-list">
            {outdated?.map((o) => <option key={o.name} value={o.name}>{`${o.current} → ${o.latest}`}</option>)}
          </datalist>
        </Field>
        <Field label={t("Zielversion")} hint={selected && (
          mode === "next" ? `${selected.current} → ${selected.next}` : mode === "latest" ? `${selected.current} → ${selected.latest}` : undefined
        )}>
          <div className="row">
            <Segmented value={mode} onChange={setMode}
              options={[["next", t("Nächste Version")], ["latest", t("Neueste")], ["exact", t("Genau …")]]} />
            {mode === "exact" && <input style={{ width: 140 }} value={exact} onChange={(e) => setExact(e.target.value)} placeholder="1.2.3" />}
          </div>
        </Field>
        <div className="muted small">
          {t("Der Lauf arbeitet in einem eigenen Git-Worktree und legt einen Branch upgrade/… an. Dein Checkout wird nicht verändert. Gemergt wird nur von dir.")}
        </div>
      </div>
    </Dialog>
  );
}
