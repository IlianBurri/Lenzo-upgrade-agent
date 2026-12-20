// Gedächtnis-Reiter: was die Agenten über dieses Projekt und über dich wissen. Selbst ergänzen, ändern, löschen.
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Brain, Check, Pencil, Plus, Trash2, X, Users } from "lucide-react";
import { AgentAvatar } from "./AgentAvatar";
import { MEMORY_PATH, addMemory, parseMemory, serializeMemory, type Memory } from "./memory";
import { ask } from "./Ask";
import { locale, t } from "./i18n";

export function MemoryView({ root, agents, visible, onShare }: { root: string; agents: { id: string; name: string }[]; visible: boolean; onShare?: () => void }) {
  const [list, setList] = useState<Memory[]>([]);
  const [text, setText] = useState("");
  const [scope, setScope] = useState("projekt");
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [error, setError] = useState("");
  const path = `${root}/${MEMORY_PATH}`;

  const load = () => invoke<string>("read_file", { path }).then((t) => setList(parseMemory(t)), () => setList([]));
  useEffect(() => { if (visible) void load(); }, [visible, root]);

  const save = async (next: Memory[]) => {
    setError("");
    try {
      await invoke("create_dir", { path: `${root}/.lenzo` });
      await invoke("write_file", { path, content: serializeMemory(next) });
      setList(next);
    } catch (e) { setError(String(e)); }
  };
  const name = (s: string) => (s === "projekt" ? t("Ganzes Projekt") : agents.find((a) => a.id === s)?.name ?? t("Agent"));
  const scopes = ["projekt", ...new Set([...agents.map((a) => a.id), ...list.map((m) => m.scope).filter((s) => s !== "projekt")])];

  return (
    <div className="memview">
      <h2><Brain size={18} aria-hidden="true" /> Gedächtnis
        {onShare && <button className="with-icon mem-share" onClick={onShare} title={t("Die Gedächtnis-Datei mit dem Live-Team gleichzeitig bearbeiten")}><Users size={14} aria-hidden="true" />{t("Gemeinsam bearbeiten")}</button>}
      </h2>
      <p className="muted">{t("Was deine Agenten in diesem Projekt wissen. Sie lesen es vor jedem Auftrag und merken sich Neues selbst. Korrigierst du einen Agenten, fragt er, ob er sich die Regel merken soll. Alles hier kannst du ändern oder löschen. Es liegt in")} <code>{MEMORY_PATH}</code>.</p>

      <form className="mem-add" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { void save(addMemory(list, scope, text, "du")); setText(""); } }}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={t("Etwas zum Merken, z. B. «Kunden sprechen wir per Sie an»")} />
        <select value={scope} onChange={(e) => setScope(e.target.value)} aria-label={t("Für wen")}>
          {scopes.map((s) => <option key={s} value={s}>{name(s)}</option>)}
        </select>
        <button className="primary-btn with-icon" disabled={!text.trim()}><Plus size={15} aria-hidden="true" />{t("Merken")}</button>
      </form>
      {error && <p className="error">{error}</p>}

      {list.length === 0 && <p className="muted mem-empty">{t("Noch leer. Sobald ein Agent etwas Wichtiges lernt, steht es hier.")}</p>}
      {scopes.filter((s) => list.some((m) => m.scope === s)).map((s) => (
        <section key={s} className="mem-group">
          <h3>{s === "projekt" ? <Brain size={15} aria-hidden="true" /> : <AgentAvatar name={name(s)} size={18} />}{name(s)}<small className="muted">{list.filter((m) => m.scope === s).length}</small></h3>
          <ul>
            {list.filter((m) => m.scope === s).map((m) => (
              <li key={m.id} className="mem-item">
                {editing?.id === m.id ? (
                  <form className="mem-edit" onSubmit={(e) => { e.preventDefault(); void save(list.map((x) => (x.id === m.id ? { ...x, text: editing.text.trim() || x.text } : x))); setEditing(null); }}>
                    <input autoFocus value={editing.text} onChange={(e) => setEditing({ id: m.id, text: e.target.value })} />
                    <button className="icon-btn" aria-label="Speichern"><Check size={15} /></button>
                    <button type="button" className="icon-btn" aria-label="Abbrechen" onClick={() => setEditing(null)}><X size={15} /></button>
                  </form>
                ) : (
                  <>
                    <span className="mem-text">{m.text}</span>
                    <small className="muted">{m.fix ? t("aus deiner Korrektur") : m.by === "du" ? t("von dir") : m.by}{m.at ? ` · ${new Date(m.at).toLocaleDateString(locale())}` : ""}</small>
                    <button className="icon-btn" aria-label="Ändern" onClick={() => setEditing({ id: m.id, text: m.text })}><Pencil size={14} /></button>
                    <button className="icon-btn danger" aria-label="Vergessen" title="Vergessen" onClick={() => void save(list.filter((x) => x.id !== m.id))}><Trash2 size={14} /></button>
                  </>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
      {list.length > 0 && <div className="settings-row-end"><button className="danger" onClick={async () => { if (await ask(t("Das ganze Gedächtnis dieses Projekts löschen?"), { danger: true, ok: t("Löschen") })) void save([]); }}>{t("Alles vergessen")}</button></div>}
    </div>
  );
}
