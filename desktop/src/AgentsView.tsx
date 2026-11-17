// Agenten anlegen: Name, Anbieter, Modell, Temperatur und Rolle. Ausführen kommt im nächsten Schritt.
import { useState } from "react";
import { PROVIDERS, loadProfiles, saveProfiles, temperatureApplies, validate, type AgentProfile, type Provider } from "./agentProfiles";

const EMPTY = { name: "", provider: "claude-cli" as Provider, model: "", temperature: 0.7, role: "" };

export function AgentsView() {
  const [list, setList] = useState<AgentProfile[]>(() => loadProfiles());
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState("");
  const set = <K extends keyof typeof EMPTY>(k: K, v: (typeof EMPTY)[K]) => setForm((f) => ({ ...f, [k]: v }));
  const showTemp = temperatureApplies(form.provider);

  const add = () => {
    const problem = validate(form);
    if (problem) { setError(problem); return; }
    const next = [...list, { id: Math.random().toString(36).slice(2, 10), ...form, name: form.name.trim(), model: form.model.trim(), role: form.role.trim() }];
    saveProfiles(next);
    setList(next);
    setForm(EMPTY);
    setError("");
  };

  const remove = (id: string) => {
    const next = list.filter((p) => p.id !== id);
    saveProfiles(next);
    setList(next);
  };

  return (
    <div className="agents">
      <h2>Agenten</h2>
      <p className="muted">Lege Agenten mit eigenem Modell und eigener Rolle an. Die Temperatur wirkt nur bei API-Anbietern, bei Claude Code und Codex wird sie nicht angewendet.</p>

      <form className="agent-form" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <input placeholder="Name, z. B. Reviewer" value={form.name} onChange={(e) => set("name", e.target.value)} />
        <select value={form.provider} onChange={(e) => set("provider", e.target.value as Provider)} aria-label="Anbieter">
          {PROVIDERS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </select>
        <input placeholder="Modell, z. B. claude-sonnet-5-5" value={form.model} onChange={(e) => set("model", e.target.value)} />
        <label className={showTemp ? "" : "muted"}>
          Temperatur {form.temperature.toFixed(1)}
          <input type="range" min={0} max={1} step={0.1} value={form.temperature} onChange={(e) => set("temperature", Number(e.target.value))} disabled={!showTemp} />
        </label>
        <textarea rows={3} placeholder="Rolle, z. B. Prüft Änderungen auf Fehler und Sicherheit" value={form.role} onChange={(e) => set("role", e.target.value)} />
        <button>Agent anlegen</button>
        {error && <p className="error">{error}</p>}
      </form>

      {list.length === 0 && <p className="muted">Noch keine Agenten.</p>}
      <ul className="agent-list">
        {list.map((p) => (
          <li key={p.id} className="agent-card">
            <div className="job-head"><b>{p.name}</b><span className="muted">{PROVIDERS.find((x) => x.id === p.provider)?.label}</span></div>
            <p className="muted">{p.model} · Temperatur {p.temperature.toFixed(1)}</p>
            {p.role && <p>{p.role}</p>}
            <button className="danger" onClick={() => remove(p.id)}>Löschen</button>
          </li>
        ))}
      </ul>
    </div>
  );
}
