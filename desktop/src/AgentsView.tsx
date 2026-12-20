// Agenten: Vorlagen auswählen und hinzufügen, oder einen eigenen Agenten anlegen.
import { useEffect, useRef, useState } from "react";
import { PermsChips, PermsEditor } from "./PermsEditor";
import { DEFAULT_PERMS, permsOf, type Perms } from "./permissions";
import { PROVIDERS, loadProfiles, saveProfiles, temperatureApplies, validate, type AgentProfile, type Provider } from "./agentProfiles";
import { PRESETS, toProfile } from "./agentPresets";
import { AgentAvatar } from "./AgentAvatar";
import { skillById } from "./skills";
import { Pencil, Plus, Trash2, UserPlus, X } from "lucide-react";
import { t } from "./i18n";

const EMPTY = { name: "", provider: "claude-cli" as Provider, model: "", temperature: 0.7, role: "", perms: DEFAULT_PERMS as Perms };
const STRENGTH_LABEL = { stark: "Starkes Modell", ausgewogen: "Ausgewogenes Modell", schnell: "Schnelles Modell" };
const newId = () => Math.random().toString(36).slice(2, 10);

/** `editRequest`: ein Agent soll direkt bearbeitet werden (Rechtsklick in der Seitenleiste). `onChange` meldet die neue Liste. */
/** `onNew` und `onEdit` öffnen den Teamkollegen-Assistenten als Fenster (App). `version` zählt hoch, wenn er gespeichert hat. */
export function AgentsView({ editRequest, onChange, onNew, onEdit, version = 0 }: { editRequest?: { id: string; n: number }; onChange?: (list: AgentProfile[]) => void; onNew?: () => void; onEdit?: (p: AgentProfile) => void; version?: number } = {}) {
  const [list, setList] = useState<AgentProfile[]>(() => loadProfiles());
  const formRef = useRef<HTMLFormElement>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [showForm, setShowForm] = useState(false);
  // Gesetzt, wenn ein vorhandener Agent bearbeitet wird
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState("");
  const set = <K extends keyof typeof EMPTY>(k: K, v: (typeof EMPTY)[K]) => setForm((f) => ({ ...f, [k]: v }));
  const showTemp = temperatureApplies(form.provider);
  const added = new Set(list.map((p) => p.name));

  useEffect(() => { if (version) setList(loadProfiles()); }, [version]);
  const store = (next: AgentProfile[]) => { saveProfiles(next); setList(next); onChange?.(next); };

  const toggle = (id: string) => setPicked((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id); else n.add(id);
    return n;
  });

  const addPicked = () => {
    const fresh = PRESETS.filter((p) => picked.has(p.id) && !added.has(p.name)).map((p) => ({ id: newId(), ...toProfile(p) }));
    store([...list, ...fresh]);
    setPicked(new Set());
  };

  const closeForm = () => { setForm(EMPTY); setError(""); setEditingId(null); setShowForm(false); };

  const startEdit = (p: AgentProfile) => {
    setForm({ name: p.name, provider: p.provider, model: p.model, temperature: p.temperature, role: p.role, perms: permsOf(p) });
    setEditingId(p.id);
    setError("");
    setShowForm(true);
  };

  useEffect(() => {
    if (!editRequest?.id) return;
    const all = loadProfiles();
    setList(all);
    const p = all.find((x) => x.id === editRequest.id);
    if (p) { startEdit(p); requestAnimationFrame(() => formRef.current?.scrollIntoView({ behavior: "smooth", block: "center" })); }
  }, [editRequest?.n]);

  const saveForm = () => {
    const problem = validate(form);
    if (problem) { setError(problem); return; }
    const name = form.name.trim();
    if (list.some((p) => p.name === name && p.id !== editingId)) { setError(t("Einen Agenten mit diesem Namen gibt es schon.")); return; }
    const values = { ...form, name, model: form.model.trim(), role: form.role.trim() };
    store(editingId ? list.map((p) => (p.id === editingId ? { ...p, ...values } : p)) : [...list, { id: newId(), ...values }]);
    closeForm();
  };

  return (
    <div className="agents">
      <h2>Agenten</h2>
      <p className="muted">{t("Wähl fertige Agenten aus oder leg einen eigenen an. Die Modelle sind Vorschläge: Planung und Sicherheit bekommen ein starkes Modell, Routinearbeit ein günstigeres.")}</p>

      <section>
        <div className="agents-bar">
          <h3>Vorlagen</h3>
          <button className="with-icon" disabled={picked.size === 0} onClick={addPicked}><Plus size={15} aria-hidden="true" />{picked.size > 0 ? t("{n} hinzufügen", { n: picked.size }) : t("Auswählen und hinzufügen")}</button>
        </div>
        <div className="preset-grid">
          {PRESETS.map((p) => {
            const isAdded = added.has(p.name);
            const isPicked = picked.has(p.id);
            return (
              <button key={p.id} type="button" disabled={isAdded} aria-pressed={isPicked}
                className={`preset ${isPicked ? "is-picked" : ""} ${isAdded ? "is-added" : ""}`} onClick={() => toggle(p.id)}>
                <span className="preset-head">
                  <AgentAvatar name={p.name} size={30} />
                  <b>{p.name}</b>
                  <span className="preset-check" aria-hidden="true">{isAdded ? "hinzugefügt" : isPicked ? "✓" : ""}</span>
                </span>
                <span className="muted">{p.summary}</span>
                <span className="preset-model"><span className={`strength strength-${p.strength}`}>{STRENGTH_LABEL[p.strength]}</span> {p.model} · Temperatur {p.temperature.toFixed(1)}</span>
                <PermsChips value={p.perms} />
                <small className="muted">{p.why}</small>
                <span className="skill-chips">{p.skills.map((id) => <span key={id} className="skill-chip" title={skillById(id)?.description}>{skillById(id)?.title ?? id}</span>)}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section>
        <div className="agents-bar">
          <h3>{t("Deine Agenten")}</h3>
          {onNew
            ? <button className="primary-btn with-icon" onClick={onNew}><UserPlus size={15} aria-hidden="true" />{t("Teamkollegen einrichten")}</button>
            : <button className="with-icon" onClick={() => (showForm ? closeForm() : setShowForm(true))}>{showForm ? <X size={15} aria-hidden="true" /> : <UserPlus size={15} aria-hidden="true" />}{showForm ? t("Abbrechen") : t("Eigenen Agenten erstellen")}</button>}
        </div>

        {showForm && (
          <form ref={formRef} className="agent-form" onSubmit={(e) => { e.preventDefault(); saveForm(); }}>
            {editingId && <p className="muted">{t("Du bearbeitest «{name}».", { name: list.find((p) => p.id === editingId)?.name ?? "" })}</p>}
            <input placeholder={t("Name, z. B. Datenbank-Experte")} value={form.name} onChange={(e) => set("name", e.target.value)} />
            <select value={form.provider} onChange={(e) => set("provider", e.target.value as Provider)} aria-label="Anbieter">
              {PROVIDERS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
            <input placeholder={t("Modell, z. B. sonnet")} value={form.model} onChange={(e) => set("model", e.target.value)} />
            <label className={showTemp ? "" : "muted"}>
              Temperatur {form.temperature.toFixed(1)} {showTemp ? "" : "(wirkt nur bei API-Anbietern)"}
              <input type="range" min={0} max={1} step={0.1} value={form.temperature} onChange={(e) => set("temperature", Number(e.target.value))} disabled={!showTemp} />
            </label>
            <textarea rows={3} placeholder={t("Rolle: Was macht dieser Agent, und worauf achtet er?")} value={form.role} onChange={(e) => set("role", e.target.value)} />
            <PermsEditor value={form.perms} onChange={(v) => set("perms", v)} codex={form.provider === "codex-cli"} />
            <button>{editingId ? t("Änderungen speichern") : t("Agent anlegen")}</button>
            {error && <p className="error">{error}</p>}
          </form>
        )}

        {list.length === 0 && <p className="muted">{t("Noch keine Agenten. Wähl oben Vorlagen aus oder erstelle einen eigenen.")}</p>}
        <ul className="agent-list">
          {list.map((p) => (
            <li key={p.id} className="agent-card">
              <div className="job-head"><span className="agent-title"><AgentAvatar name={p.name} size={28} /><span className="agent-name"><b>{p.name}</b>{p.title && <small className="muted">{p.title}</small>}</span></span><span className="muted">{PROVIDERS.find((x) => x.id === p.provider)?.label}</span></div>
              <p className="muted">{p.model} · Temperatur {p.temperature.toFixed(1)}</p>
              {p.role && <p className="agent-role">{p.role}</p>}
              <PermsChips value={permsOf(p)} onChange={(perms) => store(list.map((x) => (x.id === p.id ? { ...x, perms, browser: undefined } : x)))} />
              {!!p.skills?.length && <span className="skill-chips">{p.skills.map((id) => <span key={id} className="skill-chip" title={skillById(id)?.description}>{skillById(id)?.title ?? id}</span>)}</span>}
              <div className="job-actions">
                <button className="with-icon" onClick={() => (onEdit ? onEdit(p) : startEdit(p))}><Pencil size={14} aria-hidden="true" />Bearbeiten</button>
                <button className="danger with-icon" onClick={() => { if (editingId === p.id) closeForm(); store(list.filter((x) => x.id !== p.id)); }}><Trash2 size={14} aria-hidden="true" />Entfernen</button>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
