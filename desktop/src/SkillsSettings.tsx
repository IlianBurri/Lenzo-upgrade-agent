// Einstellungen → Skills: alle Skills mit Beschreibung, Zuweisung an Agenten per Klick, eigene Skills anlegen.
// Zugewiesene Skills landen beim Öffnen eines Agenten als .claude/skills/<id>/SKILL.md im Projekt.
import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { BookOpen, Download, Plus, Search, Trash2, Wrench, X } from "lucide-react";
import { AgentAvatar } from "./AgentAvatar";
import { loadProfiles, saveProfiles, type AgentProfile } from "./agentProfiles";
import { SKILLS, SKILL_CATEGORIES, categoryOf, loadCustomSkills, saveCustomSkills, skillId, type Skill, type SkillCategory } from "./skills";
import { ask } from "./Ask";
import { t } from "./i18n";

interface ClaudeSkill { name: string; description: string; origin: string; path: string }

export function SkillsSettings() {
  const [agents, setAgents] = useState<AgentProfile[]>(() => loadProfiles());
  const [custom, setCustom] = useState<Skill[]>(() => loadCustomSkills());
  const [form, setForm] = useState<{ title: string; description: string; steps: string; category: SkillCategory | "" } | null>(null);
  const [cat, setCat] = useState<SkillCategory | "">("");
  const all: Skill[] = [...custom, ...SKILLS];
  const [error, setError] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  // Import aus Claude: gefundene Skills, Suche, Auswahl
  const [found, setFound] = useState<ClaudeSkill[] | null>(null);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const known = new Set(custom.map((s) => s.source).filter(Boolean));
  const startImport = () => { setError(""); invoke<ClaudeSkill[]>("claude_skills").then(setFound, (e) => setError(String(e))); };
  const doImport = () => {
    if (!found) return;
    const taken = new Set([...SKILLS, ...custom].map((s) => s.id));
    const fresh: Skill[] = found.filter((f) => picked.has(f.path) && !known.has(f.path)).map((f) => {
      let id = skillId(f.name), n = 2;
      while (taken.has(id)) id = `${skillId(f.name)}-${n++}`;
      taken.add(id);
      return { id, title: f.name, description: f.description || "Aus Claude importiert.", steps: [], inspiredBy: { repo: "", url: "", license: "" }, custom: true, source: f.path, origin: f.origin };
    });
    const next = [...custom, ...fresh];
    saveCustomSkills(next);
    setCustom(next);
    setFound(null);
    setPicked(new Set());
  };
  const q = query.trim().toLowerCase();
  const shown = found?.filter((f) => !q || `${f.name} ${f.description} ${f.origin}`.toLowerCase().includes(q)) ?? [];
  const groups = [...new Set(shown.map((f) => f.origin))];
  // Auswählbar: was die Suche zeigt und noch nicht importiert ist
  const selectable = shown.filter((f) => !known.has(f.path)).map((f) => f.path);
  const allPicked = selectable.length > 0 && selectable.every((p) => picked.has(p));
  const togglePick = (paths: string[], on: boolean) => setPicked((p) => { const n = new Set(p); for (const x of paths) { if (on) n.add(x); else n.delete(x); } return n; });

  const toggle = (agentId: string, id: string) => {
    const next = agents.map((a) => a.id !== agentId ? a : { ...a, skills: a.skills?.includes(id) ? a.skills.filter((x) => x !== id) : [...(a.skills ?? []), id] });
    saveProfiles(next);
    setAgents(next);
  };
  const addCustom = () => {
    if (!form) return;
    const steps = form.steps.split("\n").map((s) => s.trim()).filter(Boolean);
    if (!form.title.trim() || !form.description.trim() || steps.length === 0) { setError(t("Titel, wann er gilt und mindestens ein Schritt sind nötig.")); return; }
    let id = skillId(form.title), n = 2;
    while ([...SKILLS, ...custom].some((s) => s.id === id)) id = `${skillId(form.title)}-${n++}`;
    const next = [...custom, { id, title: form.title.trim(), description: form.description.trim(), steps, inspiredBy: { repo: "", url: "", license: "" }, custom: true, ...(form.category ? { category: form.category } : {}) }];
    saveCustomSkills(next);
    setCustom(next);
    setForm(null);
    setError("");
  };
  const removeCustom = async (id: string) => {
    if (!(await ask(t("Diesen Skill entfernen? Er wird auch bei allen Agenten abgewählt."), { danger: true, ok: t("Entfernen") }))) return;
    const next = custom.filter((s) => s.id !== id);
    saveCustomSkills(next);
    setCustom(next);
    const a = agents.map((x) => ({ ...x, skills: x.skills?.filter((s) => s !== id) }));
    saveProfiles(a);
    setAgents(a);
  };

  const row = (s: Skill) => (
    <li key={s.id} className="skill-item">
      <button className="skill-item-head" aria-expanded={open === s.id} onClick={() => setOpen(open === s.id ? null : s.id)}>
        {s.custom ? <Wrench size={15} aria-hidden="true" /> : <BookOpen size={15} aria-hidden="true" />}
        <span className="skill-item-text"><b>{s.title}</b><small className="muted">{s.description}</small></span>
        <span className="skill-count muted">{agents.filter((a) => a.skills?.includes(s.id)).length} Agent(en)</span>
      </button>
      {open === s.id && (
        <div className="skill-item-body">
          {s.source
            ? <p className="muted small">Aus Claude importiert ({s.origin}). Beim Zuweisen kommt der ganze Ordner mit: <code>{s.source}</code></p>
            : <ol>{s.steps.map((x) => <li key={x}>{x}</li>)}</ol>}
          {!s.custom && s.inspiredBy.repo && <p className="muted small">{t("Angelehnt an")} <a href={s.inspiredBy.url} target="_blank" rel="noreferrer">{s.inspiredBy.repo}</a> ({s.inspiredBy.license})</p>}
          <div className="mcp-agents">
            <span className="muted">Agenten:</span>
            {agents.length === 0 && <span className="muted">{t("Noch keine Agenten.")}</span>}
            {agents.map((a) => (
              <button key={a.id} className={`chip agent-chip-sm ${a.skills?.includes(s.id) ? "on" : ""}`} onClick={() => toggle(a.id, s.id)}>
                <AgentAvatar name={a.name} size={16} />{a.name}
              </button>
            ))}
            {s.custom && <button className="icon-btn danger" aria-label={t("Skill entfernen")} onClick={() => removeCustom(s.id)}><Trash2 size={14} /></button>}
          </div>
        </div>
      )}
    </li>
  );

  return (
    <div className="settings-stack">
      <p className="muted">{t("Skills sind kurze Anleitungen, an die sich ein Agent hält. Klick einen Skill an, um ihn Agenten zu geben. Beim Öffnen des Agenten legt Lenzo sie ins Projekt (.claude/skills).")}</p>
      <div className="settings-row-end">
        {found === null && <button className="with-icon" onClick={startImport}><Download size={15} aria-hidden="true" />{t("Aus Claude importieren")}</button>}
        {form === null && <button className="primary-btn with-icon" onClick={() => setForm({ title: "", description: "", steps: "", category: "" })}><Plus size={15} aria-hidden="true" />{t("Eigener Skill")}</button>}
      </div>
      {found && (
        <div className="mcp-form import-box">
          <div className="mcp-form-head"><b>Skills aus Claude ({found.length})</b><button type="button" className="icon-btn" aria-label="Schliessen" onClick={() => { setFound(null); setPicked(new Set()); }}><X size={15} /></button></div>
          <p className="muted small">{t("Gefunden in ~/.claude/skills und in deinen Plugins. Skills aus ~/.claude/skills kennt Claude Code ohnehin in jedem Projekt; importiert kannst du sie gezielt einzelnen Agenten geben.")}</p>
          <label className="browser-url"><Search size={14} aria-hidden="true" /><input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("Suchen, z. B. design, test, seo")} /></label>
          <div className="import-list">
            {shown.length === 0 && <p className="muted">{t("Keine Treffer.")}</p>}
            {groups.map((g) => (
              <div key={g}>
                <h5 className="import-group-head">{g}
                  {(() => { const open = shown.filter((f) => f.origin === g && !known.has(f.path)); const all = open.length > 0 && open.every((f) => picked.has(f.path));
                    return open.length > 0 && <button type="button" className="import-all-link" onClick={() => togglePick(open.map((f) => f.path), !all)}>{all ? "keine" : "alle"}</button>; })()}
                </h5>
                {shown.filter((f) => f.origin === g).slice(0, 200).map((f) => (
                  <label key={f.path} className={`import-item ${known.has(f.path) ? "done" : ""}`}>
                    <input type="checkbox" disabled={known.has(f.path)} checked={known.has(f.path) || picked.has(f.path)}
                      onChange={() => setPicked((p) => { const n = new Set(p); if (n.has(f.path)) n.delete(f.path); else n.add(f.path); return n; })} />
                    <span><b>{f.name}</b>{known.has(f.path) && <small className="muted"> · schon importiert</small>}<small className="muted">{f.description}</small></span>
                  </label>
                ))}
              </div>
            ))}
          </div>
          <div className="mcp-form-foot">
            {/* Alle auswählen: alles, was die Suche gerade zeigt und noch nicht importiert ist */}
            {selectable.length > 0 && (
              <label className="import-all">
                <input type="checkbox" checked={allPicked} ref={(el) => { if (el) el.indeterminate = !allPicked && selectable.some((p) => picked.has(p)); }}
                  onChange={() => togglePick(selectable, !allPicked)} />
                {allPicked ? t("Auswahl aufheben") : t("Alle auswählen ({n})", { n: selectable.length })}
              </label>
            )}
            <button className="primary-btn with-icon" disabled={picked.size === 0} onClick={doImport}><Download size={15} aria-hidden="true" />{picked.size} importieren</button>
          </div>
        </div>
      )}
      {form && (
        <form className="mcp-form" onSubmit={(e) => { e.preventDefault(); addCustom(); }}>
          <div className="mcp-form-head"><b>{t("Neuer Skill")}</b><button type="button" className="icon-btn" aria-label={t("Abbrechen")} onClick={() => setForm(null)}><X size={15} /></button></div>
          <label className="field">{t("Titel")}<input autoFocus value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder={t("z. B. Barrierefreiheit prüfen")} /></label>
          <label className="field">{t("Wann gilt er?")}<input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder={t("z. B. Bei jeder Änderung an der Oberfläche.")} /></label>
          <label className="field">Kategorie
            <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as SkillCategory | "" })}>
              <option value="">{t("Automatisch (aus Titel und Beschreibung)")}</option>
              {SKILL_CATEGORIES.map(([c, label]) => <option key={c} value={c}>{label}</option>)}
            </select>
          </label>
          <label className="field">Schritte <small className="muted">(einer pro Zeile)</small><textarea rows={4} value={form.steps} onChange={(e) => setForm({ ...form, steps: e.target.value })} /></label>
          {error && <p className="error">{error}</p>}
          <div className="mcp-form-foot"><button className="primary-btn">Anlegen</button></div>
        </form>
      )}
      {/* Nach Kategorien: oben zum Filtern, darunter je Kategorie eine Liste (eigene Skills mit Schraubenschlüssel) */}
      <div className="skill-cats" role="tablist" aria-label="Kategorien">
        <button className={`chip${cat === "" ? " on" : ""}`} onClick={() => setCat("")}>{t("Alle")} <small>{all.length}</small></button>
        {SKILL_CATEGORIES.map(([c, label]) => {
          const n = all.filter((s) => categoryOf(s) === c).length;
          return n > 0 ? <button key={c} className={`chip${cat === c ? " on" : ""}`} onClick={() => setCat(c)}>{label} <small>{n}</small></button> : null;
        })}
      </div>
      {SKILL_CATEGORIES.filter(([c]) => !cat || cat === c).map(([c, label]) => {
        const list = all.filter((s) => categoryOf(s) === c);
        return list.length ? <section key={c} className="skill-group"><h4>{label}</h4><ul className="skill-list">{list.map(row)}</ul></section> : null;
      })}
    </div>
  );
}
