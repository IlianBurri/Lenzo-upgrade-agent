import { ModelPicker, providerName } from "../ModelPicker";
import { t } from "../i18n";
import { useState } from "react";
import { api, money, useData, type AgentProfile } from "../api";
import { Dialog, Field, Icon, useAction } from "../ui";

const TOOLS = (): [string, string][] => [
  ["Read", t("Dateien lesen")], ["Glob", t("Dateien suchen")], ["Grep", t("Text suchen")],
  ["Edit", t("Dateien ändern")], ["Write", t("Dateien schreiben")], ["Bash", t("Befehle ausführen")],
  ["WebFetch", t("Webseiten lesen")], ["WebSearch", t("Im Web suchen")],
];

type Draft = Omit<AgentProfile, "id" | "createdAt">;
const BLANK: Draft = {
  name: "", description: "", model: "", budgetUsd: 2, rounds: 3, maxTurns: 60,
  allowedTools: ["Read", "Edit", "Write", "Glob", "Grep", "Bash", "WebFetch"], instructions: "",
};

function AgentDialog({ agent, onClose }: { agent?: AgentProfile; onClose: () => void }) {
  const { reload } = useData();
  const [d, setD] = useState<Draft>(agent ?? BLANK);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));
  const { busy, run } = useAction();

  const save = async () => {
    const ok = await run(() => (agent ? api.put(`/api/agents/${agent.id}`, d) : api.post("/api/agents", d)), t("Agent gespeichert"));
    if (ok) { await reload(); onClose(); }
  };
  const toggleTool = (t: string) =>
    set("allowedTools", d.allowedTools.includes(t) ? d.allowedTools.filter((x) => x !== t) : [...d.allowedTools, t]);

  return (
    <Dialog wide title={agent ? t("Agent «{name}» bearbeiten", { name: agent.name }) : t("Neuer Agent")} onClose={onClose} footer={<>
      <button className="btn" onClick={onClose}>{t("Abbrechen")}</button>
      <button className="btn primary" disabled={busy || !d.name.trim()} onClick={save}>{t("Speichern")}</button>
    </>}>
      <div className="form">
        <div className="form-row">
          <Field label={t("Name")}><input value={d.name} onChange={(e) => set("name", e.target.value)} placeholder={t("z. B. Vorsichtig")} autoFocus /></Field>
        </div>
        <ModelPicker provider={d.provider ?? "claude"} model={d.model}
          onChange={(provider, model) => setD((x) => ({ ...x, provider, model }))} />
        <Field label={t("Beschreibung")}><input value={d.description} onChange={(e) => set("description", e.target.value)} placeholder={t("Wofür dieser Agent gedacht ist")} /></Field>
        <div className="form-row">
          <Field label={t("Budget pro Lauf ($)")} hint={d.provider === "codex" || d.provider === "opencode" ? t("Dieser Agent hält das Budget nicht selbst ein, es dient nur als Richtwert") : t("Danach bricht der Agent ab")}>
            <input type="number" min={0.05} max={50} step={0.25} value={d.budgetUsd} onChange={(e) => set("budgetUsd", Number(e.target.value))} />
          </Field>
          <Field label={t("Runden")} hint={t("Wie oft er nachbessern darf")}>
            <input type="number" min={1} max={10} value={d.rounds} onChange={(e) => set("rounds", Number(e.target.value))} />
          </Field>
          <Field label={t("Max. Schritte pro Runde")} hint={t("maxTurns")}>
            <input type="number" min={5} max={300} value={d.maxTurns} onChange={(e) => set("maxTurns", Number(e.target.value))} />
          </Field>
        </div>
        <div className="field">
          <span className="label">{t("Erlaubte Tools")}</span>
          <div className="chips">
            {TOOLS().map(([t, label]) => (
              <label key={t} className="check badge" style={{ padding: "4px 10px" }}>
                <input type="checkbox" checked={d.allowedTools.includes(t)} onChange={() => toggleTool(t)} />
                <span className="mono">{t}</span> <span className="faint">{label}</span>
              </label>
            ))}
          </div>
          {!d.allowedTools.includes("Edit") && <div className="note-box">{t("Ohne «Edit» kann der Agent keinen Code ändern.")}</div>}
        </div>
        <Field label={t("Zusätzliche Anweisungen")} hint={t("Werden an den Prompt angehängt, z. B. «Lies immer zuerst den Migration Guide mit WebFetch.»")}>
          <textarea value={d.instructions} onChange={(e) => set("instructions", e.target.value)} rows={5} />
        </Field>
      </div>
    </Dialog>
  );
}

export function Agents() {
  const { agents, jobs, runs, reload } = useData();
  const [editing, setEditing] = useState<AgentProfile | "new" | null>(null);
  const { run } = useAction();

  const remove = async (a: AgentProfile) => {
    if (!confirm(t("Agent «{name}» löschen?", { name: a.name }))) return;
    if (await run(() => api.del(`/api/agents/${a.id}`), t("Gelöscht"))) await reload();
  };
  const duplicate = async (a: AgentProfile) => {
    const { id: _id, createdAt: _c, ...rest } = a;
    if (await run(() => api.post("/api/agents", { ...rest, name: t("{name} (Kopie)", { name: a.name }) }), t("Kopiert"))) await reload();
  };

  return (
    <>
      <div className="page-head">
        <h1>{t("Agents")}</h1>
        <span className="sub">{t("Profile mit Modell, Budget und Regeln")}</span>
        <div className="actions"><button className="btn primary" onClick={() => setEditing("new")}><Icon name="plus" />{" "}{t("Neuer Agent")}</button></div>
      </div>
      <div className="grid-cards">
        {agents.map((a) => {
          const own = runs.filter((r) => r.agentId === a.id && (r.status === "green" || r.status === "red"));
          const green = own.filter((r) => r.status === "green").length;
          return (
            <div className="card" key={a.id}>
              <div className="card-head">
                <Icon name="agents" />
                <h2 className="ellipsis">{a.name}</h2>
                <div className="actions">
                  <button className="btn ghost sm" onClick={() => setEditing(a)} aria-label={t("Bearbeiten")}><Icon name="edit" size={14} /></button>
                  <button className="btn ghost sm" onClick={() => duplicate(a)} aria-label={t("Kopieren")}><Icon name="copy" size={14} /></button>
                  <button className="btn ghost sm danger" onClick={() => remove(a)} aria-label={t("Löschen")}><Icon name="trash" size={14} /></button>
                </div>
              </div>
              <div className="card-body stack" style={{ gap: 10 }}>
                {a.description && <div className="muted">{a.description}</div>}
                <dl className="meta" style={{ margin: 0, gridTemplateColumns: "repeat(3, 1fr)" }}>
                  <div><dt>{t("Modell")}</dt><dd className="small"><span className="badge">{providerName(a.provider)}</span> <span className="mono">{a.model || t("Standard")}</span></dd></div>
                  <div><dt>{t("Budget")}</dt><dd>{money(a.budgetUsd)}</dd></div>
                  <div><dt>{t("Runden")}</dt><dd>{a.rounds} × {a.maxTurns}</dd></div>
                </dl>
                <div className="chips">{a.allowedTools.map((t) => <span key={t} className="tag">{t}</span>)}</div>
                {a.instructions && <div className="small muted ellipsis" title={a.instructions}><span className="faint">{t("Anweisungen:")}{" "}</span>{a.instructions}</div>}
                <div className="small faint">
                  {own.length ? t("{g}/{n} Läufe grün", { g: green, n: own.length }) : t("Noch keine Läufe")}, {t("in {n} Jobs", { n: jobs.filter((j) => j.agentId === a.id).length })}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {editing && <AgentDialog agent={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />}
    </>
  );
}
