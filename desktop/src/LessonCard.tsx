// «Für nächstes Mal merken?»: Der Agent macht aus deiner Korrektur eine Regel, du entscheidest (Regeln in memory.ts).
import { useState } from "react";
import { Brain, Check } from "lucide-react";
import { MAX_TEXT, type Lesson } from "./memory";
import { t } from "./i18n";

export function LessonCard({ lesson: l, name, onKeep, onDrop }: {
  lesson: Lesson;
  /** Name des Agenten, "" im Chat ohne Agent: dann gilt die Regel fürs ganze Projekt */
  name: string;
  onKeep: (text: string, scope: Lesson["scope"]) => Promise<void>;
  onDrop: () => void;
}) {
  const [text, setText] = useState(l.text);
  const [scope, setScope] = useState(name ? l.scope : "projekt");
  const [busy, setBusy] = useState(false);
  const keep = async () => { if (busy || !text.trim()) return; setBusy(true); await onKeep(text, scope); setBusy(false); };
  if (l.kept) return <p className="lesson-kept"><Check size={14} aria-hidden="true" /><span>{l.scope === "mich" && name ? t("Gemerkt, nur für {name}:", { name }) : t("Gemerkt fürs ganze Projekt:")} {l.text}</span></p>;
  return (
    <form className="lesson" aria-label={t("Für nächstes Mal merken?")} onSubmit={(e) => { e.preventDefault(); void keep(); }}>
      <b><Brain size={15} aria-hidden="true" />{t("Für nächstes Mal merken?")}</b>
      <textarea rows={2} value={text} maxLength={MAX_TEXT} aria-label="Regel" onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void keep(); } }} />
      <div className="lesson-actions">
        <button disabled={busy || !text.trim()}>{t("Merken")}</button>
        <button type="button" disabled={busy} onClick={onDrop}>{t("Nicht merken")}</button>
        {name && <select value={scope} aria-label={t("Für wen gilt das?")} onChange={(e) => setScope(e.target.value as Lesson["scope"])}>
          <option value="projekt">{t("Ganzes Projekt")}</option>
          <option value="mich">Nur {name}</option>
        </select>}
      </div>
    </form>
  );
}
