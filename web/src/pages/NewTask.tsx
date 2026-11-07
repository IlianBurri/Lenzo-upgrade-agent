// Dialog: freien Auftrag starten, z. B. mit dem Text von der Startseite.
import { useState } from "react";
import { api, go, useData, type Run } from "../api";
import { clearDraft, MAX_TASK_CHARS } from "../draft";
import { t } from "../i18n";
import { Dialog, Field, useAction } from "../ui";
import { ImproveTask } from "../ai";

export function NewTaskDialog({ onClose, initialTask = "" }: { onClose: () => void; initialTask?: string }) {
  const { repos, agents, settings } = useData();
  const usable = repos.filter((r) => r.exists);
  const [repoId, setRepoId] = useState(usable[0]?.id ?? "");
  const [agentId, setAgentId] = useState((agents.some((a) => a.id === settings.defaultAgentId) ? settings.defaultAgentId : agents[0]?.id) ?? "");
  const [task, setTask] = useState(initialTask);
  const { busy, run } = useAction();
  const repo = usable.find((r) => r.id === repoId);

  const close = () => { clearDraft(); onClose(); };
  const submit = async () => {
    const created = await run(() => api.post<Run>("/api/tasks", { repoId, agentId, task: task.trim() }), t("Auftrag eingereiht"));
    if (created) { clearDraft(); onClose(); go(`/runs/${created.id}`); }
  };

  if (usable.length === 0) {
    return (
      <Dialog title={t("Neuer Auftrag")} onClose={onClose}>
        <p className="muted">{t("Füge zuerst ein Repo hinzu. Dein Auftrag bleibt gespeichert und erscheint danach wieder.")}</p>
        <a className="btn primary" href="#/repos" onClick={onClose}>{t("Zu den Repos")}</a>
      </Dialog>
    );
  }

  return (
    <Dialog title={t("Neuer Auftrag")} onClose={close} footer={<>
      <button className="btn" onClick={close}>{t("Verwerfen")}</button>
      <button className="btn primary" disabled={busy || !task.trim() || !repoId || !agentId} onClick={submit}>
        {busy ? <><span className="spinner" /> {t("Starte …")}</> : t("Auftrag starten")}
      </button>
    </>}>
      <div className="form">
        <Field label={t("Auftrag")} hint={t("{n} von {max} Zeichen. Ergebnis ist ein Pull Request, gemergt wird nur von dir.", { n: task.length, max: MAX_TASK_CHARS })}>
          <textarea value={task} onChange={(e) => setTask(e.target.value.slice(0, MAX_TASK_CHARS))} rows={5} autoFocus />
        </Field>
        <ImproveTask task={task} setTask={setTask} />
        <Field label={t("Repo")}>
          <select value={repoId} onChange={(e) => setRepoId(e.target.value)}>
            {usable.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </Field>
        {repo && !repo.checks.length && !repo.detectedChecks.length && (
          <div className="note-box">{t("Dieses Repo hat keine Checks. Das Ergebnis wird als ungeprüfter Entwurf geöffnet.")}</div>
        )}
        <Field label={t("Agent")}>
          <select value={agentId} onChange={(e) => setAgentId(e.target.value)}>
            {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </Field>
      </div>
    </Dialog>
  );
}
