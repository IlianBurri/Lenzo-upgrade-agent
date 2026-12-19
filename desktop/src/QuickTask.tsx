// Schnell-Auftrag auf dem Dashboard: schreiben, Projekt und Agent wählen, losschicken. Der Chat läuft im Hintergrund.
import { useState } from "react";
import { ArrowUp } from "lucide-react";
import type { TodayProject } from "./Today";
import { t } from "./i18n";

const KEY = "lenzo.quickTask";

export function QuickTask({ projects, onSend }: { projects: TodayProject[]; onSend: (project: string, agent: string, text: string) => void }) {
  const ready = projects.filter((p) => !p.locked);
  const [text, setText] = useState("");
  // Zuletzt gewähltes Projekt, sonst das erste
  const [root, setRoot] = useState(() => localStorage.getItem(KEY) ?? "");
  const [who, setWho] = useState<string | null>(null);
  const [sent, setSent] = useState("");
  const project = ready.find((p) => p.root === root) ?? ready[0];
  if (!project) return null;
  const people = project.people;
  const agent = who !== null && people.some((p) => p.id === who) ? who : project.manager?.id ?? people[0]?.id ?? "";
  const send = () => {
    if (!text.trim()) return;
    onSend(project.id, agent, text.trim());
    setSent(t("Geht an {who} in {project}.", { who: people.find((p) => p.id === agent)?.name ?? t("Allgemein"), project: project.name }));
    setText("");
  };
  return (
    <form className="quick" onSubmit={(e) => { e.preventDefault(); send(); }}>
      <textarea rows={1} value={text} placeholder={t("Was soll als Nächstes erledigt werden?")} aria-label={t("Neuer Auftrag")} onChange={(e) => { setText(e.target.value); setSent(""); }}
        onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} />
      <div className="quick-bar">
        <select aria-label={t("Projekt")} value={project.root} onChange={(e) => { setRoot(e.target.value); setWho(null); localStorage.setItem(KEY, e.target.value); }}>{ready.map((p) => <option key={p.id} value={p.root}>{p.name}</option>)}</select>
        <select aria-label={t("Agent")} value={agent} onChange={(e) => setWho(e.target.value)}>{people.map((p) => <option key={p.id} value={p.id}>{p.name}{p.manager ? ` (${t("Manager")})` : ""}</option>)}</select>
        <span className="muted quick-sent" role="status">{sent}</span>
        <button type="submit" className="quick-send" disabled={!text.trim()} title={t("Losschicken (Enter)")} aria-label={t("Losschicken")}><ArrowUp size={16} aria-hidden="true" /></button>
      </div>
    </form>
  );
}
