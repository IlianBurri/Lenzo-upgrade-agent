// Der Plan als freies Markdown-Dokument (.lenzo/bauplan.md): selbst schreiben oder von der KI überarbeiten lassen.
// Die Abschnitte mit ## liest Lenzo wieder ein, alles andere bleibt einfach im Dokument stehen.
import { useEffect, useState } from "react";
import Editor from "@monaco-editor/react";
import { invoke } from "@tauri-apps/api/core";
import { Check, LayoutList, MessageSquare, Save, Sparkles, Undo2, Users } from "lucide-react";
import { BAUPLAN_PATH, extractMarkdown, revisePrompt } from "./bauplan";
import { ask } from "./Ask";
import { t } from "./i18n";

const IDEAS = [t("Mach den Plan kürzer und klarer"), t("Ergänze einen Abschnitt mit den ersten 5 Schritten"), t("Schreib ihn für Anfänger verständlich"), t("Ergänze Risiken und offene Fragen")];

export function PlanDoc({ root, theme, fresh, onSaved, onForm, onChat, onShare }: { root: string; theme: "light" | "dark"; fresh?: boolean; onSaved: (md: string) => void; onForm: () => void; onChat: () => void; onShare?: () => void }) {
  const path = `${root}/${BAUPLAN_PATH}`;
  const [text, setText] = useState<string | null>(null);
  const [savedText, setSavedText] = useState("");
  const [instruction, setInstruction] = useState("");
  const [busy, setBusy] = useState(false);
  const [undo, setUndo] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const dirty = text !== null && text !== savedText;

  useEffect(() => {
    invoke<string>("read_file", { path }).then((t) => { setText(t); setSavedText(t); }, (e) => setMsg(String(e)));
  }, [path]);

  const save = async (content = text ?? "") => {
    try {
      await invoke("write_file", { path, content });
      setSavedText(content);
      onSaved(content);
      setMsg("Gespeichert.");
    } catch (e) { setMsg(String(e)); }
  };

  const revise = async (how = instruction) => {
    if (!how.trim() || text === null) return;
    setBusy(true);
    setMsg("");
    try {
      const md = extractMarkdown(await invoke<string>("ai_suggest", { prompt: revisePrompt(text, how) }));
      setUndo(text);
      setText(md);
      setInstruction("");
      setMsg(t("Die KI hat den Plan überarbeitet. Prüf ihn und speichere, wenn er passt."));
    } catch (e) { setMsg(String(e)); }
    setBusy(false);
  };

  return (
    <div className="plan-doc">
      {fresh && (
        <div className="plan-fresh">
          <Check size={18} aria-hidden="true" />
          <div><b>{t("Dein Plan steht.")}</b><p className="muted">{t("Er liegt als Datei im Projekt. Du kannst ihn hier frei weiterschreiben oder von der KI überarbeiten lassen. Deine Agenten lesen ihn vor der Arbeit.")}</p></div>
          <button className="primary-btn with-icon" onClick={onChat}><MessageSquare size={15} aria-hidden="true" />{t("Zum Chat")}</button>
        </div>
      )}
      <div className="plan-toolbar">
        <code className="muted">{BAUPLAN_PATH}</code>
        {dirty && <span className="draft-badge small">{t("Nicht gespeichert")}</span>}
        <span className="spacer" />
        {undo !== null && <button className="with-icon" onClick={() => { setText(undo); setUndo(null); setMsg(""); }}><Undo2 size={15} aria-hidden="true" />Rückgängig</button>}
        {onShare && <button className="with-icon" onClick={async () => { if (!dirty || await ask(t("Ungespeicherte Änderungen zuerst speichern?"), { ok: t("Speichern und teilen") })) { if (dirty) void save(); onShare(); } }} title={t("Mit dem Live-Team gleichzeitig bearbeiten")}><Users size={15} aria-hidden="true" />{t("Gemeinsam bearbeiten")}</button>}
        <button className="with-icon" onClick={onForm} title={t("Zurück zu den Knöpfen. Freier Text ausserhalb der Felder geht dabei verloren.")}><LayoutList size={15} aria-hidden="true" />{t("Formular")}</button>
        <button className="primary-btn with-icon" disabled={!dirty} onClick={() => void save()}><Save size={15} aria-hidden="true" />{t("Speichern")}</button>
      </div>

      <form className="plan-ai" onSubmit={(e) => { e.preventDefault(); void revise(); }}>
        <Sparkles size={16} aria-hidden="true" className={busy ? "spin-slow" : ""} />
        <input value={instruction} disabled={busy} onChange={(e) => setInstruction(e.target.value)} placeholder={busy ? t("Die KI überarbeitet den Plan…") : t("Mit KI überarbeiten, z. B. «Ergänze ein Kapitel zur Datenbank»")} />
        <button className="primary-btn" disabled={busy || !instruction.trim()}>{busy ? "Arbeitet…" : "Überarbeiten"}</button>
      </form>
      {!busy && !instruction && (
        <div className="plan-ideas">{IDEAS.map((i) => <button key={i} className="chip" onClick={() => void revise(i)}>{i}</button>)}</div>
      )}
      {msg && <p className="plan-msg muted">{msg}</p>}

      <div className="plan-editor">
        {text === null ? <div className="empty muted">{t("Plan wird geladen…")}</div> : (
          <Editor language="markdown" theme={theme === "light" ? "vs" : "vs-dark"} value={text}
            options={{ minimap: { enabled: false }, wordWrap: "on", fontSize: 14, lineNumbers: "off", padding: { top: 12 }, automaticLayout: true, readOnly: busy }}
            onChange={(v) => setText(v ?? "")}
            onMount={(ed, m) => ed.addCommand(m.KeyMod.CtrlCmd | m.KeyCode.KeyS, () => { const v = ed.getValue(); void save(v); })} />
        )}
      </div>
    </div>
  );
}
